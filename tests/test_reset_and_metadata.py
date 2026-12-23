"""Reset removes every optional runtime, and pinokio.json says what pinokio.js says."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _reset_paths() -> list[str]:
    return re.findall(r'path: "([^"]+)"', (ROOT / "reset.js").read_text(encoding="utf-8"))


def test_reset_covers_every_path_an_optional_component_installs():
    catalog = json.loads((ROOT / "app/runtime/install_catalog.json").read_text(encoding="utf-8"))
    removed = _reset_paths()
    components = catalog["components"]
    components = components.values() if isinstance(components, dict) else components
    left = [path for component in components for path in component.get("remove", [])
            if not any(path == gone or path.startswith(gone + "/") for gone in removed)]
    assert left == []


def test_pinokio_json_matches_the_launcher():
    metadata = json.loads((ROOT / "pinokio.json").read_text(encoding="utf-8"))
    launcher = (ROOT / "pinokio.js").read_text(encoding="utf-8")
    for key in ("title", "description", "icon"):
        assert f'{key}: "{metadata[key]}"' in launcher
    assert (ROOT / metadata["icon"]).is_file()
