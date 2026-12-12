"""
In-memory search index for the media gallery.

Indexes prompts, lyrics, style descriptions, model, mode and filename from .meta.json
sidecars. Built on the first search and refreshed when the gallery scan changes.

The index is a simple inverted token → set-of-filenames map. Searches split the
query into tokens and intersect their result sets (AND logic). This gives instant
results for multi-word queries across thousands of files.
"""

import os
import json
import threading
from typing import Optional


class SearchIndex:
    def __init__(self):
        self._index: dict[str, set[str]] = {}
        self._documents: dict[str, set[str]] = {}
        self._stamps: dict[str, tuple[int, ...]] = {}
        self._workspace = ""
        self._lock = threading.Lock()
        self._snapshot: float | None = None

    def search(self, query: str, workspace_dir: str, *, snapshot: float | None = None) -> set[str]:
        """Search for files matching ALL tokens in the query.

        Returns sidecar stems. Reuse an unchanged gallery scan while typing.
        """
        tokens = self._tokenize(query)
        if not tokens:
            return set()

        with self._lock:
            if workspace_dir != self._workspace:
                self._reset()
                self._workspace = workspace_dir
            if snapshot is None or snapshot != self._snapshot:
                self._refresh(workspace_dir)
                self._snapshot = snapshot

            # Keep lookup under the same lock as the workspace switch.
            result: Optional[set[str]] = None
            for token in tokens:
                matches = self._prefix_matches(token)
                if result is None:
                    result = set(matches)
                else:
                    result &= matches
                if not result:
                    return set()
            return result or set()

    def _prefix_matches(self, token: str) -> set[str]:
        """Files with an indexed word starting with ``token``, so results
        appear while a word is still being typed ("drag" finds "dragon").
        Caller holds the lock."""
        matches = set(self._index.get(token, ()))
        for word, names in self._index.items():
            if word.startswith(token):
                matches |= names
        return matches

    def _reset(self) -> None:
        self._snapshot = None
        self._documents.clear()
        self._stamps.clear()
        self._index.clear()

    def invalidate(self) -> None:
        with self._lock:
            self._reset()

    def _forget(self, stem: str) -> None:
        for token in self._documents.pop(stem, ()):
            names = self._index[token]
            names.discard(stem)
            if not names:
                del self._index[token]
        self._stamps.pop(stem, None)

    def remove_file(self, filename: str, workspace_dir: str | None = None) -> None:
        with self._lock:
            if workspace_dir is None or workspace_dir == self._workspace:
                self._forget(os.path.splitext(filename)[0])
                self._snapshot = None

    def _refresh(self, workspace_dir: str) -> None:
        """Drop obsolete words on edit, rename or removal. Parse only changed sidecars."""
        remaining = set(self._documents)
        try:
            with os.scandir(workspace_dir) as entries:
                for entry in entries:
                    if not entry.name.endswith(".meta.json"):
                        continue
                    stem = entry.name.removesuffix(".meta.json")
                    remaining.discard(stem)
                    self._refresh_file(entry, stem)
        except OSError:
            self._reset()
            return
        for stem in remaining:
            self._forget(stem)

    def _refresh_file(self, entry: os.DirEntry, stem: str) -> None:
        try:
            info = entry.stat()
            stamp = (info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)
            if self._stamps.get(stem) == stamp:
                return
            self._forget(stem)
            with open(entry.path, encoding="utf-8") as handle:
                meta = json.load(handle)
        except (OSError, ValueError, RecursionError):
            self._forget(stem)
            return
        if not isinstance(meta, dict):
            return
        tokens = self._searchable_tokens(stem, meta)
        self._documents[stem] = tokens
        self._stamps[stem] = stamp
        for token in tokens:
            self._index.setdefault(token, set()).add(stem)

    def _searchable_tokens(self, stem: str, meta: dict) -> set[str]:
        params = meta.get("params")
        parts = [stem, meta.get("generation_mode")]
        if isinstance(params, dict):
            parts.extend(params.get(key) for key in (
                "prompt", "negative_prompt", "model_type", "lyrics", "caption",
                "_music_description", "_tts_original_prompt",
            ))
            for key in ("window_prompts", "h3_window_prompts"):
                windows = params.get(key)
                if isinstance(windows, list):
                    for window in windows:
                        if isinstance(window, dict):
                            parts.extend((window.get("title"), window.get("prompt")))
                        else:
                            parts.append(window)
        return set(self._tokenize(" ".join(part for part in parts if isinstance(part, str))))

    @staticmethod
    def _tokenize(text: str) -> list[str]:
        """Split text into lowercase tokens for indexing/querying.

        Keeps tokens >= 2 chars. Splits on whitespace and common punctuation.
        """
        import re
        import unicodedata
        # Accents are dropped so "dragón" and "dragon" find each other.
        folded = ''.join(ch for ch in unicodedata.normalize('NFKD', text.lower()) if not unicodedata.combining(ch))
        tokens = re.split(r'[\s,._\-/\\()\[\]{}:;!?"+]+', folded)
        return [t for t in tokens if len(t) >= 2]


# Singleton instance
_search_index = SearchIndex()


def get_search_index() -> SearchIndex:
    return _search_index
