"""Characters as references, for every picker and agent.

* ``GET  /api/v1/character-kits/references`` lists the Character Kits of one workspace (``workspace=<name>``) or of all of
  them (``workspace=*``, the default), each with its pictures as canonical URLs, its voices, its usage and ``traits`` (mouth
  drawings, blink, 3D model). ``q`` filters by
  name or look notes; ``sort`` is created | used | uses | name and ``order`` desc | asc. The "From character" dialog, the
  ``characters.find`` MCP tool and the Wizard read this one route.
* ``POST /api/v1/character-kits/references/used`` counts one use of a kit (``{workspace, kitId}``). It writes a sidecar
  file, never the kit, so an open editor keeps its library revision.
* ``POST /api/v1/character-kits/references/stage`` gives a character picture (``{url}``) the shape of a file from «From my
  computer»: a picture of another workspace is copied once to the uploads folder under a name taken from its content, and
  a source photo already there is returned where it is.

Mounted by ``create_character_kit_library_router`` (both the full launch and the core runtime).
"""
from __future__ import annotations

import json
import os
import re
from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, HTTPException

from services.character_references import list_character_references, record_character_use, stage_character_picture

_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")


def _workspace_names(list_workspaces: Callable[[], list[dict[str, Any]]]) -> list[str]:
    names = [str(row.get("name") or "") for row in list_workspaces() if isinstance(row, dict)]
    return [name for name in names if name == "default" or _NAME.fullmatch(name)]


def create_character_references_router(
    *,
    workspace_dir: Callable[[str | None], str],
    list_workspaces: Callable[[], list[dict[str, Any]]],
    uploads_dir: Callable[[], str] = lambda: os.path.join(os.getcwd(), "uploads"),
) -> APIRouter:
    router = APIRouter(prefix="/api/v1/character-kits/references", tags=["Character kits"])

    @router.get("")
    def get_character_references(workspace: str = "*", q: str = "", sort: str = "created", order: str = "desc", limit: int = 200,
                                 offset: int = 0, pictures_only: bool = False):
        """Characters to pick a reference picture (or voice) from, newest first by default."""
        names = _workspace_names(list_workspaces)
        if workspace != "*" and workspace not in names:
            raise HTTPException(status_code=404, detail="Unknown workspace")
        try:
            return list_character_references(
                [(name, workspace_dir(name)) for name in names],
                query=q[:200], sort=sort, order=order, limit=limit, offset=offset, pictures_only=pictures_only,
                only="" if workspace == "*" else workspace,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.post("/used")
    def mark_character_used(body: dict):
        """Count one use of a kit, for the "most used" and "last used" orders."""
        workspace = str(body.get("workspace") or "")
        kit_id = str(body.get("kitId") or "")
        if workspace not in _workspace_names(list_workspaces) or not kit_id:
            raise HTTPException(status_code=404, detail="Unknown character")
        try:
            return {"workspace": workspace, "kitId": kit_id, **record_character_use(workspace_dir(workspace), kit_id)}
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Unknown character") from exc
        except (OSError, ValueError, json.JSONDecodeError) as exc:
            raise HTTPException(status_code=500, detail=f"Could not record the use: {exc}") from exc

    @router.post("/stage")
    def stage_character_reference(body: dict):
        """A character picture as an upload every reference field can read (copied once if it is in another workspace)."""
        try:
            return stage_character_picture(str(body.get("url") or ""), workspace_dir, _workspace_names(list_workspaces), uploads_dir())
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail="The picture is no longer there") from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return router
