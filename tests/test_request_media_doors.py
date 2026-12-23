"""Every request door that names a media file: what it takes and what it refuses."""
from __future__ import annotations

import os
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.testclient import TestClient

from routers import blend, director, director_v2, llm, llm_director
from routers.llm import create_llm_prompt_router
from services import core_workspace, director_v2_plan, llm_service
from services.kernel import paths as kernel_paths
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


def _start(box, body: dict) -> dict:
    clean_pipeline_start(body, "work", workspace_dir=box.workspace_dir)
    return body


@pytest.mark.parametrize("bad", REFUSED + ("gone",))
@pytest.mark.parametrize("field,make", [
    ("audio_path", lambda v: {"audio_path": v}),
    ("provided_clip_image_paths", lambda v: {"provided_clip_image_paths": [v]}),
    ("reference_image_path", lambda v: {"reference_image_path": v}),
    ("character_ref_paths", lambda v: {"character_ref_paths": [v]}),
    ("location_ref_paths", lambda v: {"location_ref_paths": [v]}),
    ("voice_reference", lambda v: {"voice_reference": v}),
    ("image_start", lambda v: {"image_start": v}),
    ("image_end", lambda v: {"image_end": [v]}),
    ("video_guide", lambda v: {"video_guide": v}),
    ("minimax_h3_references.path", lambda v: {"minimax_h3_references": [{"type": "image", "path": v}]}),
    ("video_params.h3_ref_videos", lambda v: {"video_model": "minimax_h3_ref2va", "video_params": {"h3_ref_videos": [v]}}),
    ("video_params.h3_ref_audios",
     lambda v: {"video_params": {"h3_reference_mode": "references", "h3_ref_audios": [v]}}),
])
def test_pipeline_start_refuses_what_the_caller_chose(box, bad: str, field: str, make) -> None:
    value = "folder/gone.png" if bad == "gone" else getattr(box, bad)
    with pytest.raises(HTTPException) as refused:
        _start(box, make(value))
    name = "gone.png" if bad == "gone" else os.path.basename(value)
    assert refused.value.status_code == 400
    assert refused.value.detail == f"{field}: '{name}' was not found or may not be used"


@pytest.mark.parametrize("bad", REFUSED)
def test_pipeline_start_leaves_out_inherited_and_shot_files(box, capsys, bad: str) -> None:
    value = getattr(box, bad)
    body = _start(box, {
        "audio_path": box.voice,
        "video_params": {
            "h3_ref_videos": [value], "image_start": [value, box.upload], "image_refs": [value, "shot.png"],
            "resolution": "x",
            "minimax_h3_references": [{"type": "image", "path": value}, {"type": "image", "path": box.upload}],
        },
        "image_params": {"image_refs": [value]},
        "comic_shots": [{"image_path": box.upload, "prepared_keyframe_path": value,
                         "metadata": {"provided_image_path": value}}],
        "planned_clips": [{"prepared_keyframe_path": value}, {"prepared_keyframe_path": "keyframe_001.png"}],
    })
    video = body["video_params"]
    assert body["audio_path"] == box.voice
    assert video["h3_ref_videos"] == [] and video["image_start"] == ["", box.upload]
    assert video["image_refs"] == [box.shot] and video["resolution"] == "x"
    assert video["minimax_h3_references"] == [{"type": "image", "path": box.upload}]
    assert body["image_params"]["image_refs"] == []
    shot = body["comic_shots"][0]
    assert shot["image_path"] == box.upload and shot["prepared_keyframe_path"] is None
    assert shot["metadata"]["provided_image_path"] is None
    assert body["planned_clips"][0]["prepared_keyframe_path"] is None
    assert body["planned_clips"][1]["prepared_keyframe_path"] == "keyframe_001.png"
    log = capsys.readouterr().out
    assert "video_params.image_refs: " in log and str(box.root) not in log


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
    assert client.post("/start", json={"character_ref_paths": [box.outside]}).status_code == 400
    assert not started
    answer = client.post("/start", json={"audio_path": box.voice, "reference_image_path": "shot.png"})
    assert answer.status_code == 200
    assert started[0]["reference_image_path"] == box.shot


def _stored(box) -> dict:
    return {"workspace": "work", "status": "paused", "clip_plans": [
        {"video_prompt": "a", "prepared_keyframe_path": "keyframe_001.png",
         "metadata": {"provided_image_path": "/made/by/the/server/panel.png"}}]}


def _edit_app(box, monkeypatch, path: str, handler, seen: list):
    from services import director_pipeline

    monkeypatch.setattr(director_pipeline, "get_pipeline", lambda _pid: _stored(box))
    monkeypatch.setattr(director_pipeline, "continue_pipeline", lambda _pid, body: seen.append(body) or True)
    monkeypatch.setattr(director_pipeline, "update_comic_preview",
                        lambda _pid, clips, *_a, **_k: seen.append(clips) or (True, "ok"))
    monkeypatch.setattr(director, "_init_pipeline", lambda: None)
    monkeypatch.setattr(director, "_workspace_dir", box.workspace_dir)
    monkeypatch.setattr(director, "_get_active_workspace", lambda: "work")
    monkeypatch.setattr(director, "wgp", SimpleNamespace(server_config={}), raising=False)
    app = FastAPI()
    app.add_api_route(path, handler, methods=["POST"])
    return TestClient(app)


@pytest.mark.parametrize("path,key,handler", [
    ("/p/{pid}/continue", "clip_plans", director.director_pipeline_continue),
    ("/p/{pid}/preview", "clips", director.director_pipeline_update_preview),
])
def test_edited_plans_keep_stored_files_and_check_new_ones(box, monkeypatch, path, key, handler) -> None:
    seen: list = []
    client = _edit_app(box, monkeypatch, path, handler, seen)
    url = path.replace("{pid}", "p1")
    unchanged = _stored(box)["clip_plans"]
    assert client.post(url, json={key: unchanged}).status_code == 200
    changed = [{"prepared_keyframe_path": box.upload, "image_refs": ["shot.png"]}]
    assert client.post(url, json={key: changed}).status_code == 200
    for value in (box.outside, box.link, box.dots, "other/panel.png"):
        for plan in ({"prepared_keyframe_path": value}, {"metadata": {"provided_image_path": value}},
                     {"image_refs": [value]}):
            answer = client.post(url, json={key: [plan]})
            assert answer.status_code == 400, answer.text
            assert str(box.root.parent) not in answer.json()["detail"]
    assert len(seen) == 2
    sent = seen[0][key] if key == "clip_plans" else seen[0]
    assert sent == unchanged


CASES = (("upload", "upload"), ("shot", "shot"), ("outside", None), ("link", None), ("dots", None))


def _sent(box, case: str):
    return "shot.png" if case == "shot" else getattr(box, case)


def _wanted(box, expected) -> list[str]:
    return [getattr(box, expected)] if expected else []


@pytest.mark.parametrize("case,expected", CASES)
@pytest.mark.parametrize("enhancer", [0, 1])
def test_enhance_prompt_sends_only_permitted_pictures(box, monkeypatch, case, expected, enhancer) -> None:
    seen: list = []

    async def wangp(*_args, image_paths, **_kwargs):
        seen.append(image_paths)
        return {"enhanced": "y"}

    monkeypatch.setattr(llm, "_run_llm_enhance", lambda *args: seen.append(args[6]) or {"enhanced": "y"})
    monkeypatch.setattr(llm, "_resolve_enhance_llm", lambda *_a: (None, None, False))
    client = _prompt_app(box, get_enhancer_enabled=lambda: enhancer, enhance_with_wangp=wangp,
                         get_model_def=lambda _m: {})
    body = {"prompt": "p", "workspace": "work", "image_path": _sent(box, case)}
    assert client.post("/api/v1/llm/enhance-prompt", json=body).status_code == 200
    assert seen == [_wanted(box, expected)]


@pytest.mark.parametrize("case,expected", CASES)
def test_write_song_sends_only_permitted_pictures(box, monkeypatch, case, expected) -> None:
    seen: list = []
    monkeypatch.setattr(llm, "_song_writer_prompts", lambda *_a: ("s", "u", False))
    monkeypatch.setattr(llm, "_generate_song_writer_text", lambda *args: seen.append(args[-1]) or "raw")
    monkeypatch.setattr(llm, "_song_writer_payload", lambda *_a: {})
    app = FastAPI()
    app.include_router(llm.create_llm_router(
        get_services_config=lambda: {}, effective_llm_routing=lambda _s: ("local", "m", ""),
        llm_provider_credentials=lambda *_a, **_k: ("", ""), llm_default_device=lambda: "cpu",
        default_llm_repo="r", ensure_llm_loaded=lambda: None, comic_writing_llm=lambda _b: None,
        workspace_dir=box.workspace_dir,
    ))
    body = {"description": "d", "workspace": "work", "reference_image_path": _sent(box, case)}
    answer = TestClient(app).post("/api/v1/llm/write-song", json=body)
    assert answer.status_code == 200
    assert seen == [_wanted(box, expected)]
    assert bool(answer.json().get("warnings")) is (expected is None)


@pytest.mark.parametrize("case,expected", CASES)
def test_h3_window_planner_sends_only_permitted_pictures(box, monkeypatch, case, expected) -> None:
    from models.minimax_h3 import minimax_h3_handler
    from services import h3_window_planner

    seen: list = []
    monkeypatch.setattr(minimax_h3_handler, "apply_h3_window_memory_policy", lambda *_a: None)
    monkeypatch.setattr(h3_window_planner, "plan_h3_sliding_windows",
                        lambda *_a, image_paths, **_k: seen.append(image_paths) or {})
    client = _prompt_app(box, get_model_def=lambda _m: {"architecture": "minimax_h3", "fps": 24})
    body = {"prompt": "p", "model_type": "minimax_h3", "workspace": "work", "image_paths": [_sent(box, case)],
            "total_frames": 241, "window_frames": 121, "video_length": 241, "sliding_window_size": 121}
    answer = client.post("/api/v1/llm/plan-h3-windows", json=body)
    assert answer.status_code == 200, answer.text
    assert seen == [_wanted(box, expected) or None]


@pytest.mark.parametrize("case,expected", CASES)
def test_director_music_sends_only_permitted_pictures(box, monkeypatch, case, expected) -> None:
    from services import llm_service as service

    seen: list = []

    def generate(*_args, **kwargs):
        seen.append(kwargs.get("image_paths"))
        raise RuntimeError("stop here")

    monkeypatch.setattr(service, "generate", generate)
    for name, value in {
        "wgp": SimpleNamespace(get_model_def=lambda _m: {"architecture": "ace_step"}, server_config={}),
        "_get_active_workspace": lambda: "work", "_workspace_dir": box.workspace_dir,
        "_ensure_llm_loaded": lambda: None, "_init_pipeline": lambda: None,
    }.items():
        monkeypatch.setattr(llm_director, name, value, raising=False)
    monkeypatch.setattr(llm_director.execution_mode, "validate_generation", lambda _w: None)
    app = FastAPI()
    app.add_api_route("/music", llm_director.director_generate_music, methods=["POST"])
    body = {"description": "d", "model_type": "ace", "reference_image_path": _sent(box, case)}
    TestClient(app, raise_server_exceptions=False).post("/music", json=body)
    assert seen == [_wanted(box, expected) or None]


@pytest.mark.parametrize("case,expected", CASES)
def test_director_v2_checks_new_requests_and_leaves_resumed_jobs(box, monkeypatch, case, expected) -> None:
    seen: list[dict] = []

    async def plan(body):
        seen.append(body)
        return {}

    monkeypatch.setattr(director_v2, "_director_v2_plan_body", plan)
    monkeypatch.setattr(director_v2_plan, "_get_active_workspace", lambda: "work")
    monkeypatch.setattr(director_v2_plan, "_workspace_dir", box.workspace_dir)
    stored = {"reference_image_path": "gone.png"}
    job = {"status": "failed", "request": stored}
    monkeypatch.setattr(director_v2, "_director_plan_job_store", lambda _w: SimpleNamespace(load=lambda _j: job))
    app = FastAPI()
    app.include_router(director_v2.create_director_v2_router())
    client = TestClient(app)
    client.post("/api/v1/director/v2/plan", json={"character_ref_paths": [_sent(box, case)]})
    assert seen[0]["character_ref_paths"] == _wanted(box, expected)
    client.post("/api/v1/director/v2/plan/jobs/j1/resume", json={})
    assert seen[1]["reference_image_path"] == "gone.png"


# -- doors that were already confined --------------------------------------------------------------------------------

@pytest.mark.parametrize("bad", REFUSED)
@pytest.mark.parametrize("join", [core_workspace.safe_join, kernel_paths.safe_join])
def test_model3d_resolvers_do_not_leave_the_media_folders(box, monkeypatch, bad: str, join) -> None:
    value = getattr(box, bad)

    def model3d(item):
        return resolve_model3d_input_path(item, "work", safe_join=join,
                                          workspace_dir=box.workspace_dir, save_path=lambda: str(box.outputs))

    assert model3d(box.upload) == os.path.realpath(box.upload)
    assert os.path.realpath(model3d("shot.png")) == os.path.realpath(box.shot)
    for sent in (value, "link.png", "/api/v1/uploads/link.png"):
        found = model3d(sent)
        assert not found or not os.path.isfile(found) or os.path.realpath(found).startswith(str(box.root.resolve()))
    monkeypatch.setattr(core_workspace, "uploads_dir", lambda: str(box.uploads))
    monkeypatch.setattr(core_workspace, "workspace_dir", box.workspace_dir)
    try:
        found = core_workspace.resolve_media(value, "work")
    except ValueError:
        return
    assert os.path.realpath(found).startswith(str(box.root.resolve()))
