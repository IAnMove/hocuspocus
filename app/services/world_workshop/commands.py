"""The Studio, Wizard, terminal and MCP all execute the same workshop requests."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from services.world3d_scenes import World3DSceneError
from services.world_workshop import catalog, recipes

CATALOG = "world3d.workshop.catalog"
MAKE = "world3d.workshop.make"
COMPOSE = "world3d.workshop.compose"
MUTATIONS = {MAKE, COMPOSE}
SETTINGS = ("meadow", "alpine", "orchard", "studio", "cafe", "observatory", "city")
LIGHTS = ("day", "golden", "twilight")
FRAMINGS = ("wide", "cast", "push", "follow", "portrait")
KEY = Annotated[str, Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,63}$")]
POINT = Annotated[list[Annotated[float, Field(ge=-100, le=100)]], Field(min_length=3, max_length=3)]
Source = Literal["lowpoly64", "skell"]


class Query(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    workspace: str


class Search(Query):
    source: Source | None = None
    guide: Literal[catalog.GUIDES] | None = Field(
        default=None, description="Return only the instructions for drawing this subject from scratch with LowPoly64, or for the card of a new foam puppet")
    finish: Literal[catalog.FINISHES] | None = Field(default=None, description="Finish the guide writes for")
    technique: Literal[catalog.TECHNIQUES] | None = Field(default=None, description="Another way to explain the strokes")


class ModelSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    source: Source
    preset: KEY | None = None
    action: Literal[catalog.ACTIONS] | None = None
    mood: Literal[catalog.MOODS] | None = None
    design: dict | None = Field(default=None, description="LowPoly64 object design: name and draw (strokes, see catalog guide), or name and parts or program, or only puppet (a card, see guide puppet)")
    finish: Literal[catalog.FINISHES] | None = Field(default=None, description="LowPoly64 surface. A drawing uses ps2plus by default")
    subject: Literal[catalog.SUBJECTS] | None = Field(default=None, description="What a drawing shows. Default object")
    recipe: dict | None = Field(default=None, description="Skell appearance, e.g. pintor, semilla, piezas and colores")
    height: float | None = Field(default=None, ge=.02, le=40, description="Height in metres")


class Make(Query, ModelSpec):
    pass


class Item(ModelSpec):
    id: KEY
    position: POINT | None = Field(default=None, description="Start [x,y,z] in metres, +Y up, +Z front")
    to: POINT | None = Field(default=None, description="End of a linear path over the whole scene")
    yaw: float = Field(default=0, ge=-360, le=360, description="Degrees around the up axis")


class Composition(Query):
    items: list[Item] = Field(min_length=1, max_length=16)
    setting: Literal[SETTINGS] = "meadow"
    light: Literal[LIGHTS] = "day"
    seed: int = Field(default=7, ge=0, le=999999)
    duration: float = Field(default=5, ge=.5, le=120)
    width: int = Field(default=1280, ge=128, le=4096, multiple_of=2)
    height: int = Field(default=720, ge=128, le=4096, multiple_of=2)
    framing: Literal[FRAMINGS] = "wide"
    focus: KEY | None = Field(default=None, description="Target item id for follow or portrait. Defaults to the first actor.")


_MODELS = {CATALOG: Search, MAKE: Make, COMPOSE: Composition}
_HELP = {
    CATALOG: "List enabled local 3D tools, preset ids, actions, moods, styles, shapes and scene settings. No model is made. "
             "With guide it returns only the instructions to draw a new object, actor in a pose, diorama or talking foam puppet.",
    MAKE: "Create a reusable workspace GLB on CPU. Use an installed LowPoly64 prop or Skell character from catalog. "
          "Pass a preset or a recipe. For something no preset has, read catalog with guide and send its JSON as design. A LowPoly64 puppet id, or design {puppet: card}, makes a foam puppet that looks around and talks with the speech of its object, without lips or face calibration. The reply includes its file, clip and placement for world3d.scene.patch.",
    COMPOSE: "Build a NEW editable Video 3D scene from local LowPoly64 objects and Skell characters. "
             "Start with world3d.workshop.catalog. Give each item a unique id, source and preset. "
             "Use e.g. skell action walk with position [-2,0,1] and to [2,0,1]. "
             "Check warnings and world3d.scene.preview before world3d.scene.publish. No video is exported.",
}


def _fields(model) -> dict:
    # Inline Item so each tool can be nested in the shared command envelope without dangling $refs.
    fields = model.model_json_schema()["properties"]
    fields.pop("workspace", None)
    if model is Composition:
        fields["items"]["items"] = {"type": "object", "additionalProperties": False,
                                      "properties": _fields(Item), "required": ["source", "id"]}
    for key, field in fields.items():
        field.pop("title", None)
        if "anyOf" in field:
            non_null = next(choice for choice in field.pop("anyOf") if choice.get("type") != "null")
            field.pop("default", None)
            field.update(non_null)
    return fields


OPERATIONS = {
    CATALOG: (False, _HELP[CATALOG], _fields(Search), []),
    MAKE: (True, _HELP[MAKE], _fields(Make), ["source"]),
    COMPOSE: (True, _HELP[COMPOSE], _fields(Composition), ["items"]),
}


def validate(name: str, data: dict) -> dict:
    try:
        values = _MODELS[name].model_validate(data).model_dump(exclude_none=True)
    except ValidationError as exc:
        error = exc.errors(include_url=False, include_input=False)[0]
        field = ".".join(str(k) for k in error["loc"])
        raise World3DSceneError("workshop_input", f"{field}: {error['msg']}") from exc
    if name in MUTATIONS:
        for item in values["items"] if name == COMPOSE else [values]:
            recipes.bounded(item)
    if name == COMPOSE:
        ids = {item["id"] for item in values["items"]}
        if len(ids) != len(values["items"]) or "landscape" in ids:
            raise World3DSceneError("workshop_ids", "Give every object a unique id. The landscape id is reserved.")
        if "focus" in values and (values["focus"] not in ids or values["framing"] not in ("follow", "portrait")):
            raise World3DSceneError("workshop_focus", "Use a listed item id with follow or portrait framing")
    return values


def execute(name: str, data: dict, workspace_dir, intent: str = "") -> dict:
    if name == CATALOG and data.get("guide"):
        choice = {"finish": data.get("finish", catalog.FINISH), "technique": data.get("technique", catalog.TECHNIQUE)}
        tool = catalog.runtime.provider("lowpoly64")
        return {"subject": data["guide"], **choice, "guide": catalog.guide(tool, data["guide"], **choice)}
    if name == CATALOG:
        sources = [data["source"]] if data.get("source") else catalog.SOURCES
        return {**catalog.catalog(sources), "settings": list(SETTINGS),
                "lights": list(LIGHTS), "framings": list(FRAMINGS)}
    from services.world_workshop.production import produce
    return produce(data, workspace_dir, intent, compose=name == COMPOSE)
