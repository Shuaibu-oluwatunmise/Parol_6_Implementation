"""WebSocket endpoint: hello, state fan-out (latest-wins per client), command dispatch."""

from __future__ import annotations

import asyncio
import json
import logging
import uuid

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .robot_service import CommandError, RobotService

logger = logging.getLogger("parol6_hmi.ws")

router = APIRouter()

MOTION_TYPES = {"jog", "jog.stop"}


class ClientConn:
    def __init__(self, ws: WebSocket, client_id: str) -> None:
        self.ws = ws
        self.client_id = client_id
        self.pending_state: dict | None = None
        self.outbox: asyncio.Queue[str] = asyncio.Queue(maxsize=256)
        self.wake = asyncio.Event()
        self.closed = False

    def push_state(self, state: dict) -> None:
        # latest-wins: a slow client just skips frames
        self.pending_state = state
        self.wake.set()

    def send(self, msg: dict) -> None:
        try:
            self.outbox.put_nowait(json.dumps(msg))
        except asyncio.QueueFull:
            logger.warning("client %s outbox full, dropping message", self.client_id)
        self.wake.set()

    async def sender(self) -> None:
        while not self.closed:
            await self.wake.wait()
            self.wake.clear()
            while not self.outbox.empty():
                await self.ws.send_text(self.outbox.get_nowait())
            if self.pending_state is not None:
                state, self.pending_state = self.pending_state, None
                await self.ws.send_text(json.dumps(state))


@router.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    service: RobotService = ws.app.state.robot
    await ws.accept()
    client_id = uuid.uuid4().hex[:8]
    conn = ClientConn(ws, client_id)

    def on_state(state: dict) -> None:
        # personalise the lease flag per client without rebuilding the frame
        s = dict(state)
        s["lease"] = service.lease.view(client_id)
        conn.push_state(s)

    def on_log(item: dict) -> None:
        conn.send({"type": "log", **item})

    def on_poses(items: list) -> None:
        conn.send({"type": "poses", "items": items})

    service.subscribe(on_state)
    service.log.subscribe(on_log)
    service.subscribe_poses(on_poses)
    conn.send(service.hello(client_id))
    conn.send({"type": "log_replay", "items": service.log.replay()})
    sender = asyncio.create_task(conn.sender())
    service.log.info("hmi", f"client {client_id} connected")
    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                conn.send({"type": "error", "id": None, "code": "bad_request", "message": "bad json"})
                continue
            await _dispatch(service, conn, msg)
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # pragma: no cover
        logger.warning("ws client %s error: %s", client_id, exc)
    finally:
        conn.closed = True
        conn.wake.set()
        sender.cancel()
        service.unsubscribe(on_state)
        service.log.unsubscribe(on_log)
        service.unsubscribe_poses(on_poses)
        if service.lease.holds(client_id):
            await service.jog.halt("client disconnected")
            service.lease.release(client_id)
            service.log.warning("lease", f"client {client_id} disconnected while holding control")
        else:
            service.log.info("hmi", f"client {client_id} disconnected")


async def _dispatch(service: RobotService, conn: ClientConn, msg: dict) -> None:
    ctype = str(msg.get("type", ""))
    mid = msg.get("id")
    try:
        if ctype == "jog":
            await service.jog_update(
                conn.client_id,
                str(msg.get("mode", "joint")),
                str(msg.get("frame", "WRF")),
                [float(v) for v in msg.get("vec", [0] * 6)],
            )
            return  # high-rate, no ack
        if ctype == "jog.stop":
            await service.jog_stop(conn.client_id)
            return
        if ctype == "servo":
            await service.servo_update(
                conn.client_id,
                str(msg.get("mode", "joint")),
                [float(v) for v in msg.get("target", [])],
                float(msg.get("speed", 0.25)),
            )
            return  # high-rate, no ack
        if ctype == "ping":
            conn.send({"type": "pong", "id": mid, "t": msg.get("t")})
            return
        result = await service.command(conn.client_id, ctype, msg)
        if ctype.startswith("lease."):
            conn.send({"type": "lease", **service.lease.view(conn.client_id), "reason": result.get("reason") if isinstance(result, dict) else None})
        conn.send({"type": "ack", "id": mid, "result": result})
    except CommandError as exc:
        conn.send({"type": "error", "id": mid, "code": exc.code, "message": exc.message})
    except (ValueError, TypeError) as exc:
        conn.send({"type": "error", "id": mid, "code": "bad_request", "message": str(exc)})
