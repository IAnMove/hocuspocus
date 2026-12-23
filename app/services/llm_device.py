"""Which device a local text model runs on when nobody chose one."""

from __future__ import annotations


def default_llm_device() -> str:
    """CUDA when the system has it, else CPU.

    This is the value for ``services.llm_device`` when the user has never set it
    in Settings → Services. A saved "cpu" or "cuda" always wins over it.
    """
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"
