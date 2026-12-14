"""Resume the final set of a local script. Never pass the project or its files to a writer."""
from __future__ import annotations

import re

from services.anime_locations import locations
from services.anime_moment import KINDS
from services.anime_script import plan

DIRECT = """Direct just the new spoken lines of an animated short. The location and actors are already set.
Use the brief for visible action and tone, even if the spoken words only hint at them.
Return only JSON with four keys:
title: a new short title in the language of the dialogue.
event: what the actors see now. Exactly one of aurora, comet, whale, radio, fireflies, signal or none.
Use none for memories or conversation. Choose an event only if it appears in the new scene.
beats: exactly one emotion per line, in order. Choose from quiet, ask, wonder, fear, anger, joy, sad, resolve.
reveal: the number of the first line where the event is seen, or an important reaction if no event occurs.
Count from 1. Choose the line where someone points it out. Do not wait for the following reaction.
Example {"title":"The envelope","event":"none","beats":["ask","quiet"],"reveal":2}"""

DIRECT_ES = """Dirige una continuación de anime en español. Las frases de lines ya están escritas y numeradas.
Lee primero brief, que indica lo que se ve ahora y el tono de la escena. Contesta en JSON con cuatro claves.
"title" es un título breve en español para este capítulo.
"event" es lo que VE el espectador. Si solo se habla de algo, ya pasó o no se ve, escribe "none".
Ejemplo de recuerdo: si hablan hoy del cometa de ayer, elige "none". Si el cometa pasa ahora, elige "comet".
Opciones: none, aurora, comet (estrella fugaz), whale (ballena), radio, fireflies (luciérnagas), signal (destello lejano).
"reveal" es el número desde 1 de la primera frase en la que se VE el evento. Si alguien lo señala, elige esa línea.
No esperes al remate ni a la reacción posterior. Si event es none, elige una reacción importante.
"beats" es una lista de emociones. Una por frase, en orden. Usa ask para las preguntas, wonder para la sorpresa,
joy para las bromas o el alivio, quiet para la calma. También puedes usar fear, anger, sad, resolve.
Ejemplo {"title":"El sobre","event":"none","reveal":2,"beats":["ask","quiet"]}"""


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

    def initial(self, title, event=None):
        stage = {k: v for k, v in self.stage.items() if k != "detail"}
        story = {"title": title, "opening": "continue", **stage}
        # The previous insert can be unrelated to this scene. Reuse an illustrated radio
        # only for a radio cue. A new radio always has a procedural fallback.
        detail = self.stage.get("detail", "")
        if event == "radio" and re.search(r"\bradio\b", detail, re.I):
            story["detail"] = detail
        return story

    def new_story(self, obj):
        if set(obj) != {"title", "event", "beats", "reveal"} or obj["event"] not in [*KINDS, "none"]:
            raise ValueError("Return only title, event, beats and reveal. Use a known event or none.")
        return self.initial(obj["title"], obj["event"])
