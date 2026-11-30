"""Serial port discovery. The PAROL6 control board is an STM32 virtual COM port."""

from __future__ import annotations

PAROL6_VID = 0x0483
PAROL6_PID = 0x5740


def list_ports() -> list[dict]:
    try:
        from serial.tools import list_ports as lp
    except Exception:  # pragma: no cover
        return []
    out = []
    for p in lp.comports():
        likely = (p.vid == PAROL6_VID and p.pid == PAROL6_PID) or (
            "STM" in (p.description or "").upper()
        )
        out.append(
            {
                "device": p.device,
                "description": p.description or "",
                "hwid": p.hwid or "",
                "likely_robot": bool(likely),
            }
        )
    out.sort(key=lambda d: (not d["likely_robot"], d["device"]))
    return out


def guess_robot_port() -> str | None:
    for p in list_ports():
        if p["likely_robot"]:
            return p["device"]
    return None
