"""Plan each camera against the actual cutout alpha, including listeners."""

import asyncio
import json
import os
from pathlib import Path

from services.character_kit_library import (
    patch_character_kit,
    read_character_kit_library,
)
from services.series_commands import command_handlers

lab = Path(os.environ["LAB"])
ep = Path(os.environ["EP"])
group = [("nilo", 23, 97, 81, 1), ("pipa", 77, 77, 60, -1), ("luma", 52, 74, 51, -1)]
layout = {
    "pier": [("nilo", 32, 96, 80, 1), ("pipa", 68, 78, 70, -1)],
    "alert": [("pipa", 57, 103, 105, -1)],
    "rescue": [("nilo", 44, 112, 107, 1)],
    "dive": [("pipa", 60, 67, 65, -1)],
    "rise": [("pipa", 51, 61, 58, -1), ("luma", 48, 85, 44, 1)],
    "ouch": [("pipa", 75, 66, 54, -1), ("luma", 40, 100, 97, 1)],
    "three": group,
    "visitor": [("luma", 54, 100, 102, -1)],
    "me": [("nilo", 45, 136, 132, 1)],
    "signal": [group[0], ("luma", 62, 92, 82, -1)],
    "pause": group,
    "buoy": [("nilo", 43, 115, 111, 1)],
    "joke": [("pipa", 53, 105, 107, -1)],
    "up": group,
    "answer": group,
    "here": [("nilo", 46, 112, 110, 1)],
}
faces = dict(nilo=[31, 19, 73, 46], pipa=[22, 23, 63, 53], luma=[28, 37, 72, 65])
for key in faces:
    library = read_character_kit_library(str(ep))
    if key not in library["kits"]:

        def asset(pose):
            return dict(
                id=key + "-" + pose,
                name=key.title() + " " + pose,
                source=key + ("" if pose == "base" else "-" + pose) + ".png",
                kind="image",
                alphaStatus="transparent",
                reviewState="approved",
            )

        kit = dict(
            version=1,
            id=key,
            name=key.title(),
            style="cutout",
            base=asset("base"),
            poses={"look-up": asset("look-up"), "react": asset("react")},
        )
        patch_character_kit(str(ep), key, kit, base_revision=library["revision"])

shots = json.loads((lab / "timeline.json").read_text())
previous = None
director = command_handlers(lambda: "", lambda _: str(ep), lambda: str(lab))["series.shot.direct"]
for i, shot in enumerate(shots):
    shot["index"] = i
    cast = shot["cast"] = [
        dict(
            id=key,
            file=key + ".png",
            x=x,
            feet=y,
            height=h,
            facing="right" if look == 1 else "left",
            gait="still" if key == "nilo" else "glide",
            face=faces[key],
        )
        for key, x, y, h, look in layout.get(shot["name"], [])
    ]
    if not cast:
        continue
    lines = [{k: l[k] for k in ("who", "start", "end")} for l in shot["lines"]]
    request = dict(
        workspace=ep.name,
        duration=shot["duration"],
        mood=shot["mood"],
        lines=lines,
        cast=cast,
        restage=len(cast) > 1,
    )
    if previous:
        request["previous"] = previous
    choice = asyncio.run(director({"version": 1, "input": request}))["result"]
    shot["direction"] = choice
    previous = choice["camera"]["move"]
    print(shot["name"], previous, choice["camera"]["warnings"])
(lab / "plan.json").write_text(json.dumps(shots, ensure_ascii=False))
(ep / "Direccion.json").write_text(
    json.dumps(
        [
            {**s, "lines": [{k: v for k, v in l.items() if k not in ("amp", "file")} for l in s["lines"]]}
            for s in shots
        ],
        indent=2,
        ensure_ascii=False,
    )
)
