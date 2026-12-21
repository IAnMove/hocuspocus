"""Characters as references: the index every picker, MCP tool and Wizard action reads."""
from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from services.character_kit_library import patch_character_kit, read_character_kit_library
from services.character_references import (
    USAGE_FILENAME,
    canonical_source,
    character_pictures,
    character_traits,
    list_character_references,
    read_character_usage,
    record_character_use,
    sort_character_references,
    stage_character_picture,
)


def picture(asset_id, source, kind="image"):
    return {"id": asset_id, "name": asset_id, "source": source, "kind": kind, "alphaStatus": "transparent", "reviewState": "approved"}


def kit(kit_id, name, *, created="", base=None, poses=None, photos=None, voice=None, notes=""):
    value = {"version": 1, "id": kit_id, "name": name, "style": "cutout", "poses": poses or {}, "mouth": {}, "eyes": {},
             "anchors": {}, "provenance": []}
    if created:
        value["createdAt"] = created
    if base:
        value["base"] = base
    if photos:
        value["portraitPhotos"] = photos
    if voice:
        value["voice"] = voice
    if notes:
        value["lookNotes"] = notes
    return value


def save(directory, value):
    revision = read_character_kit_library(str(directory))["revision"]
    patch_character_kit(str(directory), value["id"], value, base_revision=revision)


def test_canonical_sources_name_their_workspace():
    assert canonical_source("pose.png", "w1") == "/api/v1/file/pose.png?workspace=w1"
    assert canonical_source("/api/v1/file/pose.png", "w1") == "/api/v1/file/pose.png?workspace=w1"
    assert canonical_source("/api/v1/file/pose.png?workspace=other", "w1") == "/api/v1/file/pose.png?workspace=other"
    assert canonical_source("/api/v1/uploads/" + "a" * 32 + ".png", "w1") == "/api/v1/uploads/" + "a" * 32 + ".png"
    for refused in ("https://example.com/x.png", "blob:abc", "/api/v1/file/../x.png?workspace=w1", "/etc/passwd", "", None,
                    "/api/v1/file/x.png?workspace=../w"):
        assert canonical_source(refused, "w1") == ""


def test_pictures_come_base_first_then_poses_then_photos_without_overlays_or_duplicates():
    upload = "/api/v1/uploads/" + "b" * 32 + ".jpg"
    value = kit("ana", "Ana", base=picture("ana-base", "ana-base.png"), photos=[upload], poses={
        "wave": picture("ana-wave", "ana-wave.png"),
        "again": picture("ana-base-copy", "ana-base.png"),
        "mouth": picture("ana-overlay", "ana-mouth.png", kind="overlay"),
    })
    pictures = character_pictures(value, "w1")
    assert [(item["role"], item["url"]) for item in pictures] == [
        ("base", "/api/v1/file/ana-base.png?workspace=w1"),
        ("pose", "/api/v1/file/ana-wave.png?workspace=w1"),
        ("photo", upload),
    ]


def test_traits_say_what_a_kit_is_ready_for():
    bare = kit("ana", "Ana")
    assert character_traits(bare) == {"mouthShapes": 0, "blink": False, "model3d": False}
    rigged = {**bare, "mouth": {"closed": picture("c", "c.png", kind="overlay"), "open": picture("o", "o.png", kind="overlay"),
                                "wide": {"id": "w", "source": ""}},
              "eyes": {"blink": picture("b", "b.png", kind="overlay")},
              "speech3d": {"model": {"url": "/api/v1/file/ana.glb?workspace=w1"}, "digest": "x"}}
    assert character_traits(rigged) == {"mouthShapes": 2, "blink": True, "model3d": True}


def test_the_index_spans_workspaces_filters_and_lists_the_holders(tmp_path):
    first, second, empty = tmp_path / "first", tmp_path / "second", tmp_path / "empty"
    for folder in (first, second, empty):
        folder.mkdir()
    save(first, kit("ana", "Ana", created="2026-01-01T00:00:00Z", base=picture("a", "a.png"), notes="red scarf"))
    save(second, kit("bo", "Bo", created="2026-03-01T00:00:00Z", base=picture("b", "b.png"),
                     voice={"provider": "local", "model": "voxcpm2_base", "voiceId": "reference", "name": "Bo",
                            "referenceAudio": "/api/v1/file/bo.wav?workspace=second", "transcript": "Hola.", "language": "spanish"}))
    roots = [("first", str(first)), ("second", str(second)), ("empty", str(empty))]

    every = list_character_references(roots)
    assert [entry["name"] for entry in every["characters"]] == ["Bo", "Ana"]
    assert every["workspaces"] == [{"name": "first", "characters": 1}, {"name": "second", "characters": 1}]
    bo = every["characters"][0]
    assert bo["cover"] == "/api/v1/file/b.png?workspace=second"
    assert bo["voices"] == [{"language": "default", "model": "voxcpm2_base", "name": "Bo", "speaks": "spanish",
                             "audioUrl": "/api/v1/file/bo.wav?workspace=second", "transcript": "Hola."}]

    only = list_character_references(roots, only="first")
    assert [entry["id"] for entry in only["characters"]] == ["ana"]
    assert len(only["workspaces"]) == 2
    assert [entry["id"] for entry in list_character_references(roots, query="SCARF")["characters"]] == ["ana"]
    assert list_character_references(roots, sort="created", order="asc")["characters"][0]["id"] == "ana"


def test_an_old_kit_without_created_at_takes_its_picture_file_time(tmp_path):
    (tmp_path / "old.png").write_bytes(b"png")
    os.utime(tmp_path / "old.png", (1_700_000_000, 1_700_000_000))
    save(tmp_path, kit("old", "Old", base=picture("old", "old.png")))
    entry = list_character_references([("w", str(tmp_path))])["characters"][0]
    assert entry["createdAt"] == "2023-11-14T22:13:20Z"
    assert entry["createdAtExact"] is False


def test_usage_is_counted_in_a_sidecar_and_never_bumps_the_library(tmp_path):
    save(tmp_path, kit("ana", "Ana", created="2026-01-01T00:00:00Z"))
    save(tmp_path, kit("bo", "Bo", created="2026-02-01T00:00:00Z"))
    save(tmp_path, kit("cy", "Cy", created="2026-03-01T00:00:00Z"))
    revision = read_character_kit_library(str(tmp_path))["revision"]
    record_character_use(str(tmp_path), "ana")
    record_character_use(str(tmp_path), "ana")
    record_character_use(str(tmp_path), "bo")
    assert read_character_kit_library(str(tmp_path))["revision"] == revision
    assert read_character_usage(str(tmp_path))["ana"]["count"] == 2
    with pytest.raises(KeyError):
        record_character_use(str(tmp_path), "nobody")

    roots = [("w", str(tmp_path))]
    assert [e["id"] for e in list_character_references(roots, sort="uses")["characters"]] == ["ana", "bo", "cy"]
    # Least used first still keeps the never-used kit last.
    assert [e["id"] for e in list_character_references(roots, sort="uses", order="asc")["characters"]] == ["bo", "ana", "cy"]
    recent = list_character_references(roots, sort="used")["characters"]
    assert recent[-1]["id"] == "cy" and recent[0]["useCount"] >= 1


def test_a_broken_sidecar_or_library_hides_nothing_else(tmp_path):
    good, bad = tmp_path / "good", tmp_path / "bad"
    good.mkdir()
    bad.mkdir()
    save(good, kit("ana", "Ana"))
    (good / USAGE_FILENAME).write_text("{not json", encoding="utf-8")
    (bad / ".character-kit-library-v1.json").write_text("{not json", encoding="utf-8")
    result = list_character_references([("bad", str(bad)), ("good", str(good))])
    assert [entry["id"] for entry in result["characters"]] == ["ana"]
    assert result["characters"][0]["useCount"] == 0


def test_sort_and_order_are_validated():
    with pytest.raises(ValueError):
        sort_character_references([], "random")
    with pytest.raises(ValueError):
        sort_character_references([], "created", "sideways")


def test_the_route_lists_one_or_every_workspace_and_counts_a_use(tmp_path):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from routers.character_references import create_character_references_router

    (tmp_path / "w1").mkdir()
    (tmp_path / "w2").mkdir()
    save(tmp_path / "w1", kit("ana", "Ana", created="2026-01-01T00:00:00Z", base=picture("a", "a.png")))
    save(tmp_path / "w2", kit("bo", "Bo", created="2026-02-01T00:00:00Z", base=picture("b", "b.png")))
    app = FastAPI()
    app.include_router(create_character_references_router(
        workspace_dir=lambda name: str(tmp_path / str(name)),
        list_workspaces=lambda: [{"name": "w1"}, {"name": "w2"}, {"name": "../escape"}],
        uploads_dir=lambda: str(tmp_path / "uploads"),
    ))
    client = TestClient(app)

    every = client.get("/api/v1/character-kits/references").json()
    assert [entry["id"] for entry in every["characters"]] == ["bo", "ana"]
    assert client.get("/api/v1/character-kits/references", params={"workspace": "w1"}).json()["characters"][0]["id"] == "ana"
    assert client.get("/api/v1/character-kits/references", params={"workspace": "../escape"}).status_code == 404
    assert client.get("/api/v1/character-kits/references", params={"sort": "random"}).status_code == 400

    used = client.post("/api/v1/character-kits/references/used", json={"workspace": "w1", "kitId": "ana"})
    assert used.status_code == 200 and used.json()["count"] == 1
    assert client.post("/api/v1/character-kits/references/used", json={"workspace": "w1", "kitId": "bo"}).status_code == 404
    assert client.post("/api/v1/character-kits/references/used", json={"workspace": "nope", "kitId": "ana"}).status_code == 404
    assert json.loads((tmp_path / "w1" / USAGE_FILENAME).read_text(encoding="utf-8"))["kits"]["ana"]["count"] == 1

    (tmp_path / "w2" / "b.png").write_bytes(b"bo")
    staged = client.post("/api/v1/character-kits/references/stage", json={"url": "/api/v1/file/b.png?workspace=w2"})
    assert staged.status_code == 200 and staged.json()["url"].startswith("/api/v1/uploads/")
    assert client.post("/api/v1/character-kits/references/stage", json={"url": "/api/v1/file/nope.png?workspace=w2"}).status_code == 404
    assert client.post("/api/v1/character-kits/references/stage", json={"url": "/etc/passwd"}).status_code == 400


def test_a_picture_of_another_workspace_becomes_one_content_named_upload(tmp_path):
    workspace, uploads = tmp_path / "w1", tmp_path / "uploads"
    workspace.mkdir()
    (workspace / "kit-ana-base.png").write_bytes(b"picture bytes")
    (workspace / "notes.txt").write_text("x", encoding="utf-8")
    folders = lambda name: str(tmp_path / name)  # noqa: E731
    first = stage_character_picture("/api/v1/file/kit-ana-base.png?workspace=w1", folders, ["w1"], str(uploads))
    assert first["url"].startswith("/api/v1/uploads/") and first["url"].endswith(".png")
    assert len(first["filename"]) == 32 + len(".png")
    assert (uploads / first["filename"]).read_bytes() == b"picture bytes"
    again = stage_character_picture("/api/v1/file/kit-ana-base.png?workspace=w1", folders, ["w1"], str(uploads))
    assert again == first and len(list(uploads.iterdir())) == 1
    for refused in ("/api/v1/file/notes.txt?workspace=w1", "/api/v1/file/kit-ana-base.png?workspace=w2",
                    "/api/v1/file/../w1/kit-ana-base.png?workspace=w1", "https://example.com/a.png", ""):
        with pytest.raises((ValueError, FileNotFoundError)):
            stage_character_picture(refused, folders, ["w1"], str(uploads))
    with pytest.raises(FileNotFoundError):
        stage_character_picture("/api/v1/file/gone.png?workspace=w1", folders, ["w1"], str(uploads))


def test_a_source_photo_is_returned_where_it_is_and_an_odd_upload_name_is_copied_once(tmp_path):
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    photo = f"{'a' * 32}.jpg"
    (uploads / photo).write_bytes(b"photo")
    (uploads / "odd.jpeg").write_bytes(b"other photo")
    folders = lambda name: str(tmp_path / name)  # noqa: E731
    same = stage_character_picture(f"/api/v1/uploads/{photo}", folders, [], str(uploads))
    assert same == {"filename": photo, "path": str((uploads / photo).resolve()), "url": f"/api/v1/uploads/{photo}"}
    copied = stage_character_picture("/api/v1/uploads/odd.jpeg", folders, [], str(uploads))
    assert copied["filename"].endswith(".jpg") and copied["filename"] != "odd.jpeg"
    assert (uploads / copied["filename"]).read_bytes() == b"other photo"
    assert sorted(path.name for path in uploads.iterdir()) == sorted([photo, "odd.jpeg", copied["filename"]])


def test_every_pick_shape_resolves_in_the_field_workspace_doors(tmp_path):
    """The legacy door refuses a file of another workspace; a staged pick is an upload both doors read."""
    from services.wangp_submission import resolve_wangp_media
    for name in ("here", "other", "uploads"):
        (tmp_path / name).mkdir()
    (tmp_path / "here" / "kit-ana.png").write_bytes(b"ana")
    (tmp_path / "other" / "kit-bo.png").write_bytes(b"bo")
    folders = lambda name: str(tmp_path / name)  # noqa: E731
    roots = {"uploads_dir": str(tmp_path / "uploads"), "workspace_dir": str(tmp_path / "here")}
    with pytest.raises(ValueError, match="another workspace"):
        resolve_wangp_media("/api/v1/file/kit-bo.png?workspace=other", "here", **roots)
    staged = stage_character_picture("/api/v1/file/kit-bo.png?workspace=other", folders, ["here", "other"], str(tmp_path / "uploads"))
    for value in (staged["path"], staged["url"]):
        assert Path(resolve_wangp_media(value, "here", **roots)).read_bytes() == b"bo"
    for value in ("kit-ana.png", "/api/v1/file/kit-ana.png?workspace=here"):
        assert Path(resolve_wangp_media(value, "here", **roots)).read_bytes() == b"ana"


def test_both_runtimes_bind_the_workspace_list_so_the_route_is_mounted():
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    assert "list_workspaces=_list_workspaces" in (root / "app" / "_launch_runtime.py").read_text(encoding="utf-8")
    assert "list_workspaces=core.list_workspaces" in (root / "app" / "routers" / "core_labs.py").read_text(encoding="utf-8")


def test_picture_picker_filters_before_paginating_across_workspaces(tmp_path):
    roots = []
    for owner in ("old", "new", "later"):
        folder = tmp_path / owner
        folder.mkdir()
        roots.append((owner, str(folder)))
        from services.character_kit_library import write_character_kit_library
        rows = [kit(f"a{i}", f"{owner} {i}", created="2025-01-01" if owner == "old" else "2026-01-01",
                    base=picture("pic", "a.png")) for i in range(1 if owner == "old" else 100)]
        write_character_kit_library(str(folder), {"version": 1, "revision": 0, "kits": {r["id"]: r for r in rows}},
                                    base_revision=0)
    save(tmp_path / "old", kit("voice", "Voice only"))
    page = list_character_references(roots, pictures_only=True, offset=200)
    assert page["total"] == 201 and len(page["characters"]) == 1
    assert page["characters"] == list_character_references(roots, only="old", pictures_only=True)["characters"]
    assert page["characters"][0]["name"] == "old 0"
    assert list_character_references(roots, only="old")["total"] == 2


def test_picture_uses_explicit_owner_on_a_bare_source():
    asset = {**picture("face", "face.png"), "workspace": "original"}
    assert character_pictures({"base": asset}, "here")[0]["url"] == "/api/v1/file/face.png?workspace=original"
    asset["source"] = "/api/v1/file/face.png?workspace=latest"
    assert character_pictures({"base": asset}, "here")[0]["url"].endswith("workspace=latest")
