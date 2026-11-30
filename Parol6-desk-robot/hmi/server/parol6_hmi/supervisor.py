"""Starts and watches the parol6 controller process (parol6-server).

If a controller is already answering on the configured UDP port we attach to it
instead of starting a second one (the serial port can only have one owner).
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Awaitable, Callable

from .settings import Settings

logger = logging.getLogger("parol6_hmi.supervisor")

PingFn = Callable[[], Awaitable[bool]]


class Supervisor:
    def __init__(self, settings: Settings, ping: PingFn, log) -> None:
        self.settings = settings
        self._ping = ping
        self._log = log
        self.state = "down"  # down | starting | up
        self.attached = False  # True when we did not start it ourselves
        self.started_at: float | None = None
        self.last_error: str | None = None
        self._robot = None
        self._task: asyncio.Task | None = None
        self._restart_requested = False
        self._backoff = 2.0

    # -- lifecycle ------------------------------------------------------------

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._run(), name="controller-supervisor")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
            self._task = None
        await self._stop_controller()

    def request_restart(self, serial: str | None = None) -> None:
        if serial:
            self.settings.serial = serial
        self._restart_requested = True

    def view(self) -> dict:
        return {
            "controller": self.state,
            "attached": self.attached,
            "supervised": self.settings.supervise,
            "serial": self.settings.serial,
            "since_s": round(time.monotonic() - self.started_at, 1) if self.started_at else None,
            "last_error": self.last_error,
        }

    # -- loop -----------------------------------------------------------------

    async def _run(self) -> None:
        while True:
            try:
                if self._restart_requested:
                    self._restart_requested = False
                    await self._stop_controller()
                    self.state = "down"
                alive = await self._ping()
                if alive:
                    if self.state != "up":
                        self.state = "up"
                        self._backoff = 2.0
                        if self._robot is None:
                            self.attached = True
                            self._log.info("controller", "attached to a running controller")
                        else:
                            self._log.info("controller", "controller ready")
                    await asyncio.sleep(1.0)
                    continue
                if not self.settings.supervise:
                    if self.state != "down":
                        self._log.warning("controller", "controller not answering")
                    self.state = "down"
                    await asyncio.sleep(1.0)
                    continue
                if self._robot is not None and self.state == "up":
                    self._log.warning("controller", "controller stopped answering; restarting")
                    await self._stop_controller()
                await self._start_controller()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.last_error = str(exc)
                self.state = "down"
                self._log.error("controller", f"start failed: {exc}")
                await asyncio.sleep(self._backoff)
                self._backoff = min(self._backoff * 2, 30.0)

    async def _start_controller(self) -> None:
        from parol6.robot import Robot  # imported lazily: pulls pinokin

        self.state = "starting"
        self.attached = False
        self.started_at = time.monotonic()
        serial = self.settings.serial
        env = dict(self.settings.controller_env())
        if self.settings.fake_serial:
            serial = None
        self._log.info(
            "controller",
            f"starting parol6-server (serial={serial or 'none'}, fake={self.settings.fake_serial})",
        )
        robot = Robot(host=self.settings.robot_host, port=self.settings.robot_port)
        self._robot = robot
        manager = robot._manager  # parol6's _ServerManager: start/stop/is_running
        try:
            await asyncio.to_thread(
                manager.start_controller,
                com_port=serial,
                server_host=self.settings.robot_host,
                server_port=self.settings.robot_port,
                extra_env=env,
            )
            deadline = time.monotonic() + self.settings.controller_start_timeout
            while True:
                if await self._ping():
                    break
                if not manager.is_running():
                    raise RuntimeError(
                        "controller exited during start-up (see its log above: "
                        "port in use, bad serial port, or missing dependency)"
                    )
                if time.monotonic() > deadline:
                    raise RuntimeError("controller did not become ready in time")
                await asyncio.sleep(0.5)
        except Exception:
            await asyncio.to_thread(manager.stop_controller)
            self._robot = None
            raise
        self.state = "up"
        self._backoff = 2.0
        took = time.monotonic() - self.started_at
        self._log.info("controller", f"controller ready after {took:.1f}s")

    async def _stop_controller(self) -> None:
        robot, self._robot = self._robot, None
        if robot is None:
            return
        try:
            await asyncio.to_thread(robot.stop)
            self._log.info("controller", "controller stopped")
        except Exception as exc:  # pragma: no cover
            logger.warning("controller stop failed: %s", exc)
