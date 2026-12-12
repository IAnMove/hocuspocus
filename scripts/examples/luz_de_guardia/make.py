"""Rebuild the episode in a dedicated HocusPocus workspace, leaving any saved edit intact."""

import argparse
import os
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
repo = here.parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("workspace", type=Path, help="directory of a dedicated HocusPocus workspace")
parser.add_argument("cache", type=Path, help="working directory with the two Kokoro files and @napi-rs/canvas")
parser.add_argument("--speech-python", type=Path, help="interpreter with kokoro-onnx and scipy")
args = parser.parse_args()
ep, lab = args.workspace.resolve(), args.cache.resolve()
speech = str(args.speech_python.absolute() if args.speech_python else sys.executable)
if (
    ep.is_dir()
    and any(ep.iterdir())
    and not (ep / "Direccion.json").exists()
    and not ((lab / "started").exists() and (lab / "started").read_text() == str(ep))
):
    parser.error("Choose an empty workspace for the example")
for folder in (ep, lab, lab / "shots", lab / "audio", lab / "art"):
    folder.mkdir(parents=True, exist_ok=True)
for path in [lab / "kokoro.onnx", lab / "voices.bin", repo / "ui/dist/index.html"]:
    if not path.is_file():
        parser.error(f"Missing {path}. See README.md")
(lab / "started").write_text(str(ep))
env = dict(
    os.environ,
    W=str(repo),
    LAB=str(lab),
    EP=str(ep),
    PYTHONPATH=os.pathsep.join(map(str, [repo / "app", repo])),
    NODE_PATH=os.pathsep.join(map(str, [lab / "node_modules", repo / "ui/node_modules"])),
    OPENBLAS_NUM_THREADS="2",
    OMP_NUM_THREADS="2",
)


def run(*cmd):
    print("Running", *cmd, flush=True)
    subprocess.run(cmd, check=True, cwd=here, env=env)


run(
    "node",
    "-e",
    """require("esbuild").buildSync({entryPoints:["engine.ts"],bundle:true,platform:"node",
    format:"cjs",outfile:process.env.LAB+"/engine.cjs"})""",
)
run("node", "cast.cjs")
run("node", "beacon.mjs")
run(sys.executable, "orbit.py")
run(speech, "voices.py")
run(sys.executable, "plan.py")
run("node", "render.cjs", "--proof")
run(sys.executable, "render.py")
run(speech, "score.py")
run(sys.executable, "assemble.py")
run(sys.executable, "screening.py")
