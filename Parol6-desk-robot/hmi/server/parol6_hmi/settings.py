"""Runtime settings: environment variables HMI_* with CLI overrides."""

from __future__ import annotations

import os
import platform
from dataclasses import dataclass, field, fields
from pathlib import Path

_HERE = Path(__file__).resolve().parent
_REPO = _HERE.parent.parent.parent  # Parol6-desk-robot/


def _default_models_dir() -> str:
    candidates = [
        _HERE / "models",  # installed copy (deploy/install.sh copies the pack here)
        _REPO / "docs" / "docs" / "assets" / "models" / "parol6",
    ]
    for c in candidates:
        if (c / "viewer.json").exists():
            return str(c)
    return str(candidates[-1])


def _default_web_dir() -> str:
    return str(_REPO / "hmi" / "web" / "dist")


def _as_bool(v: str) -> bool:
    return str(v).strip().lower() in ("1", "true", "yes", "on")


@dataclass
class Settings:
    host: str = "0.0.0.0"
    port: int = 8765
    robot_host: str = "127.0.0.1"
    # parol6's own default is 5001, but that port is often taken on Windows
    # (National Instruments device monitor), so the HMI runs its controller on 5011.
    robot_port: int = 5011
    serial: str | None = None
    supervise: bool = True
    fake_serial: bool = False
    # No physical E-stop wired on the bench robot: ignore the board's E-stop input.
    ignore_estop: bool = False
    state_hz: float = 30.0
    jog_hz: float = 20.0
    jog_duration: float = 0.15
    deadman_ms: int = 200
    lease_idle_s: int = 600
    models_dir: str = field(default_factory=_default_models_dir)
    web_dir: str = field(default_factory=_default_web_dir)
    log_level: str = "INFO"
    controller_log_level: str = "INFO"
    controller_start_timeout: float = 180.0
    # "Rest" pose: the old commander's Park pose (joint degrees). HMI_REST_POSE="90,-144.683,..."
    rest_pose: str = "90.0,-144.683,108.171,2.222,25.003,180.0"
    rest_speed: float = 0.3

    def rest_pose_deg(self) -> list[float]:
        vals = [float(v) for v in str(self.rest_pose).split(",") if v.strip()]
        if len(vals) != 6:
            raise ValueError("HMI_REST_POSE needs 6 comma-separated joint angles")
        return vals
    status_transport: str = field(
        default_factory=lambda: "UNICAST" if platform.system() == "Windows" else "MULTICAST"
    )

    @classmethod
    def from_env(cls, overrides: dict | None = None) -> "Settings":
        s = cls()
        for f in fields(cls):
            env_name = "HMI_" + f.name.upper()
            if env_name in os.environ:
                setattr(s, f.name, _cast(os.environ[env_name], f.type))
        for k, v in (overrides or {}).items():
            if v is not None:
                setattr(s, k, v)
        return s

    def controller_env(self) -> dict[str, str]:
        return {
            "PAROL6_STATUS_TRANSPORT": self.status_transport,
            "PAROL6_FAKE_SERIAL": "1" if self.fake_serial else "0",
            "PAROL6_ESTOP_INPUT": "0" if self.ignore_estop else "1",
        }

    def public(self) -> dict:
        return {
            "ignore_estop": self.ignore_estop,
            "rest_pose_deg": self.rest_pose_deg(),
            "state_hz": self.state_hz,
            "jog_hz": self.jog_hz,
            "jog_duration": self.jog_duration,
            "deadman_ms": self.deadman_ms,
            "robot_host": self.robot_host,
            "robot_port": self.robot_port,
            "serial": self.serial,
            "supervise": self.supervise,
            "fake_serial": self.fake_serial,
        }


def _cast(raw: str, typ) -> object:
    t = str(typ)
    if "bool" in t:
        return _as_bool(raw)
    if "int" in t:
        return int(raw)
    if "float" in t:
        return float(raw)
    return raw
