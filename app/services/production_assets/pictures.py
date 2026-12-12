"""Pure picture recipes and the effective parameters shared by admission, cache keys and previews."""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass

from services.production_assets import ModelError
from services.production_image_defaults import image_choice, legal_image_steps

# Pictures for Hunyuan3D are isolated: a busy background gets meshed into the model. The reference portrait
# already carries the look, so a character's T-pose prompt is only the staging.
# The humanoid rig needs legs: a robe or gown down to the ground failed it ("not_humanoid ... hidden by a robe").
HUMANOID_POSE = ("full body, T-pose, front view, arms horizontal, legs slightly apart "
                 "with both legs and feet clearly visible (a long robe, gown or cloak ends above the knees), isolated on a "
                 "plain light grey studio background, nothing else in the picture, no shadow")
CHARACTER_STAGING = "The same character as the reference, " + HUMANOID_POSE
OBJECT_STAGING = "single object, three-quarter view, isolated on a plain light grey studio background, nothing else in the picture, no shadow"
# A cast portrait often stands the figure on a base or in its scenery (a diorama style draws little houses under
# it). Hunyuan3D meshes all of that, so a model that is not a humanoid is redrawn alone from its picture too.
# Worded as an edit: told to draw "the same subject alone", the image model kept the base of the reference picture;
# told to keep only the subject and remove the base, it did.
REFERENCE_STAGING = ("Keep only the main character or object from the reference picture: remove the base, stand, pedestal, "
                     "ground and any scenery under or around it. Show it alone and whole, standing directly on a plain light "
                     "grey studio background, three-quarter view, nothing else in the picture, no shadow")
PICTURE_SIZE = "1024x1024"
# A set must leave the cast room and company to nobody: figures painted into it stand where the cast stands
# and stretch across the projected floor. The rule goes first and last, and the look loses its sentences about people.
SET_LEAD = "An EMPTY set with nobody in it, ready for actors to step in:"
SET_STAGING = ("wide eye-level view, a large open EMPTY floor across the foreground and lower third where actors can stand, "
               "the scenery behind it, clear horizon, no people, no figurines, no dolls, no characters, no animals, no text")
# A far plate (sets.<name>.staging "backdrop"): no floor for the cast is asked for, still nobody in it.
BACKDROP_STAGING = "wide view of the scenery, clear horizon, nobody in it, no text"
STAGINGS = ("floor", "backdrop", "none")
RECIPE = 2                      # the picture recipes above; a change remakes pictures, meshes and sets
# A sentence that puts people in the picture. The same words naming a medium or a material ("a figurine look",
# "doll-like faces", "toy-like", "cast shadows", "cast iron", "crowd-pleasing") are masked first, so the look keeps them.
# A medium is a hyphenated word or a singular noun before the word: "the dolls look out" and "characters feel" are
# people doing something, and "character style" names no medium, so those sentences still go.
_PEOPLE = re.compile(r"\b(characters?|figurines?|figures?|people|persons?|actors?|dolls?|toys? figures?|cast|crowds?)\b", re.IGNORECASE)
_MEDIUM = re.compile(r"\b(?:figurine|figure|doll|toy|puppet)s?-(?:like|look|style|aesthetic|textures?|finish|feel)\b"
                     r"|\b(?:figurine|figure|doll|toy|puppet) (?:look|style|aesthetic|textures?|finish|feel)\b"
                     r"|\bcasts?[- ](?:shadows?|light|glow|reflections?|iron|bronze|steel|metal|concrete|stone|resin|plaster)\b"
                     r"|\bcrowd[- ]pleas\w*", re.IGNORECASE)
SET_SIZE = "1664x928"         # 16:9 on the 32-pixel grid the image models need


def scenery_parts(look: str) -> tuple[str, list[str]]:
    """(the style without its sentences that put people in the picture, those sentences). People named in a set's
    look make an image model populate an empty picture; a word naming the medium does not count."""
    sentences = re.split(r"(?<=[.;:])\s+", look or "")
    dropped = [sentence for sentence in sentences if _PEOPLE.search(_MEDIUM.sub(" ", sentence))]
    return " ".join(sentence for sentence in sentences if sentence not in dropped).strip(), dropped


def scenery_look(look: str) -> str:
    return scenery_parts(look)[0]


def set_prompt(entry: dict, look: str) -> str:
    """The picture prompt of a painted set for its ``staging``. ``floor`` is the recipe every set had before staging."""
    staging = entry.get("staging", "floor")
    if staging == "none":
        return " ".join(part for part in (f"{entry['prompt']}.", (look or "").strip()) if part)
    if staging == "backdrop":
        return " ".join(part for part in (f"{entry['prompt']}.", scenery_look(look), BACKDROP_STAGING) if part)
    return f"{SET_LEAD} {entry['prompt']}. {scenery_look(look)} {SET_STAGING}"


def model_prompt(entry: dict, source: str | None, rig: str, look: str) -> str:
    """A reference supplies the subject and look. Without one, keep the subject even for a T-pose."""
    if source:
        return CHARACTER_STAGING if rig == "humanoid" else REFERENCE_STAGING
    staging = HUMANOID_POSE if rig == "humanoid" else OBJECT_STAGING
    style = scenery_look(look)
    return " ".join(part for part in (f"{entry['prompt']}.", f"Style: {style}" if style else "", staging) if part)


def validate_seed(seed: int, field: str) -> None:
    if type(seed) is not int or not -(2**63) <= seed < 2**63:
        raise ModelError(f"{field} must be a signed 64-bit integer")


def effective_choice(entry: dict, style: dict) -> tuple[str, int]:
    model, steps = image_choice(entry, style)
    return model, legal_image_steps(model, steps)


@dataclass(frozen=True)
class Picture:
    prompt: str
    resolution: str
    seed: int
    model: str
    steps: int | None
    source: str | None = None

    def params(self) -> dict:
        return image_params(self.prompt, [self.source] if self.source else None, self.resolution,
                            self.seed, self.model, self.steps)

    def validate(self, workspace: str, field: str) -> None:
        """Use the same v2 contract as generation.image before any request in the batch can start."""
        from services.studio_image_spec import freeze_studio_image_spec
        try:
            freeze_studio_image_spec({
                "operation": "generation.image", "version": 2, "intent_id": "preflight",
                "input": {"workspace": workspace, "params": self.params()},
            })
        except ValueError as error:
            raise ModelError(f"{field}: {error}") from error

    def submit(self, production, key: str, attempt: int) -> str | None:
        return production.image(key, self.prompt, [self.source] if self.source else None, self.resolution,
                                self.seed, self.model, self.steps, attempt)


def image_params(prompt: str, refs: list[str] | None, resolution: str, seed: int, model: str, steps: int | None) -> dict:
    params = {"prompt": prompt, "model_type": model, "resolution": resolution, "seed": seed,
              "guidance_scale": 1, "num_inference_steps": legal_image_steps(model, steps)}
    if refs:
        params.update(image_refs=refs, video_prompt_type="I")
    return params


def production_intent(value: str) -> str:
    """Keep normal journal keys unchanged, including the attempt number in the hash for long keys."""
    if len(value) <= 160:
        return value
    return f"{value[:127]}-{hashlib.sha256(value.encode()).hexdigest()[:32]}"


def fingerprint(*inputs) -> str:
    return hashlib.sha256(json.dumps(inputs, sort_keys=True, allow_nan=False).encode()).hexdigest()[:16]


def legacy_fingerprint(entry: dict, source: str | None, spec: dict) -> str:
    """The pre-split key is read only when upgrading a completed production."""
    look = (spec.get("style") or {}).get("image", "")
    bpm = (spec.get("song") or {}).get("bpm")
    made_from = {key: value for key, value in entry.items() if key != "height"}
    return fingerprint(made_from, source, look, bpm, RECIPE)
