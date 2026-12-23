"""Every request door that names a media file: what it takes and what it refuses."""
from __future__ import annotations

import os
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.testclient import TestClient

from routers import blend, director
from routers.llm import create_llm_prompt_router
from services import core_workspace, llm_service
from services.model3d_input_path import resolve_model3d_input_path
from services.request_references import clean_pipeline_start, clean_visual_references, picture_list

REFUSED = ("outside", "link", "dots")


@pytest.fixture
def box(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    """An upload, a workspace picture and three ways out of both roots."""
    root = tmp_path / "app"
    uploads, outputs = root / "uploads", root / "outputs"
    for folder in (uploads, outputs / "work"):
        folder.mkdir(parents=True)
    monkeypatch.chdir(root)
    secret = tmp_path / "secret.png"
    secret.write_bytes(b"x")
    (uploads / "up.png").write_bytes(b"x")
    (uploads / "voice.wav").write_bytes(b"x")
    (outputs / "work" / "shot.png").write_bytes(b"x")
    (uploads / "link.png").symlink_to(secret)

    def workspace_dir(name=None):
        return str(outputs if name in (None, "default") else outputs / name)

    return SimpleNamespace(
        workspace_dir=workspace_dir, root=root, uploads=uploads, outputs=outputs,
        upload=str(uploads / "up.png"), voice=str(uploads / "voice.wav"),
        shot=str(outputs / "work" / "shot.png"),
        outside=str(secret), link=str(uploads / "link.png"), dots="../../secret.png",
    )


def test_a_list_keeps_uploads_and_workspace_files_only(box) -> None:
    body = {"image_paths": [box.upload, "shot.png", box.outside, box.link, box.dots, "gone.png", 7]}
    assert picture_list(body, "image_path", "work", workspace_dir=box.workspace_dir) == [box.upload, box.shot]
    single = {"image_path": "/api/v1/uploads/up.png"}
    assert picture_list(single, "image_path", None, workspace_dir=box.workspace_dir) == [box.upload]


def test_labels_leave_with_their_reference(box) -> None:
    body = {
        "reference_image_path": box.outside,
        "character_ref_paths": [box.outside, box.upload, box.link, "shot.png"],
        "character_ref_labels": ["a", "b", "c", "d"],
        "location_ref_paths": [box.dots],
        "location_ref_labels": ["e"],
    }
    clean_visual_references(body, "work", workspace_dir=box.workspace_dir)
    assert body["reference_image_path"] is None
    assert body["character_ref_paths"] == [box.upload, box.shot]
    assert body["character_ref_labels"] == ["b", "d"]
    assert body["location_ref_paths"] == [] and body["location_ref_labels"] == []


@pytest.mark.parametrize("bad", REFUSED)
def test_pipeline_start_refuses_essential_files_and_drops_the_rest(box, bad: str) -> None:
    value = getattr(box, bad)
    for essential in ({"audio_path": value}, {"provided_clip_image_paths": [box.upload, value]}):
        with pytest.raises(HTTPException) as refused:
            clean_pipeline_start(essential, "work", workspace_dir=box.workspace_dir)
        assert refused.value.status_code == 400
    body = {
        "audio_path": box.voice,
        "voice_reference": value,
        "video_params": {
            "h3_ref_videos": [value], "h3_ref_audios": [box.voice, value], "image_start": [value, box.upload],
            "image_refs": [value, "shot.png"], "resolution": "x",
            "minimax_h3_references": [{"type": "image", "path": value}, {"type": "image", "path": box.upload}],
        },
        "image_params": {"image_refs": [value]},
        "comic_shots": [{"image_path": box.upload, "prepared_keyframe_path": value,
                         "metadata": {"provided_image_path": value}}],
        "planned_clips": [{"prepared_keyframe_path": value}],
    }
    clean_pipeline_start(body, "work", workspace_dir=box.workspace_dir)
    video = body["video_params"]
    assert body["audio_path"] == box.voice and body["voice_reference"] is None
    assert video["h3_ref_videos"] == [] and video["h3_ref_audios"] == [box.voice]
    assert video["image_start"] == ["", box.upload] and video["image_refs"] == [box.shot]
    assert video["resolution"] == "x"
    assert video["minimax_h3_references"] == [{"type": "image", "path": box.upload}]
    assert body["image_params"]["image_refs"] == []
    shot = body["comic_shots"][0]
    assert shot["image_path"] == box.upload and shot["prepared_keyframe_path"] is None
    assert shot["metadata"]["provided_image_path"] is None
    assert body["planned_clips"][0]["prepared_keyframe_path"] is None


def _blend(box, monkeypatch, clip_a: str, clip_b: str):
    monkeypatch.setattr(blend, "_workspace_dir", box.workspace_dir)
    app = FastAPI()
    router = APIRouter()
    router.add_api_route("/api/v1/blend", blend.blend_endpoint, methods=["POST"])
    app.include_router(router)
    return TestClient(app).post("/api/v1/blend",
                                json={"clip_a_path": clip_a, "clip_b_path": clip_b, "workspace": "work"})


def test_blend_takes_uploads_and_workspace_files(box, monkeypatch) -> None:
    for first, second in ((box.upload, "shot.png"), ("uploads/up.png", "/api/v1/file/shot.png?workspace=work")):
        # The next check is the model, so both clips were accepted.
        assert _blend(box, monkeypatch, first, second).json()["detail"] == "model_type is required"


@pytest.mark.parametrize("bad", REFUSED)
def test_blend_refuses_a_clip_outside(box, monkeypatch, bad: str) -> None:
    for clips in ((getattr(box, bad), box.upload), (box.upload, getattr(box, bad))):
        answer = _blend(box, monkeypatch, *clips)
        assert answer.status_code == 400 and answer.json()["detail"] == "Media path is not allowed"


def _prompt_app(box, **overrides) -> TestClient:
    kwargs = dict(
        get_services_config=lambda: {}, effective_llm_routing=lambda _s: ("local", "m", ""),
        public_llm_providers=frozenset(), ensure_llm_loaded=lambda: None, get_model_def=lambda _m: None,
        get_lora_dir=lambda _m: "", get_cached_hardware=lambda: {}, get_enhancer_enabled=lambda: 0,
        enhance_with_wangp=lambda *_a, **_k: None, workspace_dir=box.workspace_dir,
    )
    kwargs.update(overrides)
    app = FastAPI()
    app.include_router(create_llm_prompt_router(**kwargs))
    return TestClient(app)


def test_describe_image_needs_a_picture_it_may_read(box, monkeypatch) -> None:
    seen: list[str] = []
    monkeypatch.setattr(llm_service, "describe_image", lambda image_path, **_k: seen.append(image_path) or "ok")
    client = _prompt_app(box)
    for value in (box.upload, "shot.png"):
        assert client.post("/api/v1/llm/describe-image", json={"image_path": value, "workspace": "work"}).status_code == 200
    assert seen == [box.upload, box.shot]
    for value in (box.outside, box.link, box.dots):
        assert client.post("/api/v1/llm/describe-image", json={"image_path": value}).status_code == 400
    assert len(seen) == 2


@pytest.mark.parametrize("route,function", [
    ("plan-prompts-and-images", "plan_clip_prompts_and_images"),
    ("plan-short-film-prompts", "plan_short_film_prompts"),
    ("plan-short-film-script", "plan_short_film_from_story"),
])
def test_director_plan_routes_send_the_model_permitted_references(box, monkeypatch, route, function) -> None:
    seen: dict = {}
    monkeypatch.setattr(llm_service, function, lambda **kwargs: seen.update(kwargs) or {})
    monkeypatch.setattr(director, "_workspace_dir", box.workspace_dir)
    monkeypatch.setattr(director, "_ensure_llm_loaded", lambda: None)
    monkeypatch.setattr(director, "_is_minimax_h3_model", lambda _m: False)
    monkeypatch.setattr(director, "wgp", SimpleNamespace(server_config={}), raising=False)
    handler = {
        "plan-prompts-and-images": director.director_plan_prompts_and_images,
        "plan-short-film-prompts": director.director_plan_short_film_prompts,
        "plan-short-film-script": director.director_plan_short_film_script,
    }[route]
    app = FastAPI()
    app.add_api_route("/plan", handler, methods=["POST"])
    body = {
        "clips": [{}], "scene_description": "s", "story_description": "s", "workspace": "work",
        "reference_image_path": box.link, "character_ref_paths": [box.outside, "shot.png"],
        "location_ref_paths": [box.dots, box.upload],
    }
    assert TestClient(app).post("/plan", json=body).status_code == 200
    assert seen["reference_image_path"] is None
    if route != "plan-prompts-and-images":
        assert seen["character_ref_paths"] == [box.shot] and seen["location_ref_paths"] == [box.upload]


def test_pipeline_start_route_checks_the_body_before_starting(box, monkeypatch) -> None:
    from services import director_pipeline

    started: list[dict] = []
    monkeypatch.setattr(director_pipeline, "start_pipeline", lambda body: started.append(body) or "p1")
    monkeypatch.setattr(director_pipeline, "get_pipeline", lambda _pid: {})
    monkeypatch.setattr(director, "_init_pipeline", lambda: None)
    monkeypatch.setattr(director, "_workspace_dir", box.workspace_dir)
    monkeypatch.setattr(director, "_get_active_workspace", lambda: "work")
    monkeypatch.setattr(director, "execution_mode", SimpleNamespace(
        validate_generation=lambda _w: None, ExecutionModeError=RuntimeError))
    app = FastAPI()
    app.add_api_route("/start", director.director_pipeline_start, methods=["POST"])
    client = TestClient(app)
    assert client.post("/start", json={"audio_path": box.outside}).status_code == 400
    assert not started
    answer = client.post("/start", json={"audio_path": box.voice, "reference_image_path": "shot.png",
                                         "character_ref_paths": [box.outside]})
    assert answer.status_code == 200
    assert started[0]["reference_image_path"] == box.shot and started[0]["character_ref_paths"] == []


# -- doors that were already confined --------------------------------------------------------------------------------

@pytest.mark.parametrize("bad", REFUSED)
def test_model3d_resolvers_do_not_leave_the_media_folders(box, monkeypatch, bad: str) -> None:
    value = getattr(box, bad)

    def model3d(item):
        return resolve_model3d_input_path(item, "work", safe_join=core_workspace.safe_join,
                                          workspace_dir=box.workspace_dir, save_path=lambda: str(box.outputs))

    assert model3d(box.upload) == os.path.realpath(box.upload)
    assert os.path.realpath(model3d("shot.png")) == os.path.realpath(box.shot)
    found = model3d(value)
    assert not found or not os.path.isfile(found) or os.path.realpath(found).startswith(str(box.root.resolve()))
    monkeypatch.setattr(core_workspace, "uploads_dir", lambda: str(box.uploads))
    monkeypatch.setattr(core_workspace, "workspace_dir", box.workspace_dir)
    try:
        found = core_workspace.resolve_media(value, "work")
    except ValueError:
        return
    assert os.path.realpath(found).startswith(str(box.root.resolve()))
