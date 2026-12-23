"""Adding people the easy way: files named after them, one person at a time or a whole folder, and nothing lost on the way.

Fixtures are fictional: drawn shapes for photos and sine tones for voices. Whisper is stubbed.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from services.character_add import add_to_character
from services.character_create import CharacterCreateError, CreateContext, update_character
from services.character_create_commands import OPERATIONS, RUNNERS
from services.character_files import MAX_FILES, stored_files
from services.character_grouping import group_files
from services.character_import import import_characters
from services.character_kit_library import normalize_character_kit, patch_character_kit, read_character_kit_library
from services.character_references import character_reference


def _photo(path: Path, colour=(200, 120, 60)) -> None:
    picture = Image.new("RGB", (64, 80), (120, 170, 220))
    ImageDraw.Draw(picture).ellipse((16, 10, 48, 50), fill=colour)
    picture.save(path)


def _tone(path: Path, seconds: float, pitch: int = 220) -> None:
    if shutil.which("ffmpeg") is None:
        pytest.skip("needs the ffmpeg program")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"sine=frequency={pitch}:duration={seconds}", str(path)],
                   check=True, capture_output=True)


def _glb(path: Path, mark: bytes = b"a") -> None:
    path.write_bytes(b"glTF" + mark * 20)


@pytest.fixture
def space(tmp_path):
    for name in ("serie", "uploads"):
        (tmp_path / name).mkdir()
    ctx = CreateContext(workspace_dir=lambda name: str(tmp_path / name), workspace_names=["serie"], uploads_dir=str(tmp_path / "uploads"),
                        transcribe=lambda _path, _language: ("hola a todos", "es"))
    return tmp_path, ctx


class Uploads:
    """Uploads like the route makes them: a new random name each time, whatever the content."""

    def __init__(self, root: Path):
        self.root, self.count = root / "uploads", 0

    def __call__(self, make, extension: str, *args) -> str:
        self.count += 1
        name = f"{self.count:032x}{extension}"
        make(self.root / name, *args)
        return f"/api/v1/uploads/{name}"


def _kit(root: Path, kit_id: str) -> dict:
    return read_character_kit_library(str(root / "serie"))["kits"][kit_id]


# ---------------------------------------------------------------- whose file is it

def _grouped(*names: str, assigned=None):
    groups, left = group_files([{"name": name} for name in names], assigned)
    return {group.name: [item.path for item in group.files] for group in groups}, {item["name"]: item["reason"] for item in left}


def test_file_names_say_who_each_file_belongs_to():
    people, left = _grouped("María.jpg", "maria 2.jpg", "maria 10.jpg", "Maria_voz.mp3", "Maria-cuerpo.glb", "Maria notas.txt", "Ana María.png",
                            "Jean-Luc.jpg", "tia rosa.jpg", "Abuelo (2).jpg")
    assert people["María"] == ["María.jpg", "maria 2.jpg", "maria 10.jpg", "Maria notas.txt", "Maria_voz.mp3", "Maria-cuerpo.glb"]
    assert set(people) == {"Abuelo", "Ana María", "Jean-Luc", "María", "Tia Rosa"} and len(people["María"]) == 6 and not left


def test_a_subfolder_is_one_person_whatever_its_files_are_called():
    people, left = _grouped("Rosa/IMG_1234.jpg", "Rosa/cumple/2019.jpg", "Rosa/voz.m4a", "Leo/1.png", "Leo/.DS_Store", "Leo/Thumbs.db")
    assert {name: len(files) for name, files in people.items()} == {"Rosa": 3, "Leo": 1} and not left


def test_a_document_or_a_model_named_after_someone_is_theirs_but_a_photo_may_be_another_person():
    people, _left = _grouped("Rosa.jpg", "Rosa historia.pdf", "Rosa sentada.glb", "Rosa María.jpg", "Rosa María diario.pdf", "Barco.glb", "Rosa Gil/x.pdf")
    assert people == {"Barco": ["Barco.glb"], "Rosa": ["Rosa.jpg", "Rosa historia.pdf", "Rosa sentada.glb"], "Rosa Gil": ["Rosa Gil/x.pdf"],
                      "Rosa María": ["Rosa María.jpg", "Rosa María diario.pdf"]}
    groups, _left = group_files([{"name": "rosa sentada.glb"}, {"name": "rosa jardin.jpg"}], saved=["Rosa"])
    assert [(group.name, len(group.files)) for group in groups] == [("Rosa", 1), ("Rosa Jardin", 1)]


def test_a_bare_file_name_never_takes_the_same_name_from_another_folder():
    people, _left = _grouped("IMG_1.jpg", "Juan/IMG_1.jpg", "Rosa.jpg", assigned={"IMG_1.jpg": "Rosa"})
    assert people == {"Juan": ["Juan/IMG_1.jpg"], "Rosa": ["IMG_1.jpg", "Rosa.jpg"]}
    people, _left = _grouped("Ana/IMG_2.jpg", "Juan/IMG_2.jpg", assigned={"IMG_2.jpg": "Rosa"})
    assert set(people) == {"Ana", "Juan"}


def test_a_number_in_a_name_is_kept():
    people, _left = _grouped("Agent47/a.jpg", "Agent48/a.jpg", "R2D2.jpg", "R2D2 voz.mp3", "Leo1.jpg", "Leo2.jpg")
    assert set(people) == {"Agent47", "Agent48", "R2D2", "Leo"}


def test_a_camera_name_or_an_unknown_type_never_makes_a_person():
    people, left = _grouped("IMG_1234.jpg", "20240101_120000.jpg", "WhatsApp Image 2026-01-02 at 10.20.30.jpeg", "Rosa.heic", "foto 3.jpg", "Leo.jpg")
    assert list(people) == ["Leo"]
    assert left["Rosa.heic"] == "unsupported_type" and {left[name] for name in left if name != "Rosa.heic"} == {"no_person_name"} and len(left) == 5


def test_a_word_only_counts_for_its_own_kind_of_file_and_a_lone_number_stays():
    people, _left = _grouped("Juan Cabeza.jpg", "Eva3.jpg", "Leo1.jpg", "Leo2.jpg", "Peña.jpg", "Pena.jpg")
    assert set(people) == {"Juan Cabeza", "Eva3", "Leo", "Peña", "Pena"} and len(people["Leo"]) == 2


def test_the_user_says_who_an_unnamed_file_is():
    people, left = _grouped("IMG_1.jpg", "Rosa.jpg", assigned={"IMG_1.jpg": "Rosa"})
    assert len(people["Rosa"]) == 2 and not left


# ---------------------------------------------------------------- one person

def test_adding_makes_the_person_and_then_completes_it_without_losing_anything(space):
    root, ctx = space
    upload = Uploads(root)
    first = add_to_character({"workspace": "serie", "name": "Tía Rosa", "personKind": "real", "personality": "Siempre bromea",
                              "photos": [upload(_photo, ".png")]}, ctx)
    assert first["created"] and first["character"]["personKind"] == "real"
    more = [upload(_photo, ".png", (index * 9, 40, 90)) for index in range(12)]
    second = add_to_character({"workspace": "serie", "name": "tía rosa", "personality": "Toca la guitarra", "photos": more,
                               "models3d": {"bust": upload(_glb, ".glb")},
                               "files": [{"url": upload(_glb, ".glb", b"b"), "name": "sentada.glb"}, {"url": upload(_glb, ".glb", b"c"), "name": "de pie.glb"}]}, ctx)
    kit = second["character"]
    assert second["updated"] and not second["created"] and kit["name"] == "Tía Rosa"
    assert len(kit["portraitPhotos"]) == 13 and kit["portraitPhotos"][0] == first["character"]["portraitPhotos"][0]
    assert kit["personality"] == "Siempre bromea. Toca la guitarra"
    assert "bust" in kit["models3d"] and [entry["name"] for entry in kit["files"]] == ["sentada.glb", "de pie.glb"]
    assert second["added"] == {"photos": 12, "files": 2, "models3d": ["bust"], "texts": ["personality"], "voice": False, "favorite": False, "kind": False}


def test_the_same_again_changes_nothing_even_when_uploaded_again(space):
    root, ctx = space
    upload = Uploads(root)

    def send():
        return add_to_character({"workspace": "serie", "name": "Leo", "lookNotes": "Gafas rojas", "photos": [upload(_photo, ".png")],
                                 "models3d": {"body": upload(_glb, ".glb")}, "files": [{"url": upload(_glb, ".glb", b"z")}],
                                 "voice": {"audio": upload(_tone, ".wav", 4)}}, ctx)
    made = send()
    again = send()
    assert made["created"] and again["updated"] is False and not any(again["added"].values()) and again["warnings"] == []
    assert again["revision"] == made["revision"] and again["character"] == made["character"]


def test_a_second_voice_or_body_is_kept_as_a_file_until_the_user_asks_to_replace(space):
    root, ctx = space
    upload = Uploads(root)
    base = {"workspace": "serie", "name": "Leo"}
    first = add_to_character({**base, "voice": {"audio": upload(_tone, ".wav", 4)}, "models3d": {"body": upload(_glb, ".glb")}}, ctx)["character"]
    voice, body = upload(_tone, ".wav", 5, 330), upload(_glb, ".glb", b"n")
    kept = add_to_character({**base, "voice": {"audio": voice}, "models3d": {"body": body}}, ctx)
    assert {item["code"] for item in kept["warnings"]} == {"voice_kept", "model_kept"}
    assert kept["character"]["voice"] == first["voice"] and kept["character"]["models3d"] == first["models3d"]
    assert {entry["url"] for entry in kept["character"]["files"]} == {voice, body}
    changed = add_to_character({**base, "voice": {"audio": voice}, "models3d": {"body": body}, "replace": True}, ctx)["character"]
    assert changed["voice"]["referenceAudio"] != first["voice"]["referenceAudio"] and changed["models3d"]["body"] == body
    assert first["models3d"]["body"] in {entry["url"] for entry in changed["files"]}   # the old model stays with the person


def test_a_recording_that_cannot_be_the_voice_never_loses_the_person(space):
    root, ctx = space
    short = Uploads(root)(_tone, ".wav", 1)
    made = add_to_character({"workspace": "serie", "name": "Leo", "voice": {"audio": short}}, ctx)
    assert made["created"] and "voice" not in made["character"] and made["warnings"][0]["code"] == "voice_unusable"
    assert made["character"]["files"][0]["url"] == short


def test_a_voice_saved_while_this_one_was_transcribed_is_not_overwritten(space):
    root, ctx = space
    upload = Uploads(root)
    first, second = upload(_tone, ".wav", 5, 220), upload(_tone, ".wav", 5, 330)
    add_to_character({"workspace": "serie", "name": "Rosa"}, ctx)
    inner = ctx.transcribe

    def slow(*args):
        slow.done = getattr(slow, "done", False) or bool(add_to_character(
            {"workspace": "serie", "name": "Rosa", "voice": {"audio": first, "transcript": "la primera"}}, ctx))
        return inner(*args)
    late = add_to_character({"workspace": "serie", "name": "Rosa", "voice": {"audio": second}}, replace(ctx, transcribe=slow))
    assert late["character"]["voice"]["transcript"] == "la primera" and late["warnings"][0]["code"] == "voice_kept"
    assert second in {entry["url"] for entry in late["character"]["files"]}


def test_replacing_with_the_same_recording_keeps_the_corrected_words_and_a_new_one_keeps_the_old_as_a_file(space):
    root, ctx = space
    upload = Uploads(root)
    voice, other = upload(_tone, ".wav", 5, 220), upload(_tone, ".wav", 5, 330)
    base = {"workspace": "serie", "name": "Rosa", "replace": True}
    old = add_to_character({**base, "voice": {"audio": voice, "transcript": "corregido a mano"}}, ctx)["character"]["voice"]
    assert add_to_character({**base, "voice": {"audio": voice}}, ctx)["character"]["voice"] == old
    changed = add_to_character({**base, "voice": {"audio": other}}, ctx)["character"]
    assert changed["voice"] != old and old["referenceAudio"] in {entry["url"] for entry in changed["files"]}


@pytest.mark.parametrize("field, value", [("photos", ["/etc/hostname"]), ("files", ["/api/v1/uploads/../x.glb"]), ("files", ["https://example.com/a.glb"]),
                                          ("voice", {"audio": "/etc/hostname"}), ("models3d", {"head": "x"}), ("rare", 1)])
def test_a_bad_field_is_refused_before_anything_is_saved(space, field, value):
    root, ctx = space
    with pytest.raises(CharacterCreateError):
        add_to_character({"workspace": "serie", "name": "Leo", field: value}, ctx)
    assert not read_character_kit_library(str(root / "serie"))["kits"]


def test_an_edit_survives_when_another_character_was_saved_meanwhile(space):
    _root, ctx = space
    leo = add_to_character({"workspace": "serie", "name": "Leo"}, ctx)
    add_to_character({"workspace": "serie", "name": "Ana"}, ctx)
    edit = {"workspace": "serie", "baseRevision": leo["revision"], "personality": "Serio"}
    with pytest.raises(CharacterCreateError):
        update_character("leo", edit, ctx)
    saved = update_character("leo", {**edit, "kitRevision": leo["character"]["revision"]}, ctx)
    assert saved["character"]["personality"] == "Serio"
    with pytest.raises(CharacterCreateError):   # Leo itself changed since
        update_character("leo", {**edit, "kitRevision": leo["character"]["revision"]}, ctx)


# ---------------------------------------------------------------- the library document

def test_the_library_keeps_files_and_refuses_what_is_not_one():
    files = [{"url": f"/api/v1/uploads/{index}.glb", "kind": "model3d", "name": f"{index}.glb"} for index in range(30)]
    assert len(normalize_character_kit({"id": "leo", "name": "Leo", "files": files})["files"]) == 30
    for bad in ("x", [{"url": "/etc/passwd"}], [{"url": "/api/v1/uploads/a.exe"}], [files[0], files[0]], [files[0]] * (MAX_FILES + 1)):
        with pytest.raises(ValueError):
            stored_files(bad)
    row = character_reference({"id": "leo", "name": "Leo", "files": files[:2]}, "serie", "/nowhere", {})
    assert [entry["name"] for entry in row["files"]] == ["0.glb", "1.glb"]


# ---------------------------------------------------------------- a folder

def _folder(root: Path) -> list[dict]:
    upload = Uploads(root)
    return [{"name": "Rosa.png", "url": upload(_photo, ".png")}, {"name": "Rosa favorita.png", "url": upload(_photo, ".png", (9, 9, 9))},
            {"name": "Rosa.wav", "url": upload(_tone, ".wav", 4)}, {"name": "Rosa_busto.glb", "url": upload(_glb, ".glb")},
            {"name": "Rosa modelo.glb", "url": upload(_glb, ".glb", b"m")},
            {"name": "Rosa.txt", "url": upload(lambda path: path.write_text("Lleva gafas.\nPelo corto.", encoding="utf-8"), ".txt")},
            {"name": "Leo/IMG_1.png", "url": upload(_photo, ".png", (1, 80, 9))}, {"name": "IMG_77.png", "url": upload(_photo, ".png", (80, 1, 9))}]


def test_a_folder_becomes_its_people_with_everything_in_place(space):
    root, ctx = space
    files = _folder(root)
    plan = import_characters({"workspace": "serie", "dryRun": True, "files": [{"name": item["name"]} for item in files]}, ctx)
    assert [person["name"] for person in plan["people"]] == ["Leo", "Rosa"] and plan["unassigned"] == [{"name": "IMG_77.png", "reason": "no_person_name"}]
    assert not read_character_kit_library(str(root / "serie"))["kits"]
    done = import_characters({"workspace": "serie", "files": files, "personKind": "real", "language": "spanish",
                              "people": [{"name": "rosa", "personality": "Siempre bromea"}, {"name": "Nadia", "lookNotes": "Aún sin fotos"}]}, ctx)
    assert done["counts"] == {"created": 3, "updated": 0, "unchanged": 0, "failed": 0}
    rosa = _kit(root, "rosa")
    assert len(rosa["portraitPhotos"]) == 2 and rosa["favoritePicture"] in rosa["portraitPhotos"] and rosa["personKind"] == "real"
    assert rosa["voice"]["transcript"] == "hola a todos" and rosa["voice"]["language"] == "spanish"
    assert "bust" in rosa["models3d"] and "body" not in rosa["models3d"] and rosa["files"][0]["name"] == "Rosa modelo.glb"
    assert rosa["lookNotes"] == "Lleva gafas. Pelo corto." and rosa["personality"] == "Siempre bromea"
    assert set(read_character_kit_library(str(root / "serie"))["kits"]) == {"rosa", "leo", "nadia"}


def test_importing_the_folder_again_adds_nothing_and_the_plan_says_what_needs_no_upload(space):
    root, ctx = space
    files = _folder(root)
    import_characters({"workspace": "serie", "files": files}, ctx)
    again = import_characters({"workspace": "serie", "files": files}, ctx)
    assert again["counts"] == {"created": 0, "updated": 0, "unchanged": 2, "failed": 0}
    named = []
    for item in files:
        raw = (root / "uploads" / item["url"].rsplit("/", 1)[-1]).read_bytes()
        named.append({"name": item["name"], "size": len(raw), "sha256": hashlib.sha256(raw).hexdigest()})
    plan = import_characters({"workspace": "serie", "dryRun": True, "files": named}, ctx)
    rosa = next(person for person in plan["people"] if person["name"] == "Rosa")
    assert set(rosa["have"]) == {"Rosa.png", "Rosa favorita.png", "Rosa_busto.glb", "Rosa modelo.glb"}


def test_a_recording_kept_as_a_file_keeps_the_name_the_user_gave_it(space):
    root, ctx = space
    files = [{"name": "Rosa_voz.wav", "url": Uploads(root)(_tone, ".wav", 1)}]
    person = import_characters({"workspace": "serie", "files": files}, ctx)["people"][0]
    assert person["warnings"][0]["code"] == "voice_unusable" and _kit(root, "rosa")["files"][0]["name"] == "Rosa_voz.wav"


def test_importing_again_with_one_more_note_adds_only_that_note(space):
    root, ctx = space
    upload = Uploads(root)
    files = [{"name": f"Rosa/{index}.txt", "url": upload(lambda path, words: path.write_text(words, encoding="utf-8"), ".txt", words)}
             for index, words in enumerate(("Le gusta el té.", "Tiene un perro."))]
    import_characters({"workspace": "serie", "files": files[:1]}, ctx)
    import_characters({"workspace": "serie", "files": files}, ctx)
    assert _kit(root, "rosa")["lookNotes"] == "Le gusta el té. Tiene un perro."


def test_the_kind_of_the_whole_import_never_changes_a_person_who_has_one(space):
    root, ctx = space
    add_to_character({"workspace": "serie", "name": "Rosa", "personKind": "inspired"}, ctx)
    request = {"workspace": "serie", "personKind": "real", "replace": True, "people": [{"name": "Rosa"}, {"name": "Leo"}]}
    import_characters(request, ctx)
    assert _kit(root, "rosa")["personKind"] == "inspired" and _kit(root, "leo")["personKind"] == "real"


@pytest.mark.parametrize("wrong", [{"models3d": ["x"]}, {"voice": "x"}, {"photos": 5}, {"lookNotes": 3}])
def test_a_wrong_type_is_refused_before_anyone_is_saved(space, wrong):
    root, ctx = space
    with pytest.raises(CharacterCreateError):
        import_characters({"workspace": "serie", "people": [{"name": "Ana"}, {"name": "Rosa", **wrong}]}, ctx)
    assert not read_character_kit_library(str(root / "serie"))["kits"]


def test_one_bad_file_only_fails_its_own_person(space):
    root, ctx = space
    done = import_characters({"workspace": "serie", "files": [{"name": "Leo.png", "url": "/api/v1/uploads/gone.png"},
                                                              {"name": "Ana.png", "url": Uploads(root)(_photo, ".png")}]}, ctx)
    assert [(person["name"], person["status"]) for person in done["people"]] == [("Ana", "created"), ("Leo", "failed")]
    assert "not found" in done["people"][1]["error"]


# ---------------------------------------------------------------- making the face again

def test_drawing_the_face_again_keeps_what_the_person_added(tmp_path):
    from services.blob_face import save_face_kit
    made = save_face_kit(str(tmp_path), "serie", {}, name="Leo", kit_id="leo")
    library = read_character_kit_library(str(tmp_path))
    photo = f"/api/v1/uploads/{'a' * 32}.png"
    voice = {"provider": "local", "model": "voxcpm2_base", "voiceId": "reference", "name": "Leo", "referenceAudio": "/api/v1/uploads/v.wav",
             "transcript": "hola", "language": "spanish"}
    pose = {"id": "salto", "name": "salto", "source": "/api/v1/file/salto.png?workspace=serie"}
    mine = {**library["kits"]["leo"], "name": "Leo el Grande", "voice": voice, "portraitPhotos": [photo], "favoritePicture": photo, "personality": "Serio",
            "files": [{"url": "/api/v1/uploads/x.glb", "kind": "model3d", "name": "x.glb"}]}
    mine["poses"] = {**mine["poses"], "salto": pose}
    patch_character_kit(str(tmp_path), "leo", mine, base_revision=library["revision"])
    save_face_kit(str(tmp_path), "serie", {}, name="Leo face", kit_id="leo", keep_name=True)
    kit = read_character_kit_library(str(tmp_path))["kits"]["leo"]
    for key in ("name", "voice", "portraitPhotos", "favoritePicture", "personality", "files"):
        assert kit[key] == normalize_character_kit(mine)[key], key
    assert kit["poses"]["salto"]["source"] == pose["source"] and set(made["poses"]) <= set(kit["poses"])


# ---------------------------------------------------------------- the doors

def test_http_and_mcp_reach_the_same_operation(space):
    from routers.character_create import create_character_create_router
    root, ctx = space
    app = FastAPI()
    app.include_router(create_character_create_router(workspace_dir=ctx.workspace_dir, list_workspaces=lambda: [{"name": "serie"}],
                                                      uploads_dir=lambda: ctx.uploads_dir, transcribe=ctx.transcribe))
    client = TestClient(app)

    def request(method, path, body=None, **_extra):
        answer = client.request(method, path, json=body)
        assert answer.status_code == 200, answer.text
        return answer.json()

    url = Uploads(root)(_photo, ".png")
    assert RUNNERS["characters.add"]({"workspace": "serie", "name": "Leo", "photos": [url]}, request)["created"]
    done = RUNNERS["characters.import"]({"workspace": "serie", "files": [{"name": "Leo.png", "url": url}, {"name": "Ana.png", "url": url}]}, request)
    assert done["counts"]["created"] == 1 and done["counts"]["unchanged"] == 1
    assert client.post("/api/v1/character-kits/add", json={"workspace": "otro", "name": "Leo"}).status_code == 404
    for name in ("characters.add", "characters.import"):
        json.dumps(OPERATIONS[name][0])
        assert len(OPERATIONS[name][3]) < 2500


def test_the_folder_script_shows_a_plan_then_saves_and_sends_nothing_twice(space, tmp_path, capsys, monkeypatch):
    import importlib.util

    from routers.character_create import create_character_create_router
    root, ctx = space
    spec = importlib.util.spec_from_file_location("import_characters", Path(__file__).parents[1] / "scripts" / "import_characters.py")
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    app = FastAPI()
    app.include_router(create_character_create_router(workspace_dir=ctx.workspace_dir, list_workspaces=lambda: [{"name": "serie"}],
                                                      uploads_dir=lambda: ctx.uploads_dir, transcribe=ctx.transcribe))
    client, upload = TestClient(app), Uploads(root)

    class Server:
        sent: list[str] = []

        def __init__(self, *_args):
            pass

        def post(self, path, body):
            answer = client.post(path, json=body)
            assert answer.status_code == 200, answer.text
            return answer.json()

        def upload(self, file):
            self.sent.append(file.name)
            return upload(lambda target: shutil.copyfile(file, target), file.suffix)
    monkeypatch.setattr(script, "Server", Server)
    family = tmp_path / "family"
    (family / "Leo").mkdir(parents=True)
    _photo(family / "Rosa.png")
    _photo(family / "Leo" / "IMG_1.png", (1, 2, 3))
    _photo(family / "IMG_9.png", (7, 7, 7))
    people = tmp_path / "people.json"
    people.write_text(json.dumps([{"name": "Rósa", "personality": "Siempre bromea", "fileNames": ["IMG_9.png"], "favoritePicture": "IMG_9.png"}]), encoding="utf-8")
    command = [str(family), "--workspace", "serie", "--people", str(people)]
    assert script.main(command) == 0 and not Server.sent and "Nothing was changed" in capsys.readouterr().out
    assert script.main([*command, "--apply"]) == 0 and sorted(Server.sent) == ["IMG_1.png", "IMG_9.png", "Rosa.png"]
    rosa = _kit(root, "rosa")
    assert len(rosa["portraitPhotos"]) == 2 and rosa["personality"] == "Siempre bromea" and rosa["personKind"] == "real"
    Server.sent.clear()
    assert script.main([*command, "--apply"]) == 0 and Server.sent == ["IMG_9.png"]   # only the picture named as favorite
    again = capsys.readouterr().out
    assert again.count("unchanged") == 2 and "note:" not in again
