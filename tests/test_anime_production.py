"""The local writer may propose dialogue and stage directions only."""
from __future__ import annotations

import json

import pytest

from scripts.anime import writer
from scripts.anime.transport import LocalAPI

WRITTEN = {"title": "Cierre", "lines": ["A: ¿Cierro ya?", "B: Espera."]}
SHOT = {"light": "night", "weather": "still", "place": "An old cinema", "detail": "A painted sun",
        "beats": ["ask", "quiet"], "insert": 2}


@pytest.mark.parametrize("key", ["anime-august", "anime-sky"])
def test_cli_examples_expand_to_plain_scripts_without_a_model_or_disk(key, tmp_path):
    from scripts.direct_anime import _script, parser
    from services.anime_script import SAMPLES, plan

    spec = _script(parser().parse_args(["--example", key, "--out", str(tmp_path)]))
    assert spec == SAMPLES[key] and spec is not SAMPLES[key]
    assert plan(spec)["assets"] == {} and list(tmp_path.iterdir()) == []


def test_dubbing_only_retries_suspect_lines_and_reuses_identical_deliveries(tmp_path, monkeypatch):
    from scripts.anime import dubbing, media
    from scripts.direct_anime import parser
    from services.anime_script import plan

    spec = {"story": writer.dialogue(WRITTEN)}
    spec["story"]["lines"].append(dict(spec["story"]["lines"][1]))
    args = parser().parse_args(["script.json", "--out", str(tmp_path), "--voices", "cpu",
                                "--check-voices", str(tmp_path), "--retakes", "2"])
    folder = tmp_path / "media"
    folder.mkdir()
    files = [media.filename(job) for job in plan(spec)["media"]]
    ready = {**spec, "assets": {"takes": files}}
    previous = json.dumps(ready)
    calls = []

    def worker(proposal, dest, keys, provider, root):
        assert dest == folder and provider == "cpu"
        calls.append((keys, proposal["story"]["lines"][1]["take"]))

    monkeypatch.setattr(media, "_worker", worker)
    heard = iter(["Cierro ya", "Otra cosa.", "Espera"])
    monkeypatch.setattr(dubbing, "_recognizer", lambda *a: lambda p: (next(heard), 1.5, None))
    report = []
    selected, recorded, checks = dubbing.review(spec, ready, report, args)
    assert calls == [(["voice-02"], 2)]
    assert report == [{"provider": "cpu", "generated": ["voice-02"], "reused": []}]
    assert json.dumps(ready) == previous
    assert all(not c["review"] for c in checks) and len(checks[1]["attempts"]) == 2
    assert [r.get("take", 1) for r in selected["story"]["lines"]] == [1, 2, 2]
    actual = recorded["assets"]["takes"]
    assert actual[0] == files[0] and actual[1] == actual[2] != files[1]
    assert actual == [media.filename(job) for job in plan(selected)["media"]]


def test_strict_voice_check_requires_a_recognizer_before_writing(tmp_path):
    from scripts.direct_anime import direct, parser

    out = tmp_path / "una"
    args = parser().parse_args(["--example", "anime-sky", "--out", str(out), "--strict-voices"])
    with pytest.raises(ValueError, match="--check-voices"):
        direct(args)
    assert not out.exists()


def test_strict_voice_check_preserves_spanish_sound_matching():
    from scripts.anime.dubbing import _metrics

    line = "Bajemos ya a desayunar."
    heard = "¡Pájamos ya a desayunar!"
    normal = _metrics(line, heard, 1.65, "es", [])
    assert normal["wer"] == normal["threshold"] == .25 and not normal["review"]
    strict = _metrics(line, heard, 1.65, "es", [], strict=True)
    assert strict["threshold"] == 0 and strict["review"] and strict["retry"]
    homophone = _metrics(line, "¡Vajemos ya a desayunar!", 1.65, "es", [], strict=True)
    assert homophone["werRaw"] == .25 and not homophone["review"] and not homophone["retry"]
    split = _metrics("Pídeselo por favor.", "Pídese lo por favor.", 1.5, "es", [], strict=True)
    assert split["sameSounds"] and split["review"] and not split["retry"]


def test_strict_voice_check_can_flag_a_supplied_recording_without_replacing_it(tmp_path, monkeypatch, capsys):
    from scripts.anime import dubbing
    from scripts.direct_anime import parser

    spec = {"language": "es", "story": {"title": "Una", "lines": [{"who": "A", "text": "¿Qué dice la cría?"}]},
            "workspace": "actor", "assets": {"takes": ["own.wav"]}}
    args = parser().parse_args(["scene.json", "--out", str(tmp_path), "--check-voices", str(tmp_path),
                                "--strict-voices"])
    monkeypatch.setattr(dubbing, "_recognizer", lambda *a: lambda p: ("¿Qué viste la cría?", 1.65, None))
    batches = []
    chosen, result, checks = dubbing.review(spec, spec, batches, args)
    assert checks[0]["review"] and len(checks[0]["attempts"]) == 1
    assert "by ear on lines 1" in capsys.readouterr().err
    assert chosen == result == spec and not batches


def test_strict_voice_check_only_retries_the_affected_line(tmp_path, monkeypatch):
    from scripts.anime import dubbing, media
    from scripts.direct_anime import parser

    rows = [{"who": "A", "text": "Bajemos ya a desayunar."}, {"who": "B", "text": "Espera un segundo."}]
    spec = {"language": "es", "story": {"title": "Tejado", "lines": rows}}
    ready = {**spec, "assets": {"takes": ["one.wav", "two.wav"]}}
    args = parser().parse_args(["scene.json", "--out", str(tmp_path), "--voices", "cpu",
                                "--check-voices", str(tmp_path), "--retakes", "2", "--strict-voices"])
    heard = iter(["Pájamos ya a desayunar.", "Espera un segundo.", "Bajamos ya a desayunar.", "Vajemos ya a desayunar."])
    monkeypatch.setattr(dubbing, "_recognizer", lambda *a: lambda p: (next(heard), 1.65, None))
    monkeypatch.setattr(media, "_worker", lambda *a: None)
    batches = []
    chosen, result, checks = dubbing.review(spec, ready, batches, args)
    assert [r["generated"] for r in batches] == [["voice-01"], ["voice-01"]]
    assert [len(row["attempts"]) for row in checks] == [3, 1]
    assert chosen["story"]["lines"][0]["take"] == 3 and not checks[0]["review"]
    assert result["assets"]["takes"][1] == "two.wav" and "take" not in rows[0]


def test_dubbing_keeps_an_earlier_take_on_ties_or_regression(tmp_path, monkeypatch):
    from scripts.anime import dubbing, media
    from scripts.direct_anime import parser

    spec = {"story": {"title": "Calle", "lines": [{"who": "A", "text": "Ya te veo desde casa."}]}}
    args = parser().parse_args(["clip.json", "--out", str(tmp_path), "--voices", "cpu",
                                "--check-voices", str(tmp_path), "--retakes", "2"])
    supplied = {**spec, "assets": {"takes": ["earlier.wav"]}}
    transcript = iter(["No me veo", "Ya la veo", "Ya le veo"])
    monkeypatch.setattr(dubbing, "_recognizer", lambda *a: lambda p: (next(transcript), 1.5, None))
    monkeypatch.setattr(media, "_worker", lambda *a: None)
    # One missed word is tolerated in short Spanish lines. Use a longer line to test tied warnings.
    output, _, checks = dubbing.review(spec, supplied, [], args)
    assert checks[0]["review"] and len(checks[0]["attempts"]) == 3
    assert output["story"]["lines"][0]["take"] == 2
    with pytest.raises(ValueError, match="pre-recorded"):
        dubbing.validate(args, supplied)
    with pytest.raises(ValueError, match="local faster-whisper"):
        dubbing.validate(args, spec)
    for name in ("model.bin", "config.json", "tokenizer.json"):
        (tmp_path / name).touch()
    assert dubbing.checkpoint(tmp_path) == tmp_path
    args.retakes = 0
    args.voices = "none"
    dubbing.validate(args, supplied)
    with pytest.raises(ValueError, match="assets.takes"):
        dubbing.validate(args, spec)


def test_word_timing_catches_a_long_sound_before_a_correct_short_line():
    from scripts.anime.dubbing import _metrics, _rank

    def line(duration, first, last):
        return _metrics("Mira al cielo.", "¡Mira al cielo!", duration, "es", [], (first, last))

    lead = line(3.256, 2.04, 3.18)
    tail = line(3.2, .08, 1.5)
    normal = line(1.43, .12, 1.24)
    assert lead["wer"] == 0 and lead["beforeWords"] == 2.04 and lead["retry"] and lead["review"]
    assert tail["afterWords"] == 1.7 and tail["checkTiming"] and tail["retry"]
    assert not normal["checkTiming"] and not normal["review"]
    assert _rank(normal) < _rank(lead)
    assert not line(10., 1., 9.)["checkTiming"]
    assert not line(1.3, .46, .93)["checkTiming"]


def test_dubbing_distinguishes_spanish_word_boundaries_from_words_lost_or_slow_delivery():
    from scripts.anime.dubbing import _metrics, _rank

    text = "Creo que está perdida, no sabemos adonde va."
    heard = "Creo que está perdida, no sabemos a dónde va."
    normal = _metrics(text, heard, 3.3, "es", [])
    slow = _metrics(text, heard, 7.4, "es", [])
    missing = _metrics(text, "Creo que está en casa.", 3, "es", [])
    assert normal["review"] and normal["sameSounds"] and not normal["retry"]
    assert slow["checkPace"] and slow["retry"] and missing["retry"]
    assert _rank(normal) < _rank(slow) < _rank(missing)
    assert _metrics("Te toca a ti, Inés", "Te toca a ti y no es", 2, "es", ["Inés"])["retry"]


def test_numeric_json_ids_and_seed_round_trip_canonically():
    from services.anime_script import plan

    spec = {"seed": 55.0, "story": writer.dialogue(WRITTEN), "artTakes": {"background": 2.0}}
    spec["story"].update(place="Railway station", effects=[{"kind": "rays", "line": 2.0}])
    spec["story"]["lines"][0]["take"] = 2.0
    first = plan(spec)
    assert type(first["seed"]) is int and type(first["story"]["effects"][0]["line"]) is int
    assert first["media"] == plan(json.loads(json.dumps(spec).replace(".0", "")))["media"]


@pytest.mark.parametrize("base", ["https://example.com/v1", "http://127.0.0.1@example.org",
                                  "http://127.0.0.1:8080/v1?proxy=1", "file:///etc", "http://localhost.evil"])
def test_llm_is_local_and_the_writer_never_sets_the_url(base):
    with pytest.raises(ValueError):
        LocalAPI(base)


def answer(obj, *, finish="stop"):
    content = json.dumps(obj, ensure_ascii=False)
    return {"choices": [{"message": {"content": content, "reasoning_content": "private"}, "finish_reason": finish}],
            "usage": {"completion_tokens": 72, "prompt_tokens": 180, "total_tokens": 252}}


def test_two_passes_and_bounded_repair(monkeypatch, tmp_path):
    api = LocalAPI("http://[::1]:8080/v1/")
    replies = iter([answer({"assets": {}, **WRITTEN}), answer(WRITTEN), answer(SHOT)])
    queries = []
    def complete(path, payload):
        queries.append((path, payload))
        return next(replies)
    monkeypatch.setattr(api, "post", complete)
    story = writer.write("Un cine vacío.", {"seed": 3}, api, "director", tmp_path, thinking="off")
    assert len(queries) == 3 and queries[0][0] == "chat/completions"
    assert queries[0][1]["chat_template_kwargs"] == {"enable_thinking": False}
    assert [row["text"] for row in story["lines"]] == ["¿Cierro ya?", "Espera."]
    assert story["lines"][1]["shot"] == "detail" and story["lines"][0]["beat"] == "ask"
    report = (tmp_path / "writer.json").read_text(encoding="utf-8")
    assert "private" not in report and len(json.loads(report)["calls"]) == 3


def test_supported_fences_and_empty_output():
    response = answer(WRITTEN)
    msg = response["choices"][0]["message"]
    msg["content"] = "<think>test</think>\n```json\n" + msg["content"] + "\n```"
    assert writer.object_from(response) == WRITTEN
    with pytest.raises(ValueError, match="length"):
        writer.object_from(answer(WRITTEN, finish="length"))
    with pytest.raises(ValueError):
        writer.object_from(answer([WRITTEN]))


def test_model_cannot_change_a_voice_file_or_take_control(monkeypatch, tmp_path):
    api = LocalAPI("http://localhost:1234/v1")
    monkeypatch.setattr(api, "post", lambda *_: answer({**WRITTEN, "workspace": "other"}))
    with pytest.raises(ValueError, match="dialogue"):
        writer.write("Test", {}, api, "tiny", tmp_path)
    assert len(json.loads((tmp_path / "writer.json").read_text())["calls"]) == 2


def test_director_cannot_change_words_or_return_paths():
    draft = writer.dialogue(WRITTEN)
    for proposal in [{**SHOT, "assets": {}}, {**SHOT, "lines": []}, {**SHOT, "beats": ["ask"]},
                     {**SHOT, "insert": True}, {**SHOT, "insert": -1}, {**SHOT, "light": "autumn"}]:
        with pytest.raises(ValueError):
            writer.staging(proposal, draft)
    assert writer.staging(SHOT, draft)["lines"][1]["shot"] == "detail"
    assert draft["lines"][1] == {"who": "B", "text": "Espera."}


def test_missing_or_misplaced_final_turn_triggers_a_rewrite():
    assert writer.dialogue(WRITTEN, ["A", "B"])["title"] == "Cierre"
    for turns in (["A", "B", "A"], ["B", "A"]):
        with pytest.raises(ValueError, match="turns"):
            writer.dialogue(WRITTEN, turns)


def test_pickup_can_replace_one_field_only_and_cannot_relabel_recordings(tmp_path, monkeypatch):
    from scripts.anime.pickup import revise
    from services.anime_script import plan

    api = LocalAPI("http://127.0.0.1:8080/v1")
    spec = {"workspace": "cine", "story": writer.staging(SHOT, writer.dialogue(WRITTEN))}
    replacements = iter([{"text": "No.", "who": "A"}, {"text": "No, aún no."}, {"detail": "A yellow star"}])
    monkeypatch.setattr(api, "post", lambda *_: answer(next(replacements)))
    def changes(target):
        edited = revise(spec, target, "Hazlo más claro.", api, "director", tmp_path)
        return [a["key"] for a, b in zip(plan(spec)["media"], plan(edited)["media"]) if a != b]
    assert changes("voice-02") == ["voice-02"]
    assert changes("detail") == ["detail"]
    assert spec["story"]["lines"][1]["text"] == "Espera."
    for bad in ["voice-00", "voice-03", "voice-1", "../x", "assets", "voice-01.wav"]:
        with pytest.raises(ValueError):
            changes(bad)
    spec["assets"] = {"takes": ["a.wav", "b.wav"]}
    with pytest.raises(ValueError, match="assigned"):
        changes("voice-01")


def test_media_matching_verifies_content_and_deduplicates_before_inference(tmp_path):
    from scripts.anime import media
    from services.anime_script import plan

    work = tmp_path / "previous"
    (work / "media").mkdir(parents=True)
    target = tmp_path / "edit"
    target.mkdir()
    line = {"who": "A", "text": "¿Me oyes?"}
    jobs = plan({"story": {"title": "Eco", "lines": [line, line]}})["media"]
    name = media.filename(jobs[0])
    old = work / "media" / name
    old.write_bytes(b"first")
    media.seal(old)
    old.write_bytes(b"tampered")
    assert media._group(jobs, target, work)[1:] == (["voice-01"], [])
    old.with_suffix(".sha256").write_bytes(b"\xff")
    assert not media.reuse(work, target / name)
    media.seal(old)
    found, pending, hits = media._group(jobs, target, work)
    assert not pending and hits == ["voice-01"] and found == {"voice-01": name, "voice-02": name}
    assert (target / name).read_bytes() == old.read_bytes()
    with pytest.raises(ValueError, match="conflicts"):
        media._group(jobs, target, None)


def test_cache_only_never_falls_through_to_inference_or_starts_the_other_provider(tmp_path, monkeypatch):
    from scripts.anime import media
    from scripts.direct_anime import direct, parser
    from services.anime_script import plan

    spec = {"story": {**writer.dialogue(WRITTEN), "place": "City"}}
    out = tmp_path / "edit"
    out.mkdir()
    previous = tmp_path / "cache"
    (previous / "media").mkdir(parents=True)
    args = parser().parse_args(["clip.json", "--out", str(out), "--voices", "cached", "--art", "gpu"])
    with pytest.raises(ValueError, match="--reuse"):
        direct(args)
    args.reuse = previous
    monkeypatch.setattr(media, "_worker", lambda *a: pytest.fail("No generator expected"))
    with pytest.raises(ValueError, match="voice-01"):
        media.prepare(spec, tmp_path, out, args)
    names = []
    for job in plan(spec)["media"][1:]:
        path = previous / "media" / media.filename(job)
        path.write_bytes(b"verified take")
        media.seal(path)
        names.append(path.name)
    args.art = "none"
    ready, report = media.prepare(spec, tmp_path, tmp_path, args)
    assert ready["assets"]["takes"] == names
    assert report == [{"provider": "cached", "generated": [], "reused": ["voice-01", "voice-02"]}]


def test_art_guard_yields_to_another_model_before_or_during_a_take(monkeypatch):
    from scripts.anime import art

    calls = iter(["7900, 0", "1, 12000", "20200, 0", "1, 2000", "1, 2000", "1, 2000\n2, 128"])
    monkeypatch.setattr(art.subprocess, "check_output", lambda *a, **k: next(calls))
    with pytest.raises(RuntimeError, match="GPU busy"):
        art._guard()
    step = art._guard()
    step()
    with pytest.raises(RuntimeError, match="different GPU"):
        step()


def test_scoring_and_voice_cleanup_are_offline_and_bounded(tmp_path):
    import numpy as np
    from scripts.anime import score, voices

    silence = np.zeros(24000, dtype=np.float32)
    with pytest.raises(ValueError, match="Empty"):
        voices._prepare(silence, 24000)
    raw = np.concatenate((silence, np.sin(np.arange(12000) / 10) * 2, silence))
    clean = voices._prepare(raw, 24000)
    assert 12000 < len(clean) < 20000 and np.max(np.abs(clean)) <= .881
    rows = [{"shot": "detail", "start": .7, "end": 2.4}]
    a = score.perform(4, rows, 19, "glass")
    b = score.perform(4, rows, 19, "glass")
    assert np.array_equal(a, b) and a.shape == (4 * score.RATE, 2)
    assert 0 < np.abs(a).max() < 8600 and not a[-1].any()
    doc = {"duration": 4}
    score.attach(doc, rows, 19, "glass", tmp_path)
    assert doc["audioTracks"][0]["kind"] == "music" and doc["audioMix"]["duckDb"] == 12


def test_outline_rewrites_only_an_invalid_turn_and_keeps_context_between_locations(tmp_path, monkeypatch):
    from copy import deepcopy
    from scripts.anime.outline import adapt

    api = LocalAPI("http://127.0.0.1:8080/v1")
    outline = {
        "title": "El muelle", "context": "Dos hermanos.", "changes": [{"set": "coast", "line": 3}],
        "lines": [{"who": "A", "text": "Pregunta si ha llegado."},
                  {"who": "B", "text": "Señala un barco.", "include": "luz", "gesture": "point"},
                  {"who": "A", "text": "Responde que lo ve.", "shot": "back"}],
    }
    initial = deepcopy(outline)
    queries = []
    proposals = iter([{"lines": ["Has llegado?", "Luz."]}, {"text": "¿Ves aquella luz?"},
                      {"lines": ["¡Es su barco!"]}])
    def complete(path, payload):
        queries.append(payload["messages"][-1]["content"])
        return answer(next(proposals))
    monkeypatch.setattr(api, "post", complete)
    story = adapt(outline, {}, api, "director", tmp_path)
    assert outline == initial
    assert "¿Has llegado?" in queries[1] and "¿Ves aquella luz?" in queries[-1]
    assert story["lines"][1] == {"who": "B", "gesture": "point", "text": "¿Ves aquella luz?"}
    assert story["lines"][2]["shot"] == "back" and story["changes"] == initial["changes"]
    assert "context" not in story


def test_director_corrects_vocatives_repeated_lines_and_substring_anchors(tmp_path, monkeypatch):
    from scripts.anime.outline import adapt

    api = LocalAPI("http://127.0.0.1:8080")
    outline = {"title": "Cielo", "lines": [
        {"who": "A", "text": "Señala un objeto."},
        {"who": "B", "text": "Quiere que ella mire.", "include": "mira"},
        {"who": "A", "text": "Dice que es una ballena.", "include": "ballena"},
        {"who": "B", "text": "Menciona el mar.", "include": "mar"},
    ]}
    replies = iter([{"lines": ["¿Ves eso?", "Mira arriba, Teo.", "Mira arriba un segundo. Una ballena.", "Marea alta."]},
                    {"text": "Mira arriba un segundo."}, {"text": "Es una ballena."}, {"text": "¿Y el mar?"}])
    monkeypatch.setattr(api, "post", lambda *a: answer(next(replies)))
    story = adapt(outline, {"cast": {"B": {"name": "Teo"}}}, api, "local", tmp_path)
    assert [row["text"] for row in story["lines"]] == [
        "¿Ves eso?", "Mira arriba un segundo.", "Es una ballena.", "¿Y el mar?"]


def test_a_marked_performance_uses_only_one_line_call_and_cannot_recast(tmp_path, monkeypatch):
    from scripts.anime.outline import adapt

    api = LocalAPI("http://127.0.0.1:8080/v1")
    outline = {"title": "Luz", "lines": [{"who": "A", "text": "Asks about the light.", "include": "light"}]}
    results = iter([{"text": "B: See the light?"}, {"text": "What is that light?"}])
    monkeypatch.setattr(api, "post", lambda *_: answer(next(results)))
    result = adapt(outline, {"language": "en"}, api, "q", tmp_path, polish=True)
    assert result["lines"] == [{"who": "A", "text": "What is that light?"}]
    log = json.loads((tmp_path / "writer.json").read_text())
    assert [r["stage"] for r in log["calls"]] == ["scene-1-line-1"] * 2
    with pytest.raises(ValueError):
        adapt(outline, {"assets": {"takes": ["one.wav"]}}, api, "q", tmp_path)


def test_pickup_updates_only_the_requested_background_and_refuses_a_missing_set(tmp_path, monkeypatch):
    from scripts.anime.pickup import revise
    from services.anime_script import plan

    api = LocalAPI("http://localhost:9000")
    spec = {"story": writer.staging(SHOT, writer.dialogue(WRITTEN))}
    spec["story"]["changes"] = [{"set": "roof", "line": 2, "place": "An old roof"}]
    monkeypatch.setattr(api, "post", lambda *_: answer({"place": "A roof at dusk"}))
    changed = revise(spec, "background2", "Later in the day.", api, "d", tmp_path)
    assert changed["story"]["changes"][0]["place"] == "A roof at dusk"
    assert [a["key"] for a, b in zip(plan(spec)["media"], plan(changed)["media"]) if a != b] == ["background2"]
    with pytest.raises(ValueError, match="location"):
        revise(spec, "background3", "Later in the day.", api, "d", tmp_path)


STAGE = {"title": "Luz", "set": "coast", "weather": "still", "light": "night",
         "arrival": "B", "event": "aurora"}


def test_storyboard_from_one_brief_leaves_the_words_and_cast_under_separate_control(tmp_path, monkeypatch):
    from scripts.direct_anime import _script, parser
    from services.anime_script import plan

    script = ["A: ¿Dónde vamos?", "B: Ven al faro.", "A: ¡La aurora!", "B: Para ti."]
    direction = {"place": "A pier and lighthouse", "reveal": 3, "beats": ["ask", "quiet", "wonder", "joy"]}
    replies = iter([{**STAGE, "workspace": "other"}, STAGE, {"lines": script}, direction])
    seen = []
    def local(self, path, body):
        assert self.base == "http://127.0.0.1:8080/v1/"
        seen.append((path, body["model"]))
        return answer(next(replies))

    monkeypatch.setattr(LocalAPI, "post", local)
    args = parser().parse_args(["--idea", "Una aurora.", "--llm", "http://127.0.0.1:8080/v1",
                                "--model", "prueba", "--out", str(tmp_path), "--storyboard"])
    spec = _script(args)
    assert seen == [("chat/completions", "prueba")] * 4
    assert list(sorted(spec)) == ["set", "story"] and spec["set"] == "coast"
    assert spec["story"]["entrance"] == {"B": "run"}
    assert spec["story"]["moment"] == {"line": 3, "kind": "aurora"}
    result = plan(spec)
    assert [line["text"] for line in result["story"]["lines"]] == [s[3:] for s in script]
    assert [r["key"] for r in result["media"]] == ["background", "voice-01", "voice-02", "voice-03", "voice-04"]
    assert json.loads((tmp_path / "setting.json").read_text()) == STAGE
    assert json.loads((tmp_path / "writer.json").read_text())["calls"][-1]["stage"] == "acting"


def test_storyboard_guards_direction_and_preserves_a_fixed_set():
    from scripts.anime import storyboard

    scene = {**STAGE, "set": "carriage", "weather": "snow"}
    stage = storyboard._setting(scene, "carriage")
    assert stage["arrival"] == "none" and stage["weather"] == "still"
    with pytest.raises(ValueError, match="Keep set"):
        storyboard._setting(scene, "coast")
    with pytest.raises(ValueError):
        storyboard._setting({**scene, "event": "run-command"}, None)
    phrase = "A: Una frase que tiene suficiente longitud."
    for lines in [[phrase], [phrase, "B: Sí.", phrase, "B: Vale."]]:
        with pytest.raises(ValueError):
            storyboard._dialogue({"lines": lines}, stage, [])
    rows = [{"who": "A", "text": "¿Dónde?"}, {"who": "B", "text": "Allí."}]
    good = {"reveal": 1, "beats": ["ask", "quiet"], "place": "The horizon"}
    for change in ({"reveal": False}, {"reveal": 3}, {"beats": ["angry", "quiet"]}, {"text": "extra"}):
        with pytest.raises(ValueError):
            storyboard._direct({**good, **change}, stage, rows)
    story = storyboard._direct(good, {**stage, "event": "none"}, rows)
    assert "moment" not in story and story["lines"][0]["shot"] == "reaction"
    assert "shot" not in rows[0]


def test_storyboard_maps_exact_cast_names_but_declines_unknown_and_ambiguous_labels():
    from scripts.anime import storyboard

    names = {"A": "Lía", "B": "Nico"}
    assert storyboard._setting({**STAGE, "arrival": "Nico"}, None, names) == STAGE
    with pytest.raises(ValueError):
        storyboard._setting({**STAGE, "arrival": "Nico"}, None, {"A": "Nico", "B": "Nico"})
    assert storyboard._setting(STAGE, None, {"A": "B", "B": "A"}) == STAGE
    data = {"lines": ["Lía: ¿Ya?", "Nico: Mira."]}
    assert storyboard._dialogue(data, STAGE, ["A", "B"], names) == [
        {"who": "A", "text": "¿Ya?"}, {"who": "B", "text": "Mira."}]
    for bad in [{"A": "Lía", "B": "Lía"}, {"A": "Lía", "B": "Nicolás"}]:
        with pytest.raises(ValueError):
            storyboard._dialogue(data, STAGE, ["A", "B"], bad)
