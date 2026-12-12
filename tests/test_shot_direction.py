from PIL import Image, ImageDraw
import pytest

from services.shot_direction import direct
from services.series_commands import _run_operation, command_catalog

SHOT = {
    "duration": 4,
    "cast": [{"id": "luz", "x": 32, "facing": "right"}, {"id": "bruma", "x": 68}],
    "lines": [{"who": "luz", "start": 0.5, "end": 2}],
}


def test_read_only_agent_cameras_and_reactions(tmp_path):
    operation = next(c for c in command_catalog() if c["name"] == "series.shot.direct")
    assert operation["mutation"] is False
    result = _run_operation(
        operation["name"], {**SHOT, "workspace": "film", "mood": "wonder"}, None, None, None, lambda _: tmp_path
    )
    assert result["camera"]["move"] == "rise" and len(result["alternatives"]) == 3
    assert result["camera"]["keys"][0]["at"] == 0 and result["camera"]["keys"][-1]["at"] == 4
    a, b = result["gestures"]
    assert a["kind"] == "emphasis" and b["kind"] == "lift" and b["lookAt"] == "luz" and b["at"] > a["at"]
    assert direct({**SHOT, "mood": "surprise"}, tmp_path)["camera"]["move"] == "pull"
    assert not list(tmp_path.iterdir())


def test_offscreen_narration_does_not_target_an_absent_cast_member(tmp_path):
    result = direct({**SHOT, "lines": [{"who": "narrator", "start": 0.5, "end": 2}]}, tmp_path)
    assert result["gestures"] and all(g["lookAt"] is None for g in result["gestures"])
    assert result["focus"] in result["positions"]


def test_occlusion_uses_real_alpha_and_restaging_is_optional(tmp_path):
    art = Image.new("RGBA", (90, 120))
    ImageDraw.Draw(art).ellipse((10, 4, 80, 107), fill="red")
    art.save(tmp_path / "pose.png")
    shot = {**SHOT, "cast": [{"id": k, "file": "pose.png", "x": 50} for k in ("luz", "bruma")]}
    original = direct(shot, tmp_path)
    assert original["silhouettes"]["luz"] == "alpha"
    assert original["camera"]["minFaceVisible"]["luz"] < 0.1
    assert "face_occluded" in {i["code"] for i in original["camera"]["warnings"]}
    result = direct({**shot, "restage": True}, tmp_path)
    assert result["restaged"] and result["camera"]["minFaceVisible"]["luz"] > 0.95
    assert shot["cast"][0]["x"] == 50


def test_cropping_gaze_and_foot_contact_are_distinct(tmp_path):
    actor = {
        "id": "a",
        "x": 0,
        "to": 12,
        "facing": "left",
        "contacts": [{"foot": "L", "time": t, "x": 10 + t * 4, "y": 88, "planted": True} for t in (0, 1)],
    }
    result = direct({**SHOT, "cast": [actor], "restage": True}, tmp_path)
    assert {"gaze_out", "foot_slide", "foot_slide_risk", "face_cropped"} <= {
        r["code"] for r in result["camera"]["warnings"]
    }
    assert "restaged" not in result
    assert (
        direct({**SHOT, "cast": [{"id": "a", "x": 40, "to": 60, "gait": "glide"}]}, tmp_path)["camera"]["warnings"]
        == []
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"cast": []},
        {"cast": [{"id": "a", "file": "../pose.png"}]},
        {"cast": [{"id": "a"}, {"id": "a"}]},
        {"cast": [{"id": "a", "face": [90, 0, 10, 8]}]},
        {"duration": float("nan")},
        {"mood": "unknown"},
        {"lines": [{"who": "a", "start": 2, "end": 1}]},
    ],
)
def test_bad_direction_inputs_are_refused(tmp_path, changes):
    with pytest.raises(ValueError):
        direct({**SHOT, **changes}, tmp_path)


def test_transparent_layers_accumulate_and_bad_contacts_are_rejected(tmp_path):
    Image.new("RGBA", (60, 60), (10, 40, 60, 128)).save(tmp_path / "glass.png")
    actors = [{"id": name, "file": "glass.png", "x": 50} for name in ("back", "middle", "front")]
    choice = direct({"duration": 2, "cast": actors}, tmp_path)
    visible = choice["camera"]["minFaceVisible"]
    assert 0.23 < visible["back"] < 0.27 and 0.48 < visible["middle"] < 0.52
    actors[0]["contacts"] = [{"foot": "left", "time": 0, "x": 50, "y": 92, "planted": "yes"}]
    with pytest.raises(ValueError, match="planted"):
        direct({"duration": 1, "cast": actors}, tmp_path)
