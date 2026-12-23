"""Which person each file of a folder belongs to, from its name alone.

The rules a person already follows when they name family photos, so an agent can say «add everyone in this folder»:

* A subfolder is one person: ``Maria/cumple.jpg`` and ``Maria/voz.mp3`` are Maria's.
* A loose file is named after its person: ``Maria.jpg``. A counter or a word that says what the file is may follow:
  ``Maria 2.jpg``, ``Maria_voz.mp3``, ``Maria-cuerpo.glb``, ``Maria notas.txt``.
* Upper case and accents do not make another person (``maria.mp3`` joins ``María.jpg``), but ñ does.
* A camera's own name (``IMG_1234.jpg``) says nothing. It is left out with a reason, never turned into a person.
"""
from __future__ import annotations

import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any, Iterable

from services.character_files import file_kind

_IGNORED = {"thumbs.db", "desktop.ini"}
_CAMERA = re.compile(r"(?:img|dsc|dscn|dscf|pxl|mvimg|photo|foto|image|imagen|picture|captura|screenshot|video|vid|audio|ptt|aud|"
                     r"grabacion|recording|scan|gopr|whatsapp (?:image|video|audio|ptt))(?:[\W_\d]|at|de|pantalla)*(?:wa\d+)?", re.I)
_COUNTER = re.compile(r"(?:[\s\-]+\d{1,3}|\s*\(\d{1,3}\))$")
_GLUED = re.compile(r"(?<=[^\W\d])\d{1,3}$")
_SMALL = {"de", "del", "la", "las", "los", "el", "y", "e", "da", "do", "dos", "van", "von", "of", "and"}
# The words that say what a file is. Each counts only for its own kind of file: «Juan Cabeza.jpg» keeps his surname.
_WORDS: dict[str, dict[str, str]] = {
    "image": {"favorita": "favorite", "favorite": "favorite", "favourite": "favorite", "principal": "favorite", "main": "favorite",
              "foto": "", "photo": "", "retrato": "", "portrait": "", "perfil": "", "profile": ""},
    "audio": {"voz": "voice", "voice": "voice", "audio": "", "grabacion": ""},
    "model3d": {"busto": "bust", "bust": "bust", "cabeza": "bust", "head": "bust", "cuerpo": "body", "body": "body",
                "modelo": "", "model": "", "3d": ""},
    "document": {"notas": "notes", "nota": "notes", "notes": "notes", "info": "notes", "ficha": "notes", "descripcion": "notes",
                 "description": "notes", "personalidad": "personality", "personality": "personality"},
    "video": {"video": ""},
}


def person_key(name: str) -> str:
    """One key per person: spaces, case and accents aside. The tilde of ñ stays, because it changes the name."""
    parts = unicodedata.normalize("NFKD", " ".join(name.replace("_", " ").split()))
    return "".join(char for char in parts if char == "\u0303" or not unicodedata.combining(char)).casefold()


@dataclass
class NamedFile:
    path: str
    kind: str
    role: str = ""
    entry: dict[str, Any] = field(default_factory=dict)


@dataclass
class Group:
    name: str
    files: list[NamedFile] = field(default_factory=list)


def _strip_words(text: str, kind: str) -> tuple[str, str]:
    """(the name left, the role) after the counters and the words at the end. A file that is only such a word has no name."""
    role = ""
    while True:
        shorter = _COUNTER.sub("", text).strip(" -")
        head, _space, last = re.sub(r"\s*-\s*(?=\S+$)", " ", shorter).rpartition(" ")
        meaning = _WORDS.get(kind, {}).get(person_key(last))
        if meaning is None:
            return shorter, role
        role = role or meaning
        if not head:
            return "", role
        text = head.strip(" -")


def _display(name: str) -> str:
    if name != name.lower():
        return name
    return " ".join(word if index and word in _SMALL else word[:1].upper() + word[1:] for index, word in enumerate(name.split()))


def _better(current: str, other: str) -> str:
    """The spelling with accents and capitals of two that name the same person."""
    def rank(name: str) -> tuple[int, int]:
        return sum(1 for char in name if ord(char) > 127), sum(1 for char in name if char.isupper())
    return other if rank(other) > rank(current) else current


def _split(path: str) -> tuple[str, str]:
    """(person folder or "", file stem with underscores as spaces)."""
    parts = [part for part in path.replace("\\", "/").split("/") if part not in ("", ".")]
    stem = parts[-1].rsplit(".", 1)[0]
    return (parts[0] if len(parts) > 1 else ""), " ".join(stem.replace("_", " ").split())


def _base(path: str) -> str:
    return path.replace("\\", "/").rsplit("/", 1)[-1]


_BELONGINGS = frozenset({"document", "model3d", "video"})


def _names_nobody(person: str) -> bool:
    """A camera's name (IMG_1234) or a number says nothing of who is in the picture."""
    return bool(_CAMERA.fullmatch(person_key(person))) or not re.search(r"[^\W\d]", person)


def _given(path: str, folder: str, assigned: dict[str, str], times: Counter[str]) -> str:
    """The person said by the user or by the folder. A bare file name points at one file only: «IMG_1.jpg» of two
    folders says nothing of whose it is."""
    base = _base(path)
    return assigned.get(path) or (assigned.get(base) if times[base] == 1 else None) or " ".join(folder.replace("_", " ").split())


def group_files(files: list[dict[str, Any]], assigned: dict[str, str] | None = None,
                saved: Iterable[str] = ()) -> tuple[list[Group], list[dict[str, str]]]:
    """(one group per person, the files left out with the reason). Each file is ``{name: path in the folder, ...}``;
    ``assigned`` maps a file name to the person the user said it is, over any rule. ``saved`` are
    the names of the characters that already exist."""
    assigned = assigned or {}
    read: list[tuple[str, NamedFile]] = []
    left_out: list[dict[str, str]] = []
    times = Counter(_base(entry["name"]) for entry in files)
    whole = {person_key(name) for name in (*assigned.values(), *saved)}   # names taken as they are, with their numbers
    for entry in files:
        path = entry["name"]
        folder, stem = _split(path)
        base = _base(path)
        if base.startswith(".") or base.casefold() in _IGNORED:
            continue
        kind = file_kind(base)
        if kind is None:
            left_out.append({"name": path, "reason": "unsupported_type"})
            continue
        name, role = _strip_words(stem, kind)
        given = _given(path, folder, assigned, times)
        person = given or name
        named = NamedFile(path, kind, role, entry)
        if not person_key(person) or (not given and _names_nobody(person)):
            left_out.append({"name": path, "reason": "no_person_name"})
            continue
        if given:
            whole.add(person_key(given))
        read.append((person, named))
    return _merge(read, set(assigned.values()), whole, {person_key(name): name for name in saved}), left_out


def _only_belongings(group: Group) -> bool:
    return all(item.kind in _BELONGINGS and not item.role and not _split(item.path)[0] for item in group.files)


def _with_owner(groups: dict[str, Group], fixed: set[str], saved: dict[str, str]) -> dict[str, Group]:
    """«Rosa historia.pdf» and «Rosa sentada.glb» are Rosa's when there is a Rosa, here or among the ``saved`` people:
    nobody else has a document or a model and no face. A photo or a voice keeps its own name, because «Rosa María.jpg»
    may well be another person."""
    owned = {person_key(name) for name in fixed} | set(saved)
    for key in sorted(groups, key=len, reverse=True):
        words = key.split(" ")
        starts = (" ".join(words[:count]) for count in range(len(words) - 1, 0, -1))
        owner = next((start for start in starts if start in groups or start in saved), None)
        if owner and key not in owned and _only_belongings(groups[key]):
            files = groups.pop(key).files
            groups.setdefault(owner, Group(saved.get(owner, ""))).files += files
    return groups


def _merge(read: list[tuple[str, NamedFile]], fixed: set[str], whole: set[str], saved: dict[str, str]) -> list[Group]:
    # «Juan1, Juan2» are one person, but a lone «Eva3» keeps its number: it may be part of the name.
    bases = Counter(person_key(_GLUED.sub("", person)) for person in {person_key(person) for person, _file in read})
    groups: dict[str, Group] = {}
    order: defaultdict[str, list[NamedFile]] = defaultdict(list)
    for person, named in read:
        shorter = _GLUED.sub("", person)
        name = person if person_key(person) in whole or shorter == person or bases[person_key(shorter)] < 2 else shorter
        key, shown = person_key(name), name if name in fixed else _display(name)
        if key not in groups:
            groups[key] = Group(shown)
        elif groups[key].name not in fixed:
            groups[key].name = shown if shown in fixed else _better(groups[key].name, shown)
        order[key].append(named)
    for key, group in groups.items():
        group.files = order[key]
    for group in _with_owner(groups, fixed, saved).values():
        group.files.sort(key=lambda item: _natural(item.path))
    return sorted(groups.values(), key=lambda group: person_key(group.name))


def _natural(path: str) -> list[tuple[int, int, str]]:
    """«Maria 2» before «Maria 10», and «Maria» before both."""
    stem = person_key(path.rsplit(".", 1)[0])
    return [(1, int(part), "") if part.isdigit() else (0, 0, part) for part in re.split(r"(\d+)", stem) if part]
