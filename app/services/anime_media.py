"""Prepare native Qwen commands. This module cannot enqueue jobs or load models."""
from __future__ import annotations

import hashlib
import json

from services.anime_locations import locations

ART = "qwen_image_21_turbo"
VOICE = "qwen3_tts_customvoice"
TONE = {
    "quiet": "Intimate and conversational, soft ending.",
    "ask": "Curious, a slight lift on the last word.",
    "wonder": "Almost breathless, a little smile of discovery.",
    "fear": "Anxious, hushed and hesitant.",
    "anger": "Clipped and tense, restrained anger.",
    "joy": "Bright, a smile in the voice.",
    "sad": "Slow, gentle, holding back tears.",
    "resolve": "Steady and decisive, a small pause before the final word.",
}
LIGHT = {"dawn": "peach morning light and soft violet shadows",
         "dusk": "warm copper highlights and lilac shadows",
         "night": "indigo night, cool blue shadows, a single amber practical light"}
STYLE = ("A hand-painted background from an original Japanese animated feature, "
         "gouache on paper, precise ink lines, rich secondary colours, natural perspective, restrained detail. ")


def _digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _job(plan, key, kind, params, take=1):
    # Same delivery in a different shot can reuse a take. The frame number is not part of the identity.
    salt = _digest([plan["seed"], params] if take == 1 else [plan["seed"], params, take])
    params = {**params, "seed": int(salt[:8], 16) & 0x7fffffff}
    payload = {"workspace": plan["workspace"], "params": params}
    return {"key": key, "command": {
        "version": 2, "operation": "generation." + kind, "intent_id": "anime-" + _digest(payload)[:32],
        "input": payload,
    }}


def _image(plan, key, description):
    story = plan["story"]
    size = {"landscape": "1536x864", "portrait": "864x1536", "square": "1152x1152"}[plan["format"]]
    if key == "background":
        framing = ("Distant landscape beyond a moving train. Horizon in the top third. "
                   if plan["set"] == "carriage" else "Eye-level view of this location. ")
        prompt = (description.rstrip(".") + ". " + STYLE + framing
                  + "Precise set dressing and strong diagonal light. Open space in the foreground. "
                  + LIGHT[story["light"]].capitalize() + ". Empty set, no people, no lettering.")
    else:
        framing = "An intimate macro insert shot. One object in sharp focus in the centre. Soft distant lights. "
        prompt = (STYLE + framing + description.rstrip(".") + ". " + LIGHT[story["light"]].capitalize()
                  + ". The scene is completely empty of people, silhouettes, faces, hands, captions and lettering.")
    return _job(plan, key, "image", {"model_type": ART, "prompt": prompt, "resolution": size,
                                    "num_inference_steps": 8, "guidance_scale": 1.0},
                plan.get("artTakes", {}).get(key, 1))


def _speech(plan, i, line):
    role = plan["cast"][line["who"]]
    language = "European Spanish" if plan["language"] == "es" else "English"
    direction = f"Speak natural {language}, close-miked, clear diction. " + TONE[line.get("beat", "quiet")]
    return _job(plan, f"voice-{i:02}", "speech", {
        "model_type": VOICE, "model_mode": role["voice"], "prompt": line["text"], "alt_prompt": direction,
        "duration_seconds": 25, "temperature": .72, "audio_prompt_type": "",
        "resolution": "1280x720", "num_inference_steps": 0, "guidance_scale": 1,
        "generation_mode": "audio", "video_length": 0, "image_mode": 0, "_audio_sub_mode": "speech",
    }, line.get("take", 1))


def _needs_detail(story):
    return story.get("ending") == "detail" or any(
        row.get("shot", "auto") in {"auto", "detail"} for row in story["lines"]
    )


def _paintings(plan, suffix):
    for key, field in (("background", "place"), ("detail", "detail")):
        if key == "detail" and not _needs_detail(plan["story"]):
            continue
        if key not in plan["assets"] and field in plan["story"]:
            job = _image(plan, key, plan["story"][field])
            yield {**job, "key": key + suffix}


def requests_for(plan):
    media = [job for _, suffix, part in locations(plan) for job in _paintings(part, suffix)]
    if "takes" not in plan["assets"]:
        media.extend(_speech(plan, i, line) for i, line in enumerate(plan["story"]["lines"], 1))
    return media
