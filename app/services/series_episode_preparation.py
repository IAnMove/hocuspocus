"""Read-only, shot-by-shot coverage of an episode before recording dialogue or exporting any frames."""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass

from services.series_episode_cast import inspect_cast
from services.series_episode_staging import staging_options, take_state
from services.series_kit_pins import kits_for_episode
from services.series_language_versions import localized_view, missing_lines
from services.series_native_render import changed_shots, renders_shot
from services.series_review import episode_mode
from services.series_review_gate import shot_pass
from services.series_shot_plan import language_key
from services.series_take_inputs import accepted_inputs
from services.series_video_foley import VIDEO_METHODS


@dataclass(frozen=True)
class _Episode:
    series: dict
    episode: dict
    root: str
    kits: dict
    language: str
    original: bool
    untranslated: set[str]
    changed: set[str]

    def inputs(self, shot: dict) -> str:
        return accepted_inputs(self.series, shot, self.kits, self.root, self.episode)


def _blocked(row: dict) -> bool:
    return bool(row["issues"]) or any(person["issues"] for person in row["cast"])


def _status(row: dict) -> str:
    if row["take"] == "busy":
        return "busy"
    if row["pass"] == "external":
        return "external"
    if row["pass"] == "wait":
        return "approval"
    if row["pass"] == "skip" or (row["take"] == "approved" and not row["changed"]):
        return "approved"
    if _blocked(row):
        return "blocked"
    if row["pass"] in ("final", "promote", "foley"):
        return "ready" if row["changed"] else row["take"]
    return "ready" if row["take"] == "missing" else row["take"]


def _step(view: _Episode, shot: dict) -> tuple[str, str | None]:
    if not renders_shot(shot, view.episode):
        return ("setup" if shot.get("productionMethod") == "animation_3d" else "external"), None
    kind, detail = shot_pass(view.series, view.episode, shot, view.inputs, explicit=False, original=view.original)
    if kind == "render" and shot.get("productionMethod") in VIDEO_METHODS:
        return "foley", None
    return kind, detail if kind == "wait" else None


def _take(view: _Episode, shot: dict) -> str:
    """A take in a different dub is neither a preview nor a reason to skip a new recording."""
    assets = view.series.get("assets") or {}
    attempts = []
    for attempt in shot.get("attempts") or []:
        outputs = attempt.get("outputAssetIds") or []
        asset = assets.get(outputs[0]) if outputs else {}
        language = ((asset or {}).get("metadata") or {}).get("language")
        if (language == view.language or (not language and view.original) or attempt.get("status") != "completed"):
            attempts.append(attempt)
    return take_state({**shot, "attempts": attempts})


def _row(view: _Episode, shot: dict, staging: dict) -> dict:
    kind, wait = _step(view, shot)
    cast, issues = [], []
    if shot.get("productionMethod") not in VIDEO_METHODS and kind != "promote":
        cast, issues = inspect_cast(view.series, view.episode, shot, view.kits, view.language, view.original, view.root)
    if any(beat.get("id") in view.untranslated for beat in shot.get("dialogueBeats") or []):
        issues.append("untranslated")
    row = {"id": shot["id"], "order": shot["order"], "method": shot.get("productionMethod"),
           "take": _take(view, shot), "pass": kind, "changed": shot["id"] in view.changed,
           "cast": cast, "issues": issues, **({"wait": wait} if wait else {}), **staging}
    row["status"] = _status(row)
    return row


def _scope(rows: list[dict]) -> dict:
    """A safe first pass never replaces a take under review or an approved take."""
    ready = [row["id"] for row in rows if row["status"] == "ready"]
    eligible = [row for row in rows if row["pass"] not in ("external", "wait", "setup")
                and row["take"] != "busy" and not _blocked(row)]
    return {"total": len(rows), "counts": dict(Counter(row["status"] for row in rows)),
            "readyShotIds": ready, "partial": len(ready) < len(rows),
            "changedShotIds": [row["id"] for row in eligible if row["changed"]],
            "renderableShotIds": [row["id"] for row in eligible if row["pass"] != "skip"],
            "suggested": sum(bool(row.get("choices")) for row in rows)}


def agent_report(report: dict) -> dict:
    """MCP selects by ID. Leave full 3D patches and duplicate mark assignments to the editor."""
    rows = []
    for shot in report.get("shots", []):
        row = {key: value for key, value in shot.items() if key != "choices" and value != []}
        if shot.get("choices"):
            row["choices"] = [{key: value for key, value in choice.items() if key != "patch"}
                              for choice in shot["choices"]]
        rows.append(row)
    return {**report, "shots": rows}


def prepare_episode(series: dict, episode: dict, kits: dict, root: str, *, mixed: bool = False,
                    locale: str = "en", language: str | None = None) -> dict:
    """Inspect one immutable library snapshot. A suggestion never makes a shot ready until a caller saves it."""
    audio = language or language_key(series)
    original = audio == language_key(series)
    project, version = localized_view(series, episode, audio)
    active = kits_for_episode(kits, episode, root)
    changed = changed_shots(project, version, active, root, original)
    untranslated = set() if original else set(missing_lines(episode, audio))
    view = _Episode(project, version, root, active, audio, original, untranslated, set(changed))
    shots = sorted(version.get("shots") or [], key=lambda item: item["order"])
    options = staging_options(series, episode, shots, mixed, locale) if original else {}
    rows = [_row(view, shot, options.get(shot["id"], {})) for shot in shots]
    return {"seriesId": series["id"], "episodeId": episode["id"], "revision": series["revision"],
            "language": audio, "reviewMode": episode_mode(episode), "shots": rows, **_scope(rows)}
