"""An explicitly requested local still batch using the installed Turbo weights. No downloads."""
from __future__ import annotations

import os
from pathlib import Path
import subprocess


def _metrics():
    raw = subprocess.check_output(
        ["nvidia-smi", "--query-compute-apps=pid,used_memory", "--format=csv,noheader,nounits"],
        timeout=10, text=True)
    return {int(pid): int(mb) for pid, mb in (row.split(",") for row in raw.splitlines() if row.strip())
            if int(pid) != os.getpid()}


def _guard():
    """Decline on busy hosts, including between steps. Never evict another model."""
    rows = subprocess.check_output(
        ["nvidia-smi", "--query-gpu=memory.free,utilization.gpu", "--format=csv,noheader,nounits"],
        timeout=10, text=True).splitlines()
    if len(rows) != 1:
        raise RuntimeError("The offline image worker expects one NVIDIA GPU. Use Studio for other setups.")
    free, usage = map(int, rows[0].split(","))
    initial = _metrics()
    if free < 11500 or usage > 10 or sum(initial.values()) > 3000:
        raise RuntimeError("GPU busy. Retry later with --reuse or supply stills as assets.")

    def check(*args, **kwargs):
        now = _metrics()
        if any(pid not in initial or size > initial[pid] + 128 for pid, size in now.items()):
            raise RuntimeError("A different GPU job started. Retry later with --reuse.")

    return check


def _load(root):
    import torch
    from mmgp import offload, profile_type, quant_router
    from shared.utils import files_locator

    quant_router.unregister_handler(".fp8_quanto_bridge")
    quant_router.register_handler("shared.qtypes.int8_convrot")
    from models.qwen.qwen21_main import model_factory

    model = root / "qwen_image_2.1_turbo_int8_convrot.safetensors"
    text = root / "Qwen3-VL-8B-Instruct" / "qwen3vl_8b_int8_convrot.safetensors"
    vae = root / "vae" / "qwen_image_2.1_vae_bf16.safetensors"
    for path in (model, text, vae):
        if not path.is_file():
            raise FileNotFoundError(f"Install Qwen Image 2.1 Turbo or set --art-dir. Missing {path.name}")
    files_locator.set_checkpoints_paths([str(root)])
    total = torch.cuda.get_device_properties(0).total_memory
    torch.cuda.set_per_process_memory_fraction(min(.75, 10 * 1024 ** 3 / total))
    pipeline = model_factory(
        str(root), model_filename=[str(model)], model_type="qwen_image_21_turbo",
        model_def={"qwen21_official_turbo": True}, base_model_type="qwen_image_21",
        text_encoder_filename=str(text), VAE_dtype=torch.bfloat16)
    handle = offload.profile(
        {"text_encoder": pipeline.text_encoder, "transformer": pipeline.transformer, "vae": pipeline.vae},
        profile_no=profile_type.VerylowRAM_LowVRAM, quantizeTransformer=False, extraModelsToQuantize=None,
        asyncTransfers=False, pinnedMemory=False, budgets={"transformer": 1600, "*": 2500}, verboseLevel=0)
    return pipeline, handle


def paint(root: Path, jobs):
    check = _guard()
    import torch
    from PIL import Image

    check()
    pipeline, _handle = _load(root)
    with torch.inference_mode():
        for key, params, dest in jobs:
            check()
            print(f"Qwen Image · {key}", flush=True)
            width, height = map(int, params["resolution"].split("x"))
            picture = pipeline.generate(
                seed=params["seed"], input_prompt=params["prompt"], sampling_steps=params["num_inference_steps"],
                guide_scale=params["guidance_scale"], width=width, height=height,
                VAE_tile_size=[True, 448], callback=check)
            data = picture[:, 0].float().cpu()
            if data.shape not in ((3, height, width), (4, height, width)) or not torch.isfinite(data).all():
                raise RuntimeError("The image pipeline returned an invalid picture")
            pixels = ((data[:3] + 1) * 127.5).clamp(0, 255).round().to(torch.uint8).permute(1, 2, 0)
            Image.fromarray(pixels.numpy()).save(dest, format="PNG")
