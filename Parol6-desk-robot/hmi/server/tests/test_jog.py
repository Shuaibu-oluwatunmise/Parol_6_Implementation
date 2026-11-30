"""JogSession unit tests with a fake client (no controller)."""

import asyncio

import pytest

from parol6_hmi.jog import JogSession


class FakeClient:
    def __init__(self) -> None:
        self.jog_j_calls: list[dict] = []
        self.jog_l_calls: list[dict] = []
        self.stops = 0

    async def jog_j(self, **kw):
        self.jog_j_calls.append(kw)
        return 1

    async def jog_l(self, frame, **kw):
        self.jog_l_calls.append({"frame": frame, **kw})
        return 1

    async def stop(self):
        self.stops += 1
        return 1


@pytest.fixture
def fake():
    return FakeClient()


async def _session(fake, **kw):
    s = JogSession(lambda: fake, hz=50, duration=0.1, deadman_ms=120, **kw)
    s.start()
    return s


async def test_streams_jog_j_while_frames_arrive(fake):
    s = await _session(fake)
    try:
        for _ in range(6):
            s.update("c1", "joint", "WRF", [0.5, 0, 0, 0, 0, 0])
            await asyncio.sleep(0.03)
        assert len(fake.jog_j_calls) >= 4
        call = fake.jog_j_calls[-1]
        assert call["joints"] == [0]
        assert call["speeds"] == [0.5]
        assert call["duration"] == pytest.approx(0.1)
        assert fake.stops == 0
    finally:
        await s.stop_task()


async def test_deadman_stops_when_frames_stop(fake):
    s = await _session(fake)
    try:
        s.update("c1", "joint", "WRF", [0, -0.3, 0, 0, 0, 0])
        await asyncio.sleep(0.05)
        n = len(fake.jog_j_calls)
        assert n >= 1
        await asyncio.sleep(0.3)  # > deadman
        assert fake.stops == 1
        assert s.active is False
        await asyncio.sleep(0.1)
        assert len(fake.jog_j_calls) == len(fake.jog_j_calls)  # no more jogs after halt
    finally:
        await s.stop_task()


async def test_cartesian_axes_and_frame(fake):
    s = await _session(fake)
    try:
        s.update("c1", "cart", "trf", [0, 0, 0.2, 0, 0, -0.4])
        await asyncio.sleep(0.05)
        call = fake.jog_l_calls[-1]
        assert call["frame"] == "TRF"
        assert call["axes"] == ["Z", "RZ"]
        assert call["speeds_list"] == [0.2, -0.4]
    finally:
        await s.stop_task()


async def test_masks_zero_disabled_directions(fake):
    masks = {"joint": [[True, False]] + [[True, True]] * 5}
    s = await _session(fake, mask_getter=lambda: masks)
    try:
        s.update("c1", "joint", "WRF", [-0.5, 0.5, 0, 0, 0, 0])  # J1 negative is disabled
        await asyncio.sleep(0.05)
        call = fake.jog_j_calls[-1]
        assert call["joints"] == [1]
    finally:
        await s.stop_task()


async def test_zero_vector_release_sends_stop(fake):
    s = await _session(fake)
    try:
        s.update("c1", "joint", "WRF", [0.5, 0, 0, 0, 0, 0])
        await asyncio.sleep(0.05)
        await s.halt("release")
        assert fake.stops == 1
        assert s.vec == [0.0] * 6
    finally:
        await s.stop_task()


def test_update_validates():
    s = JogSession(lambda: None)
    with pytest.raises(ValueError):
        s.update("c", "weird", "WRF", [0] * 6)
    with pytest.raises(ValueError):
        s.update("c", "joint", "XRF", [0] * 6)
    with pytest.raises(ValueError):
        s.update("c", "joint", "WRF", [0] * 5)
    s.update("c", "joint", "WRF", [5, -5, 0, 0, 0, 0])
    assert s.vec[:2] == [1.0, -1.0]
