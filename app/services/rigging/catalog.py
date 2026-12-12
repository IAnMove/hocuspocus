"""Shared procedural rig profiles and animation IDs, independent of engine installation and job state."""
from __future__ import annotations

from typing import Any

ANIMATIONS: list[dict[str, str]] = [
    {"id": "idle", "label": "Idle Sway", "description": "Gentle side-to-side spine sway, stronger toward the top.", "category": "Ambient"},
    {"id": "breathe", "label": "Breathe", "description": "Soft squash-and-stretch breathing loop.", "category": "Ambient"},
    {"id": "hover", "label": "Hover", "description": "Smooth floating loop for pickups, drones, props and spirits.", "category": "Ambient"},
    {"id": "alert", "label": "Alert Look", "description": "A cautious scan with a small ready-state lean.", "category": "Game"},
    {"id": "walk", "label": "Walk Cycle", "description": "In-place game walk with body bob, yaw and articulated sway.", "category": "Locomotion"},
    {"id": "run", "label": "Run Cycle", "description": "Fast in-place sprint loop with stronger lift and compression.", "category": "Locomotion"},
    {"id": "strafe", "label": "Strafe Loop", "description": "Side-to-side evasive locomotion for gameplay shots.", "category": "Locomotion"},
    {"id": "jump", "label": "Jump", "description": "Anticipation, airborne stretch and a clean landing loop.", "category": "Action"},
    {"id": "attack", "label": "Attack Lunge", "description": "Quick wind-up, forward strike and recovery.", "category": "Action"},
    {"id": "hit", "label": "Hit Reaction", "description": "Sharp sideways recoil followed by recovery to idle.", "category": "Action"},
    {"id": "roll", "label": "Combat Roll", "description": "Full forward tumble suitable for creatures and game props.", "category": "Action"},
    {"id": "charge", "label": "Charge Up", "description": "Escalating pulse and tense sway for power-up moments.", "category": "Action"},
    {"id": "victory", "label": "Victory Jump", "description": "Celebratory jump with a complete showcase turn.", "category": "Cinematic"},
    {"id": "bounce", "label": "Bounce", "description": "Rhythmic hops with squash on landing.", "category": "Stylized"},
    {"id": "spin", "label": "Turntable Spin", "description": "Full 360 degree showcase rotation.", "category": "Cinematic"},
    {"id": "wobble", "label": "Wobble Dance", "description": "Playful yaw wiggle with sway and a light hop.", "category": "Stylized"},
]
ANIMATION_IDS = {item["id"] for item in ANIMATIONS}

# These profiles tune Maestro's procedural chain and guide clip selection.
# They are intentionally not presented as semantic humanoid/creature
# retargeting: the procedural engine still builds a robust single chain,
# while UniRig remains responsible for predicting a richer skeleton.
RIG_PROFILES: list[dict[str, Any]] = [
    {
        "id": "prop",
        "label": "Prop / object",
        "description": "Simple pickups, logos and softly deforming standalone objects.",
        "default_spine_joints": 3,
        "default_axis_mode": "auto",
        "default_weight_falloff": 3.5,
        "recommended_animations": ["hover", "bounce", "spin", "wobble", "charge", "hit"],
        "allowed_animations": [
            "idle", "breathe", "hover", "alert", "jump", "attack", "hit", "roll",
            "charge", "victory", "bounce", "spin", "wobble",
        ],
    },
    {
        "id": "vehicle",
        "label": "Vehicle / mechanical",
        "description": "Ships, cars, robots and hard-surface machinery using a short, stiff dominant-axis chain.",
        "default_spine_joints": 3,
        "default_axis_mode": "auto",
        "default_weight_falloff": 5.5,
        "recommended_animations": ["hover", "alert", "strafe", "attack", "hit", "charge", "spin"],
        "allowed_animations": [
            "idle", "hover", "alert", "strafe", "jump", "attack", "hit", "roll",
            "charge", "victory", "bounce", "spin", "wobble",
        ],
    },
    {
        "id": "humanoid",
        "label": "Humanoid",
        "description": "Upright characters. UniRig maps recognizable Y-up limbs for idle, walk and wobble; other clips and the procedural engine use body-chain approximations.",
        "default_spine_joints": 7,
        "default_axis_mode": "y",
        "default_weight_falloff": 2.4,
        "recommended_animations": [
            "idle", "breathe", "alert", "walk", "run", "strafe", "jump", "attack",
            "hit", "roll", "charge", "victory",
        ],
        "allowed_animations": [item["id"] for item in ANIMATIONS],
    },
    {
        "id": "quadruped",
        "label": "Quadruped / creature",
        "description": "Four-legged and horizontally oriented creatures using a flexible dominant-axis chain.",
        "default_spine_joints": 7,
        "default_axis_mode": "auto",
        "default_weight_falloff": 2.0,
        "recommended_animations": ["idle", "breathe", "alert", "walk", "run", "jump", "attack", "hit", "charge"],
        "allowed_animations": [
            "idle", "breathe", "alert", "walk", "run", "jump", "attack", "hit", "roll",
            "charge", "victory", "bounce", "spin", "wobble",
        ],
    },
    {
        "id": "flying",
        "label": "Flying creature / drone",
        "description": "Birds, winged creatures, ships and drones with a light dominant-axis chain.",
        "default_spine_joints": 5,
        "default_axis_mode": "auto",
        "default_weight_falloff": 2.8,
        "recommended_animations": ["hover", "idle", "alert", "strafe", "attack", "hit", "roll", "charge"],
        "allowed_animations": [
            "idle", "breathe", "hover", "alert", "strafe", "jump", "attack", "hit", "roll",
            "charge", "victory", "bounce", "spin", "wobble",
        ],
    },
    {
        "id": "serpentine",
        "label": "Serpentine / tentacle",
        "description": "Snakes, tails, tentacles and elongated flexible meshes with a long smooth chain.",
        "default_spine_joints": 9,
        "default_axis_mode": "auto",
        "default_weight_falloff": 1.6,
        "recommended_animations": ["idle", "breathe", "hover", "alert", "strafe", "attack", "hit", "charge", "wobble"],
        "allowed_animations": [
            "idle", "breathe", "hover", "alert", "strafe", "attack", "hit", "roll",
            "charge", "victory", "bounce", "spin", "wobble",
        ],
    },
]
RIG_PROFILES_BY_ID = {profile["id"]: profile for profile in RIG_PROFILES}
DEFAULT_RIG_PROFILE = "prop"


def rig_catalog(engine: str, profile: str) -> tuple[set[str], dict[str, str]]:
    """Clip ids the engine accepts for ``profile``, and the glTF animation name of each id."""
    if engine == "humanoid":
        from services.humanoid_rig.names import CLIP_IDS, CLIP_LABELS

        return set(CLIP_IDS), dict(CLIP_LABELS)

    allowed = (RIG_PROFILES_BY_ID.get(profile) or {}).get("allowed_animations") or ()
    return set(allowed), {item["id"]: item["label"] for item in ANIMATIONS}
