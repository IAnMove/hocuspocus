"""Editorial briefs can choose from a bounded list of lines and choices."""
from __future__ import annotations

from scripts.anime.transport import LocalAPI


def validate_brief(name, brief, args):
    if brief is None:
        return
    if not args.llm or not args.model or not 1 <= len(brief.strip()) <= 800:
        raise ValueError(f"{name} requires --llm, --model and a short brief (up to 800 characters)")
    LocalAPI(args.llm)  # Reject remote addresses before requesting any media.


def _validate_item(row, fields, allowed, seen):
    if not isinstance(row, dict) or set(row) != {"line", "reason", *fields}:
        raise ValueError("Use only these fields per decision: line, reason, " + ", ".join(fields))
    n, reason = row["line"], row["reason"]
    if type(n) is not int or n not in allowed or n in seen:
        raise ValueError(f"Choose each editable line at most once from {sorted(allowed)}")
    if not isinstance(reason, str) or not 1 <= len(reason.strip()) <= len(reason) <= 120 or not reason.isprintable():
        raise ValueError("Use a short reason on one line")
    return n


def decisions_from(obj, allowed, fields, *, optional=False):
    if not isinstance(obj, dict) or set(obj) != {"decisions"}:
        raise ValueError("Return an object with only a decisions array")
    decisions = obj["decisions"]
    minimum = 0 if optional else 1
    if not isinstance(decisions, list) or not minimum <= len(decisions) <= 5:
        raise ValueError(f"Return just a decisions array with {minimum} to 5 entries")
    seen = set()
    for row in decisions:
        seen.add(_validate_item(row, fields, allowed, seen))
    return decisions
