"""Convert the parol6 StatusBuffer into the JSON state frame the HMI consumes."""

from __future__ import annotations

import math
import time
from typing import Any

import numpy as np

try:  # same conversion the API's pose() query uses
    from pinokin import so3_rpy as _so3_rpy
except Exception:  # pragma: no cover - fallback keeps the bridge usable without pinokin
    _so3_rpy = None

AXES = ("X", "Y", "Z", "RX", "RY", "RZ")

_rpy_buf = np.zeros(3, dtype=np.float64)


def matrix16_to_xyz_rpy(m: Any) -> tuple[list[float], list[float]]:
    """Row-major 4x4 (translation in mm) -> ([x,y,z] mm, [rx,ry,rz] deg)."""
    m = [float(v) for v in m]
    xyz = [m[3], m[7], m[11]]
    R = np.array(
        [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]], dtype=np.float64
    )
    if _so3_rpy is not None:
        _so3_rpy(R, _rpy_buf)
        rpy = np.degrees(_rpy_buf).tolist()
    else:
        rpy = _rpy_fallback(R)
    return xyz, rpy


def _rpy_fallback(R: np.ndarray) -> list[float]:
    # Roll-pitch-yaw about fixed X, Y, Z (R = Rz * Ry * Rx).
    sy = -R[2, 0]
    sy = max(-1.0, min(1.0, sy))
    pitch = math.asin(sy)
    if abs(math.cos(pitch)) > 1e-9:
        roll = math.atan2(R[2, 1], R[2, 2])
        yaw = math.atan2(R[1, 0], R[0, 0])
    else:
        roll = math.atan2(-R[1, 2], R[1, 1])
        yaw = 0.0
    return [math.degrees(roll), math.degrees(pitch), math.degrees(yaw)]


def _pairs(mask12: Any) -> list[list[bool]]:
    """12-slot enable array (2j=+, 2j+1=-) -> [[pos,neg] x 6]."""
    vals = [bool(int(v)) for v in mask12]
    if len(vals) < 12:
        vals = vals + [True] * (12 - len(vals))
    return [[vals[2 * j], vals[2 * j + 1]] for j in range(6)]


def _error(err: Any) -> dict | None:
    if err is None:
        return None
    return {
        "command_index": int(getattr(err, "command_index", -1)),
        "code": str(getattr(err, "code", "")),
        "title": str(getattr(err, "title", "")),
        "cause": str(getattr(err, "cause", "")),
        "effect": str(getattr(err, "effect", "")),
        "remedy": str(getattr(err, "remedy", "")),
    }


def _tool(ts: Any) -> dict:
    state = getattr(ts, "state", None)
    return {
        "key": str(getattr(ts, "key", "") or ""),
        "variant": str(getattr(ts, "variant_key", "") or ""),
        "state": getattr(state, "name", str(state)) if state is not None else "",
        "engaged": bool(getattr(ts, "engaged", False)),
        "part_detected": bool(getattr(ts, "part_detected", False)),
        "fault_code": int(getattr(ts, "fault_code", 0) or 0),
        "positions": [float(p) for p in (getattr(ts, "positions", ()) or ())],
        "channels": [float(c) for c in (getattr(ts, "channels", ()) or ())],
    }


def build_state(buf: Any, meta: dict) -> dict:
    """buf: parol6 StatusBuffer (or None when no status has arrived yet)."""
    now_ms = int(time.monotonic() * 1000)
    if buf is None:
        return {
            "type": "state",
            "t": now_ms,
            "seq": -1,
            "conn": meta.get("conn", {}),
            "lease": meta.get("lease", {}),
            "angles": None,
        }
    xyz, rpy = matrix16_to_xyz_rpy(buf.pose)
    io = [int(v) for v in buf.io]
    io = io + [1] * (5 - len(io))
    homing = buf.homing or {}
    joints = homing.get("joints") or []
    joints_homed = [bool(j[0] == 1) for j in joints] if joints else ([True] * 6 if buf.homed else [False] * 6)
    lh = buf.loop_health or {}
    action_state = buf.action_state
    return {
        "type": "state",
        "t": now_ms,
        "seq": int(buf.seq),
        "session_id": int(buf.session_id),
        "conn": meta.get("conn", {}),
        "lease": meta.get("lease", {}),
        "angles": [round(float(a), 3) for a in buf.angles],
        "speeds": [round(float(s), 3) for s in buf.speeds],
        "pose": {
            "xyz": [round(v, 3) for v in xyz],
            "rpy": [round(v, 3) for v in rpy],
            "m16": [float(v) for v in buf.pose],
        },
        "tcp_speed": round(float(buf.tcp_speed), 2),
        "io": {
            "in": [bool(io[0]), bool(io[1])],
            "out": [bool(io[2]), bool(io[3])],
            "estop_pressed": io[4] == 0 and not meta.get("estop_ignored", False),
            "estop_input": io[4] == 0,
            "estop_ignored": bool(meta.get("estop_ignored", False)),
        },
        "enabled": bool(buf.enabled),
        "homed": bool(buf.homed),
        "homing": {
            "active": bool(homing.get("active", False)),
            "step": int(homing.get("sequence_step", 0) or 0),
            "joints": joints_homed,
        },
        "action": {
            "current": str(buf.action_current),
            "state": getattr(action_state, "name", str(action_state)),
            "params": str(buf.action_params),
        },
        "queue": {
            "executing": int(buf.executing_index),
            "completed": int(buf.completed_index),
            "accepted": int(buf.accepted_index),
            "segments": int(buf.queued_segments),
            "duration": round(float(buf.queued_duration), 3),
        },
        "enable": {
            "joint": _pairs(buf.joint_en),
            "wrf": _pairs(buf.cart_en_wrf),
            "trf": _pairs(buf.cart_en_trf),
        },
        "error": _error(buf.error),
        "collision": {
            "active": bool(buf.collision_active),
            "pairs": [list(p) for p in (buf.collision_pairs or [])],
        },
        "tool": _tool(buf.tool_status),
        "loop": {
            "p99_period_ms": round(float(lh.get("p99_period_s", 0.0)) * 1000.0, 3)
            if lh
            else None,
            "overruns": int(lh.get("overruns", 0)) if lh else None,
            "status_age_ms": meta.get("status_age_ms"),
        },
        "drive_faults": [list(f) for f in ((buf.drive_health or {}).get("faults") or [])],
        "simulator": bool(buf.simulator_active),
        "motion_profile": buf.motion_profile,
        "exec_speed": meta.get("exec_speed"),
        "move": meta.get("move"),
    }


def robot_constants() -> dict:
    """Static facts the UI needs once (limits, standby pose, tools)."""
    out: dict = {"limits_deg": None, "standby_deg": None, "tools": []}
    try:
        from parol6 import PAROL6_ROBOT, config

        out["limits_deg"] = [[float(a), float(b)] for a, b in PAROL6_ROBOT._joint_limits_degree]
        out["standby_deg"] = [float(a) for a in config.STANDBY_ANGLES_DEG]
    except Exception:
        out["limits_deg"] = [
            [-123.046875, 123.046875],
            [-145.0088, -3.375],
            [107.866, 287.8675],
            [-105.46975, 105.46975],
            [-90.0, 90.0],
            [0.0, 360.0],
        ]
        out["standby_deg"] = [90.0, -90.0, 180.0, 0.0, 0.0, 180.0]
    try:
        from parol6.tools import get_registry

        tools = []
        for key, cfg in get_registry().items():
            tools.append(
                {
                    "key": key,
                    "label": getattr(cfg, "name", key),
                    "description": getattr(cfg, "description", ""),
                    "kind": type(cfg).__name__,
                    "variants": [
                        {"key": v.key, "label": getattr(v, "display_name", v.key)}
                        for v in (getattr(cfg, "variants", ()) or ())
                    ],
                }
            )
        out["tools"] = tools
    except Exception:
        out["tools"] = []
    return out
