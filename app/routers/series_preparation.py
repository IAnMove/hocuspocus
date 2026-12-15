"""Inspect a stored episode and apply an explicit selection of its proposed scenes in one revision."""
from __future__ import annotations

from collections.abc import Callable
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from services.series_episode_preparation import prepare_episode
from services.series_episode_staging import selection
from services.series_library import update_series_episode


class StageSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    workspace: str = Field(min_length=1, max_length=200)
    baseRevision: int = Field(ge=1, strict=True)
    mixed: bool = Field(default=False, strict=True)
    locale: Literal["es", "en"] = "en"
    choices: dict[str, Annotated[str, Field(min_length=1, max_length=250)]] = Field(min_length=1, max_length=500)
    stored: bool = False


def _conflict() -> HTTPException:
    return HTTPException(409, detail={"code": "preparation_changed", "message": "The series changed. Prepare it again."})


def _apply(series: dict, episode_id: str, revision: int, patches: list[dict]) -> None:
    if series["revision"] != revision or episode_id not in series.get("episodesById", {}):
        raise _conflict()
    methods = series.setdefault("allowedProductionMethods", [])
    for patch in patches:
        if patch["productionMethod"] not in methods:
            methods.append(patch["productionMethod"])
    updated = update_series_episode(series, episode_id, {"shots": patches}, base_series_revision=revision)
    # change_series owns the enclosing revision. Only replace this episode, never the rest of the library.
    series["episodesById"][episode_id] = updated["episodesById"][episode_id]


def create_preparation_router(change_series: Callable, read_library: Callable, read_kits: Callable,
                              workspace_dir: Callable) -> APIRouter:
    router = APIRouter()

    def snapshot(workspace: str, series_id: str, episode_id: str) -> tuple[dict, dict]:
        series = (read_library(workspace).get("seriesById") or {}).get(series_id)
        episode = ((series or {}).get("episodesById") or {}).get(episode_id)
        if not episode:
            raise HTTPException(404, detail={"code": "not_found", "message": "Series episode not found"})
        return series, episode

    @router.get("/api/v1/series/{series_id}/episodes/{episode_id}/preparation")
    def inspect_series_episode(series_id: str, episode_id: str, workspace: str = Query(min_length=1, max_length=200),
                               mixed: bool = False, locale: Literal["es", "en"] = "en",
                               language: str | None = Query(default=None, min_length=2, max_length=40)):
        """Coverage and choices only. No library writes, generation, queued jobs or rendering."""
        series, episode = snapshot(workspace, series_id, episode_id)
        try:
            return prepare_episode(series, episode, read_kits(workspace), workspace_dir(workspace),
                                   mixed=mixed, language=language, locale=locale)
        except ValueError as exc:
            raise HTTPException(422, detail={"code": "invalid_preparation", "message": str(exc)}) from exc

    @router.post("/api/v1/series/{series_id}/episodes/{episode_id}/preparation")
    def stage_series_episode(series_id: str, episode_id: str, body: StageSelection):
        """Recompute the choices outside the library lock and check the revision again inside it."""
        series, episode = snapshot(body.workspace, series_id, episode_id)
        if series["revision"] != body.baseRevision:
            raise _conflict()
        try:
            patches = selection(series, episode, body.choices, body.mixed, body.locale)
            saved = change_series(body.workspace, series_id,
                                  lambda current: _apply(current, episode_id, body.baseRevision, patches))
        except KeyError as exc:
            raise _conflict() from exc
        except ValueError as exc:
            raise HTTPException(422, detail={"code": "invalid_selection", "message": str(exc)}) from exc
        return {"revision": saved["revision"], "shotIds": [patch["id"] for patch in patches],
                **({"series": saved} if body.stored else {})}

    return router
