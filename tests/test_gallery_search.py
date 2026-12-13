"""Gallery search finds outputs by prompt, model and mode, as typed."""

from __future__ import annotations

import json

import pytest

from services import search_index
from tests.test_output_completion_time import list_test_outputs


@pytest.fixture(autouse=True)
def fresh_index(monkeypatch):
    monkeypatch.setattr(search_index, "_search_index", search_index.SearchIndex())


@pytest.fixture
def library(tmp_path):
    def add(name, prompt, model="", mode="image"):
        (tmp_path / name).write_bytes(b"media")
        stem = name.rsplit(".", 1)[0]
        (tmp_path / f"{stem}.meta.json").write_text(
            json.dumps({"generation_mode": mode, "params": {"prompt": prompt, "model_type": model}}), encoding="utf-8")
    add("dragon.png", "Un dragón rojo sobre el mar", "qwen_image_21")
    add("castle.mp4", "A castle at dawn, drone shot", "ltx2_22B_distilled_1_1", "video")
    add("forest.png", "Bosque en niebla", "flux2_klein")
    return tmp_path


def names(tmp_path, query):
    return sorted(item["name"] for item in list_test_outputs(tmp_path, search=query))


def test_prompts_are_searchable_not_just_file_names(library):
    assert names(library, "castle") == ["castle.mp4"]
    assert names(library, "dawn") == ["castle.mp4"]
    assert names(library, "bosque niebla") == ["forest.png"]


def test_words_match_while_still_being_typed(library):
    assert names(library, "dr") == ["castle.mp4", "dragon.png"]  # dragón, drone
    assert names(library, "drag") == ["dragon.png"]
    assert names(library, "cas daw") == ["castle.mp4"]


def test_accents_do_not_matter_either_way(library):
    assert names(library, "dragon") == ["dragon.png"]
    assert names(library, "DRAGÓN") == ["dragon.png"]
    assert names(library, "niébla") == ["forest.png"]


def test_models_and_modes_are_searchable(library):
    assert names(library, "qwen") == ["dragon.png"]
    assert names(library, "ltx") == ["castle.mp4"]
    assert names(library, "video") == ["castle.mp4"]
    assert names(library, "qwen video") == []


def test_changed_deleted_and_recreated_sidecars_forget_obsolete_words(library):
    meta = library / "forest.meta.json"
    assert names(library, "bosque") == ["forest.png"]
    meta.write_text(json.dumps({"params": {"prompt": "Camino nevado"}}))
    assert names(library, "bosque") == []
    assert names(library, "nevado") == ["forest.png"]
    meta.unlink()
    assert names(library, "nevado") == []
    meta.write_text(json.dumps({"params": {"prompt": "Nuevo sendero"}}))
    assert names(library, "sendero") == ["forest.png"]


def test_same_stem_in_other_workspace_does_not_change_this_index(library, tmp_path):
    other = tmp_path / "other"
    other.mkdir()
    (other / "forest.png").write_bytes(b"other")
    (other / "forest.meta.json").write_text(json.dumps({"params": {"prompt": "abedul"}}))
    assert names(library, "bosque") == ["forest.png"]
    index = search_index.get_search_index()
    assert index.search("bosque", str(library), snapshot=1.0) == {"forest"}
    index.remove_file("forest.png", str(other))
    assert index.search("bosque", str(library), snapshot=1.0) == {"forest"}
    assert names(other, "bosque") == []
    assert names(other, "abedul") == ["forest.png"]
    assert names(library, "abedul") == []


def test_search_uses_song_text_description_and_h3_prompt_windows(library):
    (library / "demo.wav").write_bytes(b"demo")
    (library / "demo.meta.json").write_text(json.dumps({"params": {
        "_music_description": "Guitarra acústica", "lyrics": "Pepe tiene dos patitas",
        "model_type": "ace_music_v1_flash",
    }}))
    (library / "castle.meta.json").write_text(json.dumps({"params": {
        "h3_window_prompts": ["El viento mueve las nubes", {"title": "Saludo", "prompt": "Un niño saluda"}],
    }}))
    assert names(library, "acustica patitas flash") == ["demo.wav"]
    assert names(library, "nubes nino saludo") == ["castle.mp4"]


@pytest.mark.parametrize("data", [
    [], None, {"params": {"multi_clip_info": "bad"}},
    {"params": {"multi_clip_info": {"group_id": ["group"], "total": 3, "index": 1}}},
    {"params": {"multi_clip_info": {"group_id": "g", "total": "3", "index": "0"}}},
    {"params": {"window_prompts": 42}, "completed_at": float("inf")},
])
def test_bad_metadata_keeps_the_file_visible_and_does_not_break_other_searches(library, data):
    (library / "forest.meta.json").write_text(json.dumps(data))
    assert names(library, "forest") == ["forest.png"]
    assert names(library, "dawn") == ["castle.mp4"]
    rows = list_test_outputs(library)
    assert len(rows) == 3
    json.dumps(rows, allow_nan=False)


def test_typing_against_a_warm_page_does_not_rescan_sidecars(library, monkeypatch):
    import os
    import time
    old = time.time() - 10
    os.utime(library, (old, old))
    cache = {}
    assert len(list_test_outputs(library, search="bo", cache=cache)) == 1
    original = os.scandir
    scans = []

    def spy(path):
        if str(path) == str(library):
            scans.append(path)
        return original(path)

    monkeypatch.setattr(os, "scandir", spy)
    assert len(list_test_outputs(library, search="bosque", cache=cache)) == 1
    assert not scans
    (library / "forest.meta.json").write_text(json.dumps({"params": {"prompt": "río"}}))
    cache[str(library)]["created_at"] -= 10
    assert not list_test_outputs(library, search="bosque", cache=cache)
    assert len(list_test_outputs(library, search="rio", cache=cache)) == 1


def test_multiclip_marks_the_largest_window_for_the_gallery(tmp_path):
    for seconds in (1, 2):
        name = f"2026-12-10-12h00m0{seconds}s_seed42_winter.mp4"
        (tmp_path / name).write_bytes(b"clip" * seconds)
    rows = list_test_outputs(tmp_path, multiclip_only=True, search="winter")
    assert len(rows) == 1
    assert rows[0]["sliding_window_final"] is True
    assert rows[0]["name"].endswith("02s_seed42_winter.mp4")
