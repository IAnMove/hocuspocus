"""Offline production double and tiny procedural fixtures shared by the asset tests."""
import json
import struct


SPEC = {"song": {"bpm": 96}, "style": {"image": "felt puppets"},
        "cast": [{"id": "hero", "sheet_prompt": "a felt hero"}],
        "stills": {"boat-pic": "/api/v1/uploads/boat.png"},
        "models": {"hero": {"from": "hero", "animations": ["idle", "dance_bounce"]},
                   "boat": {"from": "boat-pic", "rig": "vehicle"},
                   "kite": {"prompt": "a paper kite"}}}


def glb(path, clips):
    body = json.dumps({"asset": {"version": "2.0"}, "animations": [{"name": name} for name in clips]}).encode()
    body += b" " * (-len(body) % 4)
    path.write_bytes(b"glTF" + struct.pack("<II", 2, 20 + len(body)) + struct.pack("<I4s", len(body), b"JSON") + body)


class Production:
    ws, id, failures = "w", "piece", {}

    def __init__(self, root, broken=()):
        self.root, self.broken, self.calls, self.images = root, set(broken), [], []
        self.state = {"cast_single": {"hero": "/api/v1/uploads/hero-single.png"}}

    def save(self):
        pass

    def log(self, line):
        self.state.setdefault("log", []).append(line)

    def _attempt(self, group, key):
        counts = self.state.setdefault(group, {})
        counts[key] = counts.get(key, 0) + 1
        return counts[key] - 1

    def image(self, key, prompt, refs, res, seed, model=None, steps=None, attempt=0):
        self.images.append({"key": key, "prompt": prompt, "refs": refs, "res": res, "model": model, "attempt": attempt})
        return f"job-{key}-{attempt}"

    def wait(self, jobs):
        names = {key: key.replace(":", "-") + ".png" for key in jobs}
        for filename in names.values():
            (self.root / filename).write_bytes(b"png")
        return names

    def upload(self, name):
        return str(self.root / name), f"/api/v1/uploads/{name}"

    def mcp(self, operation, args):
        self.calls.append((operation, args))
        data = args["input"]
        if operation in ("model3d.generate", "model3d.rig"):
            return {"version": 1, "status": "accepted", "result": {"job_id": f"{operation}:{args['intent_id']}"}}
        job = data["job_id"]
        kind, intent = job.split(":", 1)
        name = intent.split("-")[2]
        if kind == "model3d.generate":
            if name in self.broken:
                return {"status": "failed", "result": {"status": "failed", "error": "out of memory"}}
            (self.root / f"{name}-mesh.glb").write_bytes(b"glb")
            return {"status": "completed", "result": {"status": "completed", "filename": f"{name}-mesh.glb"}}
        rig = next(a for o, a in self.calls if o == "model3d.rig" and a["intent_id"] == intent)["input"]
        glb(self.root / f"{name}-rigged.glb", rig["animations"])
        return {"status": "completed", "result": {"status": "completed", "filename": f"{name}-rigged.glb"}}


def submitted(production, operation):
    return [args["input"] for op, args in production.calls if op == operation]
