"""Foam puppets in a Video 3D scene: models that carry their own card (``world_workshop/convert.py`` writes it).

The editor sews the puppet from the card and moves it (``ui/src/features/scene3d/puppet``). Its mouth is part of the body, so it
talks without a Character Kit, lips or a calibrated face: each line only needs its cues and, optionally, its audio.
"""
from __future__ import annotations

from services import world3d_talk as talk
from services.procedural_3d.glb_bounds import MAX_JSON_BYTES, _read_document
from services.world3d_scene_bounds import resolve_workspace_glb

MARK = "hocusPuppet"
SPEECH = {"version": 1, "enabled": True, "cues": [], "driver": "imported", "start": 0, "offset": 0, "gain": 1, "strength": 1,
          "clean": True, "style": "soft", "lip": "#9d4b50", "expression": "neutral", "blink": True, "eyes": False}


def is_puppet(slot: dict, workspace: str, workspace_dir) -> bool:
    if (slot.get("media") or "model3d") != "model3d":
        return False
    path, _reason = resolve_workspace_glb(slot.get("sourceUrl"), workspace, workspace_dir)
    if path is None:
        return False
    try:
        document = _read_document(path, MAX_JSON_BYTES)
        scene = document["scenes"][document.get("scene", 0)]
    except (ValueError, OSError, LookupError, TypeError):
        return False
    return isinstance(scene, dict) and MARK in (scene.get("extras") or {})


def _cue(cue, label: str) -> dict:
    sound = talk.cue_sound(cue, label)
    start, end = talk.number(cue.get("start"), f"{label}.start"), talk.number(cue.get("end"), f"{label}.end")
    if end < start:
        raise talk.TalkError("invalid_cue", f"{label} ends before it starts; {talk.CUE_DOC}")
    named = "viseme" in cue and "value" not in cue and "shape" not in cue
    return {"start": round(start, 3), "end": round(end, 3), "viseme": sound if named else talk.RHUBARB.get(sound, sound)}


def _clip(line, index: int, workspace: str) -> dict:
    if not isinstance(line, dict):
        raise talk.TalkError("invalid_line", f"lines[{index}] must be an object")
    raw = line.get("cues") if isinstance(line.get("cues"), list) else line.get("mouthCues") or []
    cues = sorted((_cue(cue, f"lines[{index}].cues[{n}]") for n, cue in enumerate(raw)), key=lambda cue: cue["start"])
    clip = {"id": f"line-{index}", "start": talk.number(line.get("start", 0), f"lines[{index}].start"), "offset": 0,
            "gain": talk.number(line.get("gain", 1), "gain", 0, 1), "driver": "imported",
            "cues": [cue for cue in cues if cue["end"] > cue["start"]]}
    audio = talk.line_audio(line, index, workspace)
    return {**clip, "audio": audio} if audio else clip


def apply_talk(slot: dict, lines, *, workspace: str) -> dict:
    """``lines`` replace whatever this puppet said before. A line ends where the next one starts."""
    if not isinstance(lines, list) or len(lines) > talk.MAX_LINES:
        raise talk.TalkError("invalid_line", f"lines must be a list of at most {talk.MAX_LINES}")
    clips = sorted((_clip(line, index, workspace) for index, line in enumerate(lines)), key=lambda clip: clip["start"])
    for clip, following in zip(clips, clips[1:]):
        if following["start"] <= clip["start"]:
            raise talk.TalkError("invalid_line", "Two lines of one puppet cannot start together")
        clip["end"] = following["start"]
    slot["speech"] = {**SPEECH, "clips": clips}
    return {"objectId": slot.get("id"), "cues": sum(len(clip["cues"]) for clip in clips),
            "tracks": [clip["id"] for clip in clips if clip.get("audio")]}
