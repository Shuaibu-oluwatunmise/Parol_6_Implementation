import json

import pytest

from parol6_hmi.poses import REST_ID, PoseStore


def test_rest_is_builtin_and_persists(tmp_path):
    s = PoseStore(tmp_path / "poses.json", rest_pose=[1, 2, 3, 4, 5, 6])
    rest = s.get(REST_ID)
    assert rest and rest["builtin"] and rest["angles"] == [1, 2, 3, 4, 5, 6]
    with pytest.raises(PermissionError):
        s.delete(REST_ID)
    with pytest.raises(PermissionError):
        s.rename(REST_ID, "x")


def test_add_update_rename_delete_roundtrip(tmp_path):
    path = tmp_path / "poses.json"
    s = PoseStore(path, rest_pose=[0] * 6)
    p = s.add("Pick ", [90, -90, 180, 0, 0, 180], [0, 263, 242], [90, 0, 90])
    assert p["name"] == "Pick"
    with pytest.raises(FileExistsError):
        s.add("pick", [0] * 6, None, None)
    s.add("pick", [1] * 6, None, None, overwrite=True)
    assert s.find_name("PICK")["angles"] == [1.0] * 6
    s.update(p["id"], [2] * 6, None, None)
    s.rename(p["id"], "Place")
    assert s.get(p["id"])["name"] == "Place"
    # reload from disk
    s2 = PoseStore(path, rest_pose=[0] * 6)
    assert [q["name"] for q in s2.list()] == ["Rest", "Place"]
    assert s2.get(p["id"])["angles"] == [2.0] * 6
    s2.delete(p["id"])
    assert [q["name"] for q in PoseStore(path, rest_pose=[0] * 6).list()] == ["Rest"]


def test_name_validation(tmp_path):
    s = PoseStore(tmp_path / "poses.json")
    with pytest.raises(ValueError):
        s.add("   ", [0] * 6, None, None)
    with pytest.raises(ValueError):
        s.add("x" * 41, [0] * 6, None, None)


def test_corrupt_file_is_set_aside(tmp_path):
    path = tmp_path / "poses.json"
    path.write_text("{not json", encoding="utf-8")
    s = PoseStore(path)
    assert s.get(REST_ID) is not None
    assert any(p.name.startswith("poses.corrupt-") for p in tmp_path.iterdir())
    s.add("a", [0] * 6, None, None)
    assert json.loads(path.read_text())["poses"][1]["name"] == "a"
