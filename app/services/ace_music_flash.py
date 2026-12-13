"""Loopback-only client for the official ACE Music V1 Flash service."""

from __future__ import annotations

from contextlib import contextmanager, suppress
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import re
import secrets
import time
from tempfile import NamedTemporaryFile

MODEL_ID = "ace_music_v1_flash"
SETUP = ("Open ACE Music V1 Flash or run 'acemusic service start' on this machine, "
         "wait for 'acemusic ps' to show ready, then refresh HocusPocus.")
TEXT_LIMIT = 4096
DEFAULTS = {"duration_seconds": 120, "num_inference_steps": 15, "guidance_scale": 1.0, "guidance_phases": 1}


def song_request(params):
    """Studio lyrics are literal. An instrumental, by flag or by tag, has no external lyrics."""
    caption = str(params.get("alt_prompt") or "").strip()
    lyrics = str(params.get("prompt") or "").strip()
    # The flag wins over leftover lyrics, as in compile_backend_request: the Wizard
    # and MCP send music_instrumental with or without a [Instrumental] prompt.
    instrumental = bool(params.get("_music_instrumental")) or lyrics.lower() == "[instrumental]"
    if not caption or not (lyrics or instrumental):
        raise ValueError("ACE Music needs alt_prompt (style) and prompt (lyrics or [Instrumental]).")
    if instrumental:
        lyrics = ""
    elif not re.sub(r"\[[^\]]*\]", "", lyrics).strip():
        raise ValueError("Use sung words for vocals or exactly [Instrumental] for an instrumental.")
    if len(caption) + len(lyrics) > TEXT_LIMIT:
        raise ValueError("ACE Music style and lyrics together must fit 4096 characters.")
    if params.get("audio_prompt_type") or params.get("audio_guide") or params.get("activated_loras"):
        raise ValueError("ACE Music supports text to song only in HocusPocus.")
    duration = float(params.get("duration_seconds", DEFAULTS["duration_seconds"]))
    steps = params.get("num_inference_steps", DEFAULTS["num_inference_steps"])
    if not 1 <= duration <= 600 or type(steps) is not int or not 1 <= steps <= 100:
        raise ValueError("ACE Music requires 1–600 seconds and 1–100 steps.")
    if params.get("guidance_scale", 1) != 1:
        raise ValueError("ACE Music guidance is fixed at 1.")
    seed = int(params.get("seed", -1))
    return {"caption": caption, "lyrics": lyrics, "duration": duration,
            "seed": seed if seed >= 0 else secrets.randbits(31), "steps": steps, "abc": False}


def _port():
    # The official desktop and CLI write the port they actually bound, including
    # when another process has the default port. Never follow a supplied URL.
    home = Path.home() / ".config"
    for root in dict.fromkeys((Path(os.environ.get("XDG_CONFIG_HOME") or home), home)):
        try:
            state = json.loads((root / "acemusic" / "service.json").read_text(encoding="utf-8"))
            port = state["port"]
            if type(port) is int and 0 < port <= 65535:
                return port
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return 23765


@contextmanager
def _response(port, path, body=None, timeout=10):
    connection = HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode()
        connection.request("GET" if data is None else "POST", "/api/" + path, data,
                           {"Content-Type": "application/json"})
        response = connection.getresponse()
        if not 200 <= response.status < 300:
            detail = response.read(512).decode("utf-8", "replace")
            raise RuntimeError(f"ACE Music HTTP {response.status} ({path}) {detail}")
        yield response
    except (OSError, HTTPException) as exc:
        raise RuntimeError(f"ACE Music connection failed. {SETUP}") from exc
    finally:
        connection.close()


def _json(port, path, body=None, timeout=10):
    with _response(port, path, body, timeout) as response:
        try:
            result = json.loads(response.read(2_000_000))
        except ValueError as exc:
            raise RuntimeError(f"Invalid ACE Music reply for {path}") from exc
        if not isinstance(result, dict):
            raise RuntimeError(f"Invalid ACE Music reply for {path}")
        return result


def ready_port():
    port = _port()
    try:
        if (_json(port, "identity", timeout=0.5).get("service") == "acemusic"
                and _json(port, "info", timeout=0.5).get("readiness") == "ready"):
            return port
    except RuntimeError:
        pass
    return None


def _wait(port, path, duration, cancelled, progress):
    deadline = time.monotonic() + 7200
    seq = 0
    while not cancelled():
        if time.monotonic() > deadline:
            raise RuntimeError("ACE Music timed out after two hours.")
        page = _json(port, f"{path}/events?since={seq}")
        for event in page["events"]:
            seq = event["seq"]
            if event["event"] == "error":
                raise RuntimeError(f"ACE Music failed. {event.get('message', '')}")
            if event["event"] == "audio":
                progress(min(99, int(100 * event["end"] / 48000 / duration)))
        status = page["status"]
        if status == "complete":
            return True
        if status not in {"queued", "created", "running", "pausing"}:
            raise RuntimeError(f"ACE Music session ended with status {status}")
        time.sleep(1)
    return False


def _save_wav(port, path, output, cancelled):
    import soundfile as sf

    target = NamedTemporaryFile(dir=output.parent, suffix=".wav.part", delete=False)
    temporary = Path(target.name)
    try:
        with target, _response(port, path + "/wav", timeout=120) as audio:
            while chunk := audio.read(256 * 1024):
                if cancelled():
                    return False
                target.write(chunk)
                if target.tell() > 250_000_000:
                    raise RuntimeError("ACE Music exceeded the maximum WAV size.")
        info = sf.info(temporary)
        if info.samplerate != 48000 or info.channels != 2 or not info.frames or info.format != "WAV":
            raise RuntimeError("ACE Music did not return 48 kHz stereo WAV audio.")
        if cancelled():
            return False
        temporary.replace(output)
        return True
    finally:
        temporary.unlink(missing_ok=True)


def generate(payload, output, cancelled, progress):
    port = ready_port()
    if port is None:
        raise RuntimeError(SETUP)
    if cancelled():
        return None
    session = _json(port, "sessions", payload)
    token = session.get("id")
    if not isinstance(token, str) or not re.fullmatch(r"[a-zA-Z0-9_-]+", token):
        raise RuntimeError("ACE Music returned an invalid session ID.")
    path = f"sessions/{token}"
    complete = False
    try:
        complete = _wait(port, path, payload["duration"], cancelled, progress)
        if complete and _save_wav(port, path, Path(output), cancelled):
            return token
    finally:
        if not complete:
            with suppress(RuntimeError):
                _json(port, path + "/stop", {}, timeout=5)
    return None
