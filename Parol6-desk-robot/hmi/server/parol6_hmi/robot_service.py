"""RobotService owns the single AsyncRobotClient, the status stream, the jog
session and the controller supervisor. Everything the HMI does goes through it."""

from __future__ import annotations

import asyncio
import logging
import math
import time
from typing import Any, Callable

from .jog import JogSession
from .lease import Lease
from .log_ring import LogRing
from .poses import PoseStore
from .serial_ports import guess_robot_port, list_ports
from .settings import Settings
from .state_model import build_state, robot_constants
from .supervisor import Supervisor

logger = logging.getLogger("parol6_hmi.robot")

STALE_S = 0.5


class CommandError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class RobotService:
    def __init__(self, settings: Settings, log: LogRing | None = None) -> None:
        self.settings = settings
        self.log = log or LogRing()
        self.lease = Lease(idle_timeout_s=settings.lease_idle_s)
        self.client: Any = None
        self.motion: Any = None  # long-timeout, no-retry client for planned moves
        self.latest: Any = None
        self.latest_rx = 0.0
        self.hardware_connected = False
        self.controller_alive = False
        self.exec_speed: dict | None = None
        self.constants: dict = {}
        self.parol6_version = "?"
        self.proto_version: int | None = None
        self._state_listeners: list[Callable[[dict], None]] = []
        self._pose_listeners: list[Callable[[list[dict]], None]] = []
        self._tasks: list[asyncio.Task] = []
        self._status_task: asyncio.Task | None = None
        self._ping_fail = 0
        self.poses = PoseStore(rest_pose=settings.rest_pose_deg())
        self.supervisor = Supervisor(settings, self._ping_ok, self.log)
        self.jog = JogSession(
            lambda: self.client if self.controller_alive else None,
            hz=settings.jog_hz,
            duration=settings.jog_duration,
            deadman_ms=settings.deadman_ms,
            mask_getter=self._masks,
            on_event=lambda level, text: self.log.add(level, "jog", text),
        )

    # -- lifecycle ------------------------------------------------------------

    async def start(self) -> None:
        from parol6 import __version__ as pv
        from parol6.client.async_client import AsyncRobotClient

        try:
            from parol6.protocol.wire import PROTO_VERSION

            self.proto_version = int(PROTO_VERSION)
        except Exception:  # pragma: no cover
            self.proto_version = None
        self.parol6_version = pv
        self.client = AsyncRobotClient(
            host=self.settings.robot_host, port=self.settings.robot_port, timeout=1.0
        )
        # Planned moves are acknowledged only after planning, which can take
        # seconds; a short timeout with a retry would queue the move twice.
        self.motion = AsyncRobotClient(
            host=self.settings.robot_host, port=self.settings.robot_port, timeout=20.0, retries=0
        )
        if self.settings.serial is None and not self.settings.fake_serial:
            guess = guess_robot_port()
            if guess:
                self.settings.serial = guess
                self.log.info("hmi", f"auto-detected robot port {guess}")
        self.constants = await asyncio.to_thread(robot_constants)
        self.supervisor.start()
        self.jog.start()
        self._status_task = asyncio.create_task(self._status_loop(), name="status-stream")
        self._tasks.append(self._status_task)
        self._tasks.append(asyncio.create_task(self._ping_loop(), name="ping-loop"))
        self._tasks.append(asyncio.create_task(self._publish_loop(), name="state-publish"))
        self.log.info("hmi", f"bridge started (parol6 {pv}, proto {self.proto_version})")

    async def stop(self) -> None:
        await self.jog.halt("bridge shutting down")
        await self.jog.stop_task()
        for t in self._tasks:
            t.cancel()
        for t in self._tasks:
            try:
                await t
            except (asyncio.CancelledError, Exception):
                pass
        self._tasks.clear()
        await self.supervisor.stop()
        for cl in (self.client, self.motion):
            if cl is not None:
                try:
                    await cl.close()
                except Exception:  # pragma: no cover
                    pass

    # -- state fan-out --------------------------------------------------------

    def subscribe(self, cb: Callable[[dict], None]) -> None:
        self._state_listeners.append(cb)

    def unsubscribe(self, cb: Callable[[dict], None]) -> None:
        if cb in self._state_listeners:
            self._state_listeners.remove(cb)

    def subscribe_poses(self, cb: Callable[[list[dict]], None]) -> None:
        self._pose_listeners.append(cb)

    def unsubscribe_poses(self, cb: Callable[[list[dict]], None]) -> None:
        if cb in self._pose_listeners:
            self._pose_listeners.remove(cb)

    def _poses_changed(self) -> None:
        items = self.poses.list()
        for cb in list(self._pose_listeners):
            try:
                cb(items)
            except Exception:  # pragma: no cover
                logger.exception("pose listener failed")

    def _current_pose_snapshot(self) -> tuple[list[float], list[float] | None, list[float] | None]:
        buf = self.latest
        if buf is None:
            raise CommandError("no_status", "no robot status yet")
        if not buf.homed:
            raise CommandError("not_homed", "home the robot before saving a pose")
        from .state_model import matrix16_to_xyz_rpy

        angles = [round(float(a), 3) for a in buf.angles]
        try:
            xyz, rpy = matrix16_to_xyz_rpy(buf.pose)
            xyz = [round(v, 2) for v in xyz]
            rpy = [round(v, 2) for v in rpy]
        except Exception:
            xyz, rpy = None, None
        return angles, xyz, rpy

    def conn_view(self) -> dict:
        age = (time.monotonic() - self.latest_rx) if self.latest_rx else None
        v = self.supervisor.view()
        v.update(
            {
                "alive": self.controller_alive,
                "hardware": self.hardware_connected,
                "simulator": bool(self.latest.simulator_active) if self.latest is not None else None,
                "stale": age is None or age > STALE_S,
                "status_age_ms": round(age * 1000.0, 1) if age is not None else None,
            }
        )
        return v

    def snapshot(self, client_id: str | None = None) -> dict:
        conn = self.conn_view()
        meta = {
            "conn": conn,
            "lease": self.lease.view(client_id),
            "status_age_ms": conn["status_age_ms"],
            "exec_speed": self.exec_speed,
            "estop_ignored": self.settings.ignore_estop,
            "move": self._move_view(),
        }
        buf = self.latest if not conn["stale"] or self.latest is not None else None
        return build_state(buf, meta)

    def hello(self, client_id: str) -> dict:
        from . import __version__

        return {
            "type": "hello",
            "proto": 1,
            "server_version": __version__,
            "parol6_version": self.parol6_version,
            "proto_version": self.proto_version,
            "client_id": client_id,
            "config": {**self.settings.public(), **self.constants},
            "models_base": "/models/",
            "lease": self.lease.view(client_id),
            "poses": self.poses.list(),
        }

    def _masks(self) -> dict | None:
        if self.latest is None:
            return None
        from .state_model import _pairs

        return {
            "joint": _pairs(self.latest.joint_en),
            "wrf": _pairs(self.latest.cart_en_wrf),
            "trf": _pairs(self.latest.cart_en_trf),
        }

    # -- background loops -----------------------------------------------------

    async def _ping_ok(self) -> bool:
        if self.client is None:
            return False
        try:
            res = await self.client.ping()
        except Exception:
            res = None
        alive = res is not None
        self._ping_fail = 0 if alive else self._ping_fail + 1
        if alive != self.controller_alive:
            self.controller_alive = alive
            if not alive:
                self.hardware_connected = False
        if res is not None:
            self.hardware_connected = bool(getattr(res, "hardware_connected", False))
        return alive

    async def _recreate_client(self) -> None:
        """Rebuild the UDP client. A Windows socket that saw an ICMP reset
        (ping before the controller was up) can stay wedged; a fresh one works."""
        from parol6.client.async_client import AsyncRobotClient

        old = self.client
        old_motion = self.motion
        self.log.warning("hmi", "robot client not answering; recreating UDP client")
        self.client = AsyncRobotClient(
            host=self.settings.robot_host, port=self.settings.robot_port, timeout=1.0
        )
        self.motion = AsyncRobotClient(
            host=self.settings.robot_host, port=self.settings.robot_port, timeout=20.0, retries=0
        )
        self._ping_fail = 0
        if old_motion is not None:
            try:
                await old_motion.close()
            except Exception:
                pass
        if self._status_task is not None:
            self._status_task.cancel()
            try:
                await self._status_task
            except (asyncio.CancelledError, Exception):
                pass
            if self._status_task in self._tasks:
                self._tasks.remove(self._status_task)
        self._status_task = asyncio.create_task(self._status_loop(), name="status-stream")
        self._tasks.append(self._status_task)
        if old is not None:
            try:
                await old.close()
            except Exception:
                pass

    async def _ping_loop(self) -> None:
        while True:
            try:
                await self._ping_ok()
                status_fresh = self.latest_rx and (time.monotonic() - self.latest_rx) < 1.0
                if self._ping_fail >= 3 and status_fresh:
                    # frames arrive but commands get no reply: wedged command socket
                    await self._recreate_client()
                    await self._ping_ok()
                if self.controller_alive:
                    try:
                        es = await self.client.execution_speed(timeout=1.0)
                        self.exec_speed = {
                            "target": float(getattr(es, "target_scale", 1.0)),
                            "applied": float(getattr(es, "applied_scale", 1.0)),
                            "paused": bool(getattr(es, "paused", False)),
                        }
                    except Exception:
                        pass
            except asyncio.CancelledError:
                raise
            except Exception:  # pragma: no cover
                logger.debug("ping loop error", exc_info=True)
            await asyncio.sleep(2.0)

    async def _status_loop(self) -> None:
        while True:
            try:
                async for buf in self.client.stream_status():
                    self.latest = buf
                    self.latest_rx = time.monotonic()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.log.warning("status", f"status stream error: {exc}")
                await asyncio.sleep(1.0)

    async def _publish_loop(self) -> None:
        period = 1.0 / max(self.settings.state_hz, 1.0)
        while True:
            t0 = time.monotonic()
            try:
                if self.lease.expired():
                    holder = self.lease.holder
                    self.lease.release(holder)  # type: ignore[arg-type]
                    self.log.info("lease", "control lease expired")
                    await self.jog.halt("lease expired")
                state = self.snapshot()
                for cb in list(self._state_listeners):
                    try:
                        cb(state)
                    except Exception:  # pragma: no cover
                        logger.exception("state listener failed")
            except asyncio.CancelledError:
                raise
            except Exception:  # pragma: no cover
                logger.exception("publish loop error")
            await asyncio.sleep(max(0.0, period - (time.monotonic() - t0)))

    # -- commands -------------------------------------------------------------

    def _require_client(self) -> Any:
        if self.client is None or not self.controller_alive:
            raise CommandError("no_controller", "controller is not running")
        return self.client

    def _require_lease(self, client_id: str) -> None:
        if not self.lease.holds(client_id):
            raise CommandError("not_lease_holder", "another client holds control")
        self.lease.touch(client_id)

    def _require_motion_ok(self) -> None:
        buf = self.latest
        if buf is None:
            raise CommandError("no_status", "no robot status yet")
        if not buf.enabled:
            raise CommandError("disabled", "robot is disabled, press Enable")
        io = [int(v) for v in buf.io]
        if not self.settings.ignore_estop and len(io) >= 5 and io[4] == 0:
            raise CommandError("estop", "hardware E-stop is pressed")

    async def _call(self, name: str, coro) -> Any:
        try:
            result = await coro
        except CommandError:
            raise
        except Exception as exc:
            self.log.error("robot", f"{name} failed: {exc}")
            raise CommandError("robot_error", f"{name} failed: {exc}") from exc
        if isinstance(result, int) and result < 0:
            err = None
            try:
                err = await self.client.error()
            except Exception:
                pass
            msg = getattr(err, "title", None) or f"{name} rejected"
            remedy = getattr(err, "remedy", "") or ""
            self.log.error("robot", f"{name}: {msg}. {remedy}".strip())
            raise CommandError("robot_error", f"{msg}. {remedy}".strip())
        return result

    # -- pose move feedback loop ------------------------------------------------
    # The controller numbers every queued command and reports which one is
    # executing / completed; wait_command() tells us exactly when ours finished
    # or why it did not. The result rides along in every state frame as "move".

    move_status: dict | None = None
    _move_seq = 0

    def _set_move(self, pose: dict, phase: str, detail: str, index: int = -1) -> None:
        self._move_seq += 1
        self.move_status = {
            "seq": self._move_seq,
            "pose_id": pose["id"],
            "name": pose["name"],
            "index": index,
            "phase": phase,  # planning | executing | done | failed | cancelled
            "detail": detail,
            "t": time.time(),
        }

    def _move_view(self) -> dict | None:
        m = self.move_status
        if m is None:
            return None
        if m["phase"] in ("done", "failed", "cancelled") and time.time() - m["t"] > 8.0:
            return None  # terminal results linger for a few seconds, then clear
        return m

    async def _run_pose_move(self, pose: dict, client: Any, coro) -> None:
        name = pose["name"]
        try:
            index = await self._call(f"go to '{name}'", coro)
        except CommandError as exc:
            self._set_move(pose, "failed", exc.message)
            return
        if not isinstance(index, int) or index < 0:
            self._set_move(pose, "failed", "controller did not accept the move")
            return
        self._set_move(pose, "executing", "", index)
        try:
            ok = await client.wait_command(index, timeout=300.0)
        except Exception as exc:  # MotionError (cancelled/failed) or ConnectionError
            text = str(exc)
            cancelled = "CANCEL" in text.upper() or "cancel" in text.lower()
            phase = "cancelled" if cancelled else "failed"
            self._set_move(pose, phase, text.splitlines()[0][:140], index)
            # warning, not error: the UI already toasts the move result from the state frame
            self.log.warning("robot", f"move to '{name}' {phase}: {text.splitlines()[0][:140]}")
            return
        if ok:
            self._set_move(pose, "done", "", index)
            self.log.info("robot", f"reached '{name}'")
        else:
            self._set_move(pose, "failed", "no completion report within 5 minutes", index)
            self.log.warning("robot", f"move to '{name}': no completion report")

    async def _background_call(self, name: str, coro) -> None:
        """Run a robot call without blocking the WebSocket reply; errors go to the log."""
        try:
            await self._call(name, coro)
        except CommandError:
            pass  # already logged by _call
        except Exception as exc:  # pragma: no cover
            self.log.error("robot", f"{name} failed: {exc}")

    async def jog_update(self, client_id: str, mode: str, frame: str, vec: list[float]) -> None:
        self._require_client()
        self._require_lease(client_id)
        if any(abs(float(v)) > 1e-6 for v in vec):
            self._require_motion_ok()
            if mode == "cart" and self.latest is not None and not self.latest.homed:
                raise CommandError("not_homed", "home the robot before Cartesian jog")
        self.jog.update(client_id, mode, frame, vec)

    async def jog_stop(self, client_id: str) -> None:
        await self.jog.halt("release")

    _servo_last = 0.0
    _servo_min_period = 1.0 / 30.0

    async def servo_update(
        self, client_id: str, mode: str, target: list[float], speed: float
    ) -> None:
        """Streamed position target from a drag handle. Fire-and-forget; the
        controller brakes to rest ~0.25 s after the last target."""
        c = self._require_client()
        self._require_lease(client_id)
        self._require_motion_ok()
        if self.latest is not None and not self.latest.homed:
            raise CommandError("not_homed", "home the robot before dragging")
        if len(target) != 6 or any(not math.isfinite(float(v)) for v in target):
            raise CommandError("bad_request", "target must be 6 finite numbers")
        now = time.monotonic()
        if now - self._servo_last < self._servo_min_period:
            return  # rate limit: drop frames, the next one carries the newest target
        self._servo_last = now
        s = max(0.05, min(1.0, float(speed)))
        if self.jog.active:
            await self.jog.halt("drag handle")
        if mode == "joint":
            await c.servo_j([float(v) for v in target], speed=s, accel=s)
        elif mode == "cart":
            await c.servo_l([float(v) for v in target], speed=s, accel=s)
        else:
            raise CommandError("bad_request", "servo mode must be joint or cart")

    async def command(self, client_id: str, ctype: str, msg: dict) -> Any:
        """Dispatch a one-shot command. Returns an ack payload."""
        c = self.client
        if ctype in ("hw.ports",):
            return {"ports": await asyncio.to_thread(list_ports)}
        if ctype == "lease.acquire":
            ok, why = self.lease.acquire(client_id, force=bool(msg.get("force")))
            if ok and why == "taken":
                self.log.warning("lease", f"control taken over by {client_id}")
                await self.jog.halt("control taken over")
            return {"granted": ok, "reason": why, "lease": self.lease.view(client_id)}
        if ctype == "lease.release":
            await self.jog.halt("release")
            self.lease.release(client_id)
            return {"lease": self.lease.view(client_id)}

        c = self._require_client()
        # Safety commands never need the lease.
        if ctype == "stop":
            await self.jog.halt("stop button")
            self.log.info("robot", "stop")
            return await self._call("stop", c.stop())
        if ctype == "estop":
            await self.jog.halt("software e-stop")
            self.log.warning("robot", "software E-stop")
            return await self._call("estop", c.estop())

        self._require_lease(client_id)
        if ctype == "enable":
            self.log.info("robot", "enable")
            return await self._call("enable", c.reset())
        if ctype == "disable":
            await self.jog.halt("disable")
            self.log.info("robot", "disable")
            return await self._call("disable", c.estop())
        if ctype == "clear_error":
            self.log.info("robot", "clear error")
            return await self._call("clear_error", c.reset())
        if ctype == "home":
            self._require_motion_ok()
            self.log.info("robot", "home")
            # The firmware keeps its own enable latch across controller restarts;
            # an enable (reset) first guarantees the homing sequence actually runs.
            await self._call("enable", c.reset())
            return await self._call(
                "home", (self.motion or c).home(wait=False, calibrate=bool(msg.get("calibrate", False)))
            )
        if ctype in ("rest", "pose.go"):
            self._require_motion_ok()
            if self.latest is not None and not self.latest.homed:
                raise CommandError("not_homed", "home the robot before moving to a pose")
            pose_id = "rest" if ctype == "rest" else str(msg.get("pose_id", ""))
            pose = self.poses.get(pose_id)
            if not pose:
                raise CommandError("bad_request", "unknown pose")
            speed = float(msg.get("speed", self.settings.rest_speed))
            speed = max(0.05, min(1.0, speed))
            await self.jog.halt("pose move")
            self.log.info("robot", f"go to pose '{pose['name']}' at {int(speed * 100)}%")
            # Planning can take several seconds on a long move; hand it to the
            # controller in the background and answer at once. Failures are logged
            # by _call and show up in the state's error field.
            mc = self.motion or c
            coro = mc.move_j([float(a) for a in pose["angles"]], speed=speed, accel=min(0.5, speed + 0.1), wait=False)
            self._set_move(pose, "planning", "")
            asyncio.create_task(self._run_pose_move(pose, mc, coro))
            return {"started": True, "pose": pose["name"]}
        if ctype == "pose.list":
            return {"poses": self.poses.list()}
        if ctype == "pose.save":
            angles, xyz, rpy = self._current_pose_snapshot()
            try:
                pose = self.poses.add(str(msg.get("name", "")), angles, xyz, rpy, overwrite=bool(msg.get("overwrite")))
            except FileExistsError as exc:
                raise CommandError("exists", f"a pose named '{exc}' already exists") from exc
            except ValueError as exc:
                raise CommandError("bad_request", str(exc)) from exc
            self.log.info("poses", f"saved pose '{pose['name']}'")
            self._poses_changed()
            return {"pose": pose}
        if ctype == "pose.update":
            angles, xyz, rpy = self._current_pose_snapshot()
            try:
                pose = self.poses.update(str(msg.get("pose_id", "")), angles, xyz, rpy)
            except KeyError as exc:
                raise CommandError("bad_request", "unknown pose") from exc
            self.log.info("poses", f"updated pose '{pose['name']}' to the current position")
            self._poses_changed()
            return {"pose": pose}
        if ctype == "pose.rename":
            try:
                pose = self.poses.rename(str(msg.get("pose_id", "")), str(msg.get("name", "")))
            except KeyError as exc:
                raise CommandError("bad_request", "unknown pose") from exc
            except PermissionError as exc:
                raise CommandError("bad_request", str(exc)) from exc
            except FileExistsError as exc:
                raise CommandError("exists", f"a pose named '{exc}' already exists") from exc
            except ValueError as exc:
                raise CommandError("bad_request", str(exc)) from exc
            self._poses_changed()
            return {"pose": pose}
        if ctype == "pose.delete":
            try:
                name = (self.poses.get(str(msg.get("pose_id", ""))) or {}).get("name", "?")
                self.poses.delete(str(msg.get("pose_id", "")))
            except KeyError as exc:
                raise CommandError("bad_request", "unknown pose") from exc
            except PermissionError as exc:
                raise CommandError("bad_request", str(exc)) from exc
            self.log.info("poses", f"deleted pose '{name}'")
            self._poses_changed()
            return {"deleted": True}
        if ctype == "pause":
            return await self._call("pause", c.pause())
        if ctype == "resume":
            return await self._call("resume", c.resume())
        if ctype == "set_speed":
            scale = float(msg.get("scale", 1.0))
            scale = max(0.1, min(1.0, scale))
            return await self._call("set_speed", c.set_execution_speed(scale))
        if ctype == "io.write":
            index = int(msg.get("index", 0))
            value = 1 if msg.get("value") else 0
            if index not in (0, 1):
                raise CommandError("bad_request", "io index must be 0 or 1")
            self.log.info("io", f"output {index + 1} -> {'HIGH' if value else 'LOW'}")
            return await self._call("io.write", c.write_io(index, value))
        if ctype == "tool.select":
            key = str(msg.get("key", "NONE"))
            variant = str(msg.get("variant", "") or "")
            self.log.info("tool", f"select {key} {variant}".strip())
            return await self._call("tool.select", c.select_tool(key, variant))
        if ctype == "tool.action":
            action = str(msg.get("action", ""))
            params = msg.get("params") or []
            if not isinstance(params, list):
                raise CommandError("bad_request", "params must be a list")
            key = str(msg.get("key") or (self.latest.tool_status.key if self.latest else ""))
            if not key or key == "NONE":
                raise CommandError("bad_request", "no tool selected")
            self.log.info("tool", f"{key} {action} {params}")
            return await self._call(
                "tool.action", c.tool_action(key, action, params, wait=False)
            )
        if ctype == "hw.connect":
            port = str(msg.get("port", "")).strip()
            if not port:
                raise CommandError("bad_request", "port required")
            self.log.info("hmi", f"connect hardware on {port}")
            self.settings.serial = port
            try:
                if await c.is_simulator():
                    await self._call("simulator", c.simulator(False))
            except CommandError:
                raise
            except Exception:
                pass
            return await self._call("hw.connect", c.connect_hardware(port))
        if ctype == "controller.restart":
            await self.jog.halt("controller restart")
            self.supervisor.request_restart(msg.get("port"))
            return {"restarting": True}
        raise CommandError("bad_request", f"unknown command {ctype}")
