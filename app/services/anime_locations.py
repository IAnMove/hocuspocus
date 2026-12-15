"""Split on a spoken cue. Keep one cast, one set of voice take numbers and one music clock."""
from __future__ import annotations

PICTURE_SLOTS = ("background", "detail")
IMAGE_KEYS = tuple(key + suffix for suffix in ("", "2", "3", "4") for key in PICTURE_SLOTS)


def validate(data):
    story = data["story"]
    changes = story.get("changes", [])
    previous = 1
    for change in changes:
        if not previous < change["line"] <= len(story["lines"]):
            raise ValueError("Location changes need increasing line numbers starting at 2 within this script")
        previous = change["line"]
    used = IMAGE_KEYS[:2 * (1 + len(changes))]
    for field in ("assets", "artTakes"):
        if set(data.get(field, {})) - set(used) - {"takes"}:
            raise ValueError("This picture belongs to a location outside this script")
    if story.get("entrance") and data.get("set") == "carriage":
        raise ValueError("Keep the cast seated in the carriage")
    if any(change.get("entrance") and change["set"] == "carriage" for change in changes):
        raise ValueError("Keep the cast seated in the carriage")


def _slots(source, suffix):
    return {key: source[key + suffix] for key in PICTURE_SLOTS if key + suffix in source}


def _part(story, cue, start, stop):
    # No stale paintings, insert, or weather effects carried across a change of place.
    base = {key: story[key] for key in ("title", "light", "weather")}
    base.update({k: cue[k] for k in ("place", "detail", "prop", "light", "weather", "entrance", "opening") if k in cue})
    base["lines"] = story["lines"][start:stop]
    base["effects"] = [{**effect, "line": int(effect["line"]) - start}
                       for effect in story.get("effects", []) if start < effect["line"] <= stop]
    base["ending"] = story.get("ending", "together") if stop == len(story["lines"]) else "hold"
    return base


def locations(plan):
    """Yield the first global line index, local image suffix and script for each set."""
    story = plan["story"]
    if not story.get("changes"):
        yield 0, "", plan
        return
    settings = [story, *story["changes"]]
    boundaries = [0, *(int(cue["line"]) - 1 for cue in settings[1:]), len(story["lines"])]
    for i, setting in enumerate(settings):
        suffix = str(i + 1) if i else ""
        start, stop = boundaries[i:i + 2]
        assets = _slots(plan["assets"], suffix)
        if "takes" in plan["assets"]:
            assets["takes"] = plan["assets"]["takes"][start:stop]
        yield start, suffix, {**plan, "assets": assets, "set": setting.get("set", plan["set"]),
                              "artTakes": _slots(plan.get("artTakes", {}), suffix),
                              "story": _part(story, setting, start, stop)}
