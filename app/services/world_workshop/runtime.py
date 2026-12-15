"""Trusted local configuration and bounded, headless adapter processes for Video 3D."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

from services.world3d_scenes import World3DSceneError

BRIDGES = Path(__file__).parent
ENV = {"lowpoly64": "HOCUS_LOWPOLY64_DIR", "skell": "HOCUS_SKELL_CHARACTERS_DIR",
       "node": "HOCUS_NODE_BIN", "godot": "HOCUS_GODOT_BIN"}
MAX_REPORT = 32 * 1024 * 1024
MAX_FRAMES = 48 * 1024 * 1024


def config_path() -> Path:
    return Path(os.environ.get("HOCUS_WORLD_WORKSHOP_CONFIG") or Path.home() / ".config/hocuspocus/world_workshop.json")


def read_config() -> dict:
    try:
        settings = json.loads(config_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return settings if isinstance(settings, dict) else {}


def _local_path(settings: dict, key: str) -> Path | None:
    raw = settings.get(key)
    if not isinstance(raw, str) or not raw or "\x00" in raw:
        return None
    path = Path(raw).expanduser()
    return path if path.is_absolute() else None


@dataclass(frozen=True)
class Provider:
    source: str
    root: Path | None
    binary: Path | None

    def missing(self) -> str:
        if self.root is None:
            return "configure"
        if not self.binary or not self.binary.is_file() or not os.access(self.binary, os.X_OK):
            return "node" if self.source == "lowpoly64" else "godot"
        if self.source == "lowpoly64":
            return self._requires({"object-api.js": "project", "node_modules/three/package.json": "npm_ci"})
        return self._requires({"project.godot": "project", "addons/personajes/pj_pintores.gd": "project",
                               "visor/exportar_glb.gd": "project", ".godot/global_script_class_cache.cfg": "godot_import"})

    def _requires(self, files: dict) -> str:
        return next((reason for path, reason in files.items() if not (self.root / path).is_file()), "")


def provider(source: str) -> Provider:
    settings = read_config()
    settings.update({key: os.environ[var] for key, var in ENV.items() if os.environ.get(var)})
    return configured(source, settings)


def configured(source: str, settings: dict) -> Provider:
    binary = "node" if source == "lowpoly64" else "godot"
    executable = _local_path(settings, binary)
    if not executable and (found := shutil.which(binary)):
        executable = Path(found).absolute()
    return Provider(source, _local_path(settings, source), executable)


def _environment() -> dict:
    # Do not forward provider credentials, node preload options or personal engine configuration.
    kept = ("PATH", "SystemRoot", "SYSTEMROOT", "WINDIR", "TMP", "TEMP", "TMPDIR", "LANG", "LC_ALL",
            "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")
    return {**{key: os.environ[key] for key in kept if key in os.environ},
            "CUDA_VISIBLE_DEVICES": "", "LIBGL_ALWAYS_SOFTWARE": "1"}


def _invoke(tool: Provider, folder: Path) -> None:
    if tool.source == "lowpoly64":
        argv = [tool.binary, "--max-old-space-size=384", BRIDGES / "lowpoly64.mjs", tool.root, folder]
    else:
        argv = [tool.binary, "--headless", "--path", tool.root, "--log-file", folder / "engine.log",
                "--script", BRIDGES / "skell.gd", "--", folder]
    try:
        result = subprocess.run(argv, cwd=tool.root, env=_environment(), stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=35, check=False)
    except subprocess.TimeoutExpired as exc:
        raise World3DSceneError("workshop_timeout", f"{tool.source} did not finish in 35 seconds", 504) from exc
    if result.returncode:
        raise World3DSceneError("workshop_engine", f"Check the local {tool.source} installation and version", 503)


def _read(path: Path, maximum: int) -> bytes:
    if path.is_symlink() or path.stat().st_size > maximum:
        raise World3DSceneError("workshop_budget", "The model exceeds the workshop transfer budget")
    return path.read_bytes()


def invoke(tool: Provider, request: dict) -> tuple[dict, bytes]:
    """The executable, project and output path never come from the HTTP/MCP payload."""
    if missing := tool.missing():
        raise World3DSceneError("workshop_unavailable", f"{tool.source}: {missing}", 503)
    try:
        with TemporaryDirectory(prefix="hp-world-") as directory:
            folder = Path(directory)
            (folder / "request.json").write_text(json.dumps(request, allow_nan=False), encoding="utf-8")
            _invoke(tool, folder)
            report = json.loads(_read(folder / "report.json", MAX_REPORT))
            frames = folder / "frames.bin"
            return report, _read(frames, MAX_FRAMES) if frames.exists() else b""
    except World3DSceneError:
        raise
    except (OSError, ValueError, RecursionError) as exc:
        raise World3DSceneError("workshop_engine", f"{tool.source} did not return valid model data", 503) from exc
