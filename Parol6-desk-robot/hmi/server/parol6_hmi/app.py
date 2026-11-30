"""FastAPI application factory."""

from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import api_rest, ws
from .log_ring import LogRing
from .robot_service import RobotService
from .settings import Settings

logger = logging.getLogger("parol6_hmi.app")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    # The parol6 client reads its status transport from the environment at import
    # time; it must match what the controller is told (UNICAST on Windows).
    os.environ.setdefault("PAROL6_STATUS_TRANSPORT", settings.status_transport)
    if settings.fake_serial:
        os.environ["PAROL6_FAKE_SERIAL"] = "1"
    log = LogRing()
    service = RobotService(settings, log)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        await service.start()
        try:
            yield
        finally:
            await service.stop()

    app = FastAPI(title="PAROL6 HMI bridge", lifespan=lifespan)
    app.state.settings = settings
    app.state.robot = service
    app.include_router(api_rest.router)
    app.include_router(ws.router)

    models = Path(settings.models_dir)
    if models.is_dir():
        app.mount("/models", StaticFiles(directory=str(models)), name="models")
    else:
        logger.warning("models dir not found: %s", models)

    web = Path(settings.web_dir)
    index = web / "index.html"
    if index.exists():
        app.mount("/assets", StaticFiles(directory=str(web / "assets")), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        async def spa(path: str):
            candidate = web / path
            if path and candidate.is_file():
                return FileResponse(str(candidate))
            return FileResponse(str(index))

    else:

        @app.get("/", include_in_schema=False)
        async def no_web():
            return JSONResponse(
                {
                    "message": "web UI not built. Run `npm run build` in hmi/web, "
                    "or use the Vite dev server with its proxy.",
                    "web_dir": str(web),
                }
            )

    return app
