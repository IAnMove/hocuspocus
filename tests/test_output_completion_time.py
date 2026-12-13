import ast
import copy
import json
import os
import re
import threading
import time
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import quote


ROOT = Path(__file__).parents[1]
LISTING = ROOT / "app" / "services" / "output_listing.py"


def load_list_outputs(namespace: dict):
    tree = ast.parse(LISTING.read_text(encoding="utf-8"), filename=str(LISTING))
    node = copy.deepcopy(next(
        item for item in tree.body
        if isinstance(item, ast.FunctionDef) and item.name == "list_outputs"
    ))
    node.decorator_list = []
    module = ast.Module(body=[node], type_ignores=[])
    ast.fix_missing_locations(module)
    exec(compile(module, str(LISTING), "exec"), namespace)


def list_test_outputs(tmp_path, favorites=(), cache=None, **kwargs):
    namespace = {
        "os": os,
        "re": re,
        "json": json,
        "time": time,
        "threading": threading,
        "quote": quote,
        "Response": object,
        "wgp": SimpleNamespace(server_config={"save_path": str(tmp_path)}),
        "_workspace_dir": lambda workspace=None: str(tmp_path),
        "_load_favorites": lambda _root: set(favorites),
        "_output_scan_cache": {} if cache is None else cache,
        "_output_scan_cache_lock": threading.Lock(),
        "_OUTPUT_SCAN_CACHE_MAX_AGE_SECONDS": 5.0,
        "_OUTPUT_SCAN_QUIET_NS": 1_000_000_000,
    }
    load_list_outputs(namespace)

    class Response:
        headers = {}

    return namespace["list_outputs"](Response(), **kwargs)["outputs"]


def test_scan_snapshot_waits_for_a_quiet_directory(tmp_path):
    (tmp_path / "a.png").write_bytes(b"a")
    cache: dict = {}
    list_test_outputs(tmp_path, cache=cache)
    assert cache == {}, "a directory touched a moment ago may still gain files in the same clock tick"
    old = time.time() - 60
    os.utime(tmp_path, (old, old))
    list_test_outputs(tmp_path, cache=cache)
    assert len(cache) == 1


def test_output_list_exposes_exact_sidecar_completion_time(tmp_path):
    media = tmp_path / "result.mp4"
    media.write_bytes(b"video")
    os.utime(media, (100.0, 100.0))
    (tmp_path / "result.meta.json").write_text(
        json.dumps({"created_at": 234.5, "params": {}}),
        encoding="utf-8",
    )

    [output] = list_test_outputs(tmp_path)

    assert output["created_at"] == 100.0
    assert output["completed_at"] == 234.5
    assert output["completion_time_source"] == "metadata"


def test_output_list_marks_file_timestamp_as_approximate_fallback(tmp_path):
    media = tmp_path / "legacy.png"
    media.write_bytes(b"image")
    os.utime(media, (345.0, 345.0))

    [output] = list_test_outputs(tmp_path)

    assert output["completed_at"] == 345.0
    assert output["completion_time_source"] == "file"


def test_output_list_hides_director_audio_scratch_files(tmp_path):
    real_song = tmp_path / "song.wav"
    real_song.write_bytes(b"full song")
    (tmp_path / "_director_h3_audio_deadbeef_s0_0_abcd1234.wav").write_bytes(
        b"temporary shot slice"
    )
    (tmp_path / "_rerun_audio_deadbeef_c0_abcd1234.wav").write_bytes(
        b"temporary rerun slice"
    )

    names = {item["name"] for item in list_test_outputs(tmp_path)}

    assert names == {"song.wav"}


def test_output_list_waits_for_atomic_image_publication(tmp_path):
    pending = tmp_path / "synthetic.tmp_1234abcd.png"
    pending.write_bytes(b"partial image")
    assert list_test_outputs(tmp_path) == []
    pending.rename(tmp_path / "synthetic.png")
    assert [item["name"] for item in list_test_outputs(tmp_path)] == ["synthetic.png"]


def test_output_list_edits_only_keeps_tagged_and_legacy_avatar_files(tmp_path):
    recent = tmp_path / "studio.mp4"
    recent.write_bytes(b"video")
    (tmp_path / "studio.meta.json").write_text(json.dumps({"params": {}}), encoding="utf-8")
    retake = tmp_path / "retake.mp4"
    retake.write_bytes(b"edit")
    (tmp_path / "retake.meta.json").write_text(
        json.dumps({"generation_mode": "video", "params": {"edit_sub_mode": "retake"}}),
        encoding="utf-8",
    )
    legacy = tmp_path / "legacy-edit.mp4"
    legacy.write_bytes(b"avatar")
    (tmp_path / "legacy-edit.meta.json").write_text(
        json.dumps({"generation_mode": "avatar", "params": {}}),
        encoding="utf-8",
    )

    names = {item["name"] for item in list_test_outputs(tmp_path, edits_only=True)}
    assert names == {"retake.mp4", "legacy-edit.mp4"}


def test_search_intersects_filters_and_keeps_all_filtered_hits(tmp_path):
    names = ["winter_multiclip.mp4", "spring_multiclip.mp4", "winter2_multiclip.mp4"]
    for i, name in enumerate(names):
        video = tmp_path / name
        video.write_bytes(b"clip")
        os.utime(video, (10 + i, 10 + i))
        video.with_suffix(".meta.json").write_text(json.dumps({"params": {
            "pipeline_type": "music_video", "director_pipeline_id": "demo", "edit_sub_mode": "retake",
        }}))
    (tmp_path / "winter.mp4").write_bytes(b"other")
    for options in ({"favorites_only": True}, {"edits_only": True}, {"result_kind": "music_video"},
                    {"multiclip_only": True}):
        rows = list_test_outputs(tmp_path, favorites=names, limit=1, search="winter", order="oldest", **options)
        assert [row["name"] for row in rows] == [names[0], names[2]]


def test_warm_page_only_stats_visible_media_and_refreshes_thumbnail(tmp_path, monkeypatch):
    cache = {}
    for i in range(120):
        (tmp_path / f"{i}.mp4").write_bytes(b"clip")
    old = time.time() - 20
    os.utime(tmp_path, (old, old))
    page = list_test_outputs(tmp_path, cache=cache, limit=4, offset=8)
    changed = tmp_path / page[0]["name"]
    changed.write_bytes(b"new content")
    calls = set()
    original = os.stat

    def track(path, *args, **kwargs):
        if str(path).endswith(".mp4"):
            calls.add(Path(path).name)
        return original(path, *args, **kwargs)

    monkeypatch.setattr(os, "stat", track)
    updated = list_test_outputs(tmp_path, cache=cache, limit=4, offset=8)
    assert calls == {row["name"] for row in page}
    assert updated[0]["size"] == len(b"new content")
    assert updated[0]["thumbnail_url"] != page[0]["thumbnail_url"]
