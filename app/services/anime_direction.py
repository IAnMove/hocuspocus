"""Expand a short authored story into the same cel compiler used by the editor and CLI."""
from __future__ import annotations

from services import (
    anime_board,
    anime_edit,
    anime_effects,
    anime_script,
    cel_composition,
)
from services.anime_acting import (
    ARRIVAL,
    FPS,
    cameras,
    establishing,
    paper_mouths,
    performance,
    timeline,
)
from services.anime_locations import locations
from services.anime_stills import place_paintings, sky_view, validate_paintings
from services.mcp_compact import compact_scene


def _cast(plan, timeline_rows, cuts, speaking):
    roles = {line["who"] for line in timeline_rows}
    for who in sorted(roles):
        actor = plan["cast"][who]
        entrance = plan["story"].get("entrance", {}).get(who)
        cel = {"facing": "right" if who == "A" else "left", "seated": plan["set"] == "carriage",
               "wind": .12 if plan["story"]["weather"] == "still" else .65, "inPlace": True,
               "lighting": plan["story"]["light"], "exposure": 2,
               **actor.get("design", {}), "beats": performance(who, timeline_rows, cuts, entrance)}
        if plan.get("reflectedLight"):
            cel["reflectedLight"] = True
        if entrance:
            cel.update(inPlace=False, anchorTime=ARRIVAL[entrance])
        if not speaking:
            cel["cues"] = paper_mouths(who, timeline_rows)
        line = {"id": who, "name": actor["name"], "preset": "cel-" + actor["look"], "cel": cel}
        if len(roles) == 1 and not cel["seated"]:
            line["x"] = 48 if who == "A" else 52
        if establishing(plan) and not cel["seated"] and not plan["story"].get("entrance"):
            line["showFrom"] = cuts[1]["start"]
        yield line


def _location(plan):
    choices = {"platform": ["sky", "harbor", "station"], "carriage": ["sky", "harbor", "carriage"],
               "coast": ["sky", "harbor", "lighthouse", "pier"], "roof": ["sky", "terrace"]}
    selected = choices[plan["set"]]
    if plan["assets"].get("background"):
        selected = ["carriage"] if plan["set"] == "carriage" else []
    return [{"preset": "cel-" + key, "cel": {"palette": plan["story"]["light"], "seed": plan["seed"]}}
            for key in selected]


def _air(plan):
    weather = plan["story"]["weather"]
    seed = plan["seed"]
    layers = [{"preset": "cel-light", "cel": {"seed": seed, "intensity": .48}}]
    if weather != "still":
        layers.append({"preset": "cel-" + weather, "cel": {"intensity": .42, "seed": seed, "wind": .56}})
    return layers


def measure_voices(plan, workspace_dir):
    takes = plan["assets"].get("takes")
    if not takes:
        return [], []
    from services.anime_voice import installed_analyzer

    rows = plan["story"]["lines"]
    lines = [{"actor": row["who"], "text": row["text"], "language": plan["language"], "filename": name}
             for row, name in zip(rows, takes)]
    actors = [{"id": who, "preset": "cel-" + role["look"]} for who, role in plan["cast"].items()]
    scene = {"workspace": plan["workspace"], "layers": actors, "direction": "dialogue", "lines": lines}
    measured, warnings = cel_composition.prepare(scene, workspace_dir, analyzer=installed_analyzer())
    return measured["lines"], warnings


def _request(plan, rows, cuts, duration, measured):
    width, height = anime_script.SIZES[plan["format"]]
    cast = list(_cast(plan, rows, cuts, bool(measured)))
    return {
        "name": plan["story"]["title"], "width": width, "height": height, "fps": FPS,
        "duration": duration, "overShoulder": True,
        "layers": [*_location(plan), *cast, *_air(plan), *anime_effects.layers(plan, rows, duration)],
        "lines": [{**voice, "startTime": row["start"]} for voice, row in zip(measured, rows)],
        "shots": [{k: v for k, v in cut.items() if k in ("start", "move", "target", "partner")} for cut in cuts],
    }


def _caption(index, row, portrait):
    return {"id": f"rehearsal-{index}", "text": row["text"], "start": row["start"], "end": row["end"],
            "preset": "rise", "align": "center", "font": "sans", "weight": 600, "x": 50,
            "y": 83 if portrait else 88, "size": 3.2 if portrait else 4.2, "maxWidth": 86,
            "enter": {"preset": "none", "duration": 0}, "color": "#fff9ec",
            "stroke": {"color": "#0b102b", "width": .09}, "loop": "none"}


def _scene(plan, measured, compile_cels):
    rows, duration = timeline(plan, measured)
    cuts = cameras(plan, rows, duration)
    request = _request(plan, rows, cuts, duration, measured)
    shaped = compile_cels(cel_composition.validated_input(request))
    scene = shaped["document"]
    if not measured:
        scene["texts"] = [_caption(i, row, scene["height"] > scene["width"]) for i, row in enumerate(rows)]
    place_paintings(plan, scene, cuts)
    sky_view(scene, cuts)
    anime_effects.foreground(scene, plan["story"], directed="director" in plan)
    return {**shaped, "timeline": rows, "cuts": cuts}


def _scenes(plan, measured, compile_cels):
    for stage, (start, _, part) in enumerate(locations(plan), 1):
        scene = _scene(part, measured[start:start + len(part["story"]["lines"])], compile_cels)
        if "director" in plan:
            for cut in scene["cuts"]:
                cut.update(stage=stage, set=part["set"])
                if "line" in cut:
                    cut["line"] += start
        yield scene


def direct(data, workspace_dir, compile_cels, compose_board):
    plan = anime_script.plan(data)
    validate_paintings(plan, workspace_dir)
    measured, warnings = measure_voices(plan, workspace_dir)
    shaped = anime_edit.join(list(_scenes(plan, measured, compile_cels)))
    if "director" in plan:
        anime_board.apply(shaped, plan["director"], compose_board)
    return {**shaped, "mode": "recorded" if measured else "rehearsal", "media": plan["media"],
            "warnings": [*warnings, *shaped["warnings"]]}


def summary(shaped):
    media = shaped["media"]
    images = sum(job["command"]["operation"] == "generation.image" for job in media)
    board = {"director": anime_board.compact(shaped["director"])} if "director" in shaped else {}
    return {**compact_scene(shaped["document"], shaped["warnings"]), **board, "lineCount": len(shaped["timeline"]),
            "mode": shaped["mode"], "images": images, "voices": len(media) - images, "cuts": len(shaped["cuts"])}
