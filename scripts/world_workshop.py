"""Configure trusted local sources or drive the same Video 3D commands as Studio and MCP."""
from __future__ import annotations

import argparse
import json
import sys
import uuid
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
COMMANDS = {"catalog": "world3d.workshop.catalog", "make": "world3d.workshop.make",
            "compose": "world3d.workshop.compose", "inspect": "world3d.scene.inspect", "patch": "world3d.scene.patch",
            "preview": "world3d.scene.preview", "publish": "world3d.scene.publish"}
SOURCES = ("lowpoly64", "skell")


def _tools():
    for path in (ROOT, APP):
        if str(path) not in sys.path:
            sys.path.insert(0, str(path))
    from services.world_workshop import catalog, runtime
    return catalog, runtime


def _write(path: Path, settings: dict) -> None:
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", dir=path.parent, encoding="utf-8", delete=False) as stream:
        pending = Path(stream.name)
        json.dump(settings, stream, indent=2, ensure_ascii=False)
        stream.write("\n")
    try:
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)


def configure(args) -> dict:
    """Only this local command may select an executable. A failed check leaves the previous file intact."""
    catalog, runtime = _tools()
    path = runtime.config_path()
    settings = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if not isinstance(settings, dict) or path.is_symlink():
        raise ValueError(f"Check the settings file at {path}")
    values = {key: str(Path(value).expanduser().resolve()) for key in runtime.ENV if (value := getattr(args, key))}
    if not values:
        raise ValueError("Provide --lowpoly64 or --skell and, if needed, --node or --godot")
    settings.update(values)
    checks = {}
    for key, engine in (("lowpoly64", "node"), ("skell", "godot")):
        if key in values or engine in values:
            tool = runtime.configured(key, settings)
            report = catalog.inspect_provider(tool)
            if not report["available"]:
                raise ValueError(f"{key}: {report['reason']}. Configuration unchanged.")
            checks[key] = len(report["presets"])
    _write(path, settings)
    return {"configured": checks, "config": str(path)}


def _address(url):
    if url:
        return url.rstrip("/")
    endpoint = APP / "settings/server-endpoint.json"
    if not endpoint.is_file():
        raise ValueError("Start HocusPocus or specify --url with the local Studio address")
    port = int(json.loads(endpoint.read_text(encoding="utf-8"))["port"])
    return f"http://127.0.0.1:{port}"


def call(args) -> dict:
    if args.input == "-":
        data = json.load(sys.stdin)
    else:
        data = json.loads(Path(args.input).read_text(encoding="utf-8")) if args.input else {}
    if not isinstance(data, dict):
        raise ValueError("The input must be a JSON object")
    request = {"version": 1, "operation": COMMANDS[args.command], "input": {**data, "workspace": args.workspace}}
    if args.command in {"make", "compose", "patch", "publish"}:
        request["intent_id"] = args.intent or f"workshop-{uuid.uuid4().hex}"
        print("intent_id", request["intent_id"], file=sys.stderr)
    endpoint = _address(args.url) + "/api/v1/world3d/templates/commands"
    req = Request(endpoint, data=json.dumps(request, allow_nan=False).encode(), headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=600) as response:
            return json.load(response)
    except HTTPError as exc:
        raise ValueError(f"HTTP {exc.code} {exc.read(2048).decode('utf-8', 'replace')}") from exc


def run(args) -> dict:
    if args.command == "configure":
        return configure(args)
    if args.command == "check":
        catalog, _ = _tools()
        return catalog.catalog([args.source] if args.source else SOURCES)
    return call(args)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    install = commands.add_parser("configure", help="Check and save local project and engine paths")
    for option in (*SOURCES, "godot", "node"):
        install.add_argument("--" + option, metavar="PATH")
    commands.add_parser("check", help="Inspect local installations without a server").add_argument("--source", choices=SOURCES)
    for name in COMMANDS:
        command = commands.add_parser(name, help=COMMANDS[name])
        command.add_argument("--workspace", required=True)
        command.add_argument("--url", help="Studio URL. Defaults to this installation's running server.")
        command.add_argument("--input", metavar="FILE", help="JSON input object. Use - for stdin.")
        if name in {"make", "compose", "patch", "publish"}:
            command.add_argument("--intent", help="Use the same id to replay a write")
    try:
        result = run(parser.parse_args(argv))
    except (OSError, KeyError, ValueError, ImportError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
