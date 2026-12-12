"""Check a production spec before any GPU or MCP work.

``dry_run`` lists shot windows, H3 frame counts, lyric lines no shot covers,
instrumental gaps with no fill, titles over 12 characters, captions over 32,
an estimated minute count, and ``motion`` (seconds and share of the runtime on still
images, the longest hold) with warnings for a static video, a long hold, a still used
three times, ``max_takes`` 1 and fewer than three song seeds. Each window carries
``hold_after_clip``. A title-card on an h3 or still shot warns ``title_card_on_image``.
Scene documents are compiled in-process so a bad style is ``scene_invalid`` here.
``blocking`` lists what production.run refuses in a new spec (see ``production_quality_gate``), each with a plain
``message``; with ``allow_thin`` the checks that only make the video look static move to ``warnings`` (marked
``allowed_by: "allow_thin"``), as production.run returns them, in place of this module's lighter ``still_reused``
and ``too_static`` for the same picture or runtime.
With ``song.file`` in the workspace, windows, ``gaps`` and ``motion`` use that file's length (the montage runs all
of it), with ``song_duration_mismatch`` and ``held_tail`` when it outlasts the plan.
A ``scene2d`` window shows its card (an alias resolved), where each picture comes from and the compiler's warnings
(``cutout_without_alpha``); ``scene2d_holds`` when the cut outlasts the card's longest move.
It never calls the client passed as ``mcp``.
``shots: "auto"`` expands through ``services.production_shot_plan.plan_shots``; ``auto_plan`` shows what it filled in
(the scene phrase and its source, the framings and the sung actions). A sung window says ``sing``; a trailer window
shows its ``beat`` and ``action``.
The defaults a spec can change are shown as chosen: ``video_model`` (``spec.video``: model, steps and whether they
came from the spec or the default, with ``error`` when the run would refuse it) and ``sets`` (each set's ``staging``,
the prompt a painted set sends and the sentences of ``style.image`` left out of it, or ``error`` for a staging the
run would refuse).
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from services.music_production import h3_frames_for, shot_windows
from services.production_spec import ProductionError, prepare_plan
from services.production_preview import preview_extras
from services.production_quality_gate import gate, plan_warnings
from services.production_quality import profile_of
from services.production_treatment import treatment_warnings
from services.production_rooms import dry_run_images
from services.song_analysis import lyric_lines

TITLE_LIMIT = 12
CAPTION_LIMIT = 32
_TITLE_FIELDS = ("title", "date", "line")
_CAPTION_FIELDS = ("caption", "sub", "cta")
# What made the last long videos look thin: 160-178 s songs with 9-10 clips left 43-56 % of the runtime on stills.
LONG_SHOT_S = 10.0
REUSED_STILL = 3
MIN_SONG_SEEDS = 3
MISMATCH_S = 1.0       # song.file against song.duration
HELD_TAIL_S = 2.0      # the pilot's song ran 115 s under 30 s of shots: the last one was held 85 s


def dry_run(spec: Any, mcp: Any = None, *, root: Any = None, production_id: str | None = None,
            workspace: str | None = None, allow_thin: bool = False) -> dict[str, Any]:
    """Report the spec. ``mcp`` is accepted so tests can pass a spy and is never called."""
    _ = mcp
    try:
        spec = prepare_plan(spec, preview=True)
        auto = _auto_plan(spec)
        spec, expanded, pending = _expand_shots(spec)
    except ProductionError as error:
        return _blocked_preview(spec, error)
    shots = spec.get("shots") if isinstance(spec.get("shots"), list) else []
    usable = [shot for shot in shots if isinstance(shot, dict)]
    file_s = _song_file_seconds(spec, root)
    score = _score(spec, file_s)
    windows = shot_windows({**spec, "shots": usable}, score) if expanded else []
    rows = _rows(windows)
    cards = _scene2d_rows(rows, windows, spec, root, workspace, float(score["duration"]))
    holds, extra = preview_extras({**spec, "shots": usable}, score, windows, usable)
    for row, hold in zip(rows, holds):
        row["hold_after_clip"] = hold
    texts = [line["text"] for line in score["lines"]]
    missing = _uncovered(texts, usable)
    gaps = _gaps(windows, float(score["duration"]), spec.get("fill") or [])
    motion = _motion(windows, float(score["duration"]))
    titles = _spec_title(spec) + _field_hits(usable, _TITLE_FIELDS, TITLE_LIMIT)
    captions = _song_caption(spec) + _field_hits(usable, _CAPTION_FIELDS, CAPTION_LIMIT) + _lyric_captions(texts)
    minutes, source = _minutes(spec, sum(1 for row in rows if row.get("kind") == "h3"), root)
    from services.production_assets.report import asset_report
    blocking, allowed = gate(spec, root, workspace=workspace, allow_thin=allow_thin)
    return {
        "dry_run": True,
        **dry_run_images(spec),
        **asset_report(spec, usable, blocking),
        **_visible_defaults(spec, auto),
        "running": False,
        "expanded": expanded,
        "shots": spec.get("shots") if not expanded else "expanded",
        "windows": rows,
        "h3_frames": sum(row["frames"] for row in rows if "frames" in row),
        "lines_without_shot": missing,
        "gaps": gaps,
        "long_titles": titles,
        "long_captions": captions,
        "minutes": minutes,
        "estimate_source": source,
        "resolution": _crop(spec),
        "motion": motion,
        "blocking": blocking,
        "warnings": allowed + pending + _warnings(missing, gaps, titles, captions)
        + _unrepeated(_quality_warnings(spec, usable, motion), allowed) + extra
        + treatment_warnings(spec, usable) + plan_warnings(spec, root, production_id) + _song_warnings(spec, file_s, windows) + cards,
    }


def _blocked_preview(spec: Any, error: ProductionError) -> dict:
    report = {"dry_run": True, "running": False, "expanded": False, "windows": [], "warnings": [],
              "blocking": [{"code": error.code, "message": str(error)}]}
    if isinstance(spec, dict) and (spec.get("models") or spec.get("sets")):
        report["procedural_assets"] = {"blocked": True}
    return report


def _visible_defaults(spec: dict, auto: dict | None) -> dict[str, Any]:
    """The defaults a spec can change, as this spec gets them."""
    from services.production_models import set_report
    from services.production_video_model import check_video, resolve_video
    shown: dict[str, Any] = {"video_model": resolve_video(spec)}
    try:
        check_video(spec)
    except ProductionError as error:        # the run refuses it: do not show a fallback as if it were chosen
        shown["video_model"]["error"] = str(error)
    if auto:
        shown["auto_plan"] = auto
    sets = set_report(spec)
    if sets:
        shown["sets"] = sets
    return shown


def _auto_plan(spec: dict) -> dict | None:
    """``plan_report`` of a ``shots: "auto"`` spec after its preset (a preset may say nobody sings)."""
    if spec.get("shots") != "auto":
        return None
    try:
        from services.production_shot_plan import plan_report
    except ImportError:
        return None
    return plan_report(spec)


def _expand_shots(spec: dict) -> tuple[dict, bool, list[dict]]:
    """Expand ``shots: "auto"``. ImportError leaves the value unexpanded."""
    if spec.get("shots") != "auto":
        return spec, isinstance(spec.get("shots"), list), []
    try:
        from services.production_shot_plan import plan_shots
    except ImportError:
        return spec, False, [{"code": "shots_auto_unavailable"}]
    planned = plan_shots(spec)
    if isinstance(planned, list):
        planned = {**spec, "shots": planned}
    if not isinstance(planned, dict):
        return spec, False, [{"code": "shots_auto_unavailable"}]
    merged = {**spec, **planned}
    return merged, isinstance(merged.get("shots"), list), []


def _song_file_seconds(spec: dict, root: Any) -> float | None:
    """The length of ``song.file``: the run analyses that file and the montage runs all of it, whatever
    ``song.duration`` says. None without a workspace or a readable file."""
    song = spec.get("song") if isinstance(spec.get("song"), dict) else {}
    if not song.get("file") or root is None:
        return None
    from services.montage_shots import media_duration
    path = Path(root) / str(song["file"])
    seconds = media_duration(path) if path.is_file() else 0.0
    return round(seconds, 3) if seconds > 0 else None


def _song_warnings(spec: dict, file_s: float | None, windows: list[dict]) -> list[dict]:
    """``song_duration_mismatch`` when the file and the spec disagree by more than a second; ``held_tail`` when the
    last shot ends more than 2 s before the song (an H3 tail is ``gap_without_fill``'s)."""
    song = spec.get("song") if isinstance(spec.get("song"), dict) else {}
    found = []
    if file_s is not None and abs(float(song.get("duration") or 0) - file_s) > MISMATCH_S:
        found.append({"code": "song_duration_mismatch", "spec_s": song.get("duration"), "file_s": file_s,
                      "hint": "the video runs the file's length: trim the song or plan shots to its end"})
    end = file_s if file_s is not None else float(song.get("duration") or 0)
    last = windows[-1] if windows else None
    if last and last.get("kind") != "h3" and end - float(last["t1"]) > HELD_TAIL_S:
        found.append({"code": "held_tail", "key": last.get("key"), "shot_end": last["t1"], "song_end": end,
                      "seconds": round(end - float(last["t1"]), 1), "hint": "add shots up to the end of the song"})
    return found


def _score(spec: dict, file_s: float | None = None) -> dict[str, Any]:
    song = spec.get("song") if isinstance(spec.get("song"), dict) else {}
    duration = file_s if file_s is not None else max(0.0, float(song.get("duration") or 0))
    bpm = float(song.get("bpm") or 120) or 120.0
    return {"duration": duration, "beat": 60.0 / bpm, "bpm": bpm,
            "lines": _place(lyric_lines(str(song.get("lyrics") or "")), duration)}


def _place(texts: list[str], duration: float) -> list[dict]:
    if not texts or duration <= 0:
        return []
    slot = duration / len(texts)
    placed = []
    for index, text in enumerate(texts):
        t0 = round(index * slot, 3)
        placed.append({"t0": t0, "t1": round(min(duration, t0 + slot * 0.85), 3), "text": text})
    return placed


def _rows(windows: list[dict]) -> list[dict]:
    rows = []
    for shot in windows:
        row = {"key": shot.get("key"), "kind": shot.get("kind"), "t0": shot["t0"], "t1": shot["t1"]}
        if shot.get("kind") == "h3":
            row["frames"] = h3_frames_for(max(0.0, shot["t1"] - shot["t0"]))
        if shot.get("sing"):
            row["sing"] = True
        if shot.get("beat"):            # a trailer beat is the structure's own prose: show it
            row.update(beat=shot["beat"], **({"action": shot["action"]} if shot.get("action") else {}))
        rows.append(row)
    return rows


def _scene2d_rows(rows: list[dict], windows: list[dict], spec: dict, root: Any, workspace: str | None, duration: float) -> list[dict]:
    """Add each scene2d window's card and sources to its row; return the compiler's warnings."""
    from services.production_scene2d import dry_run_report, is_scene2d
    starts = [0.0] + [float(window["t0"]) for window in windows[1:]] + [duration]      # the cuts segments() makes
    found: list[dict] = []
    for index, (row, window) in enumerate(zip(rows, windows)):
        if is_scene2d(window):
            row["scene2d"], warnings = dry_run_report(window, spec, root, workspace or "default", starts[index + 1] - starts[index])
            found += warnings
    return found


def _covered(shots: list[dict]) -> set[int]:
    covered: set[int] = set()
    for shot in shots:
        if not isinstance(shot.get("line"), int):
            continue
        span = shot.get("span", 1)
        width = span if isinstance(span, int) and span > 0 else 1
        covered.update(range(shot["line"], shot["line"] + width))
    return covered


def _uncovered(texts: list[str], shots: list[dict]) -> list[dict]:
    covered = _covered(shots)
    return [{"index": index, "text": text} for index, text in enumerate(texts) if index not in covered]


def _gaps(windows: list[dict], duration: float, fill: Any) -> list[dict]:
    """Tails an H3 clip cannot cover when the spec has no fill. Stills have no clip limit."""
    if fill:
        return []
    if not windows:
        return [{"t0": 0.0, "t1": round(duration, 3)}] if duration > 0 else []
    cuts = [shot["t0"] for shot in windows]
    cuts[0] = 0.0
    cuts.append(float(duration))
    gaps = []
    for index, shot in enumerate(windows):
        if shot.get("kind") != "h3":
            continue
        start, end = cuts[index], cuts[index + 1]
        clip = h3_frames_for(max(0.0, shot["t1"] - shot["t0"])) / 24 - max(0.0, start - shot["t0"])
        if end - start > clip + 0.3:
            gaps.append({"key": shot.get("key"), "t0": round(start + max(clip, 0.0), 3), "t1": round(end, 3)})
    return gaps


def _motion(windows: list[dict], duration: float) -> dict[str, Any]:
    """How long the picture stands still. A still image (Ken Burns at best) is static; clips and the native desktop move."""
    if not windows or duration <= 0:
        return {"static_s": 0.0, "static_ratio": 0.0, "longest_shot_s": 0.0, "avg_shot_s": 0.0}
    starts = [float(shot["t0"]) for shot in windows]
    starts[0] = 0.0
    holds = [(shot, end - start) for shot, start, end in zip(windows, starts, [*starts[1:], duration])]
    static = sum(hold for shot, hold in holds if shot.get("kind") == "still")
    longest = max(holds, key=lambda item: item[1])
    return {"static_s": round(static, 1), "static_ratio": round(static / duration, 2), "longest_shot_s": round(longest[1], 1),
            "longest_shot": longest[0].get("key"), "avg_shot_s": round(duration / len(holds), 1)}


def _quality_warnings(spec: dict, shots: list[dict], motion: dict) -> list[dict]:
    """Choices that leave the result thin, reported before any GPU work."""
    profile = profile_of(spec)
    return [*_static_warnings(motion, profile), *_pace_warnings(spec, shots, profile), *_reused_stills(shots), *_setup_warnings(spec, shots, profile)]


def _unrepeated(found: list[dict], allowed: list[dict]) -> list[dict]:
    """With ``allow_thin`` the gate's own ``still_reused`` / ``too_static`` (shot keys and a message) is already in
    the warnings: the lighter one here for the same picture, or the same runtime, would only repeat it."""
    covered = {(item["code"], item.get("still")) for item in allowed}
    return [item for item in found if (item["code"], item.get("still")) not in covered]


def _static_warnings(motion: dict, profile: dict) -> list[dict]:
    found = []
    if motion.get("static_ratio", 0) > profile["static"]:
        found.append({"code": "too_static", "ratio": motion["static_ratio"], "limit": profile["static"],
                      "hint": "add H3 shots or shorten the still scenes"})
    if motion.get("longest_shot_s", 0) > LONG_SHOT_S:
        found.append({"code": "long_shot", "key": motion.get("longest_shot"), "seconds": motion["longest_shot_s"], "limit": LONG_SHOT_S})
    return found


def _pace_warnings(spec: dict, shots: list[dict], profile: dict) -> list[dict]:
    minutes = float((spec.get("song") or {}).get("duration") or 0) / 60
    clips = sum(1 for shot in shots if shot.get("kind") in ("h3", "scene3d", "scene2d"))
    if minutes <= 0 or not clips or clips / minutes >= profile["clips_per_minute"]:
        return []                       # no generated clips at all is a native look (desktop, 3D, stills): too_static covers the stills
    return [{"code": "few_clips", "per_minute": round(clips / minutes, 1), "minimum": profile["clips_per_minute"],
             "hint": "more H3, scene3d or scene2d shots, or a shorter song, or quality: draft"}]


def _reused_stills(shots: list[dict]) -> list[dict]:
    uses: dict[str, int] = {}
    for shot in shots:
        if shot.get("kind") == "still" and isinstance(shot.get("still"), str):
            uses[shot["still"]] = uses.get(shot["still"], 0) + 1
    return [{"code": "still_reused", "still": name, "shots": count} for name, count in uses.items() if count >= REUSED_STILL]


def _setup_warnings(spec: dict, shots: list[dict], profile: dict) -> list[dict]:
    found = []
    if any(shot.get("kind") == "h3" for shot in shots) and int(spec.get("max_takes") or 3) < min(2, profile["max_takes"]):
        found.append({"code": "single_take", "hint": "max_takes 1 keeps the first clip whatever it looks like"})
    song = spec.get("song") if isinstance(spec.get("song"), dict) else {}
    seeds = song.get("seeds")
    if not song.get("file") and isinstance(seeds, list) and 0 < len(seeds) < min(MIN_SONG_SEEDS, profile["seeds"]):
        found.append({"code": "few_song_seeds", "seeds": len(seeds), "hint": "the best of three candidates is picked by lyric recall"})
    return found


def _over(value: Any, limit: int) -> bool:
    return isinstance(value, str) and len(value) > limit


def _spec_title(spec: dict) -> list[dict]:
    title = spec.get("title")
    if not _over(title, TITLE_LIMIT):
        return []
    return [{"field": "title", "text": title, "length": len(title)}]


def _song_caption(spec: dict) -> list[dict]:
    song = spec.get("song") if isinstance(spec.get("song"), dict) else {}
    caption = song.get("caption")
    if not _over(caption, CAPTION_LIMIT):
        return []
    return [{"field": "caption", "text": caption, "length": len(caption)}]


def _field_hits(shots: list[dict], names: tuple[str, ...], limit: int) -> list[dict]:
    hits = []
    for shot in shots:
        title = shot.get("title")
        if isinstance(title, str) and "title" in names and _over(title, limit):
            hits.append({"key": shot.get("key"), "field": "title", "text": title, "length": len(title)})
        fields = title.get("fields") if isinstance(title, dict) else {}
        if not isinstance(fields, dict):
            continue
        for name in names:
            value = fields.get(name)
            if _over(value, limit):
                hits.append({"key": shot.get("key"), "field": name, "text": value, "length": len(value)})
    return hits


def _lyric_captions(texts: list[str]) -> list[dict]:
    return [{"index": index, "field": "line", "text": text, "length": len(text)}
            for index, text in enumerate(texts) if len(text) > CAPTION_LIMIT]


def _warnings(missing: list[dict], gaps: list[dict], titles: list[dict], captions: list[dict]) -> list[dict]:
    found: list[dict] = []
    found.extend({"code": "line_without_shot", **item} for item in missing)
    found.extend({"code": "gap_without_fill", **item} for item in gaps)
    found.extend({"code": "title_too_long", **item} for item in titles)
    found.extend({"code": "caption_too_long", **item} for item in captions)
    return found


def _minutes(spec: dict, h3_count: int, root: Any = None) -> tuple[float, str]:
    from services.production_estimate import estimate_minutes
    return estimate_minutes(spec, h3_count, root)


def _crop(spec: dict) -> dict:
    from services.production_resolution import crop_plan
    return crop_plan(spec)
