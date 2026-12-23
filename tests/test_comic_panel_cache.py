"""The comic panel cache is pruned, carefully."""
from __future__ import annotations

import json
import os
import time

from services import comic_panel_cache as cache

OLD = time.time() - cache.MAX_AGE_SECONDS - 3600


def _file(path, age=OLD):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"x")
    os.utime(path, (age, age))
    return path


def test_only_old_unreferenced_cache_files_are_removed(tmp_path):
    folder = tmp_path / ".comic-panels"
    stale = _file(folder / ("a" * 32 + ".png"))
    choice = _file(folder / ("b" * 32 + ".txt"))
    recent = _file(folder / ("c" * 32 + ".png"), time.time())
    named = _file(folder / ("d" * 32 + ".png"))
    foreign = _file(folder / "notes.png")
    outside = _file(tmp_path / ("e" * 32 + ".png"))
    linked = folder / ("f" * 32 + ".png")
    linked.symlink_to(outside)
    (tmp_path / "song.montage.json").write_text(json.dumps(
        {"clips": [{"source": f"/api/v1/file/.comic-panels/{named.name}?workspace=one"}]}))
    cache._last.clear()
    assert cache.prune_panel_cache(tmp_path, ".comic-panels") == 2
    assert not stale.exists() and not choice.exists()
    assert recent.exists() and named.exists() and foreign.exists() and outside.exists() and linked.is_symlink()


def test_it_runs_once_a_day_and_a_used_file_is_young_again(tmp_path):
    folder = tmp_path / ".comic-panels"
    cache._last.clear()
    assert cache.prune_panel_cache(tmp_path, ".comic-panels") == 0
    used = _file(folder / ("a" * 32 + ".png"))
    assert cache.prune_panel_cache(tmp_path, ".comic-panels") == 0 and used.exists()
    cache.mark_used(used)
    cache._last.clear()
    assert cache.prune_panel_cache(tmp_path, ".comic-panels") == 0 and used.exists()


def test_a_linked_cache_folder_is_left_alone(tmp_path):
    elsewhere = tmp_path / "elsewhere"
    old = _file(elsewhere / ("a" * 32 + ".png"))
    (tmp_path / "work").mkdir()
    (tmp_path / "work" / ".comic-panels").symlink_to(elsewhere)
    cache._last.clear()
    assert cache.prune_panel_cache(tmp_path / "work", ".comic-panels") == 0 and old.exists()
