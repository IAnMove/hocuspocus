"""Small local writers must preserve a line anchor, including during a revision."""
from __future__ import annotations

import json

import pytest

from scripts.anime import phrases
from scripts.anime.transport import LocalAPI
from scripts.direct_anime import _script, parser


def _mock(monkeypatch, responses):
    queue = iter(responses)
    history = []

    def complete(self, path, body):
        history.append(body["messages"])
        obj = next(queue)
        return {"choices": [{"message": {"content": json.dumps(obj)}}]}

    monkeypatch.setattr(LocalAPI, "post", complete)
    return history


def _args(folder, options):
    return parser().parse_args([*options, "--model", "local", "--llm", "http://127.0.0.1:8080/v1",
                                "--out", str(folder)])


def test_required_words_compare_whole_words_spacing_and_unicode():
    assert phrases.contains("¡MIRA   al cielo!", "mira al cielo")
    assert phrases.contains("¡Que venga Dari\u0301o!", "Darío")
    assert phrases.contains("¡La caja (azul)!", "la caja (azul)")
    assert not phrases.contains("Marea", "mar")
    assert not phrases.contains("¡Amar!", "mar")
    assert not phrases.contains("Tire la caja.", "tiré la caja")


@pytest.mark.parametrize("entries", [
    [("0", "hoy")], [("21", "hoy")], [("1.0", "hoy")], [("1", "x" * 57)],
    [("1", " ")], [("1", "\nhola")], [("1", "...")], [("1", "a"), ("1", "b")],
])
def test_bad_marks_are_rejected_before_loading_a_model(entries):
    with pytest.raises(ValueError, match="must-say"):
        phrases.requested(entries, storyboard=True, revise=None)


def test_unsupported_mark_never_calls_the_local_writer(monkeypatch, tmp_path):
    history = _mock(monkeypatch, [])
    for options in [
        ["--idea", "Skating"],
        ["--idea", "A: Hola\nB: Adiós", "--storyboard"],
        ["--example", "anime-sky", "--revise", "background", "--note", "Later"],
        ["--example", "anime-sky", "--revise", "voice-02", "--note", "Later"],
    ]:
        args = _args(tmp_path, [*options, "--must-say", "3", "mar"])
        with pytest.raises(ValueError, match="must-say"):
            _script(args)
    assert history == []


def test_rewrite_only_the_missed_anchor_then_direct_what_will_be_heard(monkeypatch, tmp_path):
    history = _mock(monkeypatch, [
        {"title": "Cielo", "set": "coast", "weather": "still", "light": "night",
         "arrival": "none", "event": "aurora"},
        {"lines": ["A: ¿Dónde?", "B: ¡Mira al cielo!", "A: ¿Se devuelve?", "B: No."]},
        {"text": "No. Ya tiré la cajada."},
        {"text": "No, ya tiré la caja."},
        {"place": "A wooden pier", "reveal": 3, "beats": ["ask", "quiet", "wonder", "joy"]},
    ])
    spec = _script(_args(tmp_path, ["--idea", "La aurora", "--storyboard", "--must-say", "4", "la caja",
                                    "--must-say", "2", "mira al cielo"]))
    lines = spec["story"]["lines"]
    assert len(history) == 5
    assert "mustSay" in history[1][-1]["content"]
    assert "la caja" in history[2][0]["content"]
    assert "la caja" in history[3][-1]["content"]
    assert "tiré la caja" in history[-1][-1]["content"]
    assert [row["text"] for row in lines] == ["¿Dónde?", "¡Mira al cielo!", "¿Se devuelve?", "No, ya tiré la caja."]
    assert json.loads((tmp_path / "dialogue.json").read_text())["lines"][-1] == {
        "who": "B", "text": "No, ya tiré la caja."}
    assert [call["stage"] for call in json.loads((tmp_path / "writer.json").read_text())["calls"]] == [
        "setting", "dialogue", "voice-04", "voice-04", "acting"]


def test_missed_anchor_never_records_a_bad_take(monkeypatch, tmp_path):
    from scripts.direct_anime import direct

    history = _mock(monkeypatch, [{"text": "No hay nada."}, {"text": "No cabe."}])
    folder = tmp_path / "project"
    args = _args(folder, ["--example", "anime-sky", "--revise", "voice-04", "--note", "Mention it",
                          "--must-say", "4", "la caja", "--voices", "cpu"])
    with pytest.raises(ValueError, match="la caja"):
        direct(args)
    assert len(history) == 2 and not (folder / "media").exists()
    assert not (folder / "story.json").exists()
    assert (folder / "writer.json").is_file()


@pytest.mark.parametrize(("brief", "roles"), [
    ("Seis turnos en orden A B A B B A. Ella saluda.", "ABABBA"),
    ("Orden de turnos: B, A, B, A", "BABA"),
    ("They speak in order B A A B!", "BAAB"),
    ("Seis turnos en orden A B A B A B, con humor y cariño.", "ABABAB"),
    ("Turn order: B, A, B, A, then cut.", "BABA"),
    ("En orden B A: una pregunta y una respuesta.", "BA"),
    ("En orden A, B, C.", ""),
    ("Turn order: B, A, B, C, then cut.", ""),
    ("Turn order: A, B, B, A\r\nMorning.", "ABBA"),
    ("Un andén.\nB: Señala el cartel\nA. Le hace gracia", "BA"),
    ("En orden alfabético van Ana y Bea. Luego A y B salen.", ""),
    ("Las puertas se abren en orden A B C.", ""),
])
def test_an_explicit_role_order_in_a_paragraph_is_a_contract(brief, roles):
    from scripts.anime.writer import turn_order

    assert turn_order(brief) == list(roles)


def test_validate_order_before_contacting_the_local_writer(monkeypatch, tmp_path):
    history = _mock(monkeypatch, [])
    for brief in ("En orden A B.\nB: Oh\nA: Eh", "En orden A B. En orden A B A.", "En orden " + "A B " * 11):
        with pytest.raises(ValueError, match="turn"):
            _script(_args(tmp_path, ["--idea", brief, "--storyboard"]))
    with pytest.raises(ValueError, match="must-say"):
        _script(_args(tmp_path, ["--idea", "En orden A B.", "--storyboard", "--must-say", "3", "mar"]))
    assert history == []


def test_a_cast_list_from_a_small_writer_cannot_move_a_required_phrase(monkeypatch, tmp_path):
    names = {"A": "Miranda", "B": "Dani"}
    raw = {"idea": "Un vagón. En orden A B A B.", "cast": {a: {"name": n} for a, n in names.items()}}
    source = tmp_path / "brief.json"
    source.write_text(json.dumps(raw))
    dialogue = ["A: ¿Dónde está mi billete?", "B: ¡Mira!", "A: Solo veo el cielo.", "B: En la ventana."]
    history = _mock(monkeypatch, [
        {"title": "Viaje", "set": "carriage", "light": "dawn", "weather": "still", "event": "none", "arrival": "none"},
        {"lines": ["A: Miranda", "B: Dani", *dialogue]},
        {"place": "Rolling hills", "reveal": 4, "beats": ["ask", "quiet", "wonder", "joy"]},
    ])
    spec = _script(_args(tmp_path, [str(source), "--storyboard", "--must-say", "4", "la ventana"]))
    assert [r["text"] for r in spec["story"]["lines"]] == [row[3:] for row in dialogue]
    assert len(history) == 3 and json.loads(history[1][-1]["content"])["turns"] == list("ABAB")


def test_a_wrong_length_or_order_is_not_silently_truncated():
    from scripts.anime.writer import dialogue

    names = {"A": "Miranda", "B": "Dani"}
    script = {"title": "Viaje", "lines": ["A: Miranda", "B: Dani", "B: Deprisa.", "A: ¿Eh?"]}
    with pytest.raises(ValueError, match="turns"):
        dialogue(script, "AB", names)
    with pytest.raises(ValueError, match="turns"):
        dialogue(script, "BA", {**names, "B": "Daniel"})
    assert len(dialogue(script, "ABBA", names)["lines"]) == 4
    assert len(dialogue(script, (), names)["lines"]) == 4


def _prior(tmp_path):
    """Reuse the last of two locations, with a specific painting, voice and costume."""
    old = {"workspace": "film", "format": "portrait", "seed": 500, "artTakes": {"background2": 3, "detail2": 2},
           "cast": {"A": {"name": "Maia", "voice": "serena", "design": {"hair": "bob"}},
                    "B": {"name": "Teo", "look": "scholar", "voice": "ryan"}},
           "set": "coast", "story": {
               "title": "Amanece", "place": "A lighthouse", "light": "night",
               "lines": [{"who": "A", "text": "No se ve."}, {"who": "B", "text": "¡Al tejado!"},
                         {"who": "A", "text": "¿Lo oyes?"}, {"who": "B", "text": "Por fin."}],
               "changes": [{"set": "roof", "line": 3, "place": "Old bricks", "light": "dawn",
                            "weather": "petals", "detail": "A red radio.", "entrance": {"B": "walk"}}],
               "effects": [{"line": 4, "kind": "whale"}]}}
    src = tmp_path / "previous.json"
    src.write_text(json.dumps(old))
    return src, old


@pytest.mark.parametrize("resume", [False, True])
def test_an_acting_failure_leaves_a_playable_draft_with_the_validated_dialogue(monkeypatch, tmp_path, resume):
    from services.anime_script import plan

    source, old = _prior(tmp_path)
    setup = {"title": "Velas", "set": "coast", "arrival": "B", "light": "night", "weather": "still", "event": "none"}
    invalid = {"title": "Otro", "reveal": 1, "event": "none", "beats": ["quiet"]}
    history = _mock(monkeypatch, [*([] if resume else [setup]), {"lines": ["A: ¿Dónde?", "B: ¡Allí!"]},
                                 invalid, invalid])
    options = ["--idea", "En orden A B, con humor.", "--storyboard", "--must-say", "2", "allí"]
    if resume:
        options += ["--continue-from", str(source)]
    with pytest.raises(ValueError, match="Invalid acting"):
        _script(_args(tmp_path, options))
    assert json.loads(history[0 if resume else 1][-1]["content"])["turns"] == ["A", "B"]
    assert not (tmp_path / "story.json").exists() and not (tmp_path / "media").exists()
    draft = json.loads((tmp_path / "draft.json").read_bytes())
    assert "assets" not in draft
    shot = plan(draft)
    assert [r["text"] for r in shot["story"]["lines"]] == ["¿Dónde?", "¡Allí!"]
    assert "detail" not in draft["story"] and "moment" not in draft["story"]
    if resume:
        assert shot["set"] == "roof" and shot["cast"] == plan(old)["cast"]
        assert draft["story"]["place"] == "Old bricks" and draft["story"]["opening"] == "continue"
        assert draft["artTakes"]["background"] == 3 and draft["story"]["light"] == "dawn"
    else:
        assert shot["set"] == "coast" and draft["story"]["entrance"] == {"B": "run"}


def test_a_failed_storyboard_requirement_does_not_publish_a_draft(monkeypatch, tmp_path):
    source, _ = _prior(tmp_path)
    _mock(monkeypatch, [{"lines": ["A: ¿Ahora?", "B: No."]}, {"text": "No."}, {"text": "Mañana."}])
    with pytest.raises(ValueError, match="velas"):
        _script(_args(tmp_path, ["--idea", "En orden A B.", "--continue-from", str(source),
                                 "--storyboard", "--must-say", "2", "velas"]))
    assert not (tmp_path / "draft.json").exists()


@pytest.mark.parametrize("event", ["fireflies", "radio", "none"])
@pytest.mark.parametrize("resume", [False, True])
def test_requested_event_has_priority_over_the_director_and_survives_in_the_draft(
        monkeypatch, tmp_path, resume, event):
    from services.anime_script import plan

    source, _ = _prior(tmp_path)
    idea = "En orden A B, con humor. Se ve el muelle."
    setup = {"title": "Velas", "set": "coast", "arrival": "none", "light": "night", "weather": "still", "event": "whale"}
    direction = {"title": "Otro", "event": "comet"} if resume else {"place": "A wooden pier"}
    history = _mock(monkeypatch, [*([] if resume else [setup]), {"lines": ["A: ¿Dónde?", "B: ¡Allí!"]},
                                 {**direction, "reveal": 1, "beats": ["ask", "joy"]}])
    options = ["--idea", idea, "--storyboard", "--reveal", "2", event, "--must-say", "2", "allí"]
    if resume:
        options += ["--continue-from", str(source)]
    spec = _script(_args(tmp_path, options))
    shot = json.loads(history[-1][-1]["content"])
    if resume:
        assert shot["brief"] == idea and "previous" not in shot
    else:
        assert shot["setting"]["event"] == event
    for output in (spec, json.loads((tmp_path / "draft.json").read_bytes())):
        plan(output)
        story = output["story"]
        assert [r["text"] for r in story["lines"]] == ["¿Dónde?", "¡Allí!"]
        assert ("detail" in story) == (resume and event == "radio")
        if event == "none":
            assert "moment" not in story and story["lines"][1]["shot"] == "reaction"
        else:
            assert story["moment"] == {"kind": event, "line": 2}
            assert all("shot" not in row for row in story["lines"])
    assert "shot" not in json.loads((tmp_path / "dialogue.json").read_bytes())["lines"][1]


def test_invalid_reveal_never_contacts_a_writer(monkeypatch, tmp_path):
    history = _mock(monkeypatch, [])
    for number, event in [("0", "radio"), ("3", "whale"), ("x", "none"), ("1.0", "none"), ("1", "unknown")]:
        args = _args(tmp_path, ["--idea", "En orden A B.", "--storyboard", "--reveal", number, event])
        with pytest.raises(ValueError, match="--reveal"):
            _script(args)
    with pytest.raises(ValueError, match="--reveal"):
        _script(_args(tmp_path, ["--example", "anime-sky", "--reveal", "2", "whale"]))
    assert history == []


def test_a_visual_cue_cannot_fall_after_the_last_spoken_line(monkeypatch, tmp_path):
    source, _ = _prior(tmp_path)
    short = {"lines": ["A: ¿Dónde?", "B: ¡Mira!", "A: ¿En el agua?", "B: Sí."]}
    history = _mock(monkeypatch, [short, short])
    with pytest.raises(ValueError, match="at least 5 lines"):
        _script(_args(tmp_path, ["--idea", "Una señal.", "--storyboard", "--continue-from", str(source),
                                 "--reveal", "5", "signal"]))
    assert len(history) == 2 and not (tmp_path / "draft.json").exists()


def test_continue_from_keeps_the_final_set_and_exact_painting_requests(monkeypatch, tmp_path):
    from services.anime_script import plan

    source, old = _prior(tmp_path)
    history = _mock(monkeypatch, [
        {"lines": ["B: ¿Ahora?", "A: ¡La radio!", "B: Viene de lejos.", "A: ¡La oigo!"]},
        {"title": "Hola", "event": "radio", "beats": ["ask", "wonder", "quiet", "joy"], "reveal": 2},
    ])
    spec = _script(_args(tmp_path, ["--storyboard", "--idea", "En orden B A B A. Suena la radio.",
                                    "--continue-from", str(source), "--must-say", "2", "radio"]))
    assert len(history) == 2  # No new location or painting decision
    brief = json.loads(history[0][1]["content"])
    assert brief["previous"] == ["B: ¡Al tejado!", "A: ¿Lo oyes?", "B: Por fin."]
    assert brief["A"] == "Maia" and brief["B"] == "Teo"
    assert "título" in history[1][0]["content"]
    assert spec["cast"] == plan(old)["cast"] and spec["set"] == "roof"
    assert spec["format"] == "portrait" and spec["artTakes"] == {"background": 3, "detail": 2}
    story = spec["story"]
    assert story["light"] == "dawn" and story["weather"] == "petals" and story["opening"] == "continue"
    assert "entrance" not in story and "effects" not in story
    assert story["moment"] == {"kind": "radio", "line": 2}
    before = {m["key"]: m["command"] for m in plan(old)["media"]}
    after = {m["key"]: m["command"] for m in plan(spec)["media"]}
    assert after["background"] == before["background2"] and after["detail"] == before["detail2"]
    assert json.loads(source.read_text()) == old


def test_continue_sends_neither_art_nor_workspace_and_drops_an_unrelated_insert(monkeypatch, tmp_path):
    src, old = _prior(tmp_path)
    old["assets"] = {"background2": "real-photo.png", "takes": ["audio.wav"] * 4}
    old["workspace"] = "private-workspace"
    old["language"] = "en"
    old["story"]["changes"][0]["detail"] = "A ticket"
    src.write_text(json.dumps(old))
    history = _mock(monkeypatch, [
        {"lines": ["B: Now?", "A: Look!"]},
        {"title": "Sunrise", "event": "none", "beats": ["ask", "joy"], "reveal": 2, "place": "Other set"},
        {"title": "Sunrise", "event": "none", "beats": ["ask", "joy"], "reveal": 2},
    ])
    spec = _script(_args(tmp_path, ["--storyboard", "--idea", "Turn order: B A.", "--continue-from", str(src)]))
    assert len(history) == 3
    for secret in ("real-photo.png", "audio.wav", "private-workspace", "A ticket", "Old bricks", "serena"):
        assert secret not in json.dumps(history)
    assert "assets" not in spec and "detail" not in spec["story"]
    assert spec["story"]["place"] == "Old bricks" and spec["story"]["lines"][1]["shot"] == "reaction"


def test_continue_rejects_conflicting_inputs_and_malformed_prior_before_any_calls(monkeypatch, tmp_path):
    history = _mock(monkeypatch, [])
    src, old = _prior(tmp_path)
    other = tmp_path / "override.json"
    other.write_text(json.dumps({"idea": "Hello", "cast": {"B": {"name": "Ben"}}}))
    for options in (["--idea", "Rooftop"], [str(other), "--storyboard"]):
        with pytest.raises(ValueError, match="continue-from"):
            _script(_args(tmp_path, [*options, "--continue-from", str(src)]))
    src.write_text(json.dumps({**old, "path": "invalid"}))
    with pytest.raises(ValueError, match="path"):
        _script(_args(tmp_path, ["--idea", "Here", "--storyboard", "--continue-from", str(src)]))
    assert history == []


@pytest.mark.parametrize(("line", "note", "required", "copied"), [
    ("Sonríe y saluda a la abuela. Ya estamos en casa.", "Sonríe y saluda a la abuela. Cierre.", "Ya estamos", True),
    ("ShruGs at his sister. I'm back!", "Shrugs at his sister. Greets her.", "", True),
    ("¡Mira al cielo!", "¡Mira al cielo!", "", False),
    ("Se gira hacia la puerta.", "«Se gira hacia la puerta.»", "", False),
    ("Se gira hacia la puerta.", "Se gira hacia la puerta.", "Se gira hacia la puerta", False),
    ("Sonríe y saluda a la abuela.", "Sonríe cuando la saluda.", "", False),
    ("Siempre nos dejaba una luz.", "Siempre nos dejaba una luz.", "", False),
    ("Quiere saber si la abuela nos ha oído.", "Quiere saber si la abuela nos ha oído.", "nos", True),
    ("Reconoce el mensaje del faro.", "Reconoce el mensaje del faro.", "", True),
    ("Pide a su hermano que mire.", "Pide a su hermano que mire.", "", True),
])
def test_read_through_only_flags_whole_copied_actions(line, note, required, copied):
    from scripts.anime.readthrough import _copied

    assert _copied(line, note, required) is copied


def test_narrator_adding_the_current_speaker_does_not_hide_a_copied_direction():
    from scripts.anime.readthrough import _copied

    note = "Descubre asombrada que hay luciérnagas."
    line = "Vera descubre asombrada que hay luciérnagas."
    assert _copied(line, note, "luciérnagas", "Vera")
    assert not _copied(line, note, "luciérnagas", "Leo")
    assert not _copied("¡Son luciérnagas!", note, "luciérnagas", "Vera")


def test_a_copied_stage_direction_is_repaired_once_before_acting_and_voice_requests(monkeypatch, tmp_path):
    dialogue = ["A: ¿Te acuerdas?", "B: Dejaba una luz.", "A: ¿Llamamos al timbre?",
                "B: Sonríe y saluda a la abuela. Ya estamos en casa."]
    history = _mock(monkeypatch, [
        {"title": "Una luz", "set": "coast", "weather": "still", "light": "night",
         "arrival": "none", "event": "fireflies"},
        {"lines": dialogue},
        {"text": "Ya estamos en casa. Sonríe y saluda a la abuela."},
        {"text": "Abuela, ya estamos en casa."},
        {"place": "A pier and lighthouse", "reveal": 3, "beats": ["ask", "quiet", "wonder", "joy"]},
    ])
    idea = ("De noche en el muelle.\nA: Pregunta por la ventana.\nB: Recuerda la luz.\nA: Pregunta por el timbre.\n"
            "B: Sonríe y saluda a la abuela. Cierre.")
    spec = _script(_args(tmp_path, ["--idea", idea, "--storyboard", "--must-say", "4", "Ya estamos en casa"]))
    assert [row["text"] for row in spec["story"]["lines"]] == [
        *[line[3:] for line in dialogue[:3]], "Abuela, ya estamos en casa."]
    assert json.loads(history[2][-1]["content"])["revise"] == "voice-04"
    assert "stage direction" in history[3][-1]["content"]
    assert "Sonríe" not in history[4][-1]["content"]


def test_bracketed_directing_notes_skip_writing_and_can_lock_a_beat(monkeypatch, tmp_path):
    history = _mock(monkeypatch, [
        {"title": "Una luz", "set": "coast", "weather": "still", "light": "night",
         "arrival": "none", "event": "fireflies"},
        {"lines": ["A: Qué raro.", "B: ¡Mira!", "A: ¿Seguirá despierta?", "B: Seguro que sí."]},
        {"place": "A pier and lighthouse", "reveal": 2, "beats": ["joy", "wonder", "ask", "quiet"]},
    ])
    idea = ("De noche en el muelle.\r\nA: [sad] Qué raro.\r\nB: ¡Mira!\r\n"
            "A: [con cariño] ¿Seguirá despierta?\r\nB: Seguro que sí.")
    spec = _script(_args(tmp_path, ["--idea", idea, "--storyboard"]))
    assert all("con cariño" not in messages[1]["content"] for messages in history[:2])
    assert json.loads(history[2][1]["content"])["actingNotesByLine"] == {"1": "sad", "3": "con cariño"}
    assert [row["beat"] for row in spec["story"]["lines"]] == ["sad", "wonder", "ask", "quiet"]
    assert "con cariño" not in json.dumps(spec, ensure_ascii=False)


def test_stage_brackets_do_not_strip_inline_words_or_unlabelled_text():
    from scripts.anime.readthrough import separate

    idea = "[Una escena]\n A: [sonríe] Me acuerdo [todavía].\nB: ¿Sí?"
    assert separate(idea) == ("[Una escena]\n A: Me acuerdo [todavía].\nB: ¿Sí?", {1: "sonríe"})
    with pytest.raises(ValueError, match="turn 2"):
        separate("A: ¿Y él?\nB: [se ríe]")


@pytest.mark.parametrize(("language", "order", "unwanted"), [
    ("es", "En orden A B A B A B.", "ocho"),
    ("en", "Turn order: A B A B A B.", "eight"),
])
def test_six_turn_brief_has_no_competing_default_and_fails_before_voice(monkeypatch, tmp_path, language, order, unwanted):
    from scripts.direct_anime import direct

    source = tmp_path / "idea.json"
    source.write_text(json.dumps({"idea": order, "language": language}))
    eight = {"lines": [f"{who}: {n}." for n, who in enumerate("ABABABAB", 1)]}
    history = _mock(monkeypatch, [
        {"title": "Signal", "set": "coast", "light": "night", "weather": "still", "event": "signal", "arrival": "none"},
        eight, eight,
    ])
    folder = tmp_path / "production"
    args = _args(folder, [str(source), "--storyboard", "--voices", "cpu"])
    with pytest.raises(ValueError, match="6 turns"):
        direct(args)
    assert len(history) == 3
    for attempt in history[-2:]:
        assert "6" in attempt[0]["content"] and unwanted not in attempt[0]["content"]
    assert not (folder / "media").exists()
    assert not (folder / "draft.json").exists()


def test_storyboard_keeps_a_quoted_punchline_during_draft_direction_and_voice_preparation(monkeypatch, tmp_path):
    from services.anime_script import plan

    history = _mock(monkeypatch, [
        {"title": "La señal", "set": "coast", "weather": "still", "light": "night",
         "arrival": "none", "event": "signal"},
        {"lines": ["A: ¿Nos oye?", "B: ¡Mira al faro!", "A: ¿Qué dice?", "B: Abróchate. Repite el mensaje."]},
        {"place": "A pier and lighthouse", "reveal": 2, "beats": ["ask", "quiet", "wonder", "joy"]},
    ])
    idea = ("Noche.\nA: Pregunta si nos oye.\nB: Señala el faro.\nA: Pregunta qué dice.\n"
            "B: [resolve] «Abróchate la chaqueta.»")
    args = _args(tmp_path, ["--idea", idea, "--storyboard", "--must-say", "4", "chaqueta"])
    spec = _script(args)
    expected = "Abróchate la chaqueta."
    assert spec["story"]["lines"][3] == {"who": "B", "text": expected, "beat": "resolve"}
    assert json.loads((tmp_path / "draft.json").read_bytes())["story"]["lines"][3]["text"] == expected
    assert len(history) == 3 and expected in history[-1][-1]["content"]
    job = json.loads(history[1][1]["content"])
    assert job["brief"] == "Noche."
    assert job["outline"][0] == {"who": "A", "intent": "Pregunta si nos oye."}
    assert job["outline"][-1] == {"who": "B", "verbatim": expected}
    assert "[resolve]" not in history[1][1]["content"]
    assert "Repite el mensaje" not in history[-1][-1]["content"]
    assert expected in json.dumps(plan(spec)["media"], ensure_ascii=False)


def test_all_quoted_lines_skip_the_dialogue_model_in_a_continuation(monkeypatch, tmp_path):
    history = _mock(monkeypatch, [{"title": "Back", "event": "none", "beats": ["ask", "quiet"], "reveal": 2}])
    earlier = tmp_path / "earlier.json"
    earlier.write_text(json.dumps({"story": {"title": "Trip", "lines": [{"who": "A", "text": "Hi."}]},
                                   "language": "en"}))
    args = _args(tmp_path, ["--idea", 'A: “Home?”\r\nB: [joy] "At last!"', "--storyboard",
                            "--continue-from", str(earlier)])
    story = _script(args)["story"]
    assert [r["text"] for r in story["lines"]] == ["Home?", "At last!"]
    assert story["lines"][-1]["beat"] == "joy"
    assert len(history) == 1
    assert [c["stage"] for c in json.loads((tmp_path / "writer.json").read_bytes())["calls"]] == ["acting"]


@pytest.mark.parametrize("line", ["«No.»", "«../take.wav»", "«»", "“" + "a" * 181 + "”"])
def test_conflicting_or_unsafe_quotes_fail_before_any_writer_call(monkeypatch, tmp_path, line):
    history = _mock(monkeypatch, [])
    required = ["--must-say", "2", "sí"] if line == "«No.»" else []
    with pytest.raises(ValueError):
        _script(_args(tmp_path, ["--idea", "A: ¿Sí?\nB: " + line, "--storyboard", *required]))
    assert history == []


def test_fragments_and_quotes_in_a_premise_are_not_fixed_dialogue():
    from scripts.anime.readthrough import literal_lines

    idea = 'Dice «No» y espera.\nA: Pregunta por “la llave”.\nB: «Sí», y luego «No».'
    assert literal_lines(idea, list("AB"), {}) == {}
