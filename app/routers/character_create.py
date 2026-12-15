"""Create a character, or a real person, in one go (``POST /api/v1/character-kits/create``).

The Character Creator form, the MCP tool ``characters.create`` and the Wizard post the same body:
``{workspace, name, personKind?, style?, lookNotes?, photos?: [URL], voice?: {audio: URL, transcript?, language?},
makeActive?}``. See services/character_create.py. Mounted by ``create_character_kit_library_router``.
"""
from __future__ import annotations

import os
from collections.abc import Callable
from typing import Any

from fastapi import APIRouter, HTTPException

from routers.character_references import _workspace_names
from services.character_create import CharacterCreateError, CreateContext, create_character, update_character


def create_character_create_router(
    *,
    workspace_dir: Callable[[str | None], str],
    list_workspaces: Callable[[], list[dict[str, Any]]],
    uploads_dir: Callable[[], str] = lambda: os.path.join(os.getcwd(), "uploads"),
    transcribe: Callable[[str, str | None], tuple[str, str]] | None = None,
) -> APIRouter:
    router = APIRouter(prefix="/api/v1/character-kits", tags=["Character kits"])

    @router.post("/create")
    def create_character_route(body: dict):
        """Name, photos and voice in one call; a name that already exists returns that character (created: false)."""
        context = CreateContext(workspace_dir=workspace_dir, workspace_names=_workspace_names(list_workspaces),
                                uploads_dir=uploads_dir(), transcribe=transcribe)
        try:
            return create_character(body, context)
        except CharacterCreateError as exc:
            raise HTTPException(status_code=exc.status, detail=str(exc)) from exc

    @router.patch("/library/kits/{kit_id}/profile")
    def update_character_route(kit_id: str, body: dict):
        """Edit the original profile without replacing artwork, rigs or other languages."""
        context = CreateContext(workspace_dir=workspace_dir, workspace_names=_workspace_names(list_workspaces),
                                uploads_dir=uploads_dir(), transcribe=transcribe)
        try:
            return update_character(kit_id, body, context)
        except CharacterCreateError as exc:
            raise HTTPException(status_code=exc.status, detail=str(exc)) from exc

    return router
