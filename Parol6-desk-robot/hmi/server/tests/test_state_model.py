import math

import numpy as np

from parol6_hmi.state_model import _pairs, build_state, matrix16_to_xyz_rpy


def test_pairs_decodes_12_slot_masks():
    mask = [1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1]
    assert _pairs(mask) == [[True, False], [True, True], [False, False], [True, True], [True, True], [True, True]]


def test_pairs_pads_short_arrays():
    assert _pairs([0, 0]) == [[False, False]] + [[True, True]] * 5


def test_matrix_identity_pose():
    m = [1, 0, 0, 100, 0, 1, 0, 200, 0, 0, 1, 300, 0, 0, 0, 1]
    xyz, rpy = matrix16_to_xyz_rpy(m)
    assert xyz == [100, 200, 300]
    assert all(abs(v) < 1e-9 for v in rpy)


def test_matrix_yaw_90():
    c, s = math.cos(math.pi / 2), math.sin(math.pi / 2)
    m = [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    _, rpy = matrix16_to_xyz_rpy(m)
    assert abs(abs(rpy[2]) - 90) < 1e-6


def test_build_state_from_status_buffer():
    from parol6.protocol.wire import StatusBuffer

    buf = StatusBuffer()
    buf.angles = np.array([90, -90, 180, 0, 0, 180], dtype=float)
    buf.io = np.array([1, 0, 1, 0, 1], dtype=np.int32)
    buf.joint_en[1] = 0  # J1 negative blocked
    buf.enabled = True
    buf.homed = False
    buf.loop_health = {"p99_period_s": 0.0104, "overruns": 2}
    st = build_state(buf, {"conn": {"stale": False}, "lease": {"holder_id": None, "you": False}, "status_age_ms": 12})
    assert st["type"] == "state"
    assert st["angles"] == [90, -90, 180, 0, 0, 180]
    assert st["io"] == {
        "in": [True, False],
        "out": [True, False],
        "estop_pressed": False,
        "estop_input": False,
        "estop_ignored": False,
    }
    assert st["enable"]["joint"][0] == [True, False]
    assert st["homed"] is False
    assert st["homing"]["joints"] == [False] * 6
    assert st["loop"]["p99_period_ms"] == 10.4
    assert st["loop"]["overruns"] == 2
    assert st["loop"]["status_age_ms"] == 12
    assert st["pose"]["xyz"] == [0, 0, 0]


def test_build_state_without_status():
    st = build_state(None, {"conn": {"stale": True}, "lease": {}})
    assert st["angles"] is None
    assert st["conn"]["stale"] is True
