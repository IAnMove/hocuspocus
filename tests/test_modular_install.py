"""Fresh machines, upgrades, isolated workers and credential-free install state."""
from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from services import install_selection as selection
from services import llm_routing, runtime_profiles
from services.engine import core_model3d


def inventory(gpu="nvidia", platform="linux", arch="x64", vram=24564, driver="580.82.09"):
    with patch.object(runtime_profiles, "_cuda_probe", return_value=(gpu, driver, "8.9", "0", None)), \
         patch.object(runtime_profiles, "_nvidia_query", return_value=[str(vram)]), \
         patch.object(runtime_profiles, "installation_current", return_value=False):
        result = runtime_profiles.detect_profiles(platform=platform, arch=arch, include_core=True)
    result["diskFreeGiB"] = 100
    return result


def keys(result, app):
    return {f["key"] for f in selection.options(result, selection.current(app), app)}


def test_default_is_light_even_when_cuda_works(tmp_path):
    result = inventory()
    assert result["engines"]["wangp"]["supported"] and result["engines"]["core"]["supported"]
    assert selection.plan(result, set(), tmp_path) == {"version": 1, "main": "core", "modes": []}
    assert {"image", "video", "audio", "hunyuan3d", "trellis2", "speech"} <= keys(result, tmp_path)
    for extra in ("speech", "hunyuan3d", "trellis2"):
        assert selection.plan(result, {extra}, tmp_path)["main"] == "core"


@pytest.mark.parametrize("mode", ["video", "image", "audio"])
def test_wangp_is_shared_and_choices_survive_update(tmp_path, mode):
    result = inventory()
    result["diskFreeGiB"] = 12
    first = selection.plan(result, {mode}, tmp_path)
    assert first["main"] == "wangp" and first["modes"] == [mode]
    selection.save(first, tmp_path)
    assert selection.plan(result, set(), tmp_path) == first
    assert mode not in keys(result, tmp_path)
    assert selection.plan(result, set(selection.MODES), tmp_path)["modes"] == list(selection.MODES)
    assert selection.enabled_modes(tmp_path) == {mode}
    assert set(json.loads((tmp_path / ".runtime/selection.json").read_text())) == {"version", "main", "modes"}


def test_upgrade_preserves_existing_legacy_and_core(tmp_path):
    result = inventory()
    (tmp_path / "env").mkdir()
    assert selection.plan(result, set(), tmp_path)["modes"] == list(selection.MODES)
    (tmp_path / ".runtime").mkdir()
    (tmp_path / ".runtime/core.managed").touch()
    assert selection.plan(result, set(), tmp_path)["main"] == "core"
    (tmp_path / ".runtime/wangp.managed").touch()
    assert selection.plan(result, set(), tmp_path)["main"] == "wangp"
    with pytest.raises(ValueError, match="NVIDIA"):
        selection.plan(inventory("cpu"), set(), tmp_path)
    (tmp_path / ".runtime/selection.json").write_text("{}")
    with pytest.raises(ValueError, match="Invalid installation"):
        selection.plan(result, set(), tmp_path)


def test_hardware_rechecked_and_unknown_input_rejected(tmp_path):
    for result in (inventory("amd"), inventory("cpu"), inventory(vram=4096), inventory(driver="470.1")):
        assert keys(result, tmp_path) == {"speech"}
        assert selection.plan(result, set(), tmp_path)["main"] == "core"
        for option in ("image", "hunyuan3d", "trellis2", "template_semantic", "bogus"):
            with pytest.raises(ValueError):
                selection.plan(result, {option}, tmp_path)
    assert not keys(inventory("apple", "darwin", "arm64"), tmp_path)
    assert "trellis2" not in keys(inventory(vram=8192), tmp_path)
    assert "see_through" not in keys(inventory(vram=6144), tmp_path)


def test_required_dependencies_are_counted_once_and_space_is_checked(tmp_path):
    result = inventory()
    result["diskFreeGiB"] = 17
    with pytest.raises(ValueError, match="Free space"):
        selection.plan(result, {"sam"}, tmp_path)
    result["diskFreeGiB"] = 18
    assert selection.plan(result, {"sam", "video"}, tmp_path)["modes"] == ["image", "video"]
    assert selection.plan(result, {"creation_models"}, tmp_path)["modes"] == ["image", "audio"]
    result = selection.apply_to_studio(result, selection.current(tmp_path))
    assert not result["engines"]["sam"]["supported"]
    assert result["engines"]["hunyuan3d"]["supported"]


def test_catalog_and_download_guard_use_the_output_modality(monkeypatch):
    assert selection.modality({"returns_audio": True}) == "video"
    assert selection.modality({"audio_only": True}) == "audio"
    assert selection.modality({"image_outputs": True}) == "image"
    monkeypatch.setattr(selection, "enabled_modes", lambda: {"image"})
    selection.require_mode("image")
    with pytest.raises(HTTPException) as exc:
        selection.require_mode("video")
    assert exc.value.status_code == 409
    from services import model_downloads
    monkeypatch.setattr(model_downloads, "wgp", SimpleNamespace(get_model_def=lambda _: {"returns_audio": True}))
    with pytest.raises(HTTPException, match="Local video"):
        model_downloads.download_model("example")


def test_local_3d_only_dispatches_to_the_selected_worker(monkeypatch):
    from services import model3d_service
    monkeypatch.setattr(core_model3d, "local_engines", lambda: {"trellis2"})
    assert [m["id"] for m in core_model3d.enabled_models()] == ["trellis2"]
    with patch.object(core_model3d.remote, "start_job") as remote, \
         patch.object(model3d_service, "start_job", return_value={"job_id": "test"}) as local:
        args = dict(output_dir="dest", image_paths={"front": "image.png"})
        with pytest.raises(ValueError):
            core_model3d.start_job(body={"provider": "local", "model_id": "disabled"}, **args)
        assert core_model3d.start_job(body={"provider": "local", "model_id": "trellis2"}, **args)["job_id"] == "test"
        assert local.call_count == 1
        remote.assert_not_called()
        core_model3d.start_job(body={"provider": "meshy"}, **args)
        remote.assert_called_once()


def test_compatible_credentials_never_follow_an_unrelated_endpoint():
    services = {"compatible_base_url": "https://example.test/llm/v1/", "compatible_api_key": "test-key"}
    provider, model, url = llm_routing._effective_llm_routing(
        services, text_profile={"provider": "openai-compatible", "model": "q"})
    assert (provider, model, url) == ("remote", "q", "https://example.test/llm")
    for alias in ("remote", "openai-compatible"):
        assert llm_routing._llm_provider_credentials(alias, services, url) == ("test-key", url)
        for other in ("https://example.test", "https://example.test.other/llm", "http://example.test/llm"):
            assert llm_routing._llm_provider_credentials(alias, services, other) == ("", other)
        assert llm_routing._llm_provider_credentials(alias, {"compatible_api_key": "test-key"}, url) == ("", url)
