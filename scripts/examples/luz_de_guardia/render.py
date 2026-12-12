"""One independently recoverable output per shot."""

import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from services.production_assets.pictures import fingerprint

lab = Path(os.environ["LAB"])
shots = json.loads((lab / "plan.json").read_text())
common = fingerprint(*(Path(p).read_text() for p in ("art.cjs", "world.cjs", "render.cjs", lab / "engine.cjs")))


def render(shot):
    key = shot["name"]
    orbit = (lab / "orbit" / "done").read_text() if key in ("harbour", "sky", "coda") else None
    token = fingerprint(common, shot, orbit)
    base = lab / "shots" / key
    dst, marker = base.with_suffix(".mp4"), base.with_suffix(".done")
    if marker.is_file() and dst.is_file() and marker.read_text() == token:
        print("Reused", key, flush=True)
        return
    subprocess.run(["node", "--expose-gc", "render.cjs", key], check=True)
    tmp = base.with_suffix(".tmp.mp4")
    count = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_frames",
            "-of",
            "csv=p=0",
            str(tmp),
        ],
        text=True,
    )
    if int(count) != round(shot["duration"] * 24):
        raise RuntimeError("Unexpected frame count for " + key)
    tmp.replace(dst)
    marker.write_text(token)
    print("Rendered", key, int(count), flush=True)


with ThreadPoolExecutor(max_workers=3) as pool:
    list(pool.map(render, shots))
