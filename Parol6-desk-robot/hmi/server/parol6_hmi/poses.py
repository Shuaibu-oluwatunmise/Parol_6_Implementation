"""Pose library: named joint poses stored in a JSON file next to the bridge's
other data (LOCALAPPDATA/parol6-hmi/poses.json on Windows, ~/.parol6-hmi
elsewhere). Joints are the truth; the Cartesian pose is kept for display."""

from __future__ import annotations

import json
import os
import platform
import re
import time
import uuid
from pathlib import Path
from typing import Any

REST_ID = "rest"


def default_data_dir() -> Path:
    if platform.system() == "Windows":
        base = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(base) / "parol6-hmi"
    return Path.home() / ".parol6-hmi"


class PoseStore:
    def __init__(self, path: Path | None = None, rest_pose: list[float] | None = None) -> None:
        self.path = path or (default_data_dir() / "poses.json")
        self.rest_pose = rest_pose or [90.0, -144.683, 108.171, 2.222, 25.003, 180.0]
        self.poses: list[dict] = []
        self.load()

    # -- persistence ------------------------------------------------------------

    def load(self) -> None:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            self.poses = [p for p in data.get("poses", []) if self._valid(p)]
        except FileNotFoundError:
            self.poses = []
        except Exception:
            # keep a copy of a corrupt file rather than silently losing it
            try:
                self.path.rename(self.path.with_suffix(f".corrupt-{int(time.time())}.json"))
            except Exception:
                pass
            self.poses = []
        if not any(p["id"] == REST_ID for p in self.poses):
            self.poses.insert(
                0,
                {
                    "id": REST_ID,
                    "name": "Rest",
                    "angles": list(self.rest_pose),
                    "xyz": None,
                    "rpy": None,
                    "created": 0,
                    "updated": 0,
                    "builtin": True,
                },
            )

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"version": 1, "poses": self.poses}, indent=2), encoding="utf-8")
        os.replace(tmp, self.path)

    @staticmethod
    def _valid(p: Any) -> bool:
        return (
            isinstance(p, dict)
            and isinstance(p.get("id"), str)
            and isinstance(p.get("name"), str)
            and isinstance(p.get("angles"), list)
            and len(p["angles"]) == 6
        )

    # -- queries ------------------------------------------------------------------

    def list(self) -> list[dict]:
        return [dict(p) for p in self.poses]

    def get(self, pose_id: str) -> dict | None:
        return next((p for p in self.poses if p["id"] == pose_id), None)

    def find_name(self, name: str) -> dict | None:
        key = name.strip().lower()
        return next((p for p in self.poses if p["name"].strip().lower() == key), None)

    # -- mutations ----------------------------------------------------------------

    @staticmethod
    def clean_name(name: str) -> str:
        name = re.sub(r"\s+", " ", str(name)).strip()
        if not name:
            raise ValueError("name required")
        if len(name) > 40:
            raise ValueError("name too long (40 characters max)")
        return name

    def add(self, name: str, angles: list[float], xyz: list[float] | None, rpy: list[float] | None,
            overwrite: bool = False) -> dict:
        name = self.clean_name(name)
        existing = self.find_name(name)
        now = time.time()
        if existing:
            if not overwrite:
                raise FileExistsError(name)
            existing.update({"angles": [float(a) for a in angles], "xyz": xyz, "rpy": rpy, "updated": now})
            self.save()
            return dict(existing)
        pose = {
            "id": uuid.uuid4().hex[:10],
            "name": name,
            "angles": [float(a) for a in angles],
            "xyz": xyz,
            "rpy": rpy,
            "created": now,
            "updated": now,
            "builtin": False,
        }
        self.poses.append(pose)
        self.save()
        return dict(pose)

    def update(self, pose_id: str, angles: list[float], xyz: list[float] | None, rpy: list[float] | None) -> dict:
        p = self.get(pose_id)
        if not p:
            raise KeyError(pose_id)
        p.update({"angles": [float(a) for a in angles], "xyz": xyz, "rpy": rpy, "updated": time.time()})
        self.save()
        return dict(p)

    def rename(self, pose_id: str, name: str) -> dict:
        p = self.get(pose_id)
        if not p:
            raise KeyError(pose_id)
        if p.get("builtin"):
            raise PermissionError("built-in pose cannot be renamed")
        name = self.clean_name(name)
        other = self.find_name(name)
        if other and other["id"] != pose_id:
            raise FileExistsError(name)
        p["name"] = name
        p["updated"] = time.time()
        self.save()
        return dict(p)

    def delete(self, pose_id: str) -> None:
        p = self.get(pose_id)
        if not p:
            raise KeyError(pose_id)
        if p.get("builtin"):
            raise PermissionError("built-in pose cannot be deleted")
        self.poses = [q for q in self.poses if q["id"] != pose_id]
        self.save()
