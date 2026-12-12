"""Render a reusable lighthouse pass with HocusPocus Video 3D and its owned Chromium stage."""

import functools
import hashlib
import json
import os
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from services.model_animation import animation_facts
from services.production_assets.pictures import fingerprint
from services.production_scene3d import resolve_media
from services.world3d_export import export_plan, playwright_module, run_owned_browser
from services.world3d_scenes import instantiate_template
from services.world3d_template_catalog import suggest_templates

lab = Path(os.environ["LAB"])
ep = Path(os.environ["EP"])
dist = Path(os.environ["W"]) / "ui/dist"
os.environ["HOCUS_SCENE_RENDER_DEVICE"] = "cpu"
glb = ep / "Faro.glb"
assert animation_facts(glb)["animationReadable"]


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/v1/file/Faro.glb?"):
            self.send_response(200)
            self.send_header("Content-type", "model/gltf-binary")
            self.end_headers()
            self.wfile.write(glb.read_bytes())
        else:
            super().do_GET()

    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(dist)))
threading.Thread(target=server.serve_forever, daemon=True).start()
test = "--test" in sys.argv
folder = lab / ("probes" if test else "orbit")
folder.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
    cards = suggest_templates(beat="reveal", format="landscape", cast_size=1, authored_for="model")
    card = cards["templates"][0]
    doc = instantiate_template(ep.name, card["id"], lambda _: tmp)["document"]
    model = resolve_media(
        {"template": card["id"], "cast": {"subject_1": {"source": "Faro.glb"}}},
        stills={},
        root=ep,
        workspace=ep.name,
    )
    doc = {k: v for k, v in doc.items() if k in ["units", "up", "version", "templateId", "light", "slots"]}
    doc.update(
        duration=0.125 if test else 6.5,
        width=960,
        height=720,
        fps=24,
        camera=dict(
            family="orbit",
            eye=[0, 1, 3],
            look=[0, 0.79, 0],
            fov=41,
            orbitRadius=3.12,
            orbitHeight=0.91,
            orbitTurns=0.21,
        ),
        light=dict(kind="directional", direction=[-0.4, -0.79, -0.56], intensity=1.42, color="#ffdfbb"),
    )
    doc["slots"] = [next(x for x in doc["slots"] if x["slot"] == "subject_1")]
    doc["slots"][0].update(sourceUrl=model["cast"]["subject_1"]["source"], rotationY=0.55, grounded=True)
    key = fingerprint(doc, hashlib.sha256(glb.read_bytes()).hexdigest())
    if not test:
        (ep / "El-faro.world3d.scene.json").write_text(json.dumps(doc))
    snapshot = {"document": doc, "plan": export_plan(doc), "workspace": ep.name, "refs": []}
    saved = folder / "paths.json"
    previous = json.loads(saved.read_text()) if saved.is_file() else []
    if (
        not (folder / "done").exists()
        or (folder / "done").read_text() != key
        or not previous
        or not all(Path(path).is_file() for path in previous)
    ):
        (folder / "snapshot.json").write_text(json.dumps(snapshot))
        result = run_owned_browser(
            snapshot,
            folder,
            lambda: False,
            app_url=f"http://127.0.0.1:{server.server_port}",
            module=playwright_module(),
        )
        print(len(result), result[0])
        (folder / "paths.json").write_text(json.dumps([str(p) for p in result]))
        (folder / "done").write_text(key)
server.shutdown()
server.server_close()
