#!/usr/bin/env python3
"""Write a compact architecture map so an agent does not have to explore.

The committed file is ``docs/ARCHITECTURE_MAP.md``. ``--check`` compares it
with a fresh render and does not write. Output is sorted and has no timestamps
and no absolute paths. This script is not a CI gate.
"""

from __future__ import annotations

import argparse
import ast
import re
import posixpath
import sys
from dataclasses import dataclass
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.select_local_tests import load_manifest, match_rule_paths  # noqa: E402

UI_SOURCE = re.compile(r"""["'`](?:(?:\.\./)*(?:ui/)?src/|@/)([\w./-]+)["'`]""")
UI_RELATIVE_IMPORT = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(\s*)["'](\.\.?/[\w./-]+)["']""")
MAX_LINES = 400
DOC_LIMIT = 90
OUTPUT = ROOT / "docs" / "ARCHITECTURE_MAP.md"
ALWAYS_TABLE = {
    "Routers",
    "UI slices",
    "services/kernel",
    "services/generation_worker",
    "services/generation",
    "services/engine",
    "services/production_assets",
}
NAMED_PACKAGES = ("kernel", "generation_worker", "generation", "engine", "production_assets")
TOKEN = re.compile(r"(?<![\w.])((?:app\.)?(?:routers|services)(?:[./][\w]+)+)")
FROM_IMPORT = re.compile(r"^from\s+([\w.]+)\s+import\s+(\([^)]*\)|[^\n#]+)", re.M)
ABSOLUTE = re.compile(r"(?:/mnt/|/home/|[A-Za-z]:\\)\S+")

INTRO = """\
# Architecture map

Agent map of this tree. Regenerate with `python scripts/dev/architecture_map.py`. Do not edit by hand. The Story Lab audio graph is a different file: `docs/development/ARCHITECTURE_MAP.md`.

## How the system is composed

From `docs/development/ARCHITECTURE_FOUNDATION.md`, `docs/development/CODE_HEALTH.md`, `scripts/size_ceilings.json` and `app/_launch_runtime.py`.

- `app/_launch_runtime.py` is the full server and `app/core_runtime.py` is the core server. They compose imports, `api.include_router(...)` and one keyword-only `bind(...)` per moved module. The [line limits](../scripts/size_ceilings.json) can only decrease.
- HTTP routes live in `app/routers/*`. Static order is `tests/fixtures/route_table.json`. Served order is `tests/fixtures/route_table_runtime.json`. Refresh with `scripts/architecture_contracts.py --write`.
- Logic lives in `app/services/*`. The shared kernel is `app/services/kernel/`. A service does not import a router. WanGP stays behind `app/services/generation/` (`bind_wgp`, `get_wgp()`).
- Names a module needs from launch arrive through that one `bind(**names)`, called once from launch and stored as plain module globals. No proxies and no `sys.modules` lookups.
- `ui/src/stores/useStore.ts` only composes slices in `ui/src/stores/` and `ui/src/features/*/store`. UI tests are node:test via tsx.
- `app/wgp.py` and `app/models/**` are upstream WanGP.

Run `python scripts/dev/architecture_map.py --find sceneRecipe` to find modules and related tests, including UI tests of a direct importer. The search is read-only. See [Procedural assets](development/PROCEDURAL_ASSETS.md) for the staging and recovery flow.

Mount is `launch`, `core`, `both`, or `ui` when `useStore.ts` imports the slice. Tests lists up to three matches from source references or the local test selector. Sections that do not fit stay indexed as `path (lines mount)`.
"""


@dataclass(frozen=True)
class Row:
    path: str
    doc: str
    lines: int
    mount: str
    tests: str


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def _cell(text: str) -> str:
    flat = " ".join(text.split())
    flat = flat.replace("|", "/")
    flat = ABSOLUTE.sub("(path)", flat)
    flat = flat.replace("`", "'")
    if not flat:
        return "—"
    if len(flat) <= DOC_LIMIT:
        return flat
    return flat[: DOC_LIMIT - 1] + "…"


def _py_doc(text: str) -> str:
    try:
        doc = ast.get_docstring(ast.parse(text)) or ""
    except SyntaxError:
        return "—"
    if not doc.strip():
        return "—"
    return _cell(doc.strip().splitlines()[0])


def _ts_doc(text: str) -> str:
    block = re.match(r"\s*/\*\*(.*?)\*/", text, re.S)
    if block:
        raw = block.group(1).strip().splitlines()[0]
        return _cell(re.sub(r"^\*\s?", "", raw.strip()))
    line = re.match(r"\s*//\s?(.+)", text)
    if line:
        return _cell(line.group(1))
    return "—"


def _line_count(text: str) -> int:
    return len(text.splitlines())


def _scan_imports(text: str) -> tuple[set[str], set[tuple[str, str]]]:
    refs: set[str] = set()
    for match in TOKEN.findall(text):
        refs.add(_token_key(match))
    pairs: set[tuple[str, str]] = set()
    for match in FROM_IMPORT.finditer(text):
        module = match.group(1)
        if module.startswith("app."):
            module = module[4:]
        body = match.group(2).replace("(", " ").replace(")", " ")
        for part in body.split(","):
            name = part.strip().split(" as ")[0].strip()
            if name.isidentifier():
                pairs.add((module, name))
    return refs, pairs


def _token_key(match: str) -> str:
    key = match.replace("/", ".")
    if key.startswith("app."):
        key = key[4:]
    if key.endswith(".py"):
        key = key[:-3]
    return key


def _hit(dotted: str, refs: set[str], pairs: set[tuple[str, str]]) -> bool:
    if dotted in refs or any(ref.startswith(dotted + ".") for ref in refs):
        return True
    parent, _, stem = dotted.rpartition(".")
    if parent and (parent, stem) in pairs:
        return True
    return any(module == dotted or module.startswith(dotted + ".") for module, _name in pairs)


def _mount_py(dotted: str, launch: tuple, core: tuple) -> str:
    on_launch = _hit(dotted, launch[0], launch[1])
    on_core = _hit(dotted, core[0], core[1])
    if on_launch and on_core:
        return "both"
    if on_launch:
        return "launch"
    if on_core:
        return "core"
    return "—"


def _dotted(rel: str) -> str:
    """``app/services/kernel/context.py`` -> ``services.kernel.context``."""
    module = rel[len("app/"):-3] if rel.endswith(".py") else rel
    if module.endswith("/__init__"):
        module = module[: -len("/__init__")]
    return module.replace("/", ".")


def _corpus(root: Path) -> list[tuple[str, str]]:
    folder = root / "tests"
    files = []
    for path in folder.rglob("*.py"):
        if "__pycache__" in path.parts or not path.name.startswith("test_"):
            continue
        files.append(path)
    files.sort(key=lambda item: item.relative_to(root).as_posix())
    return [(path.relative_to(root).as_posix(), _read(path)) for path in files]


def _test_index(corpus: list[tuple[str, str]]) -> dict[str, list[str]]:
    index: dict[str, list[str]] = {}
    for rel, text in corpus:
        seen: set[str] = set()
        for match in TOKEN.findall(text):
            key = _token_key(match)
            if key in seen:
                continue
            seen.add(key)
            index.setdefault(key, []).append(rel)
    return index


def _test_cell(paths: list[str], module: str = "") -> str:
    related = list(dict.fromkeys(paths))
    if module:
        related.sort(key=lambda rel: Path(rel).name.split(".test.")[0] != Path(module).name)
    return ", ".join(related[:3]) or "—"


def _py_rows(root: Path, folder: Path, launch: tuple, core: tuple, index: dict[str, list[str]],
             manifest: dict, query: str = "") -> list[Row]:
    rows: list[Row] = []
    paths = [path for path in folder.rglob("*.py") if "__pycache__" not in path.parts]
    paths.sort(key=lambda item: item.relative_to(root).as_posix())
    for path in paths:
        rel = path.relative_to(root).as_posix()
        if query and query not in rel.casefold():
            continue
        text = _read(path)
        dotted = _dotted(rel)
        mapped = match_rule_paths(rel, manifest) or []
        related = [*mapped, *index.get(dotted, [])]
        rows.append(Row(
            rel,
            _py_doc(text),
            _line_count(text),
            _mount_py(dotted, launch, core),
            _test_cell(related),
        ))
    return rows


def _is_slice(path: Path) -> bool:
    if path.suffix not in {".ts", ".tsx"}:
        return False
    if path.name in {"useStore.ts", "storeApi.ts"}:
        return False
    stem = path.stem
    return stem == "store" or stem.endswith("Slice") or stem.endswith("Store")


def _ui_mounted(rel: str, store_text: str) -> bool:
    marker = rel[len("ui/src/"):].rsplit(".", 1)[0] if rel.startswith("ui/src/") else rel
    if marker in store_text:
        return True
    stem = Path(rel).stem
    return stem not in {"store", "index"} and stem in store_text


def _ui_test_index(root: Path) -> dict[str, list[str]]:
    """Match exact source paths in static imports, dynamic imports and source scans."""
    index: dict[str, list[str]] = {}
    for file in sorted((root / "ui" / "tests").rglob("*.test.*")):
        if file.suffix not in {".ts", ".tsx", ".mjs", ".js"} or not file.is_file():
            continue
        paths = {re.sub(r"\.(?:[jt]sx?|mjs)$", "", path) for path in UI_SOURCE.findall(_read(file))}
        for path in paths:
            index.setdefault(f"ui/src/{path}", []).append(file.relative_to(root).as_posix())
    return index


def _ui_related(sources: list[Path], root: Path, direct: dict[str, list[str]]) -> dict[str, list[str]]:
    """Use tests of a direct importer when a module is exercised through a public entry point."""
    nearby: dict[str, list[str]] = {}
    for path in sources:
        name = path.relative_to(root).with_suffix("").as_posix()
        if name not in direct:
            continue
        tests = sorted(direct[name], key=lambda rel: Path(rel).name.split(".test.")[0] != path.stem)
        for link in UI_RELATIVE_IMPORT.findall(_read(path)):
            target = posixpath.normpath(posixpath.join(posixpath.dirname(name), link))
            key = re.sub(r"\.[jt]sx?$", "", target)
            if key not in direct:
                nearby.setdefault(key, []).extend(tests)
    return {**nearby, **direct}


def _ui_rows(root: Path, store_text: str, query: str = "") -> tuple[list[Row], dict[str, list[str]]]:
    sources = sorted(
        path for path in (root / "ui" / "src").rglob("*")
        if path.suffix in {".ts", ".tsx"} and path.is_file()
    )
    index = _ui_test_index(root)
    if query:
        index = _ui_related(sources, root, index)
    rows: list[Row] = []
    for path in sources:
        rel = path.relative_to(root).as_posix()
        if not (query in rel.casefold() if query else _is_slice(path)):
            continue
        text = _read(path)
        mount = "ui" if _is_slice(path) and _ui_mounted(rel, store_text) else "—"
        key = rel.rsplit(".", 1)[0]
        rows.append(Row(rel, _ts_doc(text), _line_count(text), mount, _test_cell(index.get(key, []), key)))
    return rows, index


def _shared_rows(root: Path, query: str, manifest: dict, ui_tests: dict[str, list[str]]) -> list[Row]:
    rows = []
    for path in sorted((root / "app" / "shared").rglob("*.json")):
        rel = path.relative_to(root).as_posix()
        if query in rel.casefold() and path.is_file():
            python = match_rule_paths(rel, manifest) or []
            frontend = ui_tests.get(rel, [])
            tests = _test_cell([*python[:2], *frontend, *python[2:]])
            rows.append(Row(rel, "Shared data", _line_count(_read(path)), "—", tests))
    return rows


def _sections(root: Path, query: str = "") -> list[tuple[str, list[Row]]]:
    launch = _scan_imports(_read(root / "app" / "_launch_runtime.py"))
    core = _scan_imports(_read(root / "app" / "core_runtime.py"))
    store_text = _read(root / "ui" / "src" / "stores" / "useStore.ts")
    manifest_path = root / "scripts" / "ci_test_groups.json"
    manifest = load_manifest(manifest_path) if manifest_path.is_file() else {}
    index = _test_index(_corpus(root))
    sections: list[tuple[str, list[Row]]] = [
        ("Routers", _py_rows(root, root / "app" / "routers", launch, core, index, manifest, query)),
    ]
    services = _py_rows(root, root / "app" / "services", launch, core, index, manifest, query)
    grouped: dict[str, list[Row]] = {}
    for row in services:
        parts = row.path.split("/")
        title = "services" if len(parts) == 3 else f"services/{parts[2]}"
        grouped.setdefault(title, []).append(row)
    for name in NAMED_PACKAGES:
        title = f"services/{name}"
        sections.append((title, grouped.pop(title, [])))
    for title in sorted(key for key in grouped if key != "services"):
        sections.append((title, grouped[title]))
    ui_rows, ui_tests = _ui_rows(root, store_text, query)
    if query:
        sections.append(("Shared catalogs", _shared_rows(root, query, manifest, ui_tests)))
    sections.append(("UI" if query else "UI slices", ui_rows))
    sections.append(("services", grouped.get("services", [])))
    return sections


def _table(title: str, rows: list[Row]) -> list[str]:
    lines = [
        f"## {title}",
        "",
        "| Module | Doc | Lines | Mount | Tests |",
        "| --- | --- | ---: | --- | --- |",
    ]
    for row in rows:
        lines.append(f"| `{row.path}` | {row.doc} | {row.lines} | {row.mount} | {row.tests} |")
    lines.append("")
    return lines


def _index(title: str, rows: list[Row], width: int) -> list[str]:
    lines = [f"## {title}", ""]
    current = ""
    for row in rows:
        piece = f"`{row.path}` ({row.lines} {row.mount})"
        if not current:
            current = piece
            continue
        if len(current) + 2 + len(piece) <= width:
            current = f"{current}, {piece}"
            continue
        lines.append(current)
        current = piece
    if current:
        lines.append(current)
    lines.append("")
    return lines


def _row_count(sections: list[tuple[str, list[Row]]], title: str) -> int:
    for name, rows in sections:
        if name == title:
            return len(rows)
    return 0


def _render_lines(sections: list[tuple[str, list[Row]]], modes: dict[str, str], width: int) -> list[str]:
    lines = INTRO.splitlines()
    lines.append("")
    for title, rows in sections:
        if not rows:
            continue
        if modes[title] == "table":
            lines.extend(_table(title, rows))
        else:
            lines.extend(_index(title, rows, width))
    return lines


def _fit(sections: list[tuple[str, list[Row]]]) -> list[str]:
    modes = {title: "table" for title, _rows in sections}
    width = 120
    while True:
        lines = _render_lines(sections, modes, width)
        if len(lines) <= MAX_LINES:
            return lines
        convertible = [
            title for title, rows in sections
            if rows and modes[title] == "table" and title not in ALWAYS_TABLE
        ]
        if convertible:
            biggest = max(convertible, key=lambda title: _row_count(sections, title))
            modes[biggest] = "index"
            continue
        # Index rows wrap at `width`. 240 left this tree at 414 lines, over MAX_LINES.
        if width < 400:
            width += 40
            continue
        return lines


def render(root: Path | None = None) -> str:
    """Deterministic markdown. The same tree always produces the same text."""
    base = root or ROOT
    lines = _fit(_sections(base))
    return "\n".join(lines).rstrip() + "\n"


def composition_line_count() -> int:
    """Lines of the 'how it is composed' section, including its heading."""
    text = INTRO.split("## How the system is composed", 1)[1]
    body = "## How the system is composed" + text
    return len(body.strip("\n").splitlines())


def _find(root: Path, query: str) -> int:
    term = query.strip().replace("\\", "/").casefold()
    if not term:
        print("Supply part of a source path.")
        return 1
    sections = _sections(root, term)
    lines = [line for title, rows in sections if rows for line in _table(title, rows)]
    if not lines:
        print("No matching source paths.")
        return 1
    print("\n".join(lines))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--find", metavar="PATH", help="print matching routers, services, shared catalogs and UI modules without writing a file")
    mode.add_argument("--check", action="store_true", help="exit 1 when the committed map is stale")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--root", type=Path, default=ROOT)
    args = parser.parse_args(argv)
    if args.find is not None:
        return _find(args.root, args.find)
    expected = render(args.root)
    output = args.output
    if args.check:
        actual = output.read_text(encoding="utf-8") if output.is_file() else ""
        if actual != expected:
            print(f"{output} is stale. Run python scripts/dev/architecture_map.py")
            return 1
        print(f"{output} is current")
        return 0
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(expected, encoding="utf-8")
    print(f"wrote {output} ({len(expected.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
