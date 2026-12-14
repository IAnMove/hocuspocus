"""Resume the final set of a local script. Never pass the project or its files to a writer."""
from __future__ import annotations

import re

from services.anime_locations import locations
from services.anime_moment import KINDS
from services.anime_script import plan

DIRECT = """Direct just the new spoken lines of an animated short. The location and actors are already set.
Return only JSON with four keys:
title: a new short title in the language of the dialogue.
event: what the actors see now. Exactly one of aurora, comet, whale, radio, fireflies, signal or none.
Use none for memories or conversation. Choose an event only if it appears in the new scene.
beats: exactly one emotion per line, in order. Choose from quiet, ask, wonder, fear, anger, joy, sad, resolve.
reveal: the number of the first line where the event is seen, or an important reaction if no event occurs.
Count from 1. Example {"title":"The envelope","event":"none","beats":["ask","quiet"],"reveal":2}"""

DIRECT_ES = """Dirige una continuación de anime en español. Los actores y el escenario ya están elegidos.
Responde solo con un objeto JSON de cuatro claves.
"title" es un título breve en español para este capítulo.
"event" es lo que aparece ante ellos. Elige entre aurora, comet (estrella fugaz), whale (ballena),
radio, fireflies (luciérnagas), signal (destello lejano) o none. Si solo hablan o recuerdan algo, usa none.
"beats" es una lista con una emoción para cada frase en orden. Valores posibles quiet, ask, wonder,
fear, anger, joy, sad, resolve.
"reveal" es el número de la frase en que aparece el fenómeno o, si no hay, la reacción más importante.
Cuenta desde 1. Ejemplo {"title":"El sobre","event":"none","beats":["ask","quiet"],"reveal":2}"""


class Continuation:
    def __init__(self, previous):
        episode = plan(previous)
        _, _, last = list(locations(episode))[-1]
        self.config = {k: last[k] for k in ("set", "cast", "format", "language", "seed", "workspace")}
        if last.get("artTakes"):
            self.config["artTakes"] = last["artTakes"]
        self.stage = {k: last["story"][k] for k in ("place", "detail", "light", "weather") if k in last["story"]}
        self.title = episode["story"]["title"]
        self.recent = [f"{r['who']}: {r['text']}" for r in episode["story"]["lines"][-3:]]

    def initial(self, title):
        stage = {k: v for k, v in self.stage.items() if k != "detail"}
        return {"title": title, "opening": "continue", **stage}

    def new_story(self, obj):
        if set(obj) != {"title", "event", "beats", "reveal"} or obj["event"] not in [*KINDS, "none"]:
            raise ValueError("Return only title, event, beats and reveal. Use a known event or none.")
        story = self.initial(obj["title"])
        # The previous insert can be unrelated to this scene. Reuse an illustrated radio
        # only for a radio cue. A new radio always has a procedural fallback.
        detail = self.stage.get("detail", "")
        if obj["event"] == "radio" and re.search(r"\bradio\b", detail, re.I):
            story["detail"] = detail
        return story
