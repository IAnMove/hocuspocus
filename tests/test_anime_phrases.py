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
