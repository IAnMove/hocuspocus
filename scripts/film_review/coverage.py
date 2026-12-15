"""Check foreground alpha in the source drawings, separately from optical changes in the movie."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

UI = Path(__file__).resolve().parents[2] / "ui"


def _validated(scene):
    from fastapi import HTTPException
    from services.scene2d_export import validated_document

    try:
        return validated_document(scene)
    except HTTPException as error:
        raise ValueError("Invalid Video 2D document for foreground checks") from error


def _request(scene, info):
    shots = info["shots"]
    if not scene or len(shots) > 32 or not all(s.get("stage") in (1, 2, 3, 4) and "angle" in s for s in shots):
        raise ValueError("--check-faces needs a native production with its director shot list")
    if scene["fps"] != 24 or (scene["width"], scene["height"]) not in {(1920, 1080), (1080, 1920), (1080, 1080)}:
        raise ValueError("Expected a directed anime at 24 fps")
    keys = ("startFrame", "endFrame", "stage", "angle")
    return {"scene": _validated(scene), "shots": [{k: s[k] for k in keys} for s in shots]}


def inspect(scene, info):
    request = json.dumps(_request(scene, info), allow_nan=False).encode()
    proc = subprocess.run(["node", "scripts/animation/checkFaces.mjs"], input=request, cwd=UI,
                          capture_output=True, timeout=300, check=False)
    if proc.returncode:
        reason = proc.stderr.decode(errors="replace")[-350:]
        raise ValueError(f"Unable to check foregrounds. Check ui dependencies and Playwright Chromium. {reason}")
    rows = json.loads(proc.stdout)
    if not isinstance(rows, list) or len(rows) != len(info["shots"]):
        raise ValueError("Incomplete foreground check")
    for row, shot in zip(rows, info["shots"]):
        if row["checkedFrames"] != shot["endFrame"] - shot["startFrame"]:
            raise ValueError("Foreground check is out of sync")
        shot["foreground"] = {"landmarks": row["landmarks"], "checkedFrames": row["checkedFrames"]}
        for issue in row["issues"]:
            shot["issues"].append({"code": "face_cover", **issue})
