"""Check a silent edit before recording. Move notes only between matching staged shots."""
from __future__ import annotations

from dataclasses import dataclass

from services import anime_script, video2d_compile


def _compile(data, folder):
    command = {"version": 1, "operation": anime_script.OPERATION, "input": {**data, "full": True}}
    return video2d_compile.execute(command, workspace_dir=lambda _: str(folder))["result"]


def _dialogue(scene):
    return [(row["who"], row["text"]) for row in scene["timeline"]]


def _staging(board):
    # A line can run over a cut when spoken. Match the primary line of the shot, not all intersecting lines.
    fields = ("shot", "line", "stage", "set", "angle", "view", "actors")
    return [tuple(shot.get(key) for key in fields) for shot in board["shots"]]


@dataclass(frozen=True)
class Approval:
    board: dict
    dialogue: list
    notes: dict

    def transfer(self, ready, folder):
        spoken = _compile({**ready, "director": {}}, folder)
        target = spoken["director"]
        if (spoken["mode"] != "recorded" or _dialogue(spoken) != self.dialogue
                or _staging(target) != _staging(self.board)):
            raise ValueError("The dialogue or shot list changed. Rehearse the new takes before adding camera notes.")
        # A shot number only has meaning on this exact new revision. Line notes remain portable.
        notes = {k: v for k, v in self.notes.items() if k != "revision"}
        if any("shot" in edit for edit in notes["overrides"]):
            notes["revision"] = target["revision"]
        report = {"fromRevision": self.board["revision"], "toRevision": target["revision"],
                  "fromFrames": self.board["frames"], "toFrames": target["frames"],
                  "shots": [{"shot": shot["shot"], "motion": shot["motion"], "from": shot["startFrame"],
                             "to": new["startFrame"]} for shot, new in zip(self.board["shots"], target["shots"])
                            if shot["reason"] == "note"]}
        return {**ready, "director": notes}, report


def approve(spec, folder):
    if spec.get("assets", {}).get("takes"):
        raise ValueError("--rehearsal-camera requires a silent rehearsal. For recorded takes use --camera-file.")
    # The director validates the original hash, duplicate targets, inserts and shot numbers before any TTS.
    scene = _compile(spec, folder)
    if scene["mode"] != "rehearsal":
        raise ValueError("Expected a silent rehearsal")
    return Approval(scene["director"], _dialogue(scene), spec["director"])
