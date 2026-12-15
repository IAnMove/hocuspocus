"""Review a rendered native edit before proposing a different camera. Reuse its audio exactly."""
from __future__ import annotations

import shutil
from dataclasses import dataclass
from pathlib import Path

from services import anime_board, anime_script, cel_composition

from scripts.anime import score
from scripts.film_review import timeline
from scripts.film_review.probe import local
from scripts.review_video import measure


def _check_options(args):
    if args.recut.resolve() in args.out.resolve().parents:
        raise ValueError("Choose a new --out directory outside the reviewed production")
    edits = (args.check_voices, args.retakes, args.revise, args.note, args.storyboard, args.reveal,
             args.continue_from, args.must_say, args.polish, args.reuse, args.media_dir, args.score)
    if any(edits) or args.art != "none" or args.voices != "none":
        raise ValueError("--recut keeps the script, paintings, voices and mix. Use only direction and output options.")


def _verdict(first, found):
    if not first:
        return "opening"
    if first in found["missing"]:
        return "unconfirmed"
    if any(a == first for a, _ in found["adjacent"]):
        return "near"
    return "exact"


def evidence(info):
    """Only finite labels and frame counts reach the writer, never report or media paths."""
    raw = info["detection"]
    comparison = raw[raw["selected"]]["comparison"]
    for row in info["shots"]:
        a, b = row["startFrame"], row["endFrame"]
        flags = [i["code"] for i in row["issues"] if i["code"] in ("uniform", "still", "face_cover")]
        if any(a <= f < b for f in comparison["extra"]):
            flags.append("extra_change")
        if any(a <= f["frame"] < b for f in raw["lightReturns"]):
            flags.append("flash_candidate")
        previous = row.get("motion")
        entry = "continuous" if row.get("linked") else _verdict(a, comparison)
        yield {"entry": entry, "lengthFrames": b - a, "flags": flags,
               **({"motion": previous} if previous in anime_board.MOTIONS else {})}


@dataclass
class LockedCut:
    spec: dict
    movie: Path
    scene: dict
    production: dict

    def inspect(self, result):
        board = result["director"]
        previous = self.production.get("director", {})
        if self.production.get("timeline") != result["timeline"] or previous.get("revision", board["revision"]) != board["revision"]:
            raise ValueError("The script or performance changed. Rehearse recorded.json as a new production.")
        after = [(s["startFrame"], s["endFrame"]) for s in board["shots"]]
        info = measure(self.movie, self.scene, self.production, check_faces=bool(previous))
        if after != [(s["startFrame"], s["endFrame"]) for s in info["shots"]]:
            raise ValueError("The previous movie does not belong to this cut")
        self._verify_audio(result)
        return info

    def _verify_audio(self, result):
        tracks = self.scene.get("audioTracks", [])
        keep = [t for t in tracks if t.get("id") != "theme"]
        if keep != result["document"].get("audioTracks", []):
            raise ValueError("The previous dialogue soundtrack does not match the new shot list")
        if len(keep) == len(tracks):
            return
        theme = tracks[-1].get("name")
        seed = anime_script.plan(self.spec)["seed"]
        track = score.music_track(result["timeline"], seed, theme, result["document"]["duration"])
        if theme not in score.THEMES or [*keep, track] != tracks or self.scene.get("audioMix") != {"duckDb": 12}:
            raise ValueError("Expected the original score and mix")

    def copy_score(self, result, folder, batches):
        for track in self.scene.get("audioTracks", []):
            if track.get("id") != "theme":
                continue
            # _verify_audio matched the entire track to the compiler's own deterministic name.
            name = track["filename"]
            source = local(self.movie.parent / name)
            if source.stat().st_size > 64 * 1024**2:
                raise ValueError("Expected a local score up to 64 MiB")
            with source.open("rb") as src, (folder / name).open("xb") as dst:
                shutil.copyfileobj(src, dst)
            doc = result["document"]
            doc.setdefault("audioTracks", []).append(track)
            doc["audioMix"] = self.scene["audioMix"]
            result.update(cel_composition.prepared(doc))
            batches.append({"provider": "score", "theme": track["name"], "reused": True})


def load(args, read):
    _check_options(args)
    movie, scene, report = timeline.inputs(args.recut)
    if scene is None or not report:
        raise ValueError("--recut needs a native production folder with production.json and recorded.json")
    spec = anime_script.expand(read(local(args.recut / "recorded.json")))
    anime_script.plan(spec)
    return LockedCut(spec, movie, scene, report)


def compare(before, result, after=None):
    """Keep optical observations separate from what was instructed or corrected in the drawing."""
    shots = result["director"]["shots"]
    who = before["detection"]["selected"]
    old = list(evidence(before))
    new = list(evidence(after)) if after else [None] * len(shots)
    if len(new) != len(old) or len(old) != len(shots):
        raise ValueError("Cannot compare different shot lists")
    return {"detectorBefore": who, "detectorAfter": after["detection"]["selected"] if after else None,
            "revision": result["director"]["revision"], "shots": [
                {"shot": s["shot"], "startFrame": s["startFrame"], "motion": s["motion"], "before": a, "after": b}
                for s, a, b in zip(shots, old, new)]}
