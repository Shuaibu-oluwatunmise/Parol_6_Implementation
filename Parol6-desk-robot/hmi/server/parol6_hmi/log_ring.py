"""Ring buffer of operator-visible events, replayed to new WebSocket clients."""

from __future__ import annotations

import logging
import time
from collections import deque
from typing import Callable

logger = logging.getLogger("parol6_hmi")


class LogRing:
    def __init__(self, maxlen: int = 500) -> None:
        self.items: deque[dict] = deque(maxlen=maxlen)
        self._listeners: list[Callable[[dict], None]] = []
        self._next_id = 1

    def subscribe(self, cb: Callable[[dict], None]) -> None:
        self._listeners.append(cb)

    def unsubscribe(self, cb: Callable[[dict], None]) -> None:
        if cb in self._listeners:
            self._listeners.remove(cb)

    def add(self, level: str, source: str, text: str) -> dict:
        item = {
            "id": self._next_id,
            "ts": time.time(),
            "level": level,
            "source": source,
            "text": text,
        }
        self._next_id += 1
        self.items.append(item)
        log_fn = getattr(logger, level, logger.info)
        log_fn("[%s] %s", source, text)
        for cb in list(self._listeners):
            try:
                cb(item)
            except Exception:  # pragma: no cover
                logger.exception("log listener failed")
        return item

    def info(self, source: str, text: str) -> dict:
        return self.add("info", source, text)

    def warning(self, source: str, text: str) -> dict:
        return self.add("warning", source, text)

    def error(self, source: str, text: str) -> dict:
        return self.add("error", source, text)

    def replay(self) -> list[dict]:
        return list(self.items)
