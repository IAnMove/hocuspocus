"""Contact-sheet preview for Video 2D (``scenes.video2d.preview``).

Paints the requested times with the Scene Animator export bridge
(``window.__scene2dExport`` on ``/scene2d-render.html``) and returns one PNG.
It does not write an MP4 or save the scene. Chromium is launched without a GPU
and the paint holds the ``scene2d-render`` CPU lane.

``still: true`` with one time paints that frame at the document's own size (up
to 4096 px) and keeps it as a workspace image, named ``output_name`` when given
and with a provenance sidecar: a composed still (a start frame for an
image-to-video shot, a poster) made from a Video 2D scene.
"""

from __future__ import annotations

import hashlib
import http.server
import json
import mimetypes
import os
import re
import shutil
import signal
import subprocess
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Callable
from urllib.parse import quote, unquote, urlsplit

from fastapi import HTTPException

from services import resource_scheduler
from services.resource_scheduler import ResourceAcquireCancelled
from services.scene2d_export import _durable, _sequence_urls, validated_document
from services.world3d_export import _blocked_url, even_dim, playwright_module

OPERATION = "scenes.video2d.preview"
MAX_TIMES = 8
MAX_EDGE = 960
STILL_EDGE = 4096
PAINT_TIMEOUT = 120.0
FIELDS = frozenset({"document", "times", "workspace", "still", "output_name"})
WORKSPACE_RE = re.compile(r"(?:default|[A-Za-z0-9][A-Za-z0-9_-]{0,119})")
_WORKSPACE_DIR: Callable[[str], str] | None = None
ROOT = Path(__file__).resolve().parents[2]
UI_ROOT = ROOT / "ui"
DIST = UI_ROOT / "dist"
RENDER_HTML = DIST / "scene2d-render.html"
SCRIPT = UI_ROOT / "scripts" / "scene2d-contact-sheet.mjs"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
_APP_URL = os.environ.get("HOCUS_APP_URL", "").strip().rstrip("/")

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


class PreviewError(ValueError):
    def __init__(self, code: str, detail: str) -> None:
        self.code = code
        super().__init__(f"{code}: {detail}")


class _DistHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def send_head(self):
        prefix = "/api/v1/file/"
        path = urlsplit(self.path).path
        if not path.startswith(prefix):
            return super().send_head()
        # Offline only. Bind the exact stills in this one episode, never the surrounding folder.
        file = self.server.stills.get(unquote(path[len(prefix):]))
        if file is None or file.is_symlink() or not file.is_file():
            return self.send_error(404)
        handle = file.open("rb")
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(str(file)))
        self.send_header("Content-Length", str(os.fstat(handle.fileno()).st_size))
        self.end_headers()
        return handle

    def log_message(self, format, *args):
        return


class _DistServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True


def _detail(detail: Any, key: str, fallback: str) -> str:
    if not isinstance(detail, dict):
        return fallback
    value = detail.get(key)
    if isinstance(value, str) and value:
        return value
    return fallback


def _preview_input(data: Any) -> dict:
    if not isinstance(data, dict) or not {"document", "times"} <= set(data) <= FIELDS:
        raise PreviewError("preview_bad_envelope", "input must be document and times")
    if "workspace" in data and not (isinstance(data["workspace"], str) and WORKSPACE_RE.fullmatch(data["workspace"])):
        raise PreviewError("preview_bad_envelope", "workspace")
    if "still" in data and not isinstance(data["still"], bool):
        raise PreviewError("preview_bad_envelope", "still")
    if "output_name" in data and (not data.get("still") or not isinstance(data["output_name"], str)):
        raise PreviewError("preview_bad_envelope", "output_name needs still true")
    return data


def _input(command: Any) -> dict:
    if not isinstance(command, dict) or set(command) != {"version", "operation", "input"}:
        raise PreviewError("preview_bad_envelope", "Expected version, operation and input only")
    version = command.get("version")
    if type(version) is not int or version != 1 or command.get("operation") != OPERATION:
        raise PreviewError("preview_bad_envelope", f"Expected version 1 {OPERATION}")
    return _preview_input(command.get("input"))


def _document(raw: Any) -> dict:
    try:
        return validated_document(raw)
    except HTTPException as error:
        raise PreviewError(
            _detail(error.detail, "code", "invalid_document"),
            _detail(error.detail, "message", "Invalid Video 2D document"),
        ) from error


def _one_time(value: Any, duration: float) -> float:
    if isinstance(value, bool) or type(value) not in (int, float):
        raise PreviewError("preview_time_out_of_range", "times")
    number = float(value)
    if number != number or number < 0 or number > duration:
        raise PreviewError("preview_time_out_of_range", "times")
    return number


def _times(raw: Any, duration: float) -> list[float]:
    if not isinstance(raw, list) or not raw:
        raise PreviewError("preview_bad_times", "times")
    if len(raw) > MAX_TIMES:
        raise PreviewError("preview_too_many_times", "times")
    return [_one_time(item, duration) for item in raw]


def _edge(document: dict, key: str, default: int) -> float:
    if key not in document or document[key] is None:
        return float(default)
    value = document[key]
    if isinstance(value, bool) or type(value) not in (int, float) or not value > 0:
        raise PreviewError("preview_bad_document", key)
    return float(value)


def preview_frame_size(document: dict, edge: int = MAX_EDGE) -> tuple[int, int, int]:
    width = _edge(document, "width", 1280)
    height = _edge(document, "height", 720)
    scale = min(1.0, edge / max(width, height))
    fps = document.get("fps", 30)
    return even_dim(width * scale), even_dim(height * scale), int(fps)


def sheet_columns(count: int) -> int:
    if count <= 4:
        return count
    return 4


def prepare(command: Any) -> tuple[dict, list[float], tuple[int, int, int]]:
    data = _input(command)
    document = _document(data["document"])
    times = _times(data["times"], float(document["duration"]))
    if data.get("still") and len(times) != 1:
        raise PreviewError("preview_bad_times", "a still paints one time")
    return document, times, preview_frame_size(document, STILL_EDGE if data.get("still") else MAX_EDGE)


def bind_preview_workspace(workspace_dir: Callable[[str], str] | None) -> None:
    """Workspace root used when the contact sheet is stored as a file."""
    global _WORKSPACE_DIR
    _WORKSPACE_DIR = workspace_dir


def _workspace_name(data: dict) -> str:
    value = data.get("workspace", "default")
    if value is None or value == "":
        return "default"
    if type(value) is not str or not WORKSPACE_RE.fullmatch(value):
        raise PreviewError("preview_bad_workspace", "workspace")
    return value


def store_contact_sheet(png: bytes, *, workspace: str, workspace_dir: Callable[[str], str]) -> dict[str, Any]:
    digest = hashlib.sha256(png).hexdigest()
    name = f"video2d-contact-{digest[:20]}.png"
    root = Path(workspace_dir(workspace))
    root.mkdir(parents=True, exist_ok=True)
    target = root / name
    if not target.is_file():
        temporary = root / f".{name}.tmp"
        temporary.write_bytes(png)
        temporary.replace(target)
    return {
        "url": "/api/v1/file/" + quote(name) + "?workspace=" + quote(workspace, safe=""),
        "file": name,
        "sha256": digest,
        "bytes": len(png),
    }


def bind_preview_origin(url: str | None) -> None:
    """Use the live app origin so `/api/v1/file` and `/examples/` resolve."""
    global _APP_URL
    _APP_URL = (url or "").strip().rstrip("/")


def preview_origin() -> str:
    return _APP_URL or os.environ.get("HOCUS_APP_URL", "").strip().rstrip("/")


def _layer_urls(layer: dict) -> list[str]:
    urls = [str(item).strip() for item in _sequence_urls(layer) if str(item).strip()]
    source = str(layer.get("source") or "").strip()
    if source:
        urls.append(source)
    return urls


def _needs_app_origin(document: dict) -> bool:
    for layer in document.get("layers") or []:
        for url in _layer_urls(layer):
            lowered = url.lower()
            if lowered.startswith("/api/v1/") or lowered.startswith("/examples/"):
                return True
    return False


def _assert_preview_media(document: dict) -> None:
    for layer in document.get("layers") or []:
        if layer.get("type") in {"effect", "camera", "cel"} or layer.get("visible") is False:
            continue
        urls = _layer_urls(layer)
        if not urls:
            raise PreviewError("preview_missing_ref", f"Layer {layer.get('id')} needs durable workspace or example media")
        for url in urls:
            if _blocked_url(url) or not _durable(url):
                raise PreviewError("preview_missing_ref", f"Layer {layer.get('id')} needs durable workspace or example media")


def painter_block_reason() -> str | None:
    if not RENDER_HTML.is_file():
        return "ui/dist/scene2d-render.html is not built"
    module = playwright_module()
    if module is None or not shutil.which("node"):
        return "Playwright or node is not installed"
    from services.world3d_renderer_support import _browser_path
    browser = _browser_path(str(module))
    if not browser or not Path(browser).is_file():
        return "Playwright Chromium is not installed"
    return None


def _serve_dist(stills=None) -> tuple[_DistServer, str]:
    server = _DistServer(("127.0.0.1", 0), _DistHandler)
    server.stills = dict(stills or {})
    threading.Thread(target=server.serve_forever, name="scene2d-preview", daemon=True).start()
    host, port = server.server_address[:2]
    return server, f"http://{host}:{port}"


def _stop_server(server: _DistServer) -> None:
    server.shutdown()
    server.server_close()


@contextmanager
def local_render_origin(stills=None):
    """Serve the built UI and any validated stills on an ephemeral loopback port."""
    server, base = _serve_dist(stills)
    try:
        yield base
    finally:
        _stop_server(server)


def _kill_group(proc: subprocess.Popen) -> None:
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except OSError:
        proc.kill()
    proc.wait(timeout=5)


def _run_node(payload: dict, timeout: float) -> bytes:
    if timeout <= 0:
        raise PreviewError("preview_timeout", "Contact sheet timed out")
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    try:
        proc = subprocess.Popen(
            ["node", str(SCRIPT)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            cwd=UI_ROOT,
            start_new_session=True,
        )
    except OSError as error:
        raise PreviewError("preview_paint_failed", "Could not start the contact-sheet painter") from error
    try:
        stdout, stderr = proc.communicate(text.encode("utf-8"), timeout=timeout)
    except subprocess.TimeoutExpired as error:
        _kill_group(proc)
        raise PreviewError("preview_timeout", "Contact sheet timed out") from error
    if proc.returncode != 0 or not stdout.startswith(PNG_MAGIC):
        detail = (stderr or stdout or b"painter failed").decode("utf-8", "replace").strip()
        raise PreviewError("preview_paint_failed", detail[:500] or "painter failed")
    return stdout


def _paint_payload(document: dict, times: list[float], size: tuple[int, int, int], base: str) -> dict:
    return {
        "base": base,
        "document": document,
        "times": times,
        "width": size[0],
        "height": size[1],
        "fps": size[2],
        "columns": sheet_columns(len(times)),
    }


def _serve_and_paint(document: dict, times: list[float], size: tuple[int, int, int], deadline: float) -> bytes:
    origin = preview_origin()
    if origin:
        return _run_node(_paint_payload(document, times, size, origin), deadline - time.monotonic())
    with local_render_origin() as base:
        return _run_node(_paint_payload(document, times, size, base), deadline - time.monotonic())


def _paint_on_lane(document: dict, times: list[float], size: tuple[int, int, int], *, stills=None) -> bytes:
    deadline = time.monotonic() + PAINT_TIMEOUT

    def cancelled() -> bool:
        return time.monotonic() >= deadline

    try:
        from services.scene_export_lane import scene2d_render_lane
        with resource_scheduler.coordinator.acquire(
            scene2d_render_lane(),
            task_id=f"video2d-preview-{uuid.uuid4().hex}",
            description="Video 2D contact sheet",
            cancelled=cancelled,
        ):
            if stills is not None:
                with local_render_origin(stills) as base:
                    return _run_node(_paint_payload(document, times, size, base), deadline - time.monotonic())
            return _serve_and_paint(document, times, size, deadline)
    except ResourceAcquireCancelled as error:
        raise PreviewError("preview_timeout", "Contact sheet timed out") from error


def paint_contact_sheet(document: dict, times: list[float], size: tuple[int, int, int], *, stills=None) -> bytes:
    _assert_preview_media(document)
    if stills is None and _needs_app_origin(document) and not preview_origin():
        raise PreviewError("preview_painter_unavailable", "Workspace media preview needs the running app origin")
    reason = painter_block_reason()
    if reason:
        raise PreviewError("preview_painter_unavailable", reason)
    if stills is not None:
        return _paint_on_lane(document, times, size, stills=stills)
    return _paint_on_lane(document, times, size)


def _result(png: bytes, times: list[float], size: tuple[int, int, int], workspace: str | None) -> dict[str, Any]:
    stored = {"sha256": hashlib.sha256(png).hexdigest(), "bytes": len(png)}
    if _WORKSPACE_DIR is not None and workspace is not None:
        stored = store_contact_sheet(png, workspace=workspace, workspace_dir=_WORKSPACE_DIR)
    return {
        "version": 1,
        "status": "completed",
        "operation": OPERATION,
        "result": {
            "mime": "image/png",
            **stored,
            "times": times,
            "width": size[0],
            "height": size[1],
            "columns": sheet_columns(len(times)),
            "frameCount": len(times),
        },
    }


def store_still(png: bytes, *, workspace: str, output_name: str | None, document: dict, at: float) -> dict[str, Any]:
    """One painted frame as a workspace image: ``output_name`` (else ``<scene>-still``), never over another file."""
    from services.production_media_common import MediaToolError, output_path, publish_sidecar, sha256_file
    if _WORKSPACE_DIR is None:
        raise PreviewError("preview_bad_workspace", "workspace")
    folder = str(Path(_WORKSPACE_DIR(workspace)))
    Path(folder).mkdir(parents=True, exist_ok=True)
    stem = re.sub(r"[^A-Za-z0-9_-]+", "-", str(document.get("name") or "video2d"))[:60].strip("-") or "video2d"
    try:
        target = output_path(folder, output_name, f"{stem}-still", ".png")
    except MediaToolError as error:
        raise PreviewError(error.code, error.message) from error
    temporary = Path(folder) / f".{Path(target).name}.tmp"
    temporary.write_bytes(png)
    temporary.replace(target)
    name = Path(target).name
    sidecar = publish_sidecar(target, workspace, OPERATION, "still", {"time": at, "scene": document.get("name")}, [])
    return {"url": "/api/v1/file/" + quote(name) + "?workspace=" + quote(workspace, safe=""), "file": name,
            "sha256": sha256_file(target), "bytes": len(png), "still": True, "sidecar": sidecar}


def execute(command: Any) -> dict[str, Any]:
    document, times, size = prepare(command)
    data = _input(command)
    workspace = _workspace_name(data)
    png = paint_contact_sheet(document, times, size)
    if not data.get("still"):
        return _result(png, times, size, workspace)
    reply = _result(png, times, size, None)
    reply["result"].update(store_still(png, workspace=workspace, output_name=data.get("output_name"), document=document,
                                       at=times[0]))
    return reply


def command_catalog() -> list[dict[str, Any]]:
    return [{
        "name": OPERATION,
        "description": (
            "Paint up to 8 times from a version 1 Video 2D document with the Scene Animator export "
            "painter (window.__scene2dExport on /scene2d-render.html). The contact sheet is a workspace "
            "PNG; the reply is its URL, sha256 and byte size, never the PNG bytes. "
            "Optional workspace selects the folder (default when omitted). "
            "Each time must be from 0 through the document duration. The long edge is capped at 960. "
            "Does not save the scene or write an MP4. CPU lane scene2d-render, no GPU. "
            "input.workspace is optional and does not change the sheet; callers that omit it keep working. "
            "preview_too_many_times, preview_time_out_of_range and preview_timeout are stable errors. "
            "still true with one time paints that frame at the document's own size (up to 4096 px) and keeps it "
            "as a workspace PNG with a provenance sidecar, named output_name (an existing name gets name(2).png): "
            "a still composed in Video 2D (layers, cutouts, texts), e.g. a start frame for an image-to-video shot, "
            "instead of compositing it outside HocusPocus. For a few image layers without a scene use media.compose."
        ),
        "mutation": False,
        "inputSchema": {
            "type": "object",
            "additionalProperties": False,
            "properties": {
                "version": {"type": "integer", "const": 1},
                "input": {
                    "type": "object",
                    "additionalProperties": False,
                    "properties": {
                        "document": {"type": "object"},
                        "workspace": {"type": "string", "minLength": 1, "maxLength": 120},
                        "times": {
                            "type": "array",
                            "minItems": 1,
                            "maxItems": MAX_TIMES,
                            "items": {"type": "number", "minimum": 0},
                        },
                        "still": {"type": "boolean"},
                        "output_name": {"type": "string", "minLength": 1, "maxLength": 180},
                    },
                    "required": ["document", "times"],
                },
            },
            "required": ["version", "input"],
        },
    }]


def command_handlers(
    app_url: Callable[[], str] | None = None,
    workspace_dir: Callable[[str], str] | None = None,
) -> dict[str, Callable[[Any], Any]]:
    async def handle(arguments: Any) -> dict[str, Any]:
        from starlette.concurrency import run_in_threadpool

        if app_url:
            bind_preview_origin(app_url())
        if workspace_dir:
            bind_preview_workspace(workspace_dir)
        payload = arguments if isinstance(arguments, dict) else {}
        try:
            return await run_in_threadpool(execute, {**payload, "operation": OPERATION})
        except PreviewError as error:
            retryable = error.code == "preview_timeout"
            raise HTTPException(422, {"code": error.code, "message": str(error), "retryable": retryable}) from error

    return {OPERATION: handle}


__all__ = [
    "OPERATION",
    "PreviewError",
    "bind_preview_origin",
    "bind_preview_workspace",
    "command_catalog",
    "command_handlers",
    "execute",
    "paint_contact_sheet",
    "painter_block_reason",
    "prepare",
    "preview_frame_size",
    "preview_origin",
    "sheet_columns",
]
