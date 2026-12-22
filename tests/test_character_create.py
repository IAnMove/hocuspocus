"""One person in one go: POST /api/v1/character-kits/create and the MCP tools characters.create / characters.find.

Fixtures are fictional: drawn shapes for photos and sine tones for voices. Whisper is stubbed.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import wave
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from services.character_create import (
    CharacterCreateError,
    CreateContext,
    create_character,
    new_character_id,
)
from services.character_kit_library import normalize_character_kit, read_character_kit_library



def _photo(path: Path, colour=(200, 120, 60)) -> None:
    picture = Image.new("RGB", (64, 80), (120, 170, 220))
    ImageDraw.Draw(picture).ellipse((16, 10, 48, 50), fill=colour)
    picture.save(path)


def _tone(path: Path, seconds: float, rate: int = 44100, channels: int = 2) -> None:
    if shutil.which("ffmpeg") is None:
        pytest.skip("needs the ffmpeg program")  # only the recording tests; validation, ids and MCP run without it
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"sine=frequency=220:duration={seconds}:sample_rate={rate}",
                    "-ac", str(channels), str(path)], check=True, capture_output=True)


@pytest.fixture
def space(tmp_path):
    for name in ("default", "serie", "uploads"):
        (tmp_path / name).mkdir()
    heard: list[tuple[str, str | None]] = []

    def transcribe(path, language):
        heard.append((path, language))
        return "  hola   soy la capitana  ", "es"

    ctx = CreateContext(workspace_dir=lambda name: str(tmp_path / ("default" if name == "default" else name)),
                        workspace_names=["default", "serie"], uploads_dir=str(tmp_path / "uploads"), transcribe=transcribe)
    return tmp_path, ctx, heard


def test_photos_and_a_voice_without_transcript_make_one_character(space):
    root, ctx, heard = space
    _photo(root / "uploads" / f"{'a' * 32}.png")
    _photo(root / "serie" / "retrato.jpeg", (90, 60, 40))
    _tone(root / "uploads" / "voz.mp3", 5)
    result = create_character({"workspace": "serie", "name": "  Capitana   Brisa ", "personKind": "inspired",
                               "photos": [f"/api/v1/uploads/{'a' * 32}.png", "/api/v1/file/retrato.jpeg?workspace=serie"],
                               "voice": {"audio": "/api/v1/uploads/voz.mp3"}, "lookNotes": "Pelo rojo, gorro azul."}, ctx)
    assert result["created"] is True and result["warnings"] == []
    kit = result["character"]
    assert kit["name"] == "Capitana Brisa" and kit["id"] == "capitana-brisa" and kit["personKind"] == "inspired"
    assert kit["portraitPhotos"][0] == f"/api/v1/uploads/{'a' * 32}.png"
    assert kit["portraitPhotos"][1].endswith(".jpg") and len(kit["portraitPhotos"]) == 2
    voice = kit["voice"]
    assert voice["model"] == "voxcpm2_base" and voice["voiceId"] == "reference" and voice["language"] == "spanish"
    assert voice["transcript"] == "hola soy la capitana"
    assert result["voice"]["transcribed"] is True and 4.9 < result["voice"]["seconds"] < 5.1
    audio = root / "uploads" / voice["referenceAudio"].rsplit("/", 1)[1]
    with wave.open(str(audio), "rb") as reader:
        assert (reader.getnchannels(), reader.getframerate(), reader.getsampwidth()) == (1, 24000, 2)
    assert heard == [(str(audio), None)]
    saved = read_character_kit_library(str(root / "serie"))
    assert saved["kits"]["capitana-brisa"] == kit and saved["activeId"] == "capitana-brisa"


def test_the_same_name_returns_the_existing_character_and_changes_nothing(space):
    root, ctx, _heard = space
    first = create_character({"workspace": "default", "name": "Robot Tuerca"}, ctx)
    library = read_character_kit_library(str(root / "default"))
    again = create_character({"workspace": "default", "name": "robot  TUERCA", "personKind": "real"}, ctx)
    assert again["created"] is False and again["character"]["id"] == first["character"]["id"]
    assert again["warnings"][0]["code"] == "exists"
    assert read_character_kit_library(str(root / "default")) == library


def test_a_given_transcript_is_kept_and_a_long_recording_with_it_is_refused(space):
    root, ctx, heard = space
    _tone(root / "uploads" / "corta.wav", 4, rate=16000, channels=1)
    made = create_character({"workspace": "default", "name": "Bruja", "voice": {
        "audio": "/api/v1/uploads/corta.wav", "transcript": "Buenas noches", "language": "spanish"}}, ctx)
    assert made["character"]["voice"]["transcript"] == "Buenas noches" and heard == []
    assert made["voice"]["transcribed"] is False
    _tone(root / "uploads" / "larga.wav", 34, rate=16000, channels=1)
    with pytest.raises(CharacterCreateError, match="longer than 30 seconds"):
        create_character({"workspace": "default", "name": "Otra", "voice": {"audio": "/api/v1/uploads/larga.wav", "transcript": "x"}}, ctx)
    cut = create_character({"workspace": "default", "name": "Otra", "voice": {"audio": "/api/v1/uploads/larga.wav"}}, ctx)
    assert 29.9 < cut["voice"]["seconds"] <= 30.0


def test_no_transcript_keeps_the_character_without_a_voice(space):
    root, ctx, _heard = space

    def broken(_path, _language):
        raise RuntimeError("no whisper model")

    _tone(root / "uploads" / "voz.wav", 5)
    ctx = CreateContext(ctx.workspace_dir, ctx.workspace_names, ctx.uploads_dir, transcribe=broken)
    made = create_character({"workspace": "default", "name": "Gato", "voice": {"audio": "/api/v1/uploads/voz.wav"}}, ctx)
    assert made["created"] is True and "voice" not in made["character"]
    assert made["voice"]["transcribed"] is False
    assert [warning["code"] for warning in made["warnings"]] == ["transcript_needed"]


@pytest.mark.parametrize(("body", "message"), [
    ({"workspace": "nope", "name": "A"}, "Unknown workspace"),
    ({"workspace": "default", "name": " "}, "name"),
    ({"workspace": "default", "name": "A", "personKind": "famous"}, "personKind"),
    ({"workspace": "default", "name": "A", "style": "3d"}, "style"),
    ({"workspace": "default", "name": "A", "photos": ["https://example.com/a.png"]}, "Photo"),
    ({"workspace": "default", "name": "A", "photos": ["/api/v1/uploads/missing.png"]}, "not found"),
    ({"workspace": "default", "name": "A", "voice": {"audio": "/etc/passwd"}}, "voice"),
    ({"workspace": "default", "name": "A", "voice": {"audio": "/api/v1/uploads/voz.txt"}}, "WAV"),
    ({"workspace": "default", "name": "A", "voice": {"audio": "/api/v1/uploads/x.wav", "language": "klingon"}}, "language"),
])
def test_bad_requests_are_refused_before_anything_is_saved(space, body, message):
    root, ctx, _heard = space
    with pytest.raises(CharacterCreateError, match=message):
        create_character(body, ctx)
    assert read_character_kit_library(str(root / "default"))["kits"] == {}


def test_too_short_a_recording_is_refused(space):
    root, ctx, _heard = space
    _tone(root / "uploads" / "breve.wav", 1)
    with pytest.raises(CharacterCreateError, match="at least 3 seconds"):
        create_character({"workspace": "default", "name": "A", "voice": {"audio": "/api/v1/uploads/breve.wav"}}, ctx)


def test_ids_are_slugs_and_person_kind_round_trips_through_the_kit_schema():
    assert new_character_id("Ñandú Pérez", []) == "nandu-perez"
    assert new_character_id("Ñandú Pérez", ["nandu-perez"]).startswith("nandu-perez-")
    kit = normalize_character_kit({"id": "a", "name": "A", "personKind": "real"})
    assert kit["personKind"] == "real"
    assert "personKind" not in normalize_character_kit({"id": "a", "name": "A"})
    with pytest.raises(ValueError, match="personKind"):
        normalize_character_kit({"id": "a", "name": "A", "personKind": "famous"})


def test_the_route_and_the_mcp_tools(space):
    from routers.character_create import create_character_create_router
    from routers.character_references import create_character_references_router
    from services.series_commands import OPERATIONS, _RUNNERS

    root, ctx, _heard = space
    app = FastAPI()
    folders = lambda name: str(root / ("default" if name in (None, "default") else name))  # noqa: E731
    workspaces = lambda: [{"name": "default"}, {"name": "serie"}]  # noqa: E731
    app.include_router(create_character_create_router(workspace_dir=folders, list_workspaces=workspaces,
                                                      uploads_dir=lambda: str(root / "uploads"), transcribe=ctx.transcribe))
    app.include_router(create_character_references_router(workspace_dir=folders, list_workspaces=workspaces,
                                                          uploads_dir=lambda: str(root / "uploads")))
    client = TestClient(app)
    for malformed in ({"personKind": []}, {"name": ["wrong"]}, {"makeActive": "false"},
                      {"voice": {"audio": "/api/v1/uploads/v.wav", "language": {}}},
                      {"photos": ["a"], "photoTags": [{"framing": "huge"}]}, {"photoTags": [{}]}):
        response = client.post("/api/v1/character-kits/create", json={"workspace": "serie", "name": "A", **malformed})
        assert response.status_code == 400, response.text
    assert not read_character_kit_library(str(root / "serie"))["kits"]
    _photo(root / "uploads" / f"{'b' * 32}.png")

    def request(method, path, body=None, query=None):
        response = client.request(method, path, json=body, params=query)
        assert response.status_code == 200, response.text
        return response.json()

    assert {"characters.create", "characters.find"} <= set(OPERATIONS)
    made = _RUNNERS["characters.create"]({"workspace": "serie", "name": "Juanito", "personKind": "real",
                                          "photos": [f"/api/v1/uploads/{'b' * 32}.png"], "photoTags": [{"view": "right"}]}, request)
    assert made["created"] is True
    found = _RUNNERS["characters.find"]({"query": "juan"}, request)
    assert [(entry["workspace"], entry["name"], entry["personKind"]) for entry in found["characters"]] == [("serie", "Juanito", "real")]
    assert found["characters"][0]["pictures"][0]["tags"] == {"view": "right"}
    assert found["characters"][0]["identityId"] == made["character"]["identityId"]
    assert found["characters"][0]["cover"] == f"/api/v1/uploads/{'b' * 32}.png"
    assert client.post("/api/v1/character-kits/create", json={"workspace": "serie", "name": "B", "style": "3d"}).status_code == 400
    assert client.post("/api/v1/character-kits/create", json={"workspace": "nope", "name": "B"}).status_code == 404
    assert json.loads(json.dumps(made))["character"]["id"] == "juanito"


def test_both_runtimes_mount_the_route():
    for runtime in ("_launch_runtime.py", "core_runtime.py"):
        text = (Path(__file__).resolve().parents[1] / "app" / runtime).read_text(encoding="utf-8")
        assert "list_workspaces" in text
    router_source = (Path(__file__).resolve().parents[1] / "app" / "routers" / "character_kit_library.py").read_text(encoding="utf-8")
    assert "create_character_create_router" in router_source


def test_the_mcp_tools_run_through_the_real_dispatcher(tmp_path):
    """The MCP door as an agent reaches it: schema validation, the loopback request and the tool list."""
    import asyncio
    import io

    from routers.wangp_mcp import tool_definitions
    from services.series_commands import command_catalog, command_handlers

    class Response(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    calls, replies = [], [{"created": True, "character": {"id": "juanita", "name": "Juanita"}, "warnings": []},
                          {"characters": [], "total": 0, "workspaces": []}]

    def opener(request, timeout):
        calls.append((request.get_method(), request.full_url, json.loads(request.data) if request.data else None))
        return Response(json.dumps(replies.pop(0)).encode())

    (tmp_path / "serie").mkdir()
    handlers = command_handlers(lambda: "http://127.0.0.1:9", lambda name: str(tmp_path / name), lambda: str(tmp_path / "uploads"), opener=opener)
    run = lambda name, data: asyncio.run(handlers[name]({"version": 1, "input": data}))  # noqa: E731
    body = {"workspace": "serie", "name": "Juanita", "personKind": "real", "photos": ["/api/v1/uploads/a.png"],
            "voice": {"audio": "/api/v1/uploads/v.mp3", "language": "spanish"}}
    made = run("characters.create", body)
    assert made["result"]["created"] is True
    assert calls[0] == ("POST", "http://127.0.0.1:9/api/v1/character-kits/create", body)
    found = run("characters.find", {"query": "juan"})
    assert "error" not in found
    method, url, sent = calls[1]
    assert method == "GET" and sent is None
    assert url.startswith("http://127.0.0.1:9/api/v1/character-kits/references?") and "workspace=%2A" in url and "q=juan" in url
    # Unknown keys stop at the MCP schema, before any request.
    from fastapi import HTTPException
    with pytest.raises(HTTPException):
        run("characters.create", {"workspace": "serie", "name": "Juanita", "photo": "/api/v1/uploads/a.png"})
    assert len(calls) == 2
    # Values are checked by the route (the one validator for every door); its 400 reaches the agent as a 400.
    import urllib.error
    replies.append(urllib.error.HTTPError("http://127.0.0.1:9/api/v1/character-kits/create", 400, "Bad Request", {},
                                          io.BytesIO(b'{"detail": "personKind must be fictional, real or inspired"}')))

    def failing(request, timeout):
        calls.append((request.get_method(), request.full_url, None))
        raise replies.pop(0)

    handlers_failing = command_handlers(lambda: "http://127.0.0.1:9", lambda name: str(tmp_path / name), lambda: str(tmp_path / "uploads"), opener=failing)
    with pytest.raises(HTTPException) as refused:
        asyncio.run(handlers_failing["characters.create"]({"version": 1, "input": {"workspace": "serie", "name": "J", "personKind": "famous"}}))
    assert refused.value.status_code == 400 and "personKind" in json.dumps(refused.value.detail)
    tools = {tool["name"]: tool for tool in tool_definitions({"characters.create", "characters.find"}, command_catalog())}
    assert tools["characters.create"]["annotations"]["readOnlyHint"] is False
    assert tools["characters.find"]["annotations"]["readOnlyHint"] is True


def test_identity_and_shot_choices_survive_renaming_and_photo_edits(space):
    from services.character_kit_library import patch_character_kit
    from services.series_commands import SeriesCommandError, _run_operation

    root, ctx, _ = space
    filenames = [letter * 32 + ".png" for letter in "abc"]
    for index, filename in enumerate(filenames):
        _photo(root / "uploads" / filename, (index, 40, 120))
    photos = [f"/api/v1/uploads/{name}" for name in filenames]
    labels = [{"view": "front", "style": "photo"}, {"view": "left", "style": "anime-2d", "framing": "close",
              "expression": "happy"}, {"view": "left", "style": "3d", "framing": "full"}]
    made = create_character({"workspace": "serie", "name": "Ines", "photos": photos, "photoTags": labels}, ctx)
    kit = made["character"]

    def choose(**options):
        actor = {"id": "actor", "kitId": kit["id"], "facing": "left", "height": 120,
                 "reference": {"style": "anime-2d", "expression": "happy"}, **options}
        data = {"workspace": "serie", "cast": [actor], "duration": 2}
        return _run_operation("series.shot.direct", data, None, None, lambda: ctx.uploads_dir,
                              ctx.workspace_dir)["references"]["actor"]

    chosen = choose()
    assert chosen["selected"]["url"] == photos[1]
    assert set(chosen["selected"]["matched"]) == {"view", "style", "expression", "framing"}
    assert choose(reference={"style": "3d", "framing": "full"})["selected"]["url"] == photos[2]
    edited = {**kit, "name": "Luna", "portraitPhotos": [photos[2], photos[0]]}
    del edited["identityId"], edited["portraitTags"]
    saved = patch_character_kit(str(root / "serie"), kit["id"], edited, base_revision=made["revision"])
    current = saved["kits"][kit["id"]]
    assert current["identityId"] == chosen["identityId"] == kit["identityId"]
    assert current["portraitTags"] == {photos[2]: labels[2], photos[0]: labels[0]}
    assert choose()["selected"]["url"] != photos[1]
    assert choose(kitRevision=kit["revision"])["selected"]["url"] == photos[1]
    (root / "uploads" / filenames[1]).unlink()
    pinned = choose(kitRevision=kit["revision"])
    assert pinned["unavailable"] and pinned["selected"]["url"] != photos[1]
    for invalid in [{"kitId": "missing"}, {"kitRevision": 999}, {"kitRevision": True}, {"reference": {"view": "invalid"}}]:
        with pytest.raises(SeriesCommandError):
            choose(**invalid)


def test_profile_edits_stay_in_original_workspace_and_do_not_replace_the_kit(space):
    from routers.character_create import create_character_create_router
    root, ctx, heard = space
    app = FastAPI()
    app.include_router(create_character_create_router(
        workspace_dir=ctx.workspace_dir, list_workspaces=lambda: [{"name": "serie"}, {"name": "default"}],
        uploads_dir=lambda: ctx.uploads_dir, transcribe=ctx.transcribe))
    client = TestClient(app)
    _tone(root / "uploads" / "talk.wav", 4)
    _photo(root / "uploads" / "hat.png")
    profile = {"workspace": "serie", "name": "Brisa", "personality": "Habla despacio", "personKind": "inspired",
               "photos": ["/api/v1/uploads/hat.png"], "photoTags": [{"view": "front"}],
               "voice": {"audio": "/api/v1/uploads/talk.wav"}, "lookNotes": "Gorro"}
    original = create_character(profile, ctx)["character"]
    other = create_character({"workspace": "serie", "name": "Luna"}, ctx)
    url = "/api/v1/character-kits/library/kits/brisa/profile"
    body = {"workspace": "serie", "baseRevision": other["revision"]}
    assert client.patch(url, json=dict(body, name="lUnA")).status_code == 409
    assert client.patch(url, json=dict(body, personality=5)).status_code == 400
    assert client.patch(url, json=dict(body, baseRevision=True)).status_code == 409
    response = client.patch(url, json=dict(body, name="Viento", lookNotes="Sombrero"))
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["updated"] and result["character"]["lookNotes"] == "Sombrero"
    for field in ("id", "identityId", "personKind", "voice", "portraitTags", "portraitPhotos", "personality", "createdAt"):
        assert result["character"][field] == original[field]
    assert read_character_kit_library(ctx.workspace_dir("serie"))["activeId"] == other["character"]["id"]
    assert client.patch(url, json=body).status_code == 409
    body["baseRevision"] = result["revision"]
    voice = {"audio": original["voice"]["referenceAudio"], "transcript": "Nueva frase"}
    edited = client.patch(url, json=dict(body, voice=voice, personality="", photos=[])).json()
    assert len(heard) == 1 and edited["character"]["voice"]["transcript"] == "Nueva frase"
    assert not edited["character"].get("portraitTags")
    assert "portraitPhotos" not in edited["character"] and "personality" not in edited["character"]
    body["baseRevision"] = edited["revision"]
    assert "voice" not in client.patch(url, json=dict(body, voice=None)).json()["character"]
    assert not read_character_kit_library(ctx.workspace_dir("default"))["kits"]


def test_a_kit_saved_before_identities_and_kinds_takes_a_profile_edit(space):
    """Most kits predate identityId, personKind and createdAt; «View characters» opens them for editing."""
    from routers.character_create import create_character_create_router
    from services.character_kit_library import patch_character_kit
    root, ctx, _ = space
    pose = {"id": "old-wave", "name": "wave", "source": "old-wave.png", "kind": "image", "alphaStatus": "transparent",
            "reviewState": "approved"}
    legacy = {"version": 1, "id": "old", "name": "Old Timer", "style": "cutout", "poses": {"wave": pose}, "mouth": {},
              "eyes": {}, "anchors": {}, "provenance": []}
    saved = patch_character_kit(str(root / "serie"), "old", legacy, base_revision=0)
    assert "identityId" not in saved["kits"]["old"]
    app = FastAPI()
    app.include_router(create_character_create_router(
        workspace_dir=ctx.workspace_dir, list_workspaces=lambda: [{"name": "serie"}, {"name": "default"}],
        uploads_dir=lambda: ctx.uploads_dir, transcribe=ctx.transcribe))
    response = TestClient(app).patch("/api/v1/character-kits/library/kits/old/profile", json={
        "workspace": "serie", "baseRevision": saved["revision"], "name": "Old Timer", "lookNotes": "Grey beard",
        "personality": "", "personKind": "fictional"})
    assert response.status_code == 200, response.text
    kit = response.json()["character"]
    assert kit["lookNotes"] == "Grey beard" and kit["personKind"] == "fictional"
    assert kit["poses"]["wave"]["source"] == "old-wave.png"


def test_scoped_character_vision_uses_local_images_and_no_text_only_fallback(space, monkeypatch):
    from services.wangp_analysis import character_vision
    from types import SimpleNamespace
    root, _, _ = space
    _photo(root / "uploads" / "face.png")
    monkeypatch.setenv("HOCUS_CHARACTER_VISION_MODEL", "test-model")
    monkeypatch.delenv("HOCUS_CHARACTER_VISION_KEY_FILE", raising=False)

    def vision(**kwargs):
        assert len(kwargs["image_paths"]) == 1 and Path(kwargs["image_paths"][0]).exists()
        assert kwargs["model_id"] == "test-model"
        return "Sombrero azul"

    def run(media):
        return character_vision(SimpleNamespace(generate_openai_compatible=vision), {"prompt": "Describe", "media": media},
                                lambda source, workspace: str(root / "uploads" / "face.png"), "http://127.0.0.1:8088/v1")

    picture = {"kind": "image", "source": "/api/v1/uploads/face.png"}
    assert run([picture]) == {"text": "Sombrero azul", "media_evidence": [picture]}
    for invalid in ([], [picture] * 5, [dict(picture, kind="video")], [dict(picture, source="https://invalid.example/photo")]):
        with pytest.raises(ValueError):
            run(invalid)


def test_the_favorite_picture_is_what_automatic_tasks_take(space):
    """One favorite per character: the cover agents see, the reference a shot takes when nothing else decides,
    and the drawing new animations start from when it is the base or identity drawing."""
    from routers.character_create import create_character_create_router
    from routers.character_references import create_character_references_router
    from services.character_animation_job import reference_of
    from services.character_kit_library import patch_character_kit
    from services.series_commands import _run_operation

    root, ctx, _ = space
    names = [letter * 32 + ".png" for letter in "de"]
    for index, name in enumerate(names):
        _photo(root / "uploads" / name, (index * 90, 40, 120))
    photos = [f"/api/v1/uploads/{name}" for name in names]
    made = create_character({"workspace": "serie", "name": "Vera", "photos": photos, "favoritePicture": photos[1]}, ctx)
    kit = made["character"]
    assert kit["favoritePicture"] == photos[1]
    app = FastAPI()
    workspaces = lambda: [{"name": "default"}, {"name": "serie"}]  # noqa: E731
    app.include_router(create_character_create_router(workspace_dir=ctx.workspace_dir, list_workspaces=workspaces,
                                                      uploads_dir=lambda: ctx.uploads_dir, transcribe=ctx.transcribe))
    app.include_router(create_character_references_router(workspace_dir=ctx.workspace_dir, list_workspaces=workspaces,
                                                          uploads_dir=lambda: ctx.uploads_dir))
    client = TestClient(app)

    def shot():
        data = {"workspace": "serie", "cast": [{"id": "a", "kitId": kit["id"]}], "duration": 2}
        return _run_operation("series.shot.direct", data, None, None, lambda: ctx.uploads_dir, ctx.workspace_dir)["references"]["a"]

    def row():
        return client.get("/api/v1/character-kits/references", params={"workspace": "serie"}).json()["characters"][0]

    assert shot()["selected"]["url"] == photos[1] and shot()["selected"]["favorite"] is True
    assert row()["favorite"] == row()["cover"] == photos[1]
    url = f"/api/v1/character-kits/library/kits/{kit['id']}/profile"
    revision = made["revision"]
    assert client.patch(url, json={"workspace": "serie", "baseRevision": revision, "favoritePicture": "/api/v1/uploads/x.png"}).status_code == 400
    moved = client.patch(url, json={"workspace": "serie", "baseRevision": revision, "favoritePicture": photos[0]}).json()
    assert moved["character"]["favoritePicture"] == photos[0]
    assert shot()["selected"]["url"] == photos[0] and row()["cover"] == photos[0]
    # Another profile edit and a whole-kit save keep it; removing that photo lets it go.
    renamed = client.patch(url, json={"workspace": "serie", "baseRevision": moved["revision"], "lookNotes": "Gafas"}).json()
    assert renamed["character"]["favoritePicture"] == photos[0]
    saved = patch_character_kit(ctx.workspace_dir("serie"), kit["id"], renamed["character"], base_revision=renamed["revision"])
    assert saved["kits"][kit["id"]]["favoritePicture"] == photos[0]
    dropped = client.patch(url, json={"workspace": "serie", "baseRevision": saved["revision"], "photos": [photos[1]]}).json()
    assert "favoritePicture" not in dropped["character"] and "favorite" not in row()
    cleared = client.patch(url, json={"workspace": "serie", "baseRevision": dropped["revision"], "favoritePicture": photos[1]}).json()
    assert client.patch(url, json={"workspace": "serie", "baseRevision": cleared["revision"], "favoritePicture": ""}).json()["character"].get("favoritePicture") is None
    # Poses start from the identity drawing unless the base drawing is the favorite; a photo never takes its place.
    drawn = {"id": "v", "name": "V", "base": {"id": "b", "source": "vera-base.png"}, "identityReference": {"id": "i", "source": "vera-id.png"}}
    assert reference_of(drawn) == "vera-id.png"
    assert reference_of({**drawn, "favoritePicture": "/api/v1/file/vera-base.png?workspace=serie"}) == "vera-base.png"
    assert reference_of({**drawn, "favoritePicture": photos[0]}) == "vera-id.png"


def test_the_favorite_mcp_tool_saves_through_the_profile_edit(tmp_path):
    import asyncio
    import io

    from services.series_commands import command_handlers

    class Response(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    calls, replies = [], [{"revision": 7, "kits": {}}, {"revision": 8, "character": {"id": "vera", "favoritePicture": "/api/v1/uploads/d.png"}}]

    def opener(request, timeout):
        calls.append((request.get_method(), request.full_url, json.loads(request.data) if request.data else None))
        return Response(json.dumps(replies.pop(0)).encode())

    handlers = command_handlers(lambda: "http://127.0.0.1:9", lambda name: str(tmp_path / name), lambda: str(tmp_path / "uploads"), opener=opener)
    answer = asyncio.run(handlers["characters.favorite"]({"version": 1, "input": {"workspace": "serie", "kitId": "vera", "picture": "/api/v1/uploads/d.png"}}))
    assert answer["result"] == {"workspace": "serie", "kitId": "vera", "favorite": "/api/v1/uploads/d.png", "revision": 8}
    assert calls[1] == ("PATCH", "http://127.0.0.1:9/api/v1/character-kits/library/kits/vera/profile",
                        {"workspace": "serie", "baseRevision": 7, "favoritePicture": "/api/v1/uploads/d.png"})


def _glb(path: Path) -> None:
    """The smallest file that starts like a binary glTF: magic, version 2, total length."""
    path.write_bytes(b"glTF" + (2).to_bytes(4, "little") + (12).to_bytes(4, "little"))


def test_a_character_keeps_its_own_3d_bust_and_body(space):
    """A bust and a body GLB per character, referenced where they live: set at creation or with the profile edit, kept by
    other edits and whole-kit saves, listed by the index, and never taken for the GLB the character talks with."""
    from routers.character_create import create_character_create_router
    from routers.character_references import create_character_references_router
    from services.character_kit_library import patch_character_kit

    root, ctx, _ = space
    _glb(root / "uploads" / "busto.glb")
    _glb(root / "serie" / "cuerpo en T.glb")
    _glb(root / "default" / "otro.glb")
    (root / "uploads" / "fake.glb").write_bytes(b"not a model")
    _photo(root / "uploads" / ("a" * 32 + ".png"))
    bust, body = "/api/v1/uploads/busto.glb", "/api/v1/file/cuerpo%20en%20T.glb?workspace=serie"
    made = create_character({"workspace": "serie", "name": "Vera", "models3d": {"bust": bust}}, ctx)
    kit = made["character"]
    assert kit["models3d"] == {"bust": bust} and "speech3d" not in kit
    app = FastAPI()
    workspaces = lambda: [{"name": "default"}, {"name": "serie"}]  # noqa: E731
    app.include_router(create_character_create_router(workspace_dir=ctx.workspace_dir, list_workspaces=workspaces,
                                                      uploads_dir=lambda: ctx.uploads_dir, transcribe=ctx.transcribe))
    app.include_router(create_character_references_router(workspace_dir=ctx.workspace_dir, list_workspaces=workspaces,
                                                          uploads_dir=lambda: ctx.uploads_dir))
    client = TestClient(app)
    url = f"/api/v1/character-kits/library/kits/{kit['id']}/profile"

    def edit(revision, **fields):
        return client.patch(url, json={"workspace": "serie", "baseRevision": revision, **fields})

    def row():
        return client.get("/api/v1/character-kits/references", params={"workspace": "serie"}).json()["characters"][0]

    # A bare name is a file of the character's workspace; the other slot is kept.
    both = edit(made["revision"], models3d={"body": "cuerpo en T.glb"}).json()
    assert both["character"]["models3d"] == {"bust": bust, "body": body}
    assert row()["models3d"] == {"bust": bust, "body": body} and row()["traits"]["model3d"] is False
    # Not a model, not there, not a slot, or an address outside HocusPocus: refused, nothing changes.
    revision = both["revision"]
    assert edit(revision, models3d={"bust": "/api/v1/uploads/fake.glb"}).status_code == 400
    assert edit(revision, models3d={"bust": "/api/v1/uploads/" + "a" * 32 + ".png"}).status_code == 400
    assert edit(revision, models3d={"bust": "/api/v1/uploads/gone.glb"}).status_code == 404
    assert edit(revision, models3d={"head": bust}).status_code == 400
    assert edit(revision, models3d={"bust": "https://example.com/m.glb"}).status_code == 400
    assert row()["models3d"] == {"bust": bust, "body": body}
    # Another workspace's file is referenced in place, never copied.
    other = edit(revision, models3d={"bust": "/api/v1/file/otro.glb?workspace=default"}).json()
    assert other["character"]["models3d"]["bust"] == "/api/v1/file/otro.glb?workspace=default"
    assert sorted(path.name for path in (root / "uploads").iterdir()) == sorted(["busto.glb", "fake.glb", "a" * 32 + ".png"])
    # Another profile edit and a whole-kit save keep both.
    noted = edit(other["revision"], lookNotes="Gafas").json()
    assert noted["character"]["models3d"]["body"] == body
    saved = patch_character_kit(ctx.workspace_dir("serie"), kit["id"], noted["character"], base_revision=noted["revision"])
    assert saved["kits"][kit["id"]]["models3d"]["body"] == body
    # "" removes one slot; removing the last drops the field.
    only_body = edit(saved["revision"], models3d={"bust": ""}).json()
    assert only_body["character"]["models3d"] == {"body": body}
    empty = edit(only_body["revision"], models3d={"body": ""}).json()
    assert "models3d" not in empty["character"] and "models3d" not in row()
    with pytest.raises(ValueError):
        normalize_character_kit({"id": "x", "name": "X", "models3d": {"bust": "https://example.com/m.glb"}})


def test_the_model3d_mcp_tool_saves_through_the_profile_edit(tmp_path):
    import asyncio
    import io

    from services.series_commands import command_handlers

    class Response(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    calls, replies = [], [{"revision": 3, "kits": {}}, {"revision": 4, "character": {"id": "vera", "models3d": {"bust": "/api/v1/uploads/b.glb"}}}]

    def opener(request, timeout):
        calls.append((request.get_method(), request.full_url, json.loads(request.data) if request.data else None))
        return Response(json.dumps(replies.pop(0)).encode())

    handlers = command_handlers(lambda: "http://127.0.0.1:9", lambda name: str(tmp_path / name), lambda: str(tmp_path / "uploads"), opener=opener)
    answer = asyncio.run(handlers["characters.model3d"]({"version": 1, "input": {"workspace": "serie", "kitId": "vera", "slot": "bust",
                                                                                  "model": "/api/v1/uploads/b.glb"}}))
    assert answer["result"] == {"workspace": "serie", "kitId": "vera", "models3d": {"bust": "/api/v1/uploads/b.glb"}, "revision": 4}
    assert calls[1] == ("PATCH", "http://127.0.0.1:9/api/v1/character-kits/library/kits/vera/profile",
                        {"workspace": "serie", "baseRevision": 3, "models3d": {"bust": "/api/v1/uploads/b.glb"}})
