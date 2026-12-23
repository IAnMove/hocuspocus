"""The narrated-video guide runs as written, and the two operations it leans on do the arithmetic and the looking."""
import json
from pathlib import Path
import re
import subprocess
import wave

import jsonschema
import pytest

from services import montage_narration, montage_review
from services.mcp_profiles import NARRATED_TOOLS, PROFILES
from services.montage_commands import MontageCommands
from services.montage_documents import MontageError, MontageStore
from services.montage_guide import guide_text
from services.world3d_template_commands import execute_command

WORKSPACE = "demo"


def record(folder: Path, name: str, seconds: float) -> None:
    with wave.open(str(folder / name), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(8000)
        audio.writeframes(b"\0\0" * round(8000 * seconds))


def film(folder: Path, name: str, source: str, seconds: float = 2.0) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"{source}", "-t", str(seconds), "-r", "30", "-pix_fmt", "yuv420p",
                    str(folder / name)], check=True, timeout=60)


@pytest.fixture
def folder(tmp_path):
    (tmp_path / WORKSPACE).mkdir()
    return tmp_path / WORKSPACE


def place(root: Path):
    return lambda workspace="": str(root / workspace)


def plan(folder, lines, **options):
    return montage_narration.plan(place(folder.parent), {"workspace": WORKSPACE, "lines": lines, **options})


def examples() -> list[tuple[str, dict]]:
    found = re.findall(r"<!-- call: (\S+) -->\n```json\n(.*?)\n```", guide_text(), re.S)
    return [(name, json.loads(body)) for name, body in found]


def test_every_example_is_a_call_the_tool_accepts():
    from routers.wangp_mcp import _command_tool
    from services import montage_commands, studio_speech_commands, world3d_export, world3d_template_commands
    tools = {item["name"]: _command_tool(item)["inputSchema"] for item in (*montage_commands.command_catalog(), *world3d_export.command_catalog(),
                                                            *world3d_template_commands.command_catalog(), studio_speech_commands.speech_command_catalog())}
    calls = examples()
    assert len(calls) == 11 and {name for name, _ in calls} <= NARRATED_TOOLS
    for name, arguments in calls:
        jsonschema.validate(arguments, tools[name])


def test_the_guide_examples_run_as_written(folder):
    calls = dict(examples())
    record(folder, "vo01.wav", 1.6)
    record(folder, "vo02.wav", 1.2)
    film(folder, "street.mp4", "testsrc=s=320x180")
    film(folder, "room.mp4", "mandelbrot=s=320x180")
    commands = MontageCommands(MontageStore(place(folder.parent)), start_export=lambda body: {}, get_export=lambda job: {})

    planned = commands.execute("montages.narration.plan", calls["montages.narration.plan"])["result"]
    assert [shot["duration"] for shot in planned["shots"]] == [2.4, 2.0]

    def scene_call(name, **known):
        arguments = calls[name]
        return execute_command(name, {**arguments, "input": {**arguments["input"], **known}}, place(folder.parent))["result"]["scene"]
    scene = scene_call("world3d.scene.instantiate")
    assert scene["revision"] == calls["world3d.scene.patch"]["input"]["base_revision"]
    viewed = scene_call("world3d.scene.patch", scene_id=scene["sceneId"])
    slots = {slot["id"]: slot for slot in viewed["document"]["slots"]}
    assert {"tower", "home", "lamp", "tree"} <= set(slots)
    assert not [line for line in viewed["warnings"] if line.startswith("editor_would_refuse")]
    assert viewed["document"]["screenBackdrop"]["color"] == "#1b2a5c" and viewed["document"]["environment"]["floorColor"] == "#2a3354"
    camera = viewed["document"]["camera"]
    assert camera["family"] == "follow" and camera["framing"]["targetSlot"] in slots and camera["eye"] == camera["framing"]["from"]

    saved = commands.execute("montages.save", calls["montages.save"])["result"]
    assert saved["file"] == calls["montages.review"]["input"]["file"]
    looked = commands.execute("montages.review", calls["montages.review"])["result"]
    assert looked["shots"] == 2 and looked["verdict"] in ("ok", "look")


def test_the_narrated_profile_has_every_tool_the_guide_names_and_few_more():
    named = {name for name in re.findall(r"`([a-z0-9]+(?:\.[a-z0-9_]+)+)`", guide_text())
             if not name.endswith((".wav", ".mp4", ".qa", ".reduced")) and not name.startswith(("result.", "receipt.", "job."))}
    assert named <= NARRATED_TOOLS, named - NARRATED_TOOLS
    assert len(NARRATED_TOOLS) <= 25 and PROFILES["narrated"]["tools"] is NARRATED_TOOLS


def test_a_shot_lasts_its_lines_in_whole_frames_and_nothing_drifts(folder):
    for index in range(6):
        record(folder, f"{index}.wav", 1.01 + index / 7)
    lines = [{"id": str(index), "shot": f"s{index // 2}", "file": f"{index}.wav"} for index in range(6)]
    result = plan(folder, lines)
    assert [shot["duration"] * 30 for shot in result["shots"]] == pytest.approx([shot["frames"] for shot in result["shots"]], abs=.01)
    assert result["shots"][2]["start"] == pytest.approx(sum(shot["frames"] for shot in result["shots"][:2]) / 30, abs=1e-3)
    assert result["total"] == pytest.approx(sum(shot["frames"] for shot in result["shots"]) / 30, abs=1e-3)
    ends = [cue["start"] + shot_line["duration"] for cue, shot_line in zip(result["audioCues"], [line for shot in result["shots"] for line in shot["lines"]])]
    assert all(after["start"] > end for end, after in zip(ends, result["audioCues"][1:]))
    assert MontageStore(place(folder.parent)) and result["estimated"] == []


def test_silent_shots_pauses_and_lines_without_a_recording(folder):
    result = plan(folder, [{"id": "a", "shot": "two", "text": "five words are spoken here", "pause": 1}],
                  shots=[{"id": "one", "min_duration": 2}, {"id": "two", "min_duration": 9}])
    assert [(shot["id"], shot["duration"]) for shot in result["shots"]] == [("one", 2.0), ("two", 9.0)]
    assert result["estimated"] == ["a"] and result["audioCues"] == []
    assert result["shots"][1]["lines"][0] == {"id": "a", "start": 1.0, "duration": 2.0, "estimated": True}


@pytest.mark.parametrize("lines, options, said", [
    ([], {}, "at least one line"),
    ([{"id": "a", "shot": "s"}], {}, "recording"),
    ([{"id": "a", "shot": "s", "file": "../secret.wav"}], {}, "not a file"),
    ([{"id": "a", "shot": "s", "text": "x"}, {"id": "a", "shot": "s", "text": "y"}], {}, "own id"),
    ([{"id": "a", "shot": "s", "text": "x"}, {"id": "b", "shot": "t", "text": "y"}, {"id": "c", "shot": "s", "text": "z"}], {}, "speaking order"),
    ([{"id": "a", "shot": "s", "text": "x"}], {"shots": [{"id": "t"}]}, "not in shots"),
    ([{"id": "a", "shot": "s", "text": "x"}], {"shots": [{"id": "s"}, {"id": "t"}]}, "min_duration"),
    ([{"id": "a", "shot": "s", "text": "x"}], {"gap": -1}, "gap"),
])
def test_a_plan_that_cannot_be_made_says_what_is_missing(folder, lines, options, said):
    with pytest.raises(MontageError, match=said):
        plan(folder, lines, **options)


def looked_at(folder, clips, cues=()):
    result = montage_review.review(folder, {"clips": [{"id": name, "name": name, "source": f"{name}.mp4", **extra} for name, extra in clips],
                                            "audioCues": list(cues)})
    return [(item["code"], item["name"]) for item in result["findings"]]


def test_the_review_names_the_shot_and_the_problem(folder):
    film(folder, "moves.mp4", "testsrc=s=320x180")
    film(folder, "held.mp4", "smptebars=s=320x180")
    film(folder, "black.mp4", "color=black:s=320x180")
    film(folder, "other.mp4", "mandelbrot=s=320x180")
    assert looked_at(folder, [("moves", {}), ("other", {})]) == []
    assert looked_at(folder, [("moves", {}), ("black", {}), ("other", {})]) == [("black_shot", "black")]
    assert looked_at(folder, [("moves", {}), ("held", {})]) == [("still_shot", "held")]
    assert looked_at(folder, [("held", {}), ("held", {})]) == [("still_shot", "held"), ("still_shot", "held"), ("same_picture", "held")]
    assert ("same_picture", "held") not in looked_at(folder, [("held", {"transition": "crossfade"}), ("held", {})])
    assert looked_at(folder, [("moves", {}), ("gone", {})]) == [("unreadable", "gone")]


def test_the_review_hears_lines_that_overlap_cross_a_cut_or_pass_the_end(folder):
    film(folder, "moves.mp4", "testsrc=s=320x180")
    film(folder, "other.mp4", "mandelbrot=s=320x180")
    record(folder, "line.wav", 1.0)
    clips = [("moves", {}), ("other", {})]

    def cues(*starts):
        return [{"id": str(at), "name": str(at), "source": "line.wav", "start": at} for at in starts]
    assert looked_at(folder, clips, cues(.5, 2.5)) == []
    assert looked_at(folder, clips, cues(.2, .6)) == [("voice_overlap", "0.6")]
    assert looked_at(folder, clips, cues(1.5)) == [("voice_over_cut", "1.5")]
    assert looked_at(folder, clips, cues(3.5)) == [("voice_past_end", "3.5")]


def test_a_montage_export_gives_its_job_id_where_the_description_says(tmp_path):
    import asyncio
    from services.montage_commands import MontageCommands
    from services.montage_documents import MontageStore
    commands = MontageCommands(MontageStore(lambda workspace="": str(tmp_path)), start_export=lambda body: {"job_id": "job-1", "status": "queued"},
                               get_export=lambda job: {"job_id": job, "status": "completed"}).handlers()
    (tmp_path / "a.mp4").write_bytes(b"0")
    saved = asyncio.run(commands["montages.save"]({"version": 1, "input": {"workspace": "demo", "montage": {
        "version": 1, "name": "Film", "width": 1920, "height": 1080, "fps": 30, "clips": [{"id": "a", "name": "a", "source": "a.mp4"}]}}}))
    reply = asyncio.run(commands["montages.export"]({"version": 1, "input": {"workspace": "demo", "file": saved["result"]["file"]}}))
    assert reply["result"]["job_id"] == reply["result"]["job"]["job_id"] == "job-1"
