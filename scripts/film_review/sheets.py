"""Small local filmstrips and a static HTML view. Captions are always escaped text."""
from __future__ import annotations

import json
from html import escape

from scripts.film_review.probe import ffmpeg, run


def _render(movie, jobs, folder, count, portrait):
    # Batch by sample count so a one-frame insert never borrows the next cut's frames.
    w, h = (208, 368) if portrait else (368, 208)
    selected = "+".join(f"eq(n,{n})" for shot in jobs for n in shot["samples"])
    vf = (f"select='{selected}',scale={w}:{h}:force_original_aspect_ratio=decrease,"
          f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,tile={count}x1")
    run([*ffmpeg(movie, vf), "-q:v", "2", "-threads", "1", "-frames:v", str(len(jobs)),
         str(folder / "sample-%04d.jpg")])
    for n, shot in enumerate(jobs, 1):
        name = f"shot-{shot['shot']:03d}.jpg"
        (folder / f"sample-{n:04d}.jpg").rename(folder / name)
        shot["strip"] = name


def strips(movie, folder, info):
    if len(info["shots"]) > 180:
        raise ValueError("Use --no-strips or split a film with more than 180 shots")
    width, height = info["media"]["size"]
    for count in (1, 2, 3):
        batch = [s for s in info["shots"] if len(s["samples"]) == count]
        if batch:
            _render(movie, batch, folder, count, height > width)


STYLE = """
*{box-sizing:border-box}body{margin:0 auto;padding:clamp(16px,4vw,48px);max-width:1180px;background:#141829;color:#f8edda;
font:16px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}a{color:#8edbca;text-underline-offset:.2em}
h1{font-size:clamp(24px,5vw,46px);margin:0;line-height:1.12}h2{font-size:1.12em;margin:.2rem 0 .45rem}
header{margin-bottom:2rem}small,span{color:#afb6ce;font-weight:400}img{display:block;max-width:100%;height:auto;
border-radius:5px;margin:12px auto}article{border-top:1px solid #485067;padding:1.25rem 0;overflow-wrap:anywhere}
article p{margin:4px 0}article b{color:#fed486}strong{color:#8edbca;margin-right:1em}nav{display:flex;gap:.45em;flex-wrap:wrap}
nav a{font:14px monospace;background:#252e43;padding:7px 10px;text-decoration:none;border-radius:4px}
"""
NAMES = {
    "hold": "Cámara fija", "left": "Hacia la izquierda", "right": "Hacia la derecha",
    "push": "Acercamiento", "pull": "Alejamiento", "two": "De dos", "wide": "General",
    "close": "Primer plano", "medium": "Medio", "sky": "Cielo", "detail": "Detalle",
    "face_cover": "Posible cara tapada",
    "still": "Imagen casi inmóvil", "uniform": "Luminancia casi uniforme",
}


def _label(value, spanish):
    return escape(str(NAMES.get(str(value), value) if spanish else value))


def _cuts(shot, comparison, result, spanish):
    start = shot["startFrame"]
    if start in comparison["missing"]:
        if start in result.get("localPeaks", []):
            yield "Cambio local de imagen sin confirmar" if spanish else "Unconfirmed local picture change"
        else:
            yield "Corte poco visible" if spanish else "Low-contrast cut"
    for expected, found in comparison["adjacent"]:
        if expected == start:
            yield ("Cambio visual cercano" if spanish else "Nearby picture change") + " · " + str(found)
    for frame in comparison["extra"]:
        if start <= frame < shot["endFrame"]:
            yield ("Cambio visual interno" if spanish else "Picture change within shot") + " · " + str(frame)


def _codes(shot, result, spanish):
    comparison = result[result["selected"]]["comparison"]
    for issue in shot["issues"]:
        label = _label(issue["code"], spanish) + " · " + str(issue["frame"])
        if issue["code"] == "face_cover":
            label += f'–{issue["endFrame"] - 1} · {escape(issue["actor"])} · {issue["peakPercent"]}%'
        yield label
    if shot.get("linked"):
        yield "La cámara continúa desde la frase anterior" if spanish else "Camera continues from the previous line"
    elif comparison:
        yield from _cuts(shot, comparison, result, spanish)
    for event in result["lightReturns"]:
        if shot["startFrame"] <= event["frame"] < shot["endFrame"]:
            yield ("Posible destello" if spanish else "Possible flash") + " · " + str(event["frame"])


def _article(shot, result, es):
    a, b = shot["startFrame"], shot["endFrame"]
    n = shot["shot"]
    marks = [shot[k] for k in ("angle", "move", "motion") if k in shot]
    label = " · ".join(_label(v, es) for v in marks)
    yield f'<article id="s{n}"><h2><strong>{n:02d}</strong>{label} <span> {a}–{b - 1}</span></h2>'
    yield f'<small>{shot["start"]:.3f} – {shot["end"]:.3f} s · {b - a} {"fotogramas" if es else "frames"}</small>'
    if "strip" in shot:
        alt = ("Fotogramas " if es else "Frames ") + ", ".join(map(str, shot["samples"]))
        yield f'<img src="{shot["strip"]}" loading="lazy" alt="{alt}">'
    if "foreground" in shot:
        count = shot["foreground"]["landmarks"]
        ink = "Zonas de ojos y boca medidas en el dibujo" if es else "Eye and mouth regions checked in the drawings"
        yield f'<p><small>{ink} · {count}</small></p>'
    for line in shot["voices"]:
        before = "← " if line["startsEarlier"] else ""
        after = " →" if line["endsLater"] else ""
        text = escape(line.get("words", ""))
        yield f'<p><span>{before}{line["line"]} · {escape(line["who"])}{after}</span> {text}</p>'
    for warning in _codes(shot, result, es):
        yield f"<p><b>{warning}</b></p>"
    yield "</article>"


def save(folder, info, language):
    (folder / "report.json").write_text(json.dumps(info, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
                                        encoding="utf-8")
    es = language == "es"
    shots, media, result = info["shots"], info["media"], info["detection"]
    title = "Revisión de planos" if es else "Shot review"
    mode = ("Cortes de cámara" if es else "Camera cuts") if info["source"] == "camera" else (
        "Cortes estimados" if es else "Estimated cuts")
    width, height = media["size"]
    numbers = " ".join(f'<a href="#s{i}">{i:02d}</a>' for i in range(1, len(shots) + 1))
    body = "\n".join(line for shot in shots for line in _article(shot, result, es))
    page = f"""<!doctype html><html lang="{language}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'unsafe-inline'">
<title>{title}</title><style>{STYLE}</style><header><h1>{title}</h1>
<p>{mode} · {width} × {height} · {media['seconds']:.2f} s · {media['fps']:.2f} fps ·
<a href="report.json">JSON</a></p><nav>{numbers}</nav></header><main>{body}</main></html>"""
    (folder / "index.html").write_text(page, encoding="utf-8")
