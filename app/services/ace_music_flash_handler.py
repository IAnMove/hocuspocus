"""Catalog entry for the separately installed, local ACE Music service."""

from services.ace_music_flash import DEFAULTS, MODEL_ID, SETUP


class family_handler:
    @staticmethod
    def query_supported_types():
        return [MODEL_ID]

    @staticmethod
    def query_family_maps():
        return {}, {}

    @staticmethod
    def query_model_family():
        return "tts"

    @staticmethod
    def query_family_infos():
        return {"music": (2195, "Music"), "tts": (2200, "TTS")}

    @staticmethod
    def get_lora_dir(base_model_type, args, lora_root):
        return lora_root

    @staticmethod
    def query_model_def(base_model_type, model_def):
        return {
            "audio_only": True, "image_outputs": False,
            "sliding_window": False, "guidance_max_phases": 1, "lock_guidance_scale": True,
            "no_negative_prompt": True, "temperature": False, "inference_steps": True,
            "inference_steps_min": 1, "inference_steps_max": 100,
            "image_prompt_types_allowed": "", "compile": False,
            "prompt_class": "Lyrics", "infos": SETUP,
            "alt_prompt": {"label": "Music Style", "placeholder": "Genre, voice, instruments, mood, mix, BPM", "lines": 3},
            "duration_slider": {"label": "Target song duration (seconds)", "min": 1, "max": 600,
                                "increment": 1, "default": DEFAULTS["duration_seconds"]},
            "resource_requirements": {"vram_gb": 8, "storage_gb": 13, "note": SETUP},
        }

    @staticmethod
    def update_default_settings(base_model_type, model_def, ui_defaults):
        ui_defaults.update(DEFAULTS, prompt="[Instrumental]", alt_prompt="Instrumental bossa nova, nylon guitar, brushes, warm bass, 96 BPM", audio_prompt_type="", video_length=0,
                           image_mode=0, repeat_generation=1, multi_prompts_gen_type=2,
                           prompt_enhancer="", negative_prompt="")

    @staticmethod
    def query_model_files(computeList, base_model_type, model_def=None):
        return []

    @staticmethod
    def load_model(*args, **kwargs):
        raise RuntimeError(SETUP)
