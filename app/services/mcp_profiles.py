"""MCP profiles: a smaller tool list for agents that do one job.

The full ``/api/v1/mcp`` endpoint lists about 160 tools. A general chat agent
(ChatGPT, a phone client) works better with only the tools of its task, and a
connector may cap how many tools it loads. ``/api/v1/mcp/<profile>`` serves
the same handlers filtered to a profile, with its own first instructions.
"""
from __future__ import annotations

SERIES_TOOLS = frozenset({
    "workspaces.list", "workspaces.create",
    "scene3d.sets.catalog", "scene3d.room.put", "scene3d.room.get", "scene3d.room.paint", "scene3d.room.paint.status", "scene3d.splat.apply", "scene3d.item.add", "scene3d.item.update", "scene3d.item.remove", "scene3d.item.list",
    "props.create", "props.import", "props.status", "props.approve", "props.reject", "props.list", "props.get", "props.delete",
    # Start here, then the series itself.
    "series.location.set3d", "series.location.set3d.status", "series.guide", "series.list", "series.get", "series.episode.get", "series.create", "series.update", "series.canon.approve",
    "series.templates", "series.create_from_template",
    "series.episode.from_script", "series.episode.script.get", "series.episode.produce", "series.episode.produce.status", "series.episode.produce.cancel",
    "series.episode.produce.resume",
    "series.episode.create", "series.episode.update", "series.episode.language_version.set", "series.episode.translate",
    "series.episode.prepare", "series.episode.stage",
    "series.episode.render_native", "series.episode.render_native.status", "series.episode.render_native.cancel",
    "series.episode.render_native.resume", "series.asset.import", "series.take.approve",
    "series.assembly.start", "series.assembly.status", "series.location.plate3d", "series.location.plate3d.status",
    "series.location.stage.set", "series.location.stage.check",
    # The user's staged review: production mode, plan/preview approvals and notes per shot.
    "series.episode.review.get", "series.episode.review.set", "series.shot.review.set",
    "series.episode.kits.pin", "series.episode.kits.update",
    # Characters: one-click kits and voices.
    "characters.list", "characters.get", "characters.save", "characters.styles", "characters.animations", "characters.animation.make", "characters.animation.make_set", "characters.animation.review", "characters.animation.status",
    "characters.animation.cancel", "characters.animation.sheet", "characters.voice.band", "characters.create", "characters.find",
    "characters.favorite",
    "characters.model3d", "characters.add", "characters.import",
    "characters.rig.flat", "characters.rig.flat.preview", "characters.rig.check", "characters.face.make",
    "model3d.blob.make", "model3d.anime.make", "model3d.blob.presets",
    "model3d.real.make", "model3d.real.status", "model3d.real.cancel", "model3d.real.get", "model3d.real.list", "model3d.real.presets",
    # Generation and checks.
    "generation.image", "generation.speech", "generation.music", "generation.sfx", "generation.receipt", "jobs.wait",
    "jobs.cancel",
    "image.remove_background", "studio.key", "qa.speech", "qa.accent", "qa.export", "audio.mouth_cues", "scenes.assets.inspect",
    # One shot by its number or id, and the media steps that used to need scripts outside the app.
    "series.shot.direct", "series.shot.get", "series.shot.update", "series.shot.card.apply", "series.shot.voices", "series.shot.voice", "series.shot.voice.status", "media.frame", "media.compose", "audio.trim", "assets.import_from_workspace", "shot.lipsync.redo",
    # Editing a take's scene and Video 3D.
    "scenes.document.get", "scenes.document.save", "scenes.effects.catalog", "scenes.effects.apply",
    "scenes.catalog", "scenes.templates.suggest", "scenes.cels.compose", "scenes.anime.direct", "scenes.video2d.validate",
    "scenes.video2d.export", "scenes.video2d.export.receipt", "scenes.video2d.preview",
    "world3d.workshop.catalog", "world3d.workshop.make", "world3d.workshop.compose",
    "world3d.templates.list", "world3d.templates.catalog", "world3d.templates.suggest", "world3d.templates.plan", "world3d.templates.get", "world3d.templates.user.put", "world3d.scene.instantiate",
    "world3d.scene.inspect", "world3d.scene.patch", "world3d.scene.fix_placement", "world3d.scene.beats", "world3d.scene.talk", "world3d.scene.face", "world3d.scene.preview", "world3d.scene.publish",
    "scenes.world3d.export", "scenes.world3d.export.receipt",
})

GAME_TOOLS = frozenset({
    "workspaces.list", "workspaces.create",
    "game.guide", "game.presets", "game.list", "game.get", "game.create", "game.update",
    "game.style.sheet", "game.style.approve", "game.assets.from_list", "game.asset.update",
    "game.asset.approve", "game.asset.reject", "game.asset.lock",
    "game.produce", "game.produce.status", "game.produce.cancel", "game.produce.resume", "game.export",
    "generation.image", "generation.video", "generation.sfx", "generation.music", "generation.speech",
    "image.remove_background", "studio.key", "qa.accent",
    "jobs.wait", "jobs.leftovers", "jobs.resume", "jobs.discard", "jobs.cancel",
    "characters.list", "characters.get", "characters.save", "characters.rig.check",
    "model3d.generate", "model3d.status", "model3d.rig", "model3d.rig.status", "model3d.animate", "model3d.meshy.animations",
    "model3d.blob.make", "model3d.anime.make", "model3d.blob.presets",
    "media.options", "scenes.assets.inspect",
})

# Few tools on purpose: a small model follows montages.guide step by step without choosing among hundreds.
NARRATED_TOOLS = frozenset({
    "workspaces.list", "workspaces.create",
    "montages.guide", "montages.narration.plan", "montages.save", "montages.get", "montages.review", "montages.export", "montages.export.status",
    "generation.speech", "generation.music", "qa.speech", "jobs.wait",
    "model3d.blob.make", "model3d.blob.presets",
    "world3d.scene.instantiate", "world3d.scene.patch", "world3d.scene.preview", "world3d.scene.publish",
    "scenes.world3d.export", "scenes.world3d.export.receipt",
})

PROFILES: dict[str, dict] = {
    "narrated": {
        "tools": NARRATED_TOOLS,
        "instructions": (
            "HocusPocus narrated videos: a voice over 3D scenes, made locally. "
            "Call montages.guide first and follow its eight steps in order; its examples can be copied. "
            "Record the voice first: montages.narration.plan turns the recordings into the length of every shot. "
            "A completed export is not a checked one: read qa, geometry and render in the receipt, and run montages.review "
            "before montages.export."
        ),
    },
    "series": {
        "tools": SERIES_TOOLS,
        "instructions": (
            "HocusPocus Series Lab: animated series made locally (2D cutout characters, Video 3D, local voices and lip-sync). "
            "Call series.guide first with the workspace and series id: it returns how to make an episode with these tools, "
            "the shot format, the house conventions and the series bible (characters with their kits, poses and voices, "
            "locations, music and sound files, episodes). Write the episode with series.episode.from_script and make it with "
            "series.episode.produce. Before rendering, check coverage with series.episode.prepare. "
            "Long jobs return an id. Poll their status tool. Reuse intent_id on retries."
        ),
    },
    "game": {
        "tools": GAME_TOOLS,
        "instructions": (
            "HocusPocus game assets: a local pack of sprites, animation, tiles, UI, audio and meshes for one game. "
            "Call game.guide first. Never approve a style or an asset unless the user asked. "
            "Describe the look by traits, not by a brand, console, studio or artist. "
            "Measure one asset before a large batch. game.assets.from_list with check true does not write; "
            "replace true deletes the assets the list leaves out. "
            "game.produce renders pending work; rerender only stale assets. Poll game.produce.status, not jobs.wait; "
            "409 already_running means a job for that game is still active. "
            "game.export packs approved assets only."
        ),
    },
}


def profile(name: str) -> dict | None:
    return PROFILES.get(name)
