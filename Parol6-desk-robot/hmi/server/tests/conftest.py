"""Test fixtures.

`bridge_app` starts the real FastAPI app with a fake-serial parol6 controller
(no robot needed). Controller start includes numba warmup, so the session
fixture may take up to a minute the first time.
"""

from __future__ import annotations

import asyncio
import os
import socket

import pytest
import pytest_asyncio

os.environ.setdefault("PAROL6_STATUS_TRANSPORT", "UNICAST")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


@pytest.fixture(scope="session")
def settings():
    from parol6_hmi.settings import Settings

    return Settings(
        host="127.0.0.1",
        port=_free_port(),
        robot_port=_free_port(),
        fake_serial=True,
        supervise=True,
        state_hz=30,
        jog_hz=20,
        deadman_ms=200,
        lease_idle_s=0,
        controller_start_timeout=240,
        status_transport="UNICAST",
    )


@pytest_asyncio.fixture(scope="session")
async def bridge(settings):
    """Yields (app, service) with the controller up."""
    import uvicorn

    from parol6_hmi.app import create_app

    app = create_app(settings)
    config = uvicorn.Config(app, host=settings.host, port=settings.port, log_level="warning")
    server = uvicorn.Server(config)
    task = asyncio.create_task(server.serve())
    svc = app.state.robot
    deadline = asyncio.get_event_loop().time() + settings.controller_start_timeout
    while asyncio.get_event_loop().time() < deadline:
        if svc.controller_alive and svc.latest is not None and svc.supervisor.state == "up":
            break
        await asyncio.sleep(0.5)
    else:
        server.should_exit = True
        await task
        pytest.fail("controller did not come up in fake-serial mode")
    yield app, svc
    server.should_exit = True
    await task


@pytest.fixture
def ws_url(settings):
    return f"ws://{settings.host}:{settings.port}/ws"
