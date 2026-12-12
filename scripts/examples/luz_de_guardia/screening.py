"""Generate an offline screening page that can jump to each cut and show director decisions."""
import json
import os
import subprocess
from pathlib import Path

ep = Path(os.environ["EP"])
shots = json.loads((ep / "Direccion.json").read_text())
movie = ep / "Luz-de-guardia.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(shots[8]["at"]+.77), "-i", str(movie),
                "-frames:v", "1", str(ep/"Portada.png")], check=True)
data = json.dumps(shots, ensure_ascii=False).replace("<", "\\u003c")
page = Path("screening.html").read_text().replace("/*CUTS*/[]",data)
(ep/"Pase.html").write_text(page,encoding="utf-8")
