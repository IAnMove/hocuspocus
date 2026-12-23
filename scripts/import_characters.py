#!/usr/bin/env python3
"""Add the people of a folder to HocusPocus characters: photos, voices, 3D models and notes, from files named after them.

    python scripts/import_characters.py ~/Pictures/family --workspace family            # shows the plan, changes nothing
    python scripts/import_characters.py ~/Pictures/family --workspace family --apply    # uploads and saves

A subfolder is one person. A loose file is named after its person: Rosa.jpg, "Rosa 2.jpg", Rosa_voz.mp3, "Rosa busto.glb",
"Rosa cuerpo.glb", "Rosa notas.txt". --people takes a JSON list with what else is known about each one:
[{"name": "Rosa", "personality": "...", "lookNotes": "...", "personKind": "real", "fileNames": ["IMG_1234.jpg"]}].
Running it again only adds what is new. It needs nothing but Python and a running HocusPocus, and it only sends files to that server.
"""
from __future__ import annotations

import argparse
import hashlib
import http.client
import json
import os
import sys
import unicodedata
import uuid
from pathlib import Path
from urllib.parse import urlsplit

KINDS = {"photos": "photos", "voice": "voice", "bust": "3D bust", "body": "3D body", "notes": "notes", "personality": "personality", "files": "other files"}
SKIPPED_FOLDERS = {"__MACOSX", "node_modules"}


class ServerError(RuntimeError):
    pass


class Server:
    def __init__(self, url: str, token: str = ""):
        parts = urlsplit(url if "//" in url else f"http://{url}")
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise SystemExit(f"Not a server address: {url}")
        self.parts, self.token = parts, token

    def _send(self, path: str, body, headers: dict[str, str]) -> dict:
        kind = http.client.HTTPSConnection if self.parts.scheme == "https" else http.client.HTTPConnection
        link = kind(self.parts.hostname, self.parts.port)
        try:
            link.request("POST", path, body=body, headers={**headers, **({"Authorization": f"Bearer {self.token}"} if self.token else {})})
            answer = link.getresponse()
            raw = answer.read()
        except OSError as error:
            raise ServerError(f"HocusPocus does not answer at {self.parts.geturl()}: {error}") from error
        finally:
            link.close()
        try:
            data = json.loads(raw)
        except ValueError:
            data = {}
        if answer.status != 200:
            raise ServerError(f"{path}: {data.get('detail') or answer.reason} ({answer.status})")
        return data

    def post(self, path: str, body: dict) -> dict:
        return self._send(path, json.dumps(body).encode(), {"Content-Type": "application/json"})

    def upload(self, file: Path) -> str:
        """Multipart by hand and streamed, so a large model never sits in memory."""
        mark = uuid.uuid4().hex
        head = (f"--{mark}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"upload{file.suffix.lower()}\"\r\n"
                "Content-Type: application/octet-stream\r\n\r\n").encode()
        tail = f"\r\n--{mark}--\r\n".encode()

        def chunks():
            yield head
            with file.open("rb") as handle:
                while block := handle.read(1 << 20):
                    yield block
            yield tail
        size = len(head) + file.stat().st_size + len(tail)
        return self._send("/api/v1/upload", chunks(), {"Content-Type": f"multipart/form-data; boundary={mark}", "Content-Length": str(size)})["url"]


def folder_files(folder: Path) -> dict[str, Path]:
    """Every file by its path in the folder. A link that leaves the folder is not followed."""
    root, found = folder.resolve(), {}
    for base, folders, names in os.walk(root):
        folders[:] = sorted(name for name in folders if not name.startswith(".") and name not in SKIPPED_FOLDERS)
        for name in sorted(names):
            path = Path(base) / name
            if not name.startswith(".") and path.is_file() and path.resolve().is_relative_to(root):
                found[path.relative_to(root).as_posix()] = path
    return found


def described(name: str, path: Path) -> dict:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while block := handle.read(1 << 20):
            digest.update(block)
    return {"name": name, "size": path.stat().st_size, "sha256": digest.hexdigest()}


def show(plan: dict) -> None:
    for person in plan["people"]:
        print(f"\n{person['name']}" + (f"  (already there, {len(person['have'])} files known)" if person["exists"] else "  (new)"))
        for key, label in KINDS.items():
            if person.get(key):
                print(f"  {label}: {', '.join(person[key])}")
    if plan["unassigned"]:
        print("\nLeft out (rename them, or name them under fileNames in --people):")
        for item in plan["unassigned"]:
            print(f"  {item['name']}: {'its name is not a person' if item['reason'] == 'no_person_name' else 'file type not supported'}")


def names_of(person: dict) -> list[str]:
    return [name for key in KINDS for name in person.get(key, [])]


def person_key(name: str) -> str:
    """The server's rule (services/character_grouping.py): spaces, case and accents aside, the tilde of ñ kept."""
    parts = unicodedata.normalize("NFKD", " ".join(name.replace("_", " ").split()))
    return "".join(char for char in parts if char == "\u0303" or not unicodedata.combining(char)).casefold()


def apply(server: Server, options: dict, plan: dict, files: dict[str, Path], people: list[dict]) -> int:
    """One person per call: progress is visible, and a failure or a stop keeps everyone saved before it."""
    failed = 0
    details = {person_key(person["name"]): person for person in people}
    for index, person in enumerate(plan["people"], 1):
        print(f"[{index}/{len(plan['people'])}] {person['name']} ... ", end="", flush=True)
        try:
            own = {**details.get(person_key(person["name"]), {}), "name": person["name"]}
            favorite = own.get("favoritePicture")
            # What the character has needs no upload, except the picture named as favorite: the server needs its URL.
            known = {name for name in person.get("have", []) if favorite not in (name, name.rsplit("/", 1)[-1])}
            sent = [{"name": name, "url": server.upload(files[name])} for name in names_of(person) if name not in known]
            own["fileNames"] = [item["name"] for item in sent]   # already decided by the plan
            row = server.post("/api/v1/character-kits/import", {**options, "files": sent, "people": [own]})["people"][0]
        except ServerError as error:
            row = {"status": "failed", "error": str(error)}
        failed += row["status"] == "failed"
        print(row["status"] + (f": {row['error']}" if row["status"] == "failed" else ""))
        for warning in row.get("warnings", []):
            print(f"    note: {warning['message']}")
        heard = row.get("voiceReport") or {}
        if heard.get("transcribed"):
            print(f"    voice heard as: {heard['transcript']}")
    return failed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--workspace", required=True)
    parser.add_argument("--url", default=os.environ.get("HOCUSPOCUS_URL", "http://127.0.0.1:42003"), help="address of HocusPocus (or HOCUSPOCUS_URL)")
    parser.add_argument("--people", type=Path, help="JSON list with more about each person")
    parser.add_argument("--kind", choices=("real", "inspired", "fictional"), default="real", help="what the people who have no kind yet are (default: real)")
    parser.add_argument("--language", help="language of the recordings (spanish, english...); detected when left out")
    parser.add_argument("--replace", action="store_true", help="new voices, models and texts take the place of the saved ones")
    parser.add_argument("--apply", action="store_true", help="upload and save; without it only the plan is shown")
    parser.add_argument("--json", action="store_true", help="print the plan as JSON and stop")
    options = parser.parse_args(argv)
    if not options.folder.is_dir():
        parser.error(f"not a folder: {options.folder}")
    people = json.loads(options.people.read_text(encoding="utf-8")) if options.people else []
    server = Server(options.url, os.environ.get("HOCUSPOCUS_TOKEN", ""))
    files = folder_files(options.folder)
    shared = {"workspace": options.workspace, "personKind": options.kind, "replace": options.replace,
              **({"language": options.language} if options.language else {})}
    try:
        plan = server.post("/api/v1/character-kits/import",
                           {**shared, "dryRun": True, "files": [described(name, path) for name, path in files.items()], "people": people})
    except ServerError as error:
        print(error, file=sys.stderr)
        return 1
    if options.json:
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return 0
    show(plan)
    if not options.apply:
        print("\nNothing was changed. Add --apply to save these people.")
        return 0
    print()
    return 1 if apply(server, shared, plan, files, people) else 0


if __name__ == "__main__":
    sys.exit(main())
