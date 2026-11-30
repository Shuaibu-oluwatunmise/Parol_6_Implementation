"""End-to-end tests against the bridge with a fake-serial controller."""

from __future__ import annotations

import asyncio
import json
import time

import pytest
import websockets


async def _recv_until(ws, pred, timeout=10.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        raw = await asyncio.wait_for(ws.recv(), timeout=max(0.1, deadline - time.monotonic()))
        msg = json.loads(raw)
        if pred(msg):
            return msg
    raise AssertionError("message not received")


async def _latest_state(ws, settle=0.15):
    """Drain buffered frames and return the newest state (the socket buffers
    every frame while a test is busy sending)."""
    latest = None
    deadline = time.monotonic() + settle
    while True:
        remaining = deadline - time.monotonic()
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=max(0.01, remaining))
        except asyncio.TimeoutError:
            break
        msg = json.loads(raw)
        if msg["type"] == "state" and msg.get("angles"):
            latest = msg
            deadline = max(deadline, time.monotonic() + 0.05)
        if remaining <= 0:
            break
    assert latest is not None, "no state frame"
    return latest


async def _hold_jog(ws, mode, frame, vec, seconds):
    """Send jog frames at 20 Hz while draining incoming frames."""
    t0 = time.monotonic()
    seq = 0
    while time.monotonic() - t0 < seconds:
        seq += 1
        await ws.send(json.dumps({"type": "jog", "mode": mode, "frame": frame, "vec": vec, "seq": seq}))
        end = time.monotonic() + 0.05
        while time.monotonic() < end:
            try:
                await asyncio.wait_for(ws.recv(), timeout=0.01)
            except asyncio.TimeoutError:
                pass
    await ws.send(json.dumps({"type": "jog", "mode": mode, "frame": frame, "vec": [0] * 6, "seq": seq + 1}))
    await ws.send(json.dumps({"type": "jog.stop"}))


async def _cmd(ws, mid, ctype, **payload):
    await ws.send(json.dumps({"type": ctype, "id": mid, **payload}))
    return await _recv_until(ws, lambda m: m.get("type") in ("ack", "error") and m.get("id") == mid)


async def test_hello_and_state_rate(bridge, ws_url):
    async with websockets.connect(ws_url) as ws:
        hello = await _recv_until(ws, lambda m: m["type"] == "hello")
        assert hello["proto"] == 1
        assert hello["proto_version"] == 2
        assert len(hello["config"]["limits_deg"]) == 6
        assert any(t["key"] == "PNEUMATIC" for t in hello["config"]["tools"])
        first = await _recv_until(ws, lambda m: m["type"] == "state" and m.get("angles"))
        assert first["conn"]["controller"] == "up"
        assert first["simulator"] is True
        t0 = time.monotonic()
        n = 0
        while time.monotonic() - t0 < 1.0:
            m = json.loads(await ws.recv())
            if m["type"] == "state":
                n += 1
        assert 20 <= n <= 40, f"state rate {n}/s"


async def test_lease_required_for_motion(bridge, ws_url):
    async with websockets.connect(ws_url) as a, websockets.connect(ws_url) as b:
        await _recv_until(a, lambda m: m["type"] == "hello")
        await _recv_until(b, lambda m: m["type"] == "hello")
        r = await _cmd(a, 1, "lease.acquire")
        assert r["type"] == "ack" and r["result"]["granted"]
        r = await _cmd(b, 2, "lease.acquire")
        assert r["type"] == "ack" and not r["result"]["granted"]
        r = await _cmd(b, 3, "enable")
        assert r["type"] == "error" and r["code"] == "not_lease_holder"
        # safety commands work without the lease
        r = await _cmd(b, 4, "stop")
        assert r["type"] == "ack"
        r = await _cmd(b, 5, "lease.acquire", force=True)
        assert r["result"]["granted"] and r["result"]["reason"] == "taken"
        st = await _recv_until(a, lambda m: m["type"] == "state" and m["lease"]["you"] is False)
        assert st["lease"]["holder_id"] is not None


async def test_enable_home_and_joint_jog_moves_sim(bridge, ws_url):
    _, svc = bridge
    async with websockets.connect(ws_url) as ws:
        await _recv_until(ws, lambda m: m["type"] == "hello")
        assert (await _cmd(ws, 1, "lease.acquire", force=True))["result"]["granted"]
        r = await _cmd(ws, 2, "enable")
        assert r["type"] == "ack", r
        r = await _cmd(ws, 3, "home")
        assert r["type"] == "ack", r
        await _recv_until(ws, lambda m: m["type"] == "state" and m.get("homed") is True, timeout=60)
        start = await _latest_state(ws)
        j1 = start["angles"][0]
        sign = 1 if j1 < 100 else -1  # stay inside J1's +-123 deg range
        sent0 = svc.jog.sent
        await _hold_jog(ws, "joint", "WRF", [0.3 * sign, 0, 0, 0, 0, 0], 0.6)
        await asyncio.sleep(0.5)
        end = await _latest_state(ws)
        assert sign * (end["angles"][0] - j1) > 0.5, (j1, end["angles"][0])
        assert svc.jog.sent - sent0 >= 8
        # arm settles after release
        await asyncio.sleep(0.5)
        s2 = await _latest_state(ws)
        assert abs(s2["angles"][0] - end["angles"][0]) < 1.0


async def test_jog_deadman_without_frames(bridge, ws_url):
    _, svc = bridge
    async with websockets.connect(ws_url) as ws:
        await _recv_until(ws, lambda m: m["type"] == "hello")
        assert (await _cmd(ws, 1, "lease.acquire", force=True))["result"]["granted"]
        await _cmd(ws, 2, "enable")
        await ws.send(json.dumps({"type": "jog", "mode": "joint", "frame": "WRF", "vec": [0, 0, 0, 0.3, 0, 0], "seq": 1}))
        await asyncio.sleep(0.1)
        assert svc.jog.active is True
        await asyncio.sleep(0.4)  # no more frames: dead-man at 200 ms
        assert svc.jog.active is False


async def test_cartesian_jog_requires_homed_and_runs(bridge, ws_url):
    async with websockets.connect(ws_url) as ws:
        await _recv_until(ws, lambda m: m["type"] == "hello")
        assert (await _cmd(ws, 1, "lease.acquire", force=True))["result"]["granted"]
        await _cmd(ws, 2, "enable")
        st = await _recv_until(ws, lambda m: m["type"] == "state" and m.get("angles"))
        if not st["homed"]:
            await _cmd(ws, 3, "home")
            await _recv_until(ws, lambda m: m["type"] == "state" and m.get("homed") is True, timeout=60)
        start = await _latest_state(ws)
        z0 = start["pose"]["xyz"][2]
        await _hold_jog(ws, "cart", "WRF", [0, 0, 0.3, 0, 0, 0], 0.8)
        await asyncio.sleep(0.8)
        end = await _latest_state(ws)
        assert end["pose"]["xyz"][2] > z0 + 2.0, (z0, end["pose"]["xyz"][2])
        # a Cartesian Z jog keeps X and Y
        assert abs(end["pose"]["xyz"][0] - start["pose"]["xyz"][0]) < 2.0
        assert abs(end["pose"]["xyz"][1] - start["pose"]["xyz"][1]) < 2.0


async def test_io_write_reflects_in_state(bridge, ws_url):
    async with websockets.connect(ws_url) as ws:
        await _recv_until(ws, lambda m: m["type"] == "hello")
        assert (await _cmd(ws, 1, "lease.acquire", force=True))["result"]["granted"]
        r = await _cmd(ws, 2, "io.write", index=0, value=True)
        assert r["type"] == "ack", r
        await _recv_until(ws, lambda m: m["type"] == "state" and m.get("io") and m["io"]["out"][0] is True, timeout=5)
        await _cmd(ws, 3, "io.write", index=0, value=False)
        await _recv_until(ws, lambda m: m["type"] == "state" and m.get("io") and m["io"]["out"][0] is False, timeout=5)


async def test_rest_health_and_models(bridge, settings):
    import httpx

    async with httpx.AsyncClient(base_url=f"http://{settings.host}:{settings.port}") as c:
        h = (await c.get("/api/health")).json()
        assert h["ok"] and h["conn"]["alive"]
        v = await c.get("/models/viewer.json")
        assert v.status_code == 200 and v.json()["root"] == "base_link"
        p = (await c.get("/api/ports")).json()
        assert "ports" in p
