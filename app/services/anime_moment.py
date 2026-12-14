"""Expand a single story cue into editable staging, without guessing absolute times."""
from __future__ import annotations

from copy import deepcopy

KINDS = ["aurora", "comet", "whale", "fireflies", "signal", "radio"]
# Waiting before the line lets us see the event before the actor names it.
# The pause afterwards leaves the actors and the audience some time to take it in.
_MARKS = {
    # seconds before, pause after, camera, gaze, gesture
    "aurora": (2.1, 2.25, "sky", "sky", "point"),
    "comet": (.63, 1.2, "sky", "sky", "point"),
    "whale": (1.3, 3.2, "sky", "sky", "point"),
    "fireflies": (.9, 1.32, "back", "horizon", "reach"),
    "signal": (.26, 1.5, "back", "horizon", "point"),
    "radio": (.1, .6, "detail", "down", "listen"),
}
_EFFECT = {
    "aurora": {"period": 16},
    "comet": {"period": 3.4, "duration": 3.4},
    "whale": {"period": 10, "duration": 10},
    "fireflies": {"x": 51, "y": 61, "period": 10, "travel": {"x": 50, "y": 40, "seconds": 8}},
    "signal": {"x": 53, "y": 60, "period": 8, "duration": 4, "scale": .5},
    "radio": {"x": 45, "y": 66, "period": 2, "duration": 2},
}


def _within(story, index):
    place = story
    first = 0
    for change in story.get("changes", []):
        at = int(change["line"]) - 1
        if at > index:
            return place, first, at
        place, first = change, at
    return place, first, len(story["lines"])


def _act(row, shot, gaze, gesture, pause):
    if row.get("shot", "auto") == "auto":
        row["shot"] = shot
    row.setdefault("look", gaze)
    row.setdefault("gesture", gesture)
    row.setdefault("pause", pause)


def apply(story):
    """The input is already a private copy. Respect explicit choices and location boundaries."""
    cue = story.pop("moment", None)
    if not cue:
        return
    index, kind = int(cue["line"]) - 1, cue["kind"]
    rows = story["lines"]
    if index >= len(rows):
        raise ValueError("The moment must refer to an existing line")
    place, first, stop = _within(story, index)
    wait, pause, shot, gaze, gesture = _MARKS[kind]
    if first < index:
        _act(rows[index - 1], "profile", gaze, "listen" if kind == "radio" else "rest", wait + .24)
    _act(rows[index], shot, gaze, gesture, pause)
    if index + 1 < stop:
        _act(rows[index + 1], "close", gaze, "heart", .55)
    if stop == len(rows) and kind in ("aurora", "fireflies"):
        story.setdefault("ending", "back")
        rows[-1].setdefault("pause", 2.8)
    if kind == "radio":
        place["prop"] = "radio"
    effects = story.setdefault("effects", [])
    if len(effects) == 8:
        raise ValueError("Leave one effect free for the moment")
    effects.append({"kind": "echo" if kind == "radio" else kind, "line": index + 1, "offset": -wait,
                    **deepcopy(_EFFECT[kind])})
