"""JogSession: turns the browser's jog vector into a steady stream of jog_j / jog_l
calls with a dead-man watchdog.

Three layers stop the arm: the browser sends a zero vector on release, this
watchdog zeroes and calls stop() when frames stop arriving, and the controller's
own `duration` ends each jog if the bridge dies.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Awaitable, Callable

from .state_model import AXES

logger = logging.getLogger("parol6_hmi.jog")

MaskGetter = Callable[[], dict | None]


class JogSession:
    def __init__(
        self,
        client_getter: Callable[[], Any],
        *,
        hz: float = 20.0,
        duration: float = 0.15,
        deadman_ms: int = 200,
        mask_getter: MaskGetter | None = None,
        on_event: Callable[[str, str], None] | None = None,
    ) -> None:
        self._client_getter = client_getter
        self.period = 1.0 / max(hz, 1.0)
        self.duration = max(duration, self.period * 1.5)
        self.deadman_s = deadman_ms / 1000.0
        self._mask_getter = mask_getter or (lambda: None)
        self._on_event = on_event or (lambda level, text: None)
        self.mode = "joint"
        self.frame = "WRF"
        self.vec = [0.0] * 6
        self.owner: str | None = None
        self.last_rx = 0.0
        self.active = False
        self.sent = 0
        self._task: asyncio.Task | None = None

    # -- control -------------------------------------------------------------

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._run(), name="jog-ticker")

    async def stop_task(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):
                pass
            self._task = None

    def update(self, owner: str, mode: str, frame: str, vec: list[float]) -> None:
        if mode not in ("joint", "cart"):
            raise ValueError("mode must be joint or cart")
        frame = (frame or "WRF").upper()
        if frame not in ("WRF", "TRF"):
            raise ValueError("frame must be WRF or TRF")
        if len(vec) != 6:
            raise ValueError("vec must have 6 entries")
        clean = [max(-1.0, min(1.0, float(v))) for v in vec]
        self.owner = owner
        self.mode = mode
        self.frame = frame
        self.vec = clean
        self.last_rx = time.monotonic()
        self.active = any(abs(v) > 1e-6 for v in clean)

    async def halt(self, reason: str = "release") -> None:
        was_active = self.active
        self.active = False
        self.vec = [0.0] * 6
        client = self._client_getter()
        if was_active and client is not None:
            try:
                await client.stop()
            except Exception as exc:  # pragma: no cover
                logger.warning("stop() after jog halt failed: %s", exc)
            if reason != "release":
                self._on_event("warning", f"jog stopped: {reason}")

    # -- ticker ---------------------------------------------------------------

    async def _run(self) -> None:
        while True:
            t0 = time.monotonic()
            try:
                await self._tick(t0)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("jog tick failed: %s", exc)
                self.active = False
            dt = time.monotonic() - t0
            await asyncio.sleep(max(0.0, self.period - dt))

    async def _tick(self, now: float) -> None:
        if not self.active:
            return
        if now - self.last_rx > self.deadman_s:
            await self.halt("dead-man expired (no jog frames)")
            return
        client = self._client_getter()
        if client is None:
            self.active = False
            return
        vec = self._apply_mask(self.vec)
        idx = [i for i, v in enumerate(vec) if abs(v) > 1e-6]
        if not idx:
            return
        if self.mode == "joint":
            await client.jog_j(
                joints=idx, speeds=[vec[i] for i in idx], duration=self.duration
            )
        else:
            await client.jog_l(
                self.frame,
                axes=[AXES[i] for i in idx],
                speeds_list=[vec[i] for i in idx],
                duration=self.duration,
            )
        self.sent += 1

    def _apply_mask(self, vec: list[float]) -> list[float]:
        masks = self._mask_getter()
        if not masks:
            return vec
        key = "joint" if self.mode == "joint" else self.frame.lower()
        pairs = masks.get(key)
        if not pairs:
            return vec
        out = list(vec)
        for i, v in enumerate(out):
            if v > 0 and not pairs[i][0]:
                out[i] = 0.0
            elif v < 0 and not pairs[i][1]:
                out[i] = 0.0
        return out
