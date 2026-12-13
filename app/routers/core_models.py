"""Model catalog and optional worker downloads for the lightweight studio."""
from fastapi import APIRouter, HTTPException

from services import core_remote_image


def create_core_models_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/v1/models")
    def list_models():
        from services.engine.core_model3d import enabled_models
        model = core_remote_image.catalog_entry()
        result = {
            "runtime": "core", "local_modes": [],
            "families": [{"id": "minimax", "label": "MiniMax", "order": 10}],
            "models": [model],
        }
        if definitions := enabled_models():
            from services.model_downloads import model3d_rows
            result["families"].append({"id": "hunyuan3d", "label": "3D", "order": 350})
            result["models"].extend(model3d_rows(definitions))
            from services.model_licences import annotate_catalog
            annotate_catalog(result)
        return result

    @router.post("/api/v1/models/{model_type}/download")
    def download_model(model_type: str):
        from services.engine.core_model3d import local_engines
        if model_type != "trellis2" or model_type not in local_engines():
            raise HTTPException(409, "No separate weight download for this model in the lightweight studio.")
        from services import model_downloads
        return model_downloads.download_model(model_type)

    @router.get("/api/v1/models/downloads/status")
    def model_downloads_status():
        from services.engine.core_model3d import local_engines
        if "trellis2" not in local_engines():
            return {"downloads": {}}
        from services import model_downloads
        return model_downloads.model_downloads_status()

    @router.get("/api/v1/defaults/{model_type}")
    def get_defaults(model_type: str):
        if str(model_type).startswith("minimax:"):
            return core_remote_image.defaults()
        raise HTTPException(status_code=404, detail=f"Unknown model: {model_type}")

    @router.get("/api/v1/model-options/{model_type}")
    def get_model_options(model_type: str):
        if str(model_type).startswith("minimax:"):
            return core_remote_image.model_options()
        raise HTTPException(status_code=404, detail=f"Unknown model: {model_type}")

    return router
