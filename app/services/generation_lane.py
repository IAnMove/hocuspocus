"""Which queue a generation waits in: the one place that knows which jobs do not use this computer's graphics card."""
from __future__ import annotations

from typing import Any

from services.cpu_speech import LANE as CPU_SPEECH, is_cpu_speech_params
from services.remote_image_generation import is_remote_image_params


def leaves_gpu_alone(params: Any) -> bool:
    """A remote picture or a voice on the processor: neither waits for the local graphics queue nor wakes or empties the card."""
    return is_remote_image_params(params) or is_cpu_speech_params(params)


def resource_of(params: Any, local_gpu: str) -> str:
    """The resource of this computer a job needs."""
    return CPU_SPEECH.key if is_cpu_speech_params(params) else local_gpu
