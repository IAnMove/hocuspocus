"""Materialize only media the operator explicitly asked for, one provider at a time."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

from services.anime_locations import IMAGE_KEYS
from services.anime_script import plan
from services.anime_stills import checked_image
from services.scene2d_export import AUDIO_EXTENSIONS

ROOT = Path(__file__).resolve().parents[2]
SUFFIX = {"generation.speech": ".wav", "generation.image": ".png"}


def _hash(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def filename(job):
    command = job["command"]
    return command["intent_id"] + SUFFIX[command["operation"]]


def seal(path):
    path.with_suffix(".sha256").write_text(_hash(path) + "\n", encoding="ascii")


def reuse(source, dest):
    if not source:
        return False
    old = source / "media" / dest.name
    receipt = old.with_suffix(".sha256")
    if any(f.is_symlink() or not f.is_file() for f in (old, receipt)):
        return False
    if receipt.stat().st_size > 80 or old.stat().st_size > 32 * 1024 ** 2:
        return False
    if receipt.read_bytes().strip() != _hash(old).encode("ascii"):
        return False
    shutil.copyfile(old, dest)
    seal(dest)
    return True


def _copy_sources(assets, source, dest):
    for key in IMAGE_KEYS:
        if key in assets:
            path = checked_image(source, assets[key])
            shutil.copyfile(path, dest / path.name)
    for name in set(assets.get("takes", [])):
        path = source / name
        if (path.name != name or path.is_symlink() or path.suffix.lower() not in AUDIO_EXTENSIONS
                or not path.is_file() or path.stat().st_size > 32 * 1024 ** 2):
            raise ValueError(f"Expected a local recording up to 32 MiB: {name}")
        shutil.copyfile(path, dest / name)


def _worker(spec, folder, keys, provider, root):
    env = {**os.environ, "PYTHONPATH": str(ROOT / "app"), "HF_HUB_OFFLINE": "1",
           "TOKENIZERS_PARALLELISM": "false", "OMP_NUM_THREADS": "5"}
    if provider == "cpu":
        env["CUDA_VISIBLE_DEVICES"] = ""
    payload = {"source": spec, "keys": keys, "folder": str(folder.resolve()), "provider": provider,
               "root": str(root.resolve())}
    try:
        subprocess.run([sys.executable, "-u", "-m", "scripts.anime.worker"], cwd=ROOT, env=env,
                       input=json.dumps(payload).encode(), check=True)
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(f"Media worker failed. Keep the output and use --reuse {folder.parent}") from exc


def _group(jobs, folder, previous):
    pending, found, existing, verified = {}, {}, [], set()
    for job in jobs:
        path = folder / filename(job)
        found[job["key"]] = path.name
        if path.name in pending or path.name in verified:
            continue
        if path.exists() or path.is_symlink():
            raise ValueError(f"Existing media conflicts with the generated file for {job['key']}")
        if reuse(previous, path):
            existing.append(job["key"])
            verified.add(path.name)
        else:
            pending[path.name] = job["key"]
    return found, list(pending.values()), existing


def retake(spec, selected, known, args):
    """Submit only new, operator-approved voice jobs. Identical deliveries share a file."""
    jobs = [job for job in plan(spec)["media"] if job["key"] in selected]
    files = {job["key"]: filename(job) for job in jobs}
    folder = args.out / "media"
    pending = [job for job in jobs if files[job["key"]] not in known]
    _, keys, reused = _group(pending, folder, args.reuse)
    if keys:
        _worker(spec, folder, keys, "cpu", args.voice_dir)
    return files, {"provider": "cpu", "generated": keys, "reused": reused}


def _batches(args):
    # Check cache-only requests before any expensive inference.
    requested = [("image", args.art, args.art_dir), ("speech", args.voices, args.voice_dir)]
    return sorted(requested, key=lambda group: group[1] != "cached")


def prepare(spec, source: Path, folder: Path, args):
    production = plan(spec)
    dest = folder / "media"
    dest.mkdir()
    assets = production["assets"].copy()
    _copy_sources(assets, source, dest)
    report = []
    for kind, provider, root in _batches(args):
        if provider == "none":
            continue
        jobs = [job for job in production["media"] if job["command"]["operation"] == "generation." + kind]
        files, keys, reused = _group(jobs, dest, args.reuse)
        if keys and provider == "cached":
            raise ValueError("Cached media missing or changed: " + ", ".join(keys))
        if keys:
            _worker(spec, dest, keys, provider, root)
        if kind == "speech" and files:
            assets["takes"] = list(files.values())
        elif kind == "image":
            assets.update(files)
        report.append({"provider": provider, "generated": keys, "reused": reused})
    return {**spec, "workspace": production["workspace"], "assets": assets}, report
