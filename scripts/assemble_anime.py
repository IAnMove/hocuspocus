"""Assemble finished direct_anime productions without rendering or re-encoding their frames."""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from fractions import Fraction
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "app")]

from scripts.compose_cels import episode  # noqa: E402
from scripts.direct_anime import captions  # noqa: E402
from services.anime_acting import FPS  # noqa: E402
from services.cel_composition import prepared  # noqa: E402
from services.cel_player import mix_soundtrack, write_player  # noqa: E402


@dataclass
class Clip:
    scene: dict
    root: Path
    lines: list[dict]
    frames: int

    @property
    def movie(self):
        return self.root / "movie.mp4"


def _probe(movie: Path) -> dict:
    if movie.is_symlink() or not movie.is_file():
        raise ValueError(f"Expected {movie}. Render each production with --mp4 first.")
    data = subprocess.check_output([
        "ffprobe", "-v", "error", "-f", "mov", "-protocol_whitelist", "file",
        "-show_streams", "-show_chapters", "-of", "json", str(movie),
    ], timeout=60)
    return json.loads(data)


def _check_video(data, frames, scene, movie):
    videos = [s for s in data["streams"] if s["codec_type"] == "video"]
    if len(videos) != 1 or videos[0]["codec_name"] != "h264":
        raise ValueError(f"Expected one H.264 video stream in {movie}")
    video = videos[0]
    if (video["width"], video["height"]) != (scene["width"], scene["height"]):
        raise ValueError(f"Video size differs from the saved scene in {movie}")
    if (int(video.get("nb_frames", 0)) != frames or Fraction(video["avg_frame_rate"]) != FPS
            or abs(float(video["duration"]) * FPS - frames) > .01 or float(video["start_time"]) != 0):
        raise ValueError(f"Expected {frames} frames at {FPS} fps starting at zero in {movie}")


def _load(project: Path, music_db: float) -> Clip:
    # A packed workshop copy may have the movie alongside its scene, a normal production uses render/.
    root = project if (project / "movie.mp4").is_file() else project / "render"
    scene, folder = episode(root / "clip.maestro-scene.json", None)
    log = json.loads((project / "production.json").read_text(encoding="utf-8-sig"))
    if prepared(scene)["sha256"] != log.get("sha256"):
        raise ValueError(f"Scene and production.json disagree in {project}. Re-export the production.")
    frames = round(scene["duration"] * FPS)
    if scene["fps"] != FPS or abs(scene["duration"] * FPS - frames) > .001:
        raise ValueError(f"Expected an anime scene at {FPS} fps in {project}")
    clip = Clip(scene, folder, log["timeline"], frames)
    _check_video(_probe(clip.movie), frames, scene, clip.movie)
    for track in scene.get("audioTracks", []):
        if track.get("kind") == "music" and music_db:
            track["volume"] = track.get("volume", 1) * 10 ** (music_db / 20)
    return clip


def _title(value: str):
    """FFmetadata treats newlines, backslashes, =, ; and # as syntax."""
    line = " ".join(value.split())
    return re.sub(r"([\\=;#])", r"\\\1", line)


def _timeline(clips: list[Clip], title: str):
    meta = [";FFMETADATA1", f"title={_title(title)}"]
    cues, chapters = [], []
    at = 0
    size = (clips[0].scene["width"], clips[0].scene["height"])
    for clip in clips:
        if (clip.scene["width"], clip.scene["height"]) != size:
            raise ValueError("Use the same width and height in all episodes")
        end = at + clip.frames
        name = clip.scene["name"]
        meta.extend(["[CHAPTER]", f"TIMEBASE=1/{FPS}", f"START={at}", f"END={end}", f"title={_title(name)}"])
        chapters.append({"title": name, "startFrame": at, "frames": clip.frames})
        if not clip.lines:
            raise ValueError(f"No dialogue timeline in {clip.root}")
        last = 0
        for line in clip.lines:
            left, right = line["start"], line["end"]
            if not last <= left < right <= clip.frames / FPS + .00001:
                raise ValueError(f"Check the subtitle timing in {clip.root}")
            cues.append({"start": at / FPS + left, "end": at / FPS + right, "text": " ".join(line["text"].split())})
            last = right
        at = end
    return "\n".join(meta) + "\n", chapters, captions(cues)


def _audio(clip, work, dest):
    """Write exactly 2000 stereo sample frames per cel frame, including silent rehearsals."""
    path = mix_soundtrack(clip.scene, clip.root, work / "part.wav")
    count = clip.frames * 48000 // FPS
    if path:
        with wave.open(str(path), "rb") as wav:
            if wav.getparams()[:3] != (2, 2, 48000):
                raise ValueError(f"Unexpected audio mix for {clip.root}")
            while count > 0 and (chunk := wav.readframes(min(count, 48000))):
                dest.write(chunk)
                count -= len(chunk) // 4
        path.unlink()
    while count > 0:
        n = min(count, 48000)
        dest.write(bytes(4 * n))
        count -= n


def _ffmpeg(work: Path, *args):
    command = ["ffmpeg", "-v", "error", "-nostdin", "-n", *map(str, args)]
    subprocess.run(command, cwd=work, timeout=1800, check=True)


def _join(clips, work, language):
    with (work / "sound.pcm").open("xb") as audio, (work / "list.txt").open("x", encoding="ascii") as videos:
        videos.write("ffconcat version 1.0\n")
        for i, clip in enumerate(clips):
            # Strip AAC priming before concatenation. Only fixed, relative filenames enter ffconcat.
            video = f"clip{i}.mp4"
            _ffmpeg(work, "-f", "mov", "-protocol_whitelist", "file", "-i", clip.movie, "-map", "0:v:0",
                    "-map_chapters", "-1", "-c:v", "copy", "-video_track_timescale", "24000", video)
            videos.write(f"file {video}\nduration {clip.frames / FPS:.9f}\n")
            _audio(clip, work, audio)
    _ffmpeg(work, "-f", "concat", "-safe", "1", "-i", "list.txt", "-f", "s16le", "-ar", "48000", "-ac", "2",
            "-i", "sound.pcm", "-f", "webvtt", "-i", "dialogue.vtt", "-f", "ffmetadata", "-i", "chapters.txt",
            "-map", "0:v:0", "-map", "1:a:0", "-map", "2:s:0", "-map_metadata", "3", "-map_chapters", "3",
            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-c:s", "mov_text", "-disposition:s:0", "0",
            "-metadata:s:s:0", f"language={language}", "-metadata:s:a:0", f"language={language}",
            "-movflags", "+faststart", "movie.mp4")


def _check_release(clips, movie):
    frames = sum(c.frames for c in clips)
    data = _probe(movie)
    _check_video(data, frames, clips[0].scene, movie)
    audio = next(s for s in data["streams"] if s["codec_type"] == "audio")
    if abs(float(audio["duration"]) - frames / FPS) > .002:
        raise ValueError("Unexpected soundtrack duration")
    if len(data["chapters"]) != len(clips) or not any(s["codec_type"] == "subtitle" for s in data["streams"]):
        raise ValueError("Missing chapters or subtitles")


def assemble(projects: list[Path], out: Path, *, title="", language="und", music_db=0., html=False, web=False):
    if not projects or not -36 <= music_db <= 0 or not re.fullmatch("[a-z]{3}", language):
        raise ValueError("Choose projects, a three-letter language tag and a music gain from -36 to 0 dB")
    if out.exists():
        raise FileExistsError(out)
    clips = [_load(p.resolve(), music_db) for p in projects]
    meta, chapters, text = _timeline(clips, title or clips[0].scene["name"])
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        work = Path(tmp)
        (work / "chapters.txt").write_text(meta, encoding="utf-8")
        (work / "dialogue.vtt").write_text(text, encoding="utf-8")
        info = {"fps": FPS, "chapters": chapters, "musicDb": music_db, "language": language}
        (work / "chapters.json").write_text(json.dumps(info, indent=2, ensure_ascii=False), encoding="utf-8")
        _join(clips, work, language)
        _check_release(clips, work / "movie.mp4")
        files = ["movie.mp4", "dialogue.vtt", "chapters.json"]
        if html:
            write_player([(c.scene, c.root) for c in clips], work / "player.html", captions=True)
            files.append("player.html")
        if web:
            # Some WebKit/GStreamer backends reject MP4 timed text. Pair this copy with dialogue.vtt.
            _ffmpeg(work, "-i", "movie.mp4", "-map", "0:v:0", "-map", "0:a:0", "-c", "copy",
                    "-movflags", "+faststart", "web.mp4")
            files.append("web.mp4")
        out.mkdir()
        for name in files:
            (work / name).rename(out / name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("projects", nargs="+", type=Path, help="Production folders from direct_anime.py, in order")
    parser.add_argument("--out", type=Path, required=True, help="New folder for movie.mp4, dialogue.vtt and chapters.json")
    parser.add_argument("--title", default="", help="MP4 title. Defaults to the first scene name")
    parser.add_argument("--language", default="und", help="Three-letter language tag for audio and subtitles, e.g. spa")
    parser.add_argument("--music-db", type=float, default=0., help="Additional music gain from -36 to 0 dB")
    parser.add_argument("--html", action="store_true", help="Also write an offline player with the same mix")
    parser.add_argument("--web", action="store_true", help="Also write web.mp4 for browsers with external WebVTT")
    args = parser.parse_args()
    try:
        assemble(**vars(args))
    except Exception as error:
        parser.exit(1, f"assemble_anime: {getattr(error, 'detail', error)}\n")
    print(args.out.resolve())


if __name__ == "__main__":
    main()
