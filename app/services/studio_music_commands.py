"""Serializable catalog for the local Studio music operation."""

from services.studio_music_spec import studio_music_schema


def music_command_catalog():
    """Return the exact closed ``generation.music`` discovery entry."""
    schema = studio_music_schema()
    input_schema = dict(schema["input"])
    definitions = input_schema.pop("$defs", {})
    return {
        "name": "generation.music",
        "version": 2,
        "supportedVersions": [2],
        "domain": "studio",
        "mutation": True,
        "description": (
            "Admit one local music generation with literal lyrics and caption "
            "through the canonical generation queue. input.params.model_type "
            "must be one of "
            + ", ".join(schema["music_model_types"])
            + ". Check media.options for availability. Reuse intent_id for retries. "
            "ACE Music V1 Flash (ace_music_v1_flash) needs the local acemusic service ready. "
            "Write alt_prompt in English with genre, voice, instruments, mood, mix and BPM. "
            "Put literal sung lines in prompt under [Verse 1] and [Chorus - Full Band], "
            "repeating the words. For an instrumental set input.params._music_instrumental "
            "to true and omit prompt, or send [Instrumental]. Limit both fields together to "
            "4096 characters. Set duration_seconds (1–600) and optional seed. No reference audio."
        ),
        "musicModelTypes": list(schema["music_model_types"]),
        "guideRevision": schema["guide_revision"],
        "inputSchema": {
            "type": "object",
            "additionalProperties": False,
            "$defs": definitions,
            "properties": {
                "version": {"type": "integer", "const": 2},
                "operation": {"const": "generation.music"},
                "intent_id": schema["intent_id"],
                "input": input_schema,
            },
            "required": ["version", "operation", "intent_id", "input"],
        },
    }


__all__ = ["music_command_catalog"]
