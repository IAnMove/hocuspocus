"""Operator-supplied words that a local dialogue writer must preserve."""
from __future__ import annotations

import re
import unicodedata


def requested(options, *, storyboard, revise):
    marks = {}
    for number, phrase in options or ():
        if not re.fullmatch(r"[1-9]|1[0-9]|20", number):
            raise ValueError("--must-say needs a line number from 1 to 20")
        line = int(number)
        if not storyboard and revise != f"voice-{line:02}":
            raise ValueError("Use --must-say with --storyboard or a matching --revise voice-NN")
        if line in marks:
            raise ValueError(f"Only one --must-say phrase per line ({line})")
        if (not 1 <= len(phrase) <= 56 or phrase.strip() != phrase
                or not phrase.isprintable() or not re.search(r"\w", phrase)):
            raise ValueError("--must-say expects 1 to 56 characters of spoken text")
        marks[line] = phrase
    return marks


def _words(text):
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def contains(text, phrase):
    """Match whole words, ignoring case and whitespace but keeping the accents."""
    return re.search(r"(?<!\w)" + re.escape(_words(phrase)) + r"(?!\w)", _words(text)) is not None
