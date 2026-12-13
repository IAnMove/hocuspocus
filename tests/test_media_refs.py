from pathlib import Path

from services.media_refs import parse_media_ref

EDITOR_ROUTER = Path(__file__).resolve().parents[1] / "app" / "routers" / "video_editor.py"


def test_video_editor_resolver_uses_parse_media_ref():
    source = EDITOR_ROUTER.read_text(encoding="utf-8")
    assert "from services.media_refs import parse_media_ref" in source
    assert "path, workspace = parse_media_ref(source, workspace)" in source



def test_parse_media_ref_strips_workspace_query_from_file_api_url():
    path, workspace = parse_media_ref(
        "/api/v1/file/minimax_h3_713afac9.mp4?workspace=default",
    )
    assert path == "/api/v1/file/minimax_h3_713afac9.mp4"
    assert workspace == "default"


def test_parse_media_ref_strips_workspace_query_from_bare_filename():
    path, workspace = parse_media_ref("minimax_h3_713afac9.mp4?workspace=default")
    assert path == "minimax_h3_713afac9.mp4"
    assert workspace == "default"


def test_parse_media_ref_accepts_absolute_http_file_url():
    path, workspace = parse_media_ref(
        "http://192.168.1.87:42004/api/v1/file/minimax_h3_713afac9.mp4?workspace=default",
    )
    assert path == "/api/v1/file/minimax_h3_713afac9.mp4"
    assert workspace == "default"


def test_parse_media_ref_keeps_explicit_workspace():
    path, workspace = parse_media_ref(
        "/api/v1/file/clip.mp4?workspace=other",
        workspace="films",
    )
    assert path == "/api/v1/file/clip.mp4"
    assert workspace == "films"


def test_parse_media_ref_passthrough_plain_filename():
    path, workspace = parse_media_ref("opening.mp4")
    assert path == "opening.mp4"
    assert workspace is None


def test_canonical_mesh_input_preserves_folders_with_same_named_files(tmp_path, monkeypatch):
    from services.kernel.paths import safe_join
    from services.model3d_input_path import resolve_model3d_input_path

    monkeypatch.chdir(tmp_path)
    root = tmp_path / "outputs" / "studio"
    nested = root / "keepers" / "front view.png"
    nested.parent.mkdir(parents=True)
    (tmp_path / "uploads").mkdir()
    for path in (nested, root / nested.name, tmp_path / "uploads" / nested.name):
        path.touch()

    def resolve(value):
        return resolve_model3d_input_path(value, "studio", safe_join=safe_join,
                                          workspace_dir=lambda name: str(tmp_path / "outputs" / name),
                                          save_path=lambda: str(tmp_path / "outputs"))

    assert resolve("/api/v1/file/keepers%2Ffront%20view.png?workspace=studio") == str(nested)
    assert resolve("/api/v1/file/front%20view.png") == str(root / nested.name)
    assert resolve("/api/v1/uploads/front%20view.png") == str(tmp_path / "uploads" / nested.name)
    assert resolve("/api/v1/file/..%2Ffront%20view.png") is None
    assert resolve("/api/v1/uploads/..%2Ffront%20view.png") is None
