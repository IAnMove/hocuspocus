"""A Character Kit cutout talks in Video 3D: pose, mouth per cue, blink and its line's audio."""
from __future__ import annotations

import pytest
from fastapi import HTTPException

from services.character_kit_library import write_character_kit_library
from services.world3d_scenes import _write, inspect_scene
from services.world3d_talk import TalkError, apply_talk, blink_times, kit_state, talk_block
from services.world3d_template_commands import command_catalog, execute_command


def asset(name, review="approved"):
    return {"id": name, "name": name, "source": f"/api/v1/file/kits/lola/{name}.png?workspace=studio", "reviewState": review,
            "width": 400, "height": 800}


def kit(**extra):
    return {"id": "lola", "name": "Lola", "style": "cutout", "base": asset("base"), "poses": {"wave": asset("wave", "pending")},
            "mouth": {"closed": asset("m-closed"), "wide": asset("m-wide"), "round": asset("m-round"), "small": asset("m-small", "rejected")},
            "eyes": {"blink": asset("blink")},
            "anchors": {"base": {"mouth": {"offsetX": 1, "offsetY": -19, "scale": 0.06, "rotation": 0},
                                 "mouthStates": {"round": {"offsetX": 1, "offsetY": -18, "scale": 0.07, "rotation": 0}},
                                 "eyes": {"offsetX": 0, "offsetY": -27, "scale": 0.1, "rotation": 0}}}, **extra}


LINES = [{"start": 1.0, "cues": [{"start": 0, "end": 0.2, "value": "D"}, {"start": 0.2, "end": 0.4, "value": "E"},
                                 {"start": 0.4, "end": 0.6, "value": "X"}, {"start": 0.6, "end": 0.6, "value": "D"}],
          "audio": "/api/v1/file/voices/lola-0.wav?workspace=studio"},
         {"start": 3.5, "cues": [{"start": 0, "end": 0.3, "value": "B"}]}]


def test_cues_become_the_kit_drawings_with_its_own_mapping_and_fallbacks():
    mouths = {"closed": "c", "wide": "w", "round": "r"}
    assert [kit_state(sound, None, mouths) for sound in ("D", "E", "X", "A", "C", "B")] == ["wide", "round", "closed", "closed", "wide", ""]
    assert kit_state("D", {"A": "round"}, mouths) == "round", "the kit's own mapping wins"


def test_the_talk_block_uses_approved_art_anchors_and_shifted_cues():
    talk = talk_block(kit(), LINES, duration=8)
    assert talk["base"].endswith("/base.png?workspace=studio")
    assert set(talk["mouths"]) == {"closed", "wide", "round"}, "rejected drawings stay out"
    assert talk["cues"] == [{"start": 1.0, "end": 1.2, "state": "wide"}, {"start": 1.2, "end": 1.4, "state": "round"},
                            {"start": 1.4, "end": 1.6, "state": "closed"}], "times move by the line start; no drawing for B"
    assert talk["rest"] == "closed" and talk["mouth"]["scale"] == 0.06 and talk["mouthAnchors"] == {"round": kit()["anchors"]["base"]["mouthStates"]["round"]}
    assert talk["blink"]["anchor"]["offsetY"] == -27 and talk["blinks"] == blink_times("lola", 8) and 0.9 <= talk["blinks"][0] <= 2.5
    assert all(2.6 <= b - a <= 4.6 for a, b in zip(talk["blinks"], talk["blinks"][1:]))
    firsts = {blink_times(f"kit-{n}", 30)[0] for n in range(6)}
    assert len(firsts) > 1, "faces of one scene must not all blink at the same frame"
    assert blink_times("lola", 30) == blink_times("lola", 30), "still deterministic per seed"
    assert "blink" not in talk_block(kit(), LINES, blink=False)
    own = kit(); own["anchors"]["base"]["blinkSource"] = "/api/v1/file/kit-lola-base-blink-1.png?workspace=cast"
    assert talk_block(own, LINES)["blink"]["source"] == own["anchors"]["base"]["blinkSource"], "the pose's own closed eyes"
    covered = kit()
    covered["anchors"]["base"]["blink"] = False
    assert "blink" not in talk_block(covered, LINES), "a pose in sunglasses keeps its eyes still"
    with pytest.raises(TalkError) as pending:
        talk_block(kit(), LINES, pose="wave")
    assert pending.value.code == "pose_not_ready"
    with pytest.raises(TalkError) as silent:
        talk_block(kit(mouth={}), LINES)
    assert silent.value.code == "mouths_not_ready"


def test_applying_binds_the_screen_and_replaces_only_that_objects_tracks():
    document = {"duration": 6, "soundtrack": [{"id": "music", "audio": {"workspaceId": "studio", "filename": "m.mp3", "url": "/api/v1/file/m.mp3"},
                                               "start": 0, "offset": 0, "gain": 0.4},
                                              {"id": "talk-hero-7", "audio": {"workspaceId": "studio", "filename": "old.wav", "url": "/x"},
                                               "start": 0, "offset": 0, "gain": 1}],
                "slots": [{"id": "hero", "slot": "subject_1", "media": "image", "sourceUrl": "", "screen": {"poseSequence": [{}], "fit": "contain"}}]}
    slot = document["slots"][0]
    result = apply_talk(document, slot, kit(), LINES, workspace="studio")
    assert slot["sourceUrl"] == slot["screen"]["sourceUrl"] == result["talk"]["base"]
    assert slot["screen"]["media"] == "image" and slot["screen"]["fit"] == "contain" and "poseSequence" not in slot["screen"]
    assert slot["character"] == {"id": "lola", "name": "Lola"}
    assert [track["id"] for track in document["soundtrack"]] == ["music", "talk-hero-0"]
    assert document["soundtrack"][1]["audio"] == {"workspaceId": "studio", "filename": "lola-0.wav", "url": LINES[0]["audio"]}
    assert document["soundtrack"][1]["start"] == 1.0 and result["tracks"] == ["talk-hero-0"] and result["cues"] == 3
    with pytest.raises(TalkError) as model:
        apply_talk(document, {"id": "bot", "media": "model3d"}, kit(), LINES, workspace="studio")
    assert model.value.code == "not_a_cutout"
    with pytest.raises(TalkError):
        apply_talk(document, slot, kit(), [{"start": 0, "cues": [], "audio": "https://example.com/a.wav"}], workspace="studio")


def test_the_mcp_operation_talks_by_object_id_with_a_revision(tmp_path):
    root = lambda workspace: str(tmp_path / workspace)
    (tmp_path / "studio").mkdir()
    write_character_kit_library(root("studio"), {"version": 1, "activeId": "lola", "kits": {"lola": kit()}}, base_revision=0)
    _write("studio", "w3d-talk00000000", {"revision": 1, "templateId": "t", "warnings": [], "document": {
        "duration": 6, "camera": {}, "slots": [{"id": "hero", "slot": "subject_1", "media": "image", "sourceUrl": ""}]}}, root)
    assert "world3d.scene.talk" in {item["name"] for item in command_catalog() if item["mutation"]}
    arguments = {"version": 1, "intent_id": "talk-1", "input": {"workspace": "studio", "scene_id": "w3d-talk00000000", "base_revision": 1,
                                                                "object_id": "hero", "kit_id": "lola", "lines": LINES}}
    reply = execute_command("world3d.scene.talk", arguments, root)
    scene = reply["result"]["scene"]
    assert scene["revision"] == 2 and scene["talk"] == {"objectId": "hero", "cues": 3, "mouths": ["closed", "round", "wide"],
                                                        "blinks": len(blink_times("lola", 6)), "tracks": ["talk-hero-0"]}
    stored = inspect_scene("studio", "w3d-talk00000000", root)
    assert stored["document"]["slots"][0]["screen"]["talk"]["cues"][0]["state"] == "wide"
    assert execute_command("world3d.scene.talk", arguments, root)["replayed"] is True
    with pytest.raises(HTTPException) as stale:
        execute_command("world3d.scene.talk", {**arguments, "intent_id": "talk-2"}, root)
    assert stale.value.status_code == 409
    with pytest.raises(HTTPException) as missing:
        execute_command("world3d.scene.talk", {**arguments, "intent_id": "talk-3",
                                               "input": {**arguments["input"], "base_revision": 2, "kit_id": "nobody"}}, root)
    assert missing.value.status_code == 404 and missing.value.detail["code"] == "unknown_kit"


def test_a_talk_with_no_cues_says_so(tmp_path):
    """A mouth that never moves is usually audio.mouth_cues having failed upstream; the reply must not look fine."""
    root = lambda workspace: str(tmp_path / workspace)
    (tmp_path / "studio").mkdir()
    write_character_kit_library(root("studio"), {"version": 1, "activeId": "lola", "kits": {"lola": kit()}}, base_revision=0)
    _write("studio", "w3d-talk00000001", {"revision": 1, "templateId": "t", "warnings": [], "document": {
        "duration": 6, "camera": {}, "slots": [{"id": "hero", "slot": "subject_1", "media": "image", "sourceUrl": ""}]}}, root)
    arguments = {"version": 1, "intent_id": "talk-empty", "input": {"workspace": "studio", "scene_id": "w3d-talk00000001", "base_revision": 1,
                                                                    "object_id": "hero", "kit_id": "lola", "lines": [{"start": 0, "cues": []}]}}
    scene = execute_command("world3d.scene.talk", arguments, root)["result"]["scene"]
    assert scene["talk"]["cues"] == 0 and "talk_no_cues" in scene["warnings"]


def test_a_cue_that_is_not_start_end_value_with_a_mouth_sound_is_refused():
    for bad, words in (({"start": 0, "end": 0.2, "value": "Z"}, "'Z' is not a mouth sound"), ("D", "is not an object"),
                       ({"start": 0.3, "end": 0.1, "value": "D"}, "ends (0.1 s) before it starts")):
        with pytest.raises(TalkError) as refused:
            talk_block(kit(), [{"start": 0, "cues": [bad]}])
        assert refused.value.code == "invalid_cue" and words in str(refused.value) and "Rhubarb letter" in str(refused.value)
    assert talk_block(kit(), [{"start": 0, "cues": [{"start": 0, "end": 0.2, "value": "rest"}]}])["cues"][0]["state"] == "closed", \
        "a phonetic name is a sound too"


def test_explicit_phonetic_visemes_are_not_rhubarb_letter_codes():
    mouths = {**kit()["mouth"], "bite": asset("bite"), "medium": asset("medium"), "pucker": asset("pucker")}
    cues = [{"start": i, "end": i + .5, field: sound}
            for i, (field, sound) in enumerate((("viseme", "A"), ("viseme", "E"), ("viseme", "F"),
                                                ("value", "A"), ("value", "E"), ("shape", "F")))]
    result = talk_block(kit(mouth=mouths), [{"cues": cues}])
    assert [cue["state"] for cue in result["cues"]] == ["wide", "medium", "bite", "closed", "round", "pucker"]


def test_a_mouth_patch_from_an_older_drawing_is_not_used():
    patch = {**asset("mouth"), "facePatch": {"poseId": "base", "poseSource": "old.png"}}
    with pytest.raises(TalkError) as error:
        talk_block(kit(mouth={"wide": patch}), LINES)
    assert error.value.code == "mouths_not_ready"


def test_replacing_one_speakers_audio_preserves_a_longer_object_id():
    document = {"duration": 6, "soundtrack": [{"id": "talk-hero-2-0"}, {"id": "talk-hero-0"}]}
    apply_talk(document, {"id": "hero", "media": "image"}, kit(), LINES, workspace="studio")
    assert [track["id"] for track in document["soundtrack"]] == ["talk-hero-2-0", "talk-hero-0"]


@pytest.mark.parametrize("count, voices", [(3, 1), (4, 3)])
def test_suggested_group_publishes_with_the_right_speakers_and_listeners(tmp_path, count, voices):
    """Publishing a group compiles its real scene template through ui/node_modules/tsx."""
    from services.series_shot3d import build_scene

    def call(tool, args):
        return execute_command(tool, args, lambda workspace: str(tmp_path))

    found = call("world3d.templates.suggest", {"version": 1, "input": {
        "workspace": "studio", "speakers": voices, "cast_size": count}})
    card = found["result"]["templates"][0]
    people = {f"actor{i}": kit(id=f"actor{i}", base=asset(f"hero{i}")) for i in range(count)}
    kits = write_character_kit_library(str(tmp_path), {"version": 1, "activeId": "actor0", "kits": people}, base_revision=0)["kits"]
    cast = [{"characterId": cid, "objectId": slot} for cid, slot in zip(people, card["castSlots"])]
    shot = {"id": "a", "scene3d": {"template": card["id"], "cast": cast}}
    lines = [{"characterId": entry["characterId"], "start": i, "filename": f"line{i}.wav",
              "cues": [{"start": 0, "end": .4, "viseme": "A"}]} for i, entry in enumerate(cast[:voices])]
    result = build_scene(call, "studio", "job", shot, lines, 6, kits, {cid: cid for cid in people}, ValueError, root=str(tmp_path))
    slots = {slot["id"]: slot for slot in result["document"]["slots"]}
    assert len(cast) == count and len(result["document"]["soundtrack"]) == voices
    for i, entry in enumerate(cast):
        slot = slots[entry["objectId"]]
        assert slot["sourceUrl"] == asset(f"hero{i}")["source"]
        talk = slot.get("screen", {}).get("talk")
        if i < voices:
            assert talk["cues"] == [{"start": i, "end": i + .4, "state": "wide"}]
        else:
            assert not talk


def test_scene_talk_uses_the_requested_kit_revision_and_never_falls_forward(tmp_path):
    from services.character_kit_library import patch_character_kit
    root = lambda workspace: str(tmp_path / workspace)
    folder = root("studio")
    first = patch_character_kit(folder, "lola", kit(), base_revision=0)
    pinned = first["kits"]["lola"]["revision"]
    patch_character_kit(folder, "lola", kit(base=asset("updated")), base_revision=1)
    _write("studio", "w3d-talk00000000", {"revision": 1, "templateId": "t", "warnings": [], "document": {
        "duration": 6, "camera": {}, "slots": [{"id": "hero", "slot": "subject_1", "media": "image", "sourceUrl": ""}]}}, root)
    data = {"workspace": "studio", "scene_id": "w3d-talk00000000", "base_revision": 1, "object_id": "hero",
            "kit_id": "lola", "lines": LINES}
    for revision, code in [(True, "invalid_kit_revision"), (100, "kit_revision_missing")]:
        with pytest.raises(HTTPException) as error:
            execute_command("world3d.scene.talk", {"version": 1, "intent_id": f"bad-{revision}",
                            "input": {**data, "kit_revision": revision}}, root)
        assert error.value.detail["code"] == code
    result = execute_command("world3d.scene.talk", {"version": 1, "intent_id": "pinned",
                             "input": {**data, "kit_revision": pinned}}, root)
    assert result["result"]["scene"]["document"]["slots"][0]["sourceUrl"] == asset("base")["source"]
