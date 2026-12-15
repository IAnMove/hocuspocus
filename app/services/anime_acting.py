"""Cinematic timing for two speakers. A line is measured once, then held in frame units."""
from __future__ import annotations

import math
import re
import unicodedata

from services import anime_pauses

FPS = 24
ARRIVAL = {"run": 1.5, "walk": 2.75}
# gesture, expression, listener's expression and breath before the next sentence
ACTING = {
    "quiet": ("rest", "neutral", "neutral", .36),
    "ask": ("reach", "worried", "neutral", .43),
    "wonder": ("reach", "surprised", "happy", .68),
    "fear": ("brace", "worried", "surprised", .29),
    "anger": ("point", "angry", "worried", .22),
    "joy": ("nod", "happy", "happy", .54),
    "sad": ("heart", "worried", "worried", .85),
    "resolve": ("nod", "neutral", "happy", .52),
}
VISEMES = {
    **{c: "M" for c in "bmp"}, **{c: "F" for c in "fv"}, **{c: "L" for c in "ldnt"},
    **{v: v.upper() for v in "aeiou"},
}


def _snap(seconds):
    return round(seconds * FPS) / FPS


def _inflection(line):
    if line.get("beat"):
        return line["beat"]
    text = line["text"]
    if "?" in text:
        return "ask"
    if "!" in text:
        return "wonder"
    if "…" in text or "..." in text:
        return "sad"
    return "quiet"


def _estimate(text):
    letters = sum(c.isalnum() for c in text)
    return max(.95, letters / 13 + .22 * len(re.findall(r"[,;…]|\.{2,}", text)) + .24)


def _automatic(beat, i, count):
    if i == 0:
        return "two"
    if i == count - 1:
        return "push"
    if beat in {"sad", "resolve"}:
        return "push"
    if beat in {"fear", "wonder", "anger"}:
        return "close"
    if beat == "ask":
        return "profile" if i < 3 else "close"
    return ("reaction", "close", "profile", "two")[i % 4]


def _has_insert(plan):
    return "detail" in plan["assets"] or "prop" in plan["story"]


def _insert_index(lines):
    explicit = next((i for i, line in enumerate(lines) if line.get("shot") == "detail"), None)
    if explicit is not None:
        return explicit
    available = [i for i, line in enumerate(lines) if line.get("shot", "auto") == "auto"]
    return min(available, key=lambda i: abs(i - len(lines) // 2), default=None)


def _row(line, i, start, length, insert, count):
    beat = _inflection(line)
    shot = line.get("shot", "auto")
    if shot == "auto":
        shot = "detail" if i == insert else _automatic(beat, i, count)
    acting = {k: line[k] for k in ("look", "gesture", "eyelids") if k in line}
    return dict(who=line["who"], beat=beat, shot=shot, text=line["text"], start=start, end=start + length, **acting)


def _continue_shot(plan):
    # A walk or run still needs the wide shot before the actor reaches their mark.
    return plan["story"].get("opening") == "continue" and not plan["story"].get("entrance")


def establishing(plan):
    """Keep the opening shot and all dialogue on the same frames when a painting arrives."""
    return not _continue_shot(plan) and bool(plan["story"].get("place") or plan["assets"].get("background"))


def timeline(plan, measured, *, mark_pauses=False):
    story = plan["story"]
    lines = story["lines"]
    detail = story.get("detail") or _has_insert(plan)
    insert = _insert_index(lines) if detail else None
    result = []
    cursor = 1.65 if establishing(plan) else 1.05
    for who, action in story.get("entrance", {}).items():
        if not any(row["who"] == who for row in lines):
            raise ValueError("An entering actor needs a line at this location")
        cursor = max(cursor, ARRIVAL[action] + .58)
    for i, line in enumerate(lines):
        start = math.ceil(cursor * FPS - 1e-8) / FPS
        length = measured[i]["duration"] if measured else _estimate(line["text"])
        row = _row(line, i, start, length, insert, len(lines))
        if mark_pauses or line.get("afterPause"):
            row["gestureCue"] = anime_pauses.cue(row["text"], length, measured[i] if measured else None, FPS)
        result.append(row)
        gap = ACTING[row["beat"]][3] + (.4 if row["shot"] == "detail" else 0)
        cursor = row["end"] + line.get("pause", gap)
    tail = max(1.5, lines[-1].get("pause", 0))
    duration = math.ceil((result[-1]["end"] + tail) * FPS) / FPS
    if duration > 600:
        raise ValueError("This episode exceeds ten minutes. Split it into scenes.")
    return result, duration


def paper_mouths(who, rows):
    """Cheap rehearsal only. Never infer timing from spelling when a take exists."""
    cues = []
    for row in rows:
        if row["who"] != who:
            continue
        text = "".join(c for c in unicodedata.normalize("NFD", row["text"].lower())
                       if not unicodedata.combining(c))
        step = (row["end"] - row["start"]) / max(1, len(text))
        for i, char in enumerate(text):
            start = row["start"] + step * i
            shape = VISEMES.get(char, "E" if char.isalpha() else "rest")
            cues.append({"start": start, "end": row["start"] + step * (i + 1), "viseme": shape})
    return cues


def _at(events, time, **beat):
    point = max(0, _snap(time))
    events.setdefault(point, {"time": point}).update(beat)


def _wait_for_pause(events, row, look, action, expression, gaze):
    # Meet the partner's eyes first. Lead the arm by four frames, then let the listener follow.
    cue = row["start"] + row["gestureCue"]["offsetFrames"] / FPS
    tail = row["end"] - cue
    _at(events, row["start"] - .24, transition=.28, action="rest", expression="neutral",
        lookX=look * .78, lookY=-.08)
    _at(events, cue - 4 / FPS, transition=4 / FPS, expression=expression, lookX=gaze[0], lookY=gaze[1])
    _at(events, cue, transition=min(.35, tail * .55), action=action)
    if tail > 1.65 and action not in {"heart", "rest"}:
        _at(events, row["end"] - .55, action="rest", transition=.45)


def _speaker(events, row, look, span):
    action, expression, _, _ = ACTING[row["beat"]]
    action = row.get("gesture", action)
    lost = row["beat"] in {"sad", "fear"}
    start = row["start"]
    gaze = _gaze(look, row.get("look"))
    if "offsetFrames" in row.get("gestureCue", {}):
        _wait_for_pause(events, row, look, action, expression, gaze)
        return
    _at(events, start - .24, transition=.28, action="rest", expression=expression,
        lookX=look * .28 if lost else gaze[0], lookY=.52 if lost else gaze[1])
    _at(events, start + min(.55, span * .22), transition=min(.46, span * .3),
        action=action, expression=expression, lookX=gaze[0], lookY=.08 if lost else gaze[1])
    if span > 2.45 and action not in {"heart", "rest"}:
        _at(events, row["end"] - .7, action="rest", transition=.56)


def _gaze(look, mark):
    return {"sky": (look * .28, -.9), "horizon": (look * .24, -.1),
            "down": (look * .36, .86), "away": (-look * .85, .18)}.get(mark, (look * .78, -.08))


def _listener(events, row, look, span):
    reaction = ACTING[row["beat"]][2]
    _at(events, row["start"] - .12, transition=.36, action="rest", lookX=look * .83,
        lookY=-.04, expression="neutral")
    pause = row.get("gestureCue", {}).get("offsetFrames")
    offset = min(span * .52, .69) if pause is None else (pause + 4) / FPS
    response = {"worried": "heart", "happy": "nod", "surprised": "rest", "neutral": "rest"}
    action = "listen" if row["beat"] == "ask" and span > 2.2 else response[reaction]
    x, y = _gaze(look, row.get("look") if row.get("look") in {"sky", "horizon"} else None)
    _at(events, row["start"] + offset, transition=.34, action=action, expression=reaction, lookX=x, lookY=y)


def _eyelids(events, who, rows):
    """Prepare on the existing speaker beat. A short gap between closed lines needs no extra blink."""
    release = None
    for row in rows:
        if row["who"] != who or not row.get("eyelids"):
            continue
        start = row["start"] - .24
        if release is not None and release < start:
            _at(events, release, eyelids=0)
        _at(events, start, eyelids=row["eyelids"])
        release = row["end"]
    if release is not None:
        _at(events, release, eyelids=0)


def performance(who, rows, cuts, entrance=None):
    events = {}
    look = 1 if who == "A" else -1
    _at(events, 0, lookX=look * .66, lookY=.08, expression="neutral", action="rest", view="front")
    if entrance:
        _at(events, 0, action=entrance, view="profile")
        _at(events, ARRIVAL[entrance], action="rest", view="front", transition=.31)
    for row in rows:
        perform = _speaker if who == row["who"] else _listener
        perform(events, row, look, row["end"] - row["start"])
    _eyelids(events, who, rows)
    view = "front"
    for cut in cuts:
        if cut["view"] != view:
            view = cut["view"]
            _at(events, cut["start"], view=view)
    last = rows[-1]
    _at(events, last["end"] + .28, action="rest", transition=.65, lookY=.16, lookX=look * .56)
    return [events[t] for t in sorted(events)]


def _camera(row, i, single, detail):
    who, angle = row["who"], row["shot"]
    other = "B" if who == "A" else "A"
    if angle == "detail" and detail:
        return {"move": "wide", "insert": True}
    if angle == "sky":
        return {"move": "wide", "sky": True}
    if angle == "wide":
        return {"move": "wide"}
    if angle in {"two", "back"} and not single:
        return {"move": "two", "target": who, "partner": other}
    if angle in {"reaction", "detail"} and not single:
        return {"move": "close", "target": other}
    move = {"push": "push", "close": "close", "profile": "medium"}.get(angle, "medium")
    partner = {"partner": other} if i % 2 and not single and angle != "profile" else {}
    return {"move": move, "target": who, **partner}


def _view(row, shot, stage):
    if row["shot"] in {"back", "sky"}:
        return "back"
    if row["shot"] == "profile" or (shot["move"] == "two" and stage == "carriage"):
        return "profile"
    return "front"


def _outro(plan, rows, cuts, duration, single):
    ending = plan["story"].get("ending", "together")
    if ending == "hold" or duration - cuts[-1]["start"] <= 1.85:
        return
    if ending == "detail" and _has_insert(plan):
        if not cuts[-1].get("insert"):
            at = max(_snap(rows[-1]["end"] + .16), cuts[-1]["start"] + _snap(.56))
            cuts.append({"start": at, "move": "wide", "view": "front", "insert": True})
    elif not single:
        view = "back" if ending == "back" else "profile"
        at = rows[-1]["end"] + .22 if ending == "back" else duration - 1.18
        cuts.append({"start": _snap(at), "move": "two", "target": "A", "partner": "B", "view": view})


def cameras(plan, rows, duration):
    single = len({line["who"] for line in rows}) == 1
    cuts = [] if _continue_shot(plan) else [{"start": 0, "move": "wide", "view": "front"}]
    for i, row in enumerate(rows):
        shot = _camera(row, i, single, _has_insert(plan))
        # Cut on anticipation or stay with the listener for an extra beat.
        offset = .13 if i and i % 3 == 2 and not shot.get("insert") else -.21
        at = _snap(row["start"] + offset)
        if not cuts:
            at = 0
        elif at - cuts[-1]["start"] < .52:
            at = cuts[-1]["start"] + _snap(.52)
        if at >= duration - .8:
            continue
        cuts.append(dict(start=at, view=_view(row, shot, plan["set"]), **shot))
        if "director" in plan:
            cuts[-1]["line"] = i + 1
    _outro(plan, rows, cuts, duration, single)
    return cuts
