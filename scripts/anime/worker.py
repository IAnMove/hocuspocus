"""Isolated inference process. Recompute the allowlisted jobs from the validated spec."""
from __future__ import annotations

import json
from pathlib import Path
import sys

from services.anime_script import plan
from scripts.anime.media import filename, seal


def _outputs(jobs, folder):
    for job in jobs:
        dest = folder / filename(job)
        if dest.exists() or dest.is_symlink():
            raise FileExistsError(dest)
        yield job["key"], job["command"]["input"]["params"], dest
        seal(dest)


def main():
    task = json.load(sys.stdin)
    spec = plan(task["source"])
    kind = {"gpu": "generation.image", "cpu": "generation.speech"}[task["provider"]]
    jobs = [job for job in spec["media"] if job["command"]["operation"] == kind and job["key"] in task["keys"]]
    if len(jobs) != len(task["keys"]):
        raise ValueError("Invalid production job list")
    import torch

    torch.set_num_threads(5)
    torch.set_num_interop_threads(1)
    root = Path(task["root"])
    batch = _outputs(jobs, Path(task["folder"]))
    if kind == "generation.speech":
        from scripts.anime.voices import record

        record(root, spec["language"], batch)
    else:
        from scripts.anime.art import paint

        paint(root, batch)


if __name__ == "__main__":
    main()
