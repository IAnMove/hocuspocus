"""Choose the shared studio runtime separately from hardware support.

The main environments occupy the same path. Only an explicit addition may
promote core to WanGP. Sidecars keep their own receipts and removal lifecycle.
This module is also imported by the launcher before any packages are installed.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

from services import install_catalog
from services.runtime_profiles import APP_DIR

MODES = {"image": "Local image", "video": "Local video", "audio": "Local audio"}
SPEECH = "speech"


def current(app: Path = APP_DIR) -> dict:
    path = app / ".runtime" / "selection.json"
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
        if not (isinstance(data, dict) and data.get("version") == 1
                and data.get("main") in ("core", "wangp")
                and isinstance(data.get("modes"), list)
                and all(isinstance(mode, str) and mode in MODES for mode in data["modes"])
                and (data["main"] == "wangp" or not data["modes"])):
            raise ValueError(f"Invalid installation settings in {path}. Restore the file before updating.")
        return data
    # Pre-selector full installs, including pre-receipt installations, keep all modalities.
    full = not (app / ".install.incomplete").exists() and (
        (app / ".runtime/wangp.managed").exists() or
        ((app / "env").is_dir() and not (app / ".runtime/core.managed").exists()))
    return {"version": 1, "main": "wangp" if full else "core", "modes": list(MODES) if full else []}


def save(selection: dict, app: Path = APP_DIR) -> None:
    path = app / ".runtime" / "selection.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(selection, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def _choice(key: str, title: str, description: str) -> dict:
    return {"type": "checkbox", "key": key, "title": title, "description": description}


def options(result: dict, selection: dict, app: Path = APP_DIR) -> list[dict]:
    engines = result["engines"]
    local = engines["wangp"]["supported"]
    fields = []
    if local:
        for mode, title in MODES.items():
            if mode not in selection["modes"]:
                fields.append(_choice(mode, title, "Shared WanGP environment. Model weights are separate."))
    if result["architecture"] == "x64" and not (app / ".runtime/speech").exists():
        fields.append(_choice(SPEECH, "Offline lip sync (~0.16 GiB)", "Rhubarb on CPU. No GPU required."))
    for component in install_catalog.components():
        engine = engines[component.engine]
        if not engine["supported"] or engine.get("installed"):
            continue
        if component.ready_file and (app.parent / component.ready_file).is_file():
            continue
        description = component.summary
        if component.requires_wangp is not None:
            if not local:
                continue
            modes = ", ".join(component.requires_wangp)
            description = "Requires WanGP" + (f" + {modes}" if modes else "") + ". " + description
        fields.append(_choice(component.id, f"{component.title} (~{component.estimated_bytes / 2**30:g} GiB)", description))
    return fields


def plan(result: dict, additions: set[str], app: Path = APP_DIR) -> dict:
    """Validate again on setup, including calls that bypass the checkbox dialog."""
    selection = current(app)
    engines = result["engines"]
    modes = set(selection["modes"])
    full = selection["main"] == "wangp"
    cost = 0
    extras = {c.id: c for c in install_catalog.components()}
    for key in sorted(additions):
        if key in MODES:
            modes.add(key)
            full = True
        elif key == SPEECH:
            if result["architecture"] != "x64":
                raise ValueError("No bundled Rhubarb build for this architecture.")
            cost += 0.16
        elif key in extras:
            component = extras[key]
            engine = engines[component.engine]
            if not engine["supported"]:
                raise ValueError(engine["reason"])
            if not engine.get("installed"):
                cost += component.estimated_bytes / 2**30
            if component.requires_wangp is not None:
                full = True
                modes.update(component.requires_wangp)
        else:
            raise ValueError(f"Unknown installation option: {key}")
    main = "wangp" if full else "core"
    if not engines[main]["supported"]:
        raise ValueError(engines[main]["reason"])
    if not engines[main].get("installed"):
        cost += install_catalog.base(main)["estimatedBytes"] / 2**30
    if cost > result["diskFreeGiB"]:
        raise ValueError(f"Selected runtimes need about {cost:.1f} GiB. Free space: {result['diskFreeGiB']} GiB. Select fewer options.")
    return {"version": 1, "main": main, "modes": [m for m in MODES if m in modes]}


def apply_to_studio(result: dict, selection: dict) -> dict:
    """The running studio can add sidecars, but cannot replace its own Python environment."""
    result["selection"] = selection
    for component in install_catalog.components():
        required = component.requires_wangp
        if required is None:
            continue
        if selection["main"] == "wangp" and set(required).issubset(selection["modes"]):
            continue
        engine = result["engines"][component.engine]
        if engine["supported"]:
            reason = result["engines"]["wangp"].get("reason") or (
                "Stop the studio and choose this option in Pinokio > Add features to enable the required WanGP modes.")
            engine.update(supported=False, reason=reason)
    return result


def enabled_modes(app: Path = APP_DIR) -> frozenset[str]:
    """Direct WanGP installs from before the selector expose their entire catalog."""
    if not (app / ".runtime/selection.json").exists():
        return frozenset(MODES)
    return frozenset(current(app)["modes"])


def modality(definition: dict) -> str:
    # Video models with a soundtrack are still video models.
    if definition.get("audio_only"):
        return "audio"
    return "image" if definition.get("image_outputs") else "video"


def require_mode(mode: str) -> None:
    if mode not in enabled_modes():
        from fastapi import HTTPException
        raise HTTPException(409, f"Local {mode} is disabled. Choose Add features in Pinokio and restart.")
