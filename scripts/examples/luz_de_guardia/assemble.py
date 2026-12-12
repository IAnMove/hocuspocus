"""Publish an editable HocusPocus timeline and a single film with selectable subtitles."""

import json
import os
import shutil
import subprocess
from pathlib import Path

from services.montage_documents import MontageStore

ep, lab = Path(os.environ["EP"]), Path(os.environ["LAB"])
shots = json.loads((lab / "plan.json").read_text())
store = MontageStore(lambda _: str(ep))
timeline = "La-respuesta.montage.json"


def url(name):
    return f"/api/v1/file/{name}?workspace={ep.name}"


clips = []
for shot in shots:
    key = shot["name"]
    src = lab / "shots" / (key + ".mp4")
    name = f"Plano-{shot['index'] + 1:02d}-{key}.mp4"
    if not (ep / name).exists() or (ep / name).stat().st_mtime < src.stat().st_mtime:
        shutil.copy2(src, ep / name)
    origin = dict(kind="render", shotId=key)
    if key in ("harbour", "sky", "coda"):
        origin.update(scene="El-faro.world3d.scene.json", note="Video 3D + Video 2D")
    clips.append(dict(id=key, name=name[:-4], source=url(name), origin=origin, muted=True))
doc = dict(
    version=1,
    name="Luz de guardia — La respuesta",
    width=1280,
    height=720,
    fps=24,
    clips=clips,
    soundtrack=dict(name="La respuesta", source=url("La-respuesta.wav"), loop=False),
)
if not (ep / timeline).exists():
    store.save(ep.name, doc, file=timeline, expected_revision=0)
print("Editable cuts", len(store.get(ep.name, timeline)["montage"]["clips"]))
playlist = lab / "shots" / "timeline.txt"
playlist.write_text("".join(f"file '{s['name']}.mp4'\n" for s in shots))
dst = ep / "Luz-de-guardia.mp4"
subprocess.run(
    [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        str(playlist),
        "-i",
        str(ep / "La-respuesta.wav"),
        "-i",
        str(ep / "Luz-de-guardia.srt"),
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-map",
        "2:s",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-c:s",
        "mov_text",
        "-metadata:s:s:0",
        "language=spa",
        "-metadata:s:a:0",
        "language=spa",
        "-metadata",
        "title=Luz de guardia — La respuesta",
        "-movflags",
        "+faststart",
        str(dst.with_suffix(".tmp.mp4")),
    ],
    check=True,
)
dst.with_suffix(".tmp.mp4").replace(dst)
print(dst)
