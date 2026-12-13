import json
import os
from pathlib import Path

from faster_whisper import WhisperModel

d = Path(os.environ["LAB"])
model = WhisperModel(
    os.environ["WHISPER_MODEL"],
    device="cpu",
    compute_type="int8",
    cpu_threads=5,
    local_files_only=True,
)
for shot in json.loads((d / "timeline.json").read_text()):
    for l in shot["lines"]:
        results, info = model.transcribe(
            str(d / "audio" / l["file"]), language="es", beam_size=4, condition_on_previous_text=False
        )
        print(shot["name"], "".join(s.text for s in results), flush=True)
