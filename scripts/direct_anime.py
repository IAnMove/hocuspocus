"""Direct a short editable anime from a script or an idea, with optional local Qwen media."""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "app")]

from fastapi import HTTPException
from services import anime_script, cel_composition

from scripts.anime import (
    direction,
    dubbing,
    media,
    outline,
    performance,
    phrases,
    pickup,
    recut,
    rehearsal,
    score,
    storyboard,
    writer,
)
from scripts.anime.transport import LocalAPI
from scripts.compose_cels import QUALITIES, produce

DEFAULT_MODELS = ROOT / "app" / "ckpts"


def parser():
    cli = argparse.ArgumentParser(description=__doc__)
    source = cli.add_mutually_exclusive_group(required=True)
    source.add_argument("source", nargs="?", type=Path, help="Local JSON story, production input, idea or scenes.anime.direct command")
    source.add_argument("--recut", type=Path, metavar="PRODUCTION",
                        help="Review an existing MP4 and re-direct the same takes, frames and score in a new folder")
    source.add_argument("--idea", help="Premise or A: and B: outline, one turn per line")
    source.add_argument("--example", choices=tuple(anime_script.SAMPLES), help="Rehearse a built-in editable script")
    cli.add_argument("--out", type=Path, required=True, help="Create this new production folder")
    local = cli.add_argument_group("Local scriptwriter for an idea, annotated outline or revision")
    local.add_argument("--llm", help="OpenAI-compatible loopback base URL, e.g. http://127.0.0.1:8080/v1")
    local.add_argument("--model", help="Name loaded by your local inference server")
    local.add_argument("--storyboard", action="store_true", help="Stage a two-actor idea with one visual reveal")
    local.add_argument("--continue-from", type=Path, metavar="STORY",
                       help="With --storyboard, keep the last location, cast and painting settings of a local story.json")
    local.add_argument("--must-say", nargs=2, action="append", metavar=("LINE", "WORDS"),
                     help="Keep a short phrase in this line of a storyboard or voice revision. Repeat for other lines.")
    local.add_argument("--reveal", nargs=2, metavar=("LINE", "EVENT"),
                       help="Lock a storyboard event to one line: aurora, comet, whale, fireflies, signal, radio or none")
    local.add_argument("--polish", action="store_true", help="Give each line with an include phrase its own acting pass")
    local.add_argument("--revise", metavar="KEY", help="Ask for just one pickup: background, detail or voice-02")
    local.add_argument("--note", help="One short editorial instruction for --revise")
    local.add_argument("--thinking", choices=("auto", "on", "off"), default="auto")
    local.add_argument("--response", choices=("json", "plain"), default="json", help="Use plain for servers without JSON mode")
    direction.add_options(cli)
    gen = cli.add_argument_group("Optional media. With default settings, prepare a rehearsal without loading models")
    gen.add_argument("--art", choices=("none", "cached", "gpu"), default="none",
                     help="Generate stills locally or require --reuse hits without touching the GPU")
    gen.add_argument("--voices", choices=("none", "cached", "cpu"), default="none",
                     help="Record Qwen3 CustomVoice on CPU or require --reuse hits")
    gen.add_argument("--art-dir", type=Path, default=DEFAULT_MODELS, help="Qwen Image 2.1 Turbo checkpoint directory")
    gen.add_argument("--voice-dir", type=Path, default=DEFAULT_MODELS, help="Qwen3-TTS checkpoint directory")
    gen.add_argument("--media-dir", type=Path, help="Look up supplied assets here instead of beside the JSON")
    gen.add_argument("--reuse", type=Path, help="Reuse matching takes and paintings from a previous production folder")
    gen.add_argument("--check-voices", type=Path, metavar="LOCAL_WHISPER",
                     help="Compare each recording with its line on CPU using a local faster-whisper folder or ckpts")
    gen.add_argument("--strict-voices", action="store_true",
                     help="Flag even one differing word after normalization with --check-voices")
    gen.add_argument("--retakes", type=int, choices=(0, 1, 2), default=0,
                     help="Extra Qwen recordings per flagged line. Keep the lowest word error rate")
    delivery = cli.add_argument_group("Create outputs in the render subfolder")
    delivery.add_argument("--score", choices=tuple(score.THEMES), help="Add an original, quiet CPU-synthesized score")
    delivery.add_argument("--sheet", action="store_true", help="PNG shot contact sheet")
    delivery.add_argument("--html", action="store_true", help="Offline player with optional dialogue captions")
    delivery.add_argument("--mp4", action="store_true")
    delivery.add_argument("--review", action="store_true", help="Check cuts in the exported MP4 and save visual strips")
    delivery.add_argument("--quality", choices=QUALITIES, default="draft")
    return cli


def dump(path, obj):
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")


def _input(path):
    if path.stat().st_size > 128 * 1024:
        raise ValueError("Script file exceeds 128 KiB")
    obj = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(obj, dict):
        raise TypeError("Expected a JSON object")
    if "operation" in obj:
        if obj["operation"] != anime_script.OPERATION or obj.get("version") != 1 or not isinstance(obj.get("input"), dict):
            raise ValueError("Use a version 1 scenes.anime.direct request")
        obj = obj["input"].copy()
        obj.pop("full", None)
    if "lines" in obj:
        return {"story": obj}
    return obj


def _script(args):
    required = phrases.requested(args.must_say, storyboard=args.storyboard, revise=args.revise)
    if args.example:
        spec = anime_script.expand({"story": args.example})
    else:
        spec = anime_script.expand(_input(args.source)) if args.source else {"idea": args.idea}
    if args.polish and "outline" not in spec:
        raise ValueError("--polish is for an annotated outline")
    if args.continue_from and not args.storyboard:
        raise ValueError("Use --continue-from with --storyboard and a new idea")
    if args.reveal and not args.storyboard:
        raise ValueError("Use --reveal with --storyboard")
    if args.storyboard:
        if not args.llm or args.revise or args.note or "story" in spec or "idea" not in spec or "outline" in spec:
            raise ValueError("Use --storyboard with an idea, --llm and --model")
        idea = spec.pop("idea")
        return storyboard.write(idea, spec, LocalAPI(args.llm), args.model, args.out,
                                thinking=args.thinking, mode=args.response, required=required,
                                previous=_input(args.continue_from) if args.continue_from else None, reveal=args.reveal)
    if "outline" in spec:
        if not args.llm or args.revise or args.note or "story" in spec or "idea" in spec:
            raise ValueError("Use an outline alone with --llm and --model")
        notes = spec.pop("outline")
        spec["story"] = outline.adapt(notes, spec, LocalAPI(args.llm), args.model, args.out,
                                      thinking=args.thinking, mode=args.response, polish=args.polish)
        return spec
    if args.revise or args.note:
        if not (args.revise and args.note and args.llm) or "idea" in spec:
            raise ValueError("Use --revise with an existing script, --note, --llm and --model")
        return pickup.revise(spec, args.revise, args.note, LocalAPI(args.llm), args.model, args.out,
                             thinking=args.thinking, mode=args.response, required=required)
    if "idea" in spec:
        if "story" in spec or not args.llm or not args.model:
            raise ValueError("Use --llm and --model for an idea, or supply a finished story")
        idea = spec.pop("idea")
        api = LocalAPI(args.llm)
        spec["story"] = writer.write(idea, spec, api, args.model, args.out,
                                     thinking=args.thinking, mode=args.response)
    return spec


def _timestamp(t):
    seconds, ms = divmod(round(t * 1000), 1000)
    minutes, s = divmod(seconds, 60)
    return f"{minutes // 60:02}:{minutes % 60:02}:{s:02}.{ms:03}"


def captions(rows):
    cues = [f"{_timestamp(line['start'])} --> {_timestamp(line['end'])}\n{escape(line['text'], quote=False)}"
            for line in rows]
    return "WEBVTT\n\n" + "\n\n".join(cues) + "\n"


def _preflight(args):
    if args.review and not args.mp4:
        raise ValueError("--review requires --mp4")
    if args.strict_voices and not args.check_voices:
        raise ValueError("--strict-voices requires --check-voices")
    if "cached" in (args.art, args.voices) and not args.reuse:
        raise ValueError("Use --reuse to choose an earlier production for cached media")
    if args.reuse and not (args.reuse / "media").is_dir():
        raise ValueError("--reuse expects a production directory containing media/")


def direct(args):
    _preflight(args)
    camera = direction.preflight(args)
    folder = args.out
    previous = recut.load(args, _input) if args.recut else None
    folder.mkdir(parents=True, exist_ok=False)
    spec = direction.configure(previous.spec if previous else _script(args), args, camera)
    initial = anime_script.plan(spec)
    dubbing.validate(args, spec)
    dump(folder / "story.json", spec)
    dump(folder / "media.commands.json", initial["media"])
    sources = args.media_dir or (args.source.parent if args.source else Path.cwd())
    approval = rehearsal.approve(spec, sources) if args.rehearsal_camera else None
    ready, report = media.prepare(spec, previous.movie.parent if previous else sources, folder, args)
    if args.check_voices:
        spec, ready, checks = dubbing.review(spec, ready, report, args)
        dump(folder / "voice-review.json", checks)
        dump(folder / "story.json", spec)
        dump(folder / "media.commands.json", anime_script.plan(spec)["media"])
    if approval:
        # Keep a reusable copy of the takes even when a change of staging prevents the transfer.
        dump(folder / "recorded.json", {k: v for k, v in ready.items() if k != "director"})
        ready, transfer = approval.transfer(ready, folder / "media")
        dump(folder / "camera-transfer.json", transfer)
    dump(folder / "recorded.json", ready)
    if args.acting_brief:
        spec, ready = performance.direct(spec, ready, args, dump)
        dump(folder / "story.json", spec)
        dump(folder / "recorded.json", ready)
    work = folder / "media"
    result, before, source = direction.compile_scene(ready, args, dump, previous)
    if previous:
        previous.copy_score(result, work, report)
    elif args.score:
        score.attach(result["document"], result["timeline"], initial["seed"], args.score, work)
        result.update(cel_composition.prepared(result["document"]))
        report.append({"provider": "score", "theme": args.score})
    log = {k: result[k] for k in ("state", "mode", "sha256", "timeline", "cuts", "warnings")}
    if "director" in result:
        log["director"] = result["director"]
    dump(folder / "production.json", {**log, "batches": report})
    (folder / "dialogue.vtt").write_text(captions(result["timeline"]), encoding="utf-8")
    dump(work / "scene.json", result["document"])
    html = args.html or args.edit_camera
    produce(work / "scene.json", folder / "render", html=html, captions=html, camera=source,
            mp4=args.mp4, sheet=args.sheet, quality=args.quality)
    _inspect(folder, result, initial, before, args.review)
    return log


def _inspect(folder, result, initial, before, enabled):
    from scripts.review_video import review

    after = None
    if enabled:
        after = review(folder, folder / "review", language=initial["language"], check_faces="director" in result)
    if before:
        dump(folder / "camera-comparison.json", recut.compare(before, result, after))


def main():
    cli = parser()
    args = cli.parse_args()
    os.environ.setdefault("HOCUS_SCENE_RENDER_DEVICE", "cpu")
    try:
        log = direct(args)
    except (HTTPException, OSError, ValueError, TypeError, LookupError, RuntimeError, subprocess.SubprocessError) as error:
        draft = args.out / "draft.json"
        if (args.storyboard and not isinstance(error, FileExistsError)
                and draft.is_file() and not (args.out / "story.json").exists()):
            print(f"Rehearse the validated dialogue without a writer using {draft} as the input file.", file=sys.stderr)
        cli.exit(1, f"direct_anime: {getattr(error, 'detail', error)}\n")
    for code in sorted({item["code"] for item in log["warnings"] if "code" in item}):
        print(f"Video 2D · {code}", file=sys.stderr)
    print(f"{log['mode']} · {len(log['timeline'])} lines · {len(log['cuts'])} cuts · {args.out.resolve()}")


if __name__ == "__main__":
    main()
