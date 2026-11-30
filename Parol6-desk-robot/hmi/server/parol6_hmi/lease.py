"""Control lease: exactly one connected client may command motion at a time."""

from __future__ import annotations

import time


class Lease:
    def __init__(self, idle_timeout_s: float = 600.0) -> None:
        self.holder: str | None = None
        self.last_activity = 0.0
        self.idle_timeout_s = idle_timeout_s

    def holds(self, client_id: str) -> bool:
        return self.holder == client_id

    def touch(self, client_id: str) -> None:
        if self.holder == client_id:
            self.last_activity = time.monotonic()

    def expired(self) -> bool:
        return (
            self.holder is not None
            and self.idle_timeout_s > 0
            and time.monotonic() - self.last_activity > self.idle_timeout_s
        )

    def acquire(self, client_id: str, force: bool = False) -> tuple[bool, str]:
        if self.holder is None or self.holder == client_id or self.expired():
            prev = self.holder
            self.holder = client_id
            self.last_activity = time.monotonic()
            return True, "granted" if prev in (None, client_id) else "expired"
        if force:
            self.holder = client_id
            self.last_activity = time.monotonic()
            return True, "taken"
        return False, "held"

    def release(self, client_id: str) -> bool:
        if self.holder == client_id:
            self.holder = None
            return True
        return False

    def view(self, client_id: str | None = None) -> dict:
        return {
            "holder_id": self.holder,
            "you": client_id is not None and self.holder == client_id,
        }
