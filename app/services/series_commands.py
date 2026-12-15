"""MCP access to Series Lab and Character Kits.

Each tool is a thin projection of the existing HTTP endpoint (same validation,
revision checks and locks), so an agent can create a series, its characters and
their voices, write an episode, attach takes and assemble the chapter without a
browser tab. Workspace files are copied into uploads for the import endpoint,
which only reads HocusPocus uploads.
"""
from __future__ import annotations

import json
import shutil
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Callable

from services.shot_direction import DESCRIPTION as DIRECTION_DESCRIPTION, INPUT as DIRECTION_INPUT
from services.command_input_errors import field_error as _field_error, reject_input as _reject_input  # noqa: F401 (tests)

WORKSPACE = {"type": "string", "minLength": 1, "maxLength": 120}
ID = {"type": "string", "minLength": 1, "maxLength": 160}
REVISION = {"type": "integer", "minimum": 0}
OBJECT = {"type": "object"}
POINT = {"type": "array", "items": {"type": "number", "minimum": 0, "maximum": 100}, "minItems": 2, "maxItems": 2}
MOUTH_WIDTH = {"type": "number", "minimum": 0.5, "maximum": 100}
REVIEW_MODE = {"enum": ["direct", "plan", "preview"]}
REVIEW_STATUS = {"enum": ["pending", "approved", "changes"]}
REVIEW_NOTE = {"type": "object", "additionalProperties": False, "required": ["text"], "properties": {
    "id": {"type": "string", "maxLength": 80}, "text": {"type": "string", "maxLength": 2000},
    "stage": {"enum": ["plan", "preview", "final"]}, "by": {"enum": ["user", "agent"]}}}
REVIEW_CHANGE = {"type": "object", "additionalProperties": False, "required": ["shot_id"], "properties": {
    "shot_id": ID, "plan": REVIEW_STATUS, "preview": REVIEW_STATUS, "attempt_id": ID, "note": REVIEW_NOTE,
    "remove_note_id": ID}}
# Mutations that take an envelope intent_id: a retried call replays the first result instead of writing again.
INTENT_OPERATIONS = frozenset({"series.episode.review.set", "series.shot.review.set", "characters.face.make", "series.episode.stage"})
LANGUAGE = {"type": "string", "enum": ["english", "spanish", "french", "german", "italian", "portuguese", "japanese", "korean", "chinese", "russian"]}

# A shot by id ("e1s04") or by its number in the episode (5 = the fifth shot, the #5 Series Lab shows).
_SHOT = {"anyOf": [{"type": "string", "minLength": 1, "maxLength": 160}, {"type": "integer", "minimum": 1, "maximum": 999}]}
# name: (properties, required, mutation, description)
OPERATIONS: dict[str, tuple[dict[str, Any], list[str], bool, str]] = {
    "characters.list": (
        {"workspace": WORKSPACE}, ["workspace"], False,
        "List Character Kits in a workspace: id, name, poses, mouth states, default voice and voices by language, "
        "plus the library revision that characters.save needs. animation reports stylePreset and flatRig when "
        "recorded, cutout poses with approval, facing, "
        "alpha, per-pose mouths, missing sounds after fallbacks, blink and the separate GLB face settings. "
        "Choose an approved pose with mouth coverage for dialogue. A GLB alone cannot supply a talking cutout.",
    ),
    "characters.get": (
        {"workspace": WORKSPACE, "character_id": ID}, ["workspace", "character_id"], False,
        "Read one Character Kit (poses, mouths, anchors, voice, voicesByLanguage) and the library revision.",
    ),
    "characters.save": (
        {"workspace": WORKSPACE, "character": OBJECT, "base_revision": REVISION}, ["workspace", "character", "base_revision"], True,
        "Create or update one Character Kit with the library revision from characters.list/get. Assets must be "
        "durable workspace URLs. voice is the default voice; voicesByLanguage {english, spanish, ...} gives a "
        "language its own voice. A pose (or base) may say which way it looks, facing left | right | front (the flat "
        "rig detects and stores it; set it when that is wrong): from_script stands it on the other side (look room). "
        "The server drops fields it does not know and lists their paths in ignoredFields.",
    ),
    "characters.styles": (
        {"style": {"type": "string", "maxLength": 80}, "kind": {"enum": ["character", "pose", "prop"]},
         "description": {"type": "string", "maxLength": 2000}, "screen": {"enum": ["green", "blue", "magenta"]}},
        [], False,
        "List character style presets (prompt fragments, kit style, rig: the default look for characters.rig.flat). "
        "paper-cutout makes paper mouths; graphic-novel (painted art, bold ink, flat black shadows, clear white eyes, "
        "the rest mouth painted as one line) rigs with warp mouths: each pose talks with its own drawing. "
        "With style, kind and description, also returns the prompt, negative prompt and screen colour to generate "
        "with: magenta when the description has green in it, else green, or the screen you pass. A new pose of a "
        "character goes on the screen its character was made on (the screen of its character prompt): the pose text "
        "alone rarely names the clothes. Key the result with studio.key in that mode. "
        "Save the kit with provenance [{\"method\": \"character-style-create\", \"style\": \"<style id>\"}] and "
        "characters.rig.flat uses that style's rig with no style given (or pass the rig as its style).",
    ),
    "characters.rig.flat": (
        {"workspace": WORKSPACE, "character_id": ID, "base_revision": REVISION,
         "style": {"type": "object", "properties": {
             "screen": {"type": "boolean"}, "smile": {"type": "number", "minimum": -1, "maximum": 1},
             "smirk": {"type": "number", "minimum": 0, "maximum": 1}, "width": {"type": "number", "minimum": 0.3, "maximum": 0.9},
             "mouth_scale": {"type": "number", "minimum": 0.4, "maximum": 1.2}, "mouthStyle": {"enum": ["paper", "ink", "warp"]},
             "faceSource": {"enum": ["detect", "layers"]}}},
         "hints": {"type": "object", "maxProperties": 32, "additionalProperties": {"anyOf": [{"type": "null"}, {
             "type": "object", "additionalProperties": False, "properties": {
                 "mouth": POINT, "eyes": POINT, "mouthWidth": MOUTH_WIDTH, "exact": {"type": "boolean"},
                 "blink": {"type": "boolean"}}}]}},
         "poses": {"type": "array", "items": ID, "maxItems": 32}},
        ["workspace", "character_id", "base_revision"], True,
        "Make a flat cutout character talk: find the eyes and painted mouth on each keyed pose, wipe the mouth, "
        "draw nine paper mouths and a blink, and save anchors on the kit. The base pose must have a transparent "
        "background (studio.key). style: smile -1..1 (frown to grin), smirk 0..1, width, mouth_scale (paper mouths); screen "
        "true for a face that is a screen; mouthStyle ink for realistic or graphic-novel art: the painted mouth is kept "
        "as the rest shape (nothing wiped) and the open shapes are flat openings in its own ink hanging from it (the "
        "lower lip drops, with a tapered lower-lip stroke), sized from it; mouthStyle warp makes each pose talk with its "
        "own drawing: the upper lip stays, the lower lip, chin and beard move down (the drawing's own pixels) and the gap "
        "is a flat dark mouth in its ink, muted teeth only in wide and bite. Warp mouths are per pose: square patches of "
        "the lower face saved as anchors.<pose>.mouthSources {state: url} (kit.mouth holds the base pose's), placed at "
        "anchors.<pose>.mouth; closed is the drawing unchanged. Their mouth line is the hint, else the landmarks' lips, "
        "snapped onto the painted line between the lips; per pose mouthLine gives it (mouth, mouthWidth in % of the pose "
        "image, found, from); warning mouth_line_guessed means no painted line was found there and mouth_line_unsure "
        "that unsure landmarks placed it: check it with characters.rig.flat.preview and pass a hint. A small face (a "
        "full figure's, head under 160 px) has its landmarks read again on the head alone and its warp mouths made on "
        "the face enlarged, then fitted back to the pose's pixels, each opening a few pixels deep at least; per pose "
        "faceSize {size, head, pass, upscale} reports it. When the DWPose "
        "models are installed "
        "(ckpts/pose) face landmarks find the eyes and mouth on each pose (busts and full figures, faces the mark "
        "search misses or where it takes a nose or a socket shadow for the mouth); per pose landmarks lists what they "
        "placed, and facing {facing left|right|front, confidence, source} which way the pose looks, stored on the pose "
        "(a facing set by hand since the last rig is kept). A face with "
        "realistic proportions (small eyes in a wide head) is detected and its mouth taken lower down, past eye bags and "
        "spectacles. Closed lids cover each eye's whole white in the face colour under the eyes, or in the shadow's "
        "colour when the eye sits in a flat black shadow. "
        "hints {\"<pose id>\": {\"mouth\": [x, y], \"eyes\": [x, y], \"mouthWidth\": w, \"blink\": false}} in % of that pose image "
        "(before cropping; mouthWidth corner to corner in % of its width) search only there; a mouth hint with no mark "
        "there places the mouth at it, nothing wiped (with warp mouths it is a point on the line between the lips). "
        "A mouth hint is followed as given only with exact: true (you looked at the image, as the Face Rig editor does); "
        "otherwise face landmarks sure of the lips place the mouth instead (warning mouth_hint_ignored when the hint was "
        "far off them; poses.<id>.hintIgnored says where each was), and where they are unsure the hint is snapped onto "
        "the painted lips. Hints are "
        "kept and reused by later rigs; null clears a pose's. faceSource layers (Linux NVIDIA, the See-through component) "
        "places the blink on the eyewhite, irides and eyelash layers and the mouth on the mouth layer, saves those PNGs "
        "on the kit (anchors.<pose>.layers) and warns layer_missing_<class> when one is absent; omitted or detect keeps "
        "today's search and does not call See-through. It applies only to the call that sends it: a later rig that "
        "leaves faceSource out does not run See-through again. Not installed: "
        "see_through_not_installed and the kit is unchanged. Windows and macOS: see_through_unsupported. "
        "Style keys left out keep the kit's look (its last rig's, "
        "else the rig of the style preset it was made in): a re-rig after adding a pose or placing a mouth line stays "
        "warp unless mouthStyle says otherwise; style in the result is the look used. poses (optional) limits the rig to those "
        "poses; the base is always rigged with them (the blink and the shared mouths come from it). Returns the saved kit, a review image URL (each pose, and "
        "its face enlarged before and after the wipe; poses with warnings framed in red), unwipedPoses (no painted "
        "mouth found), per pose face (realistic or cartoon) and mouthFound, and warnings per pose to look at before "
        "using the kit: eyes_low or eyes_unlike_base (another light shape, such as a collar, was taken for the eyes), "
        "stray_mark (a dark mark left beside the wiped mouth), mouth_not_found, mouth_small_opening (openRatio under 0.08; "
        "each pose's mouth reports openPx and openRatio), eyes_disagree or mouth_disagree (the optional anime-face "
        "landmarks, 28 points, disagreed with the white-eye search beyond 0.30 of the eye-pair width or 0.50 of the "
        "mouth width, or a white box over 1.5 times the landmark eyes, so the landmarks were used; a hint still wins). "
        "mouth_landmarks_implausible means a painted mouth was kept because the landmark mouth was shorter than 0.35 of "
        "the eye-pair width, not below the eyes, or its five mouth-point scores averaged under 0.35. "
        "Each pose reports eyesSource and mouthSource (whites, landmarks or hint) and anchors keep those plus brow "
        "boxes when the anime points were read. Without that component the rig is unchanged. A pose whose eyes are covered (sunglasses) "
        "is saved with anchors.<pose>.blink false and never blinks; so is one hinted blink: false (clear spectacles, "
        "whose frames a closed lid would paint over), and like other hints it is kept for later rigs.",
    ),
    "characters.rig.flat.preview": (
        {"workspace": WORKSPACE, "character_id": ID, "pose": ID, "mouth": POINT, "mouthWidth": MOUTH_WIDTH,
         "states": {"type": "array", "items": {"enum": ["closed", "small", "wide", "round", "pressed", "medium", "pucker",
                                                        "bite", "tongue"]}, "minItems": 1, "maxItems": 9}},
        ["workspace", "character_id", "pose"], False,
        "Preview one pose's warp mouths (characters.rig.flat with mouthStyle warp) at a mouth line, saving nothing on "
        "the kit: mouth [x, y] is a point on the line between the lips and mouthWidth the mouth corner to corner, in % of "
        "the pose image (as hints). Without them the pose's saved hint is used, else the landmarks place the line. The "
        "point is snapped a little onto the painted line. Returns sheet (an image URL: the face around the mouth in each "
        "state, by default closed, small, medium, wide, round, pucker = rest, i, e, a, o, u), the line used (mouth, "
        "mouthWidth, found, from: hint, landmarks, painted or guess; line points), view (the shown area), all in % "
        "of the pose image, and warnings (mouth_line_guessed, mouth_line_unsure). When it looks right, rig with hints {<pose>: {mouth, mouthWidth, exact: true}} and mouthStyle warp; "
        "shots already rendered with that pose need rendering again.",
    ),
    "characters.rig.check": (
        {"workspace": WORKSPACE, "source": {"type": "string", "minLength": 1, "maxLength": 2000}},
        ["workspace", "source"], False,
        "Check one keyed pose before saving it: whether the flat rig can find the eyes and a mouth, with the rig's "
        "own search (face landmarks guide it, as in characters.rig.flat). "
        "Saves nothing and paints nothing. Returns ready, reasons (not_keyed, eyes_small, eyes_not_found, sclera_dark, "
        "mouth_not_found, face_low_confidence, or another rig error code such as face_too_light) and face {box, confidence}. "
        "eyes_small means some light sclera is there but not a pair the rig can use on its own; not_keyed means the "
        "background is still there (no transparent pixel) or nothing is left after the key.",
    ),
    "series.episode.prepare": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "mixed": {"type": "boolean"},
         "locale": {"type": "string", "enum": ["es", "en"]}, "language": LANGUAGE},
        ["workspace", "series_id", "episode_id"], False,
        "Read shot readiness before spending time on an episode. Shows cast, voice and art issues, "
        "approvals, readyShotIds, changedShotIds and scene choices for unconfigured 3D shots. mixed true also "
        "proposes 3D for simple 2D shots. No writes or generation. Show partial coverage and ask which shots to use. "
        "Use series.episode.stage to save a choice, then check again. Never render an empty selection.",
    ),
    "series.episode.stage": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "base_revision": {"type": "integer", "minimum": 1},
         "mixed": {"type": "boolean"}, "locale": {"type": "string", "enum": ["es", "en"]},
         "choices": {"type": "object", "minProperties": 1, "maxProperties": 500,
                     "additionalProperties": {"type": "string", "minLength": 1, "maxLength": 250}}},
        ["workspace", "series_id", "episode_id", "base_revision", "choices"], True,
        "Save only selected camera and scene suggestions from series.episode.prepare in one edit. Use its revision, "
        "same mixed and locale, and choices mapping shot id to choice id. Enables the chosen production methods. "
        "Rechecks eligibility and protects existing takes. Does not render or approve. Prepare again after saving.",
    ),
    "series.episode.render_native": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "shot_ids": {"type": "array", "items": ID, "maxItems": 500},
         "approve": {"type": "boolean"}, "language": LANGUAGE, "only_changed": {"type": "boolean"},
         "base_revision": {"type": "integer", "minimum": 1}},
        ["workspace", "series_id", "episode_id"], True,
        "Render 2D and configured 3D shots on the server. With base_revision supply nonempty shot_ids from "
        "series.episode.prepare to reject stale or partial selections. Each line in the character's voice "
        "for the series language (checked with qa.speech, up to three takes), phonetic mouth cues, an editable Video 2D "
        "scene (framing from shot.framing or shot.layout2d, cast, sound, cards; the lines of the speakers in the shot play "
        "with the room of its location, soundDesign.roomByLocation, or its layout2d.voiceRoom, a narrator stays dry, a "
        "radio reaches every line and a line's own voiceRoom wins), a headless export and a take on the shot "
        "(approve: true approves it). A shot with foley {prompt, volume} gets sound generated from its exported picture "
        "(generation.sfx, MMAudio) mixed under its own before the take; when that fails the take is made without it and "
        "the item has a warning. language renders a language version (its lines, the characters' voices for that "
        "language, its own takes). The episode's review mode (series.episode.review.get) gates it: plan renders only "
        "shots whose plan is approved; preview gives each shot a pass (items[].pass): preview (first render of an "
        "approved plan, 3D at draft quality, never approved, take reviewStage preview), final (after the preview is "
        "approved, 3D at its own quality, approved) or promote (an approved 2D or draft-3D preview is the final: "
        "approved, nothing renders); shots waiting for an approval are listed in job.waiting, not failed. shot_ids "
        "render a new preview of a shot whose preview waits for review; only_changed renders just the shots without an "
        "up-to-date approved take that the review lets through (like produce). Refused while a line of the episode is "
        "being recorded (series.shot.voice). Returns the job; poll "
        "series.episode.render_native.status. Resumable.",
    ),
    "series.episode.render_native.status": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], False,
        "Status of a server episode render: per shot stage (voices, scene, export, foley, import, done), line takes, "
        "errors and warnings (foley left out of a take).",
    ),
    "series.episode.render_native.cancel": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], True,
        "Stop a server episode render after its current step. Finished shots keep their takes; resume continues.",
    ),
    "series.episode.render_native.resume": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], True,
        "Resume a stopped or failed server episode render from each shot's last stage, reusing recorded lines. "
        "Refused while a line of the episode is being recorded (series.shot.voice).",
    ),
    "series.episode.from_script": (
        {"workspace": WORKSPACE, "series_id": ID, "script": OBJECT, "episode_id": ID, "check": {"type": "boolean"},
         "number": {"type": "integer", "minimum": 1}},
        ["workspace", "series_id", "script"], True,
        "Write a whole episode from a compact script (format in series.guide): scenes, shots with framing, camera (static | "
        "push | pull | pan-left | pan-right | drift), finish (a 2d shot's own; else the series' look.finish), cast "
        "[[character, pose, x, {edgeSnap: false, lookRoom: false}]] (a pose cut by its image border is otherwise moved so "
        "the cut never shows; an entrance: enterFrom left/right, enterAt and enterDuration seconds, enterGait walk with "
        "enterStep seconds (it walks with the kit's approved walk sheet when it has one, else a body bob); animation: "
        "a kit animation id (wave, angry, happy...) or {id, at, duration, loop, allowDuringSpeech} seconds inside the shot, only an "
        "approved one (a pending sheet is refused: a person approves it in Characters > Animaciones), it takes the pose's place and "
        "hides its mouth while it plays, so a sheet (not a cycle or walk) is moved before its character's line or into its silence, or dropped "
        "with a warning, unless allowDuringSpeech is true; look room: a 2D cast member looking out of the frame is moved, one facing left stands right of "
        "centre and one facing right left of it (x becomes 100 - x), two who look away from each other swap x, three or "
        "more are only reported; the reply's lookRoom lists each move, lookRoomKept who still looks out and why; lookRoom "
        "false on the entry or the shot, an entrance or a transform keeps x), "
        "lines {who, es, en, pauseBefore, voiceRoom}, cards, music, video shots (kind video = an imported take, generated "
        "= a MiniMax H3 take: their sfx, music, foley and clipAudio keep | drop, clipVolume, clipFit are laid at the cut; "
        "resolution 480p | 540p | 720p | 768p sizes the shot's H3 clip, else the series' videoShotResolution, else 480p), "
        "timed sfx (in and length play only that part of the file) and fx at a line, a "
        "second or a cast member's entrance ({\"anchor\": \"enter\", \"cast\": index or id}; an sfx with \"repeat\": "
        "\"steps\" plays on every footfall; an fx duration is seconds, "
        "0.1-30 and clamped to that, or \"shot\" for the rest of the shot), props (ground true stands one on the floor), "
        "set layers (a video's start, speed and loop hold | pingpong), timing, foley "
        "{prompt, volume} (sound generated from the rendered picture) and 3D dialogue shots (scene3d.objects with clips, "
        "hold and appearance as in series.episode.update). It checks every character, pose, location, file, effect and "
        "3D object model, clip name and hold against the series first and lists all problems; check: true only checks. Assigns the episode's ids, writes the original and a language version for "
        "every other language in the lines. episode_id rewrites that episode (takes are kept by shot id; its review "
        "mode and notes too, and a shot whose content changed goes back to pending review). The script written is kept "
        "as the episode's next script revision (scriptRevision; read it with series.episode.script.get). "
        "Optional number (integer >= 1), only when there is no episode_id: a number taken in the first season (where "
        "the episode goes) is 409 episode_number_taken with the holder's id. "
        "Check warnings ({code, subject, shots, message}) for pose_not_ready, opaque_cutout, mouths_not_ready, "
        "mouth_coverage, mouth_anchor_default, speaker_not_on_screen, location_differs_from_scene, "
        "template_backdrop_other_location, document_text_too_long, video_budget and imported_video_not_allowed (video shots on a series "
        "that does not allow imported_video: writing the script adds it) and does not block, even with check: true. scene3d.backdrop is template (the default, omitted), "
        "location (the shot location's plate) or {asset: id}. "
        "castIndex on a 2D line (0-based) must point to a copy of who in the cast. Without it the "
        "first cast member who is that character speaks. "
        "A kit with lines and no voice for the episode language fails the check (lines of kind video or generated shots are not voiced). "
        "estimate is the planned length in seconds: each speaker's approved-take pace, else 2.6 Spanish or 2.8 English words per second.",
    ),
    "series.episode.script.get": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "revision": {"type": "integer", "minimum": 1}},
        ["workspace", "series_id", "episode_id"], False,
        "Read the scripts series.episode.from_script wrote into an episode, exactly as they were sent: revisions lists "
        "every kept revision newest first (revision, submittedAt, by user | agent | wizard | server, shots, languages, "
        "restoredFrom, applied), and script is one revision in full (the newest by default, or revision). To write the "
        "episode again from it, pass that script to series.episode.from_script with episode_id. Empty when the episode "
        "was not written from a script.",
    ),
    "series.episode.produce": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "languages": {"type": "array", "items": LANGUAGE, "maxItems": 10},
         "burn_subtitles": {"type": "boolean"}, "rerender": {"type": "boolean"}},
        ["workspace", "series_id", "episode_id"], True,
        "Render and cut an episode in one call: the server renders the original and every language version (languages "
        "narrows it) with automatic approval, retries failed shots once, then assembles each language with subtitles burned "
        "in (burn_subtitles false skips it). Only shots without an approved take made from their current script, kits and "
        "location are rendered, so producing again after a fix just renders what changed and recuts; rerender true renders "
        "every shot again. An episode in plan or preview review mode renders what its review lets through and, while "
        "shots wait for an approval, stops before the cut with status waiting and job.waiting [{shotId, order, reason "
        "plan|preview|final}]; resume after the approvals (previews then get their finals). Refused while a line of the "
        "episode is being recorded (series.shot.voice). Poll "
        "series.episode.produce.status every minute or two; chapters lists the files.",
    ),
    "series.episode.produce.status": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], False,
        "Status of a production: each render and assembly step with its job id, progress and error, and the chapter files.",
    ),
    "series.episode.produce.cancel": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], True,
        "Stop a production after its current step (the running render stops too). Resume continues.",
    ),
    "series.episode.produce.resume": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], True,
        "Resume a stopped or failed production from its first unfinished step; a failed render resumes its own job. "
        "Refused while a line of the episode is being recorded (series.shot.voice).",
    ),
    "series.location.plate3d": (
        {"workspace": WORKSPACE, "series_id": ID, "location_id": ID, "scene": {"type": "string", "minLength": 1, "maxLength": 200},
         "document": OBJECT, "seconds": {"type": "number", "minimum": 2, "maximum": 20}, "quality": {"enum": ["draft", "final", "master"]}},
        ["workspace", "series_id", "location_id"], True,
        "Render a Video 3D scene once as the looping background plate of a series location: give scene (a saved Video 3D "
        "scene file or a w3d- working scene id) or document. The plate is silent, without kinetic text, seconds long "
        "(default 6). Poll series.location.plate3d.status: when the export is ready it is imported as a location video "
        "and 2D shots in that location use it as their background.",
    ),
    "series.location.plate3d.status": (
        {"workspace": WORKSPACE, "series_id": ID, "location_id": ID}, ["workspace", "series_id", "location_id"], False,
        "Status of a location's 3D plate (rendering, done, failed). When the export has finished it imports the video "
        "and sets it as the location plate (idempotent).",
    ),
    "series.guide": (
        {"workspace": WORKSPACE, "series_id": ID}, ["workspace"], False,
        "Start here. How to make an episode with these tools (steps, shot format, conventions, pitfalls) and, with "
        "series_id, the series bible: characters with their current kitRevision, animation.cutout per pose "
        "(approval, facing, mouth coverage, blink), animation.model3d and voices, "
        "locations with variants and anchors, "
        "the music and sound files in the workspace, the episodes so far and the id prefix for the next one.",
    ),
    "series.episode.get": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID}, ["workspace", "series_id", "episode_id"], False,
        "Read one episode compactly: script, shots with their layout2d and lines, the last takes (id, language, seconds, "
        "editable scene file), its language versions, score and estimate (planned seconds). Use it instead of series.get to copy an episode's style.",
    ),
    "series.episode.review.get": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID}, ["workspace", "series_id", "episode_id"], False,
        "Read an episode's staged review: its production mode (direct renders everything as before; plan: each shot's "
        "plan must be approved before it renders; preview: plan approval, then a preview render the user approves or "
        "sends back with notes, then the final render), counts, the steps left (changes, approve_plan, render, "
        "render_previews, approve_previews, render_final) and the next one, and per shot in order its plan and preview "
        "status (pending | approved | changes), the take the preview decision is about, the latest take and its "
        "reviewStage, its step, and every note {id, at, stage, text, by}. Read the notes of shots in changes, fix the "
        "shots (series.episode.update or from_script: a change of a shot's content puts its decisions back to pending, "
        "notes stay), answer with a note by agent, then render again.",
    ),
    "series.episode.review.set": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "mode": REVIEW_MODE, "base_revision": REVISION,
         "shots": {"type": "array", "maxItems": 500, "items": REVIEW_CHANGE}},
        ["workspace", "series_id", "episode_id"], True,
        "Set an episode's production mode (direct | plan | preview) and/or decide many shots at once: per shot plan, "
        "preview (approving a preview needs a completed take, attempt_id or the latest one, and approves its plan "
        "too), a note {text, id?, stage? plan|preview|final, by? user|agent} (same id updates it, empty text removes "
        "it) or remove_note_id. All or nothing; base_revision (optional) refuses a stale write. The mode is kept by "
        "series.episode.update and from_script rewrites. Optional envelope intent_id replays the first result.",
    ),
    "series.shot.review.set": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "shot_id": ID, "plan": REVIEW_STATUS,
         "preview": REVIEW_STATUS, "attempt_id": ID, "note": REVIEW_NOTE, "remove_note_id": ID},
        ["workspace", "series_id", "episode_id", "shot_id"], True,
        "Decide one shot of an episode's staged review and/or write a note on it: plan and preview pending | approved "
        "| changes (preview is about attempt_id, default the latest completed take), note {text, id?, stage?, by?}; "
        "an agent answering a user's note writes by: agent. Returns the shot's review and the episode's next step. "
        "Optional envelope intent_id replays the first result.",
    ),
    "series.templates": (
        {"language": {"enum": ["es", "en"]}, "workspace": WORKSPACE}, [], False,
        "List series templates (cutout satire, host explainer, office sitcom...): cast, locations and a five-shot 2D pilot. "
        "Optional workspace is ignored.",
    ),
    "series.create_from_template": (
        {"workspace": WORKSPACE, "template_id": ID, "title": {"type": "string", "maxLength": 300}, "language": {"enum": ["es", "en"]}},
        ["workspace", "template_id"], True,
        "Create a series from a template in Spanish or English: characters with descriptions (make their kits next), locations "
        "with 2D layout, canon and a pilot episode of 2D shots with title and end cards, ready for series.episode.render_native.",
    ),
    "series.list": (
        {"workspace": WORKSPACE}, ["workspace"], False,
        "List Series Lab projects with their revision, language and episodes (id, number, title, shot count, status).",
    ),
    "series.get": (
        {"workspace": WORKSPACE, "series_id": ID}, ["workspace", "series_id"], False,
        "Read one complete Series Lab project, including characters, locations, canon and episodes.",
    ),
    "series.create": (
        {"workspace": WORKSPACE, "series": OBJECT}, ["workspace", "series"], True,
        "Create a Series Lab project from a full series object (title, language, spokenLanguage, visualStyle, "
        "allowedProductionMethods, characters with voiceProfile.characterKitRef, locations, canon.worldSummary).",
    ),
    "series.update": (
        {"workspace": WORKSPACE, "series_id": ID, "series": OBJECT, "base_revision": REVISION},
        ["workspace", "series_id", "series", "base_revision"], True,
        "Update a Series Lab project at an exact revision: the fields you send replace theirs, fields you omit keep their "
        "value (send an empty list or object to clear one). A nested object or list is replaced whole, so send the whole "
        "soundDesign, not one key inside it. Changing canon inputs returns the canon to draft. videoShotResolution "
        "480p | 540p | 720p | 768p (480p when absent) sizes the H3 clips of the script's video shots; a shot's "
        "resolution overrides it and provider.videoSettings.resolution stays the Series Lab render's. episodeFormat (text, "
        "up to 2000 characters) is how the series builds each episode: parts, lengths, number of shots; empty, agents "
        "follow the guide's default shape. look {finish} is the finish over every 2D shot: paper (the default: paper "
        "texture, grain and vignette), none (a clean picture), a Video 2D finish id (scenes.catalog kind finish) or "
        "{texture {kind, amount}, grain {amount, size}, vignette {amount, softness}}; a shot's own finish overrides it, "
        "and changing it renders the 2D shots again. soundDesign: stinger, "
        "ambienceByLocation {locationId: {file, volume}} and ambienceMode \"shot\" (each shot mixes it) or \"episode\" "
        "(the assembly lays one bed per location run; takes stay up to date when it changes); ambienceDuckDb 0-24 "
        "lowers episode-mode beds under the lines; roomByLocation "
        "{locationId: preset}, the room each location's voices are heard in: none, small_room, room, hall, cathedral, "
        "cockpit, outdoor or radio (a shot's layout2d.voiceRoom overrides it; only shots whose room changes render again). "
        "A location's layout2d.layers [{assetId | file, depth 0-1 (0 far), front, opacity, x, y, scale, drift px/s}] are "
        "images with alpha or looping videos drawn over its background in its 2D shots, behind the cast or (front true) in "
        "front of it; a push moves each by its depth, the cast standing at layout2d.castDepth (0.6). A video layer with "
        "start (clip seconds), speed 0.1-4 or loop \"loop\" | \"hold\" | \"pingpong\" plays on its own clock instead of "
        "restarting from its first frame in every shot. A bad layer is refused.",
    ),
    "series.canon.approve": (
        {"workspace": WORKSPACE, "series_id": ID, "base_revision": REVISION}, ["workspace", "series_id", "base_revision"], True,
        "Approve the reviewed canon (base_revision is canon.revision). Needs a world summary, a character and a location.",
    ),
    "series.episode.create": (
        {"workspace": WORKSPACE, "series_id": ID, "season_id": {"type": "string", "maxLength": 160}, "episode": OBJECT},
        ["workspace", "series_id"], True,
        "Create an episode (chapter) in an approved series. It freezes the approved canon and references. "
        "Optional episode.number (integer >= 1) is honored; a number taken in that season is 409 episode_number_taken "
        "with the holder's id.",
    ),
    "series.episode.update": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "episode": OBJECT, "base_revision": REVISION,
         "sync_shot_dialogue": {"type": "boolean"}},
        ["workspace", "series_id", "episode_id", "episode", "base_revision"], True,
        "Save editor fields of an episode (title, premise, script, shots with productionMethod, dialogueBeats, "
        "visible/speaking characters, locationId, durationSeconds, layout2d, scene3d, foley {prompt, volume}) at the series "
        "revision. A shot's layout2d.layers replace its location's set layers ([] turns them off). A cast pose cut by its "
        "image border is moved so the cut stays out of the frame (layout2d.cast[].edgeSnap false keeps it at x); a prop "
        "with ground true stands its lowest opaque row on the floor (or its anchor) and ignores y; a dialogue beat's voiceRoom "
        "is the room of that line alone (on screen or off; none keeps it dry); a layout2d.cast entry's enterAt, "
        "enterDuration, enterGait walk and enterStep time its entrance (the kit's approved walk sheet walks it, else a bob), "
        "its animation (a kit animation id or {id, at, duration, loop, allowDuringSpeech}; only an approved sheet) plays in the pose's place, "
        "and an sfx or fx {anchor: enter, cast} starts with "
        "it (repeat: steps on every footfall). A change renders again only the shots it reaches. score: music the assembly "
        "lays under runs of shots, [{fromShotId, toShotId | sceneId, file, volume 0.18, fadeIn 1.5, fadeOut 2.0, "
        "duck true}]; cues may not overlap, dip 9 dB under the lines and go silent under a shot with its own music; "
        "changing it renders no take. kitPins {kitId: revision} renders and fingerprints those Character Kit revisions; "
        "omit it to keep using the latest kit (series.episode.kits.pin and series.episode.kits.update). An sfx's in "
        "(source second) and length play only that part of its file. A "
        "generated_video or imported_video shot's layout2d.sfx, music and foley are laid on its take at the cut, over "
        "the clip's own sound (layout2d.clipAudio keep | drop, clipVolume 0-2), and a clip in another size, frame rate "
        "or pixel aspect is conformed to the episode's (layout2d.clipFit cover | contain); changing them keeps the take. "
        "To edit one shot use series.shot.update. scene3d.objects[] also take clips (a clip sequence: [{clip name, start, duration?, "
        "fade?, speed?, offset?, loop?}]), hold {carrier (a 3D model object that does not speak in the shot), hand left|right, "
        "offset? [x,y,z] m, rotation? [x,y,z] radians, Euler XYZ in the hand bone's frame} and appearance {start, "
        "duration?, color?}; a model is 1.7 m x scale tall. A 3d shot's cast entry also takes heading (degrees against the start camera: "
        "0 toward it, 90 screen right, 180 away, or toward|right|away|left), walkTo {x, z} metres, walkSpeed m/s (1.2) and walkAt s: "
        "the figure turns to the camera and shows the sheet of its angle (a kit's approved walk and idle sheets with motion and dir), walks "
        "by the ground it covers, fades between sheets, takes the key light by lightTint (0 to 1, 0.6; 0 turns it off) and stands to speak "
        "(a sheet with a mouth is lip-synced, else its pose; side_r, front34_r and back34_r are a kit's own left-looking sheets, "
        "which beat the mirror; warnings direction_sheet_missing, direction_sheet_no_mouth, mirror_flips_detail, walk_path_outside_room, "
        "walk_blocked_by_speech). Optional episode.number (integer >= 1) renumbers it; "
        "a number taken in that season is 409 episode_number_taken with the holder's id.",
    ),
    "series.episode.kits.pin": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID,
         "kits": {"type": "object", "additionalProperties": {"type": "integer", "minimum": 0}}},
        ["workspace", "series_id", "episode_id"], True,
        "Pin this episode to Character Kit revisions. Without kits, pin every kit of the cast at its current "
        "revision. With kits {kitId: revision}, pin those. The render, a line's recording and the shot fingerprint "
        "then use that revision; a render refuses a pin whose revision is no longer kept (kit_revision_missing). "
        "An episode with no pins keeps using the latest kit, as it did before.",
    ),
    "series.episode.kits.update": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "kit_id": ID},
        ["workspace", "series_id", "episode_id"], True,
        "Move this episode's kit pins to the latest revision. kit_id moves one kit; omitted moves every pin. "
        "Returns the shots that become stale, and only the shots of the character whose kit moved.",
    ),
    "series.asset.import": (
        {"workspace": WORKSPACE, "series_id": ID, "file": {"type": "string", "minLength": 1, "maxLength": 300},
         "owner_type": {"enum": ["series", "character", "location", "prop", "episode", "shot"]}, "owner_id": ID,
         "kind": {"enum": ["image", "audio", "video", "character", "location", "prop", "other"]},
         "as_take": {"type": "boolean"}, "name": {"type": "string", "maxLength": 300},
         "reference_role": {"type": "string", "maxLength": 100}, "metadata": OBJECT},
        ["workspace", "series_id", "file", "owner_type", "owner_id", "kind"], True,
        "Import a workspace file as a reference image of a character/location, or as_take a finished shot video "
        "(metadata.sceneFilename lets Series Lab reopen its editable scene). Show a finished episode or short in "
        "Review with owner_type episode, kind video, reference_role episode-master and a distinct name per cut. "
        "A location plate (reference_role "
        "environment, plate or location_reference) warns people_in_plate unless layout2d.allowPeople is true. A take is appended unapproved. Import a "
        "generated or outside clip as it is: its shot's sfx, music and foley are laid at the cut and it is conformed "
        "to the episode's frame and frame rate there, so do not mux or re-encode it first.",
    ),
    "series.take.approve": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "shot_id": ID, "attempt_id": ID, "language": LANGUAGE},
        ["workspace", "series_id", "episode_id", "shot_id", "attempt_id"], True,
        "Approve one completed take for its shot. Assembly uses the approved take of every shot. With language (not the "
        "series' own), it approves the take for that language version only and keeps the take's length as the version's.",
    ),
    "series.assembly.start": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "language": LANGUAGE, "burn_subtitles": {"type": "boolean"},
         "force": {"type": "boolean"}},
        ["workspace", "series_id", "episode_id"], True,
        "Assemble the approved takes of an episode into one chapter video (shown under Capítulos), at -16 LUFS with SRT/VTT "
        "subtitles; burn_subtitles also writes a copy with them on the picture. language assembles that language version's "
        "approved takes. With soundDesign.ambienceMode \"episode\" it lays each location's ambience as one continuous "
        "bed under the cut, and the episode's score (ducked under the lines), before the loudness. An episode in plan or "
        "preview review mode is refused (409 review_pending, with the shots it waits for) until every plan, and in "
        "preview mode every preview and its final take, is approved; force: true assembles anyway. Returns a job.",
    ),
    "series.episode.language_version.set": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "language": LANGUAGE,
          "title": {"type": "string", "maxLength": 300}, "dialogue": OBJECT, "cards": OBJECT, "music": OBJECT},
        ["workspace", "series_id", "episode_id", "language"], True,
        "Write a language version of an episode: the same shots and line ids with their own text. dialogue maps beat id to "
        "text; cards maps shot id to {title, body}; music maps shot id to a workspace audio file that replaces that shot's "
        "layout2d.music in this language (a theme sung in it). Approved takes, lengths and cuts of the version are kept. "
        "Returns missingLines.",
    ),
    "series.episode.translate": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "language": LANGUAGE},
        ["workspace", "series_id", "episode_id", "language"], True,
        "Translate every line and card of an episode into a language version with the configured LLM (for dubbing: same "
        "meaning and joke, similar length, numbers as words). Review it with series.get, then render it with "
        "series.episode.render_native language.",
    ),
    "series.assembly.status": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], False,
        "Read an episode assembly job: stage, progress, error and the chapter output when finished.",
    ),
    "series.shot.direct": (DIRECTION_INPUT, ["workspace", "duration", "cast"], False, DIRECTION_DESCRIPTION),
    "series.shot.get": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "shot": _SHOT}, ["workspace", "series_id", "episode_id", "shot"],
        False,
        "Read one shot by id (e1s04) or by its number in the episode (5 = the fifth shot, the #5 Series Lab shows): its "
        "method, takes (id, status, approved) and its content in the script vocabulary of series.episode.from_script "
        "(cast, lines in every language, framing, camera, sfx, fx, props, layers, music, card, timing, scene3d, foley...). "
        "Read it before series.shot.update when a change depends on what is there.",
    ),
    "series.shot.update": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "shot": _SHOT, "changes": OBJECT, "append": OBJECT,
         "instruction": {"type": "string", "minLength": 1, "maxLength": 2000}, "check": {"type": "boolean"}, "render": {"type": "boolean"}, "approve": {"type": "boolean"}, "produce": {"type": "boolean"}},
        ["workspace", "series_id", "episode_id", "shot"], True,
        "Edit one shot by instruction, by id (e1s04) or number in the episode (5 = the fifth shot): changes replaces "
        "script keys of series.episode.from_script (scene, location, variant, framing, camera static|push|pull|pan-left|"
        "pan-right|drift, finish paper|none|a Video 2D finish id|{texture, grain, vignette} (a 2d shot's own; null "
        "follows the series' look.finish again), cast, lines {who, es, en, "
        "pauseBefore, voiceRoom}, card, music, sfx {file, at, line, anchor, offset, volume, in, length}, fx, props, timing, "
        "voiceRoom, layers, castDepth, clipAudio keep|drop, clipVolume, clipFit cover|contain, kind 2d|3d|video|generated, "
        "scene3d (a 3d cast entry's heading, walkTo, walkSpeed, walkAt, lightTint as in from_script), foley, duration, resolution 480p|540p|720p|768p (a video shot's H3 size; it clears only the take's "
        "approval); null removes a key) and append adds items to cast, lines, sfx, fx, props or layers "
        "without resending them. instruction (words, without changes or append: \"put a hat on him\", \"push in on the "
        "punchline\") has the configured LLM write the edit from the shot, the series' characters, poses, files and effects; "
        "the reply's instruction says what it wrote. Only render or produce, without changes, renders the shot as it is. "
        "The shot is checked like a script shot (characters, poses, files, effects, 3D objects) "
        "and only the changed fields are written; its takes are kept. A shot whose take no longer fits loses its "
        "approval in every language (a generated or imported take keeps it when only its cut sound changed: sfx, music, "
        "clipAudio, clipVolume, clipFit, foley). Lines in other languages update those versions (missingLines lists the "
        "lines a version still lacks). check true only checks and returns the patch. render true renders just that shot "
        "in the series language (series.episode.render_native, approve default true); produce true runs "
        "series.episode.produce (renders what changed in every language and recuts). Returns the shot as series.shot.get. "
        "A cast change that leaves someone looking out of the frame is kept as sent and named in warnings (look room). "
        "approvalReset is true when plan, preview or take approval was cleared; reset lists those, in that order. "
        "A note is not this edit and never clears approval. Changing only an sfx volume does not; changing its file, "
        "its timing or adding a cue does.",
    ),
    "series.shot.voices": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "shot": _SHOT, "language": LANGUAGE},
        ["workspace", "series_id", "episode_id", "shot"], False,
        "List each line of one shot with its recording, the file the next render reuses (ln-*.wav, named by the text and "
        "the voice): recorded, filename, url, room, and newerThanTake when it was recorded after the shot's latest take "
        "(render the shot again to hear it). A line without a voice for the language says why.",
    ),
    "series.shot.voice": (
        {"workspace": WORKSPACE, "series_id": ID, "episode_id": ID, "shot": _SHOT,
         "line": {"anyOf": [{"type": "string", "minLength": 1, "maxLength": 160}, {"type": "integer", "minimum": 1, "maximum": 99}]},
         "retake": {"type": "boolean"}, "language": LANGUAGE},
        ["workspace", "series_id", "episode_id", "shot", "line"], True,
        "Record one line's voice now, by its beat id or its number in the shot (1 = the first), with the render's own path "
        "(the character's voice for the language, silence trimmed, qa.speech, mouth cues). A line already recorded with "
        "this text and voice is kept unless retake is true: then another take with another seed replaces it once it is "
        "good (a failed retake keeps the old one). The shot's take is not touched: render the shot (series.shot.update "
        "render) to hear it. Refused while the episode renders on the server; a render or produce of the episode is "
        "refused while this recording runs. Returns a job: poll series.shot.voice.status.",
    ),
    "series.shot.voice.status": (
        {"workspace": WORKSPACE, "job_id": ID}, ["workspace", "job_id"], False,
        "Read a line recording job of series.shot.voice: queued, running, completed (result: filename, url, duration, wer) "
        "or failed (error).",
    ),
}


class SeriesCommandError(ValueError):
    def __init__(self, message: Any, *, status: int = 422) -> None:
        super().__init__(message if isinstance(message, str) else json.dumps(message, ensure_ascii=False))
        self.detail = message
        self.status = status


def _operation_schema(name: str, properties: dict[str, Any], required: list[str], mutation: bool, description: str) -> dict[str, Any]:
    envelope: dict[str, Any] = {
        "version": {"type": "integer", "const": 1},
        "input": {"type": "object", "additionalProperties": False, "properties": properties, "required": required},
    }
    if name in INTENT_OPERATIONS:
        envelope["intent_id"] = {"type": "string", "minLength": 1, "maxLength": 160}
    return {
        "name": name, "version": 1, "domain": name.split(".")[0], "mutation": mutation, "description": description,
        "inputSchema": {"type": "object", "additionalProperties": False, "required": ["version", "input"], "properties": envelope},
    }


def command_catalog() -> list[dict[str, Any]]:
    return [_operation_schema(name, *spec) for name, spec in OPERATIONS.items()]


def _quote(value: str) -> str:
    return urllib.parse.quote(str(value), safe="")


def _kit_summary(kit: dict[str, Any]) -> dict[str, Any]:
    from services.character_kit_library import kit_revision
    from services.world3d_talk import kit_animation

    def label(voice: Any) -> str | None:
        if not isinstance(voice, dict):
            return None
        return voice.get("name") or voice.get("voiceId")
    animation = kit_animation(kit)
    poses = list(animation["cutout"])
    return {"id": kit.get("id"), "name": kit.get("name"), "style": kit.get("style"),
            "poses": poses, "kitRevision": kit_revision(kit), "animation": animation,
            "mouths": sorted(kit.get("mouth") or {}), "voice": label(kit.get("voice")),
            "voicesByLanguage": {language: label(voice) for language, voice in (kit.get("voicesByLanguage") or {}).items()}}


def _series_summary(series: dict[str, Any]) -> dict[str, Any]:
    episodes = series.get("episodesById") or {}
    order = [episode_id for season in series.get("seasons") or [] for episode_id in season.get("episodeOrder") or []]
    return {"id": series.get("id"), "title": series.get("title"), "revision": series.get("revision"),
            "language": series.get("language"), "spokenLanguage": series.get("spokenLanguage"),
            "canon": (series.get("canon") or {}).get("approval"), "canonRevision": (series.get("canon") or {}).get("revision"),
            "characters": [{"id": item.get("id"), "name": item.get("name"),
                            "characterKitRef": (item.get("voiceProfile") or {}).get("characterKitRef")} for item in series.get("characters") or []],
            "episodes": [{"id": episode_id, "number": episodes[episode_id].get("number"), "title": episodes[episode_id].get("title"),
                          "status": episodes[episode_id].get("status"), "shots": len(episodes[episode_id].get("shots") or []),
                          "latestAssemblyAssetId": episodes[episode_id].get("latestAssemblyAssetId")}
                         for episode_id in order if episode_id in episodes]}


def _list_characters(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    library = request("GET", "/api/v1/character-kits/library", query={"workspace": data["workspace"]})
    kits = (library.get("kits") or {}).values()
    return {"revision": library.get("revision"), "characters": [_kit_summary(kit) for kit in kits]}


def _get_character(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    library = request("GET", "/api/v1/character-kits/library", query={"workspace": data["workspace"]})
    kit = (library.get("kits") or {}).get(data["character_id"])
    if kit is None:
        raise SeriesCommandError("Character not found", status=404)
    return {"revision": library.get("revision"), "character": kit}


def _ignored_fields(sent: Any, stored: Any, prefix: str = "") -> list[str]:
    """Paths the server dropped while normalizing. Lists are compared as whole values."""
    if not isinstance(sent, dict) or not isinstance(stored, dict):
        return []
    ignored: list[str] = []
    for key, value in sent.items():
        path = f"{prefix}{key}"
        if value is None:
            continue
        if key not in stored:
            ignored.append(path)
        else:
            ignored.extend(_ignored_fields(value, stored[key], f"{path}."))
    return ignored


def _save_character(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    character = data["character"]
    if not isinstance(character.get("id"), str) or not character["id"]:
        raise SeriesCommandError("The character needs an id")
    library = request(
        "PATCH", f"/api/v1/character-kits/library/kits/{_quote(character['id'])}",
        body={"workspace": data["workspace"], "kit": character, "baseRevision": data["base_revision"]},
    )
    stored = library["kits"][character["id"]]
    return {"revision": library.get("revision"), "character": _kit_summary(stored),
            "ignoredFields": _ignored_fields(character, stored)}


def _character_styles(data: dict[str, Any], _request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    from services.character_styles import style_catalog, style_prompt
    result: dict[str, Any] = {"styles": style_catalog()["styles"], "screens": sorted(style_catalog()["screens"])}
    if data.get("style") and data.get("kind"):
        try:
            result["prompt"] = style_prompt(data["style"], data["kind"], data.get("description") or "", data.get("screen"))
        except KeyError as error:
            raise SeriesCommandError(f"Unknown style {data['style']}", status=404) from error
    return result


def _rig_flat_character(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"workspace": data["workspace"], "baseRevision": data["base_revision"]}
    for key in ("style", "poses", "hints"):
        if key in data:
            body[key] = data[key]
    rigged = request("POST", f"/api/v1/character-kits/library/kits/{_quote(data['character_id'])}/flat-rig", body=body)
    return {**rigged, "character": _kit_summary(rigged["character"])}


def _preview_flat_rig(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"workspace": data["workspace"], "pose": data["pose"], "sheet": True}
    for key in ("mouth", "mouthWidth", "states"):
        if key in data:
            body[key] = data[key]
    return request("POST", f"/api/v1/character-kits/library/kits/{_quote(data['character_id'])}/flat-rig/preview", body=body)


def _check_flat_rig(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return request("POST", "/api/v1/character-kits/rig-check", body={"workspace": data["workspace"], "source": data["source"]})


def _preparation_path(data: dict) -> str:
    return f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/preparation"


def _prepare_episode(data: dict, request: Callable) -> dict:
    query = {key: data[key] for key in ("workspace", "mixed", "locale", "language") if key in data}
    from services.series_episode_preparation import agent_report
    return agent_report(request("GET", _preparation_path(data), query=query))


def _stage_episode(data: dict, request: Callable) -> dict:
    body = {key: data[key] for key in ("workspace", "mixed", "locale", "choices") if key in data}
    return request("POST", _preparation_path(data), body={**body, "baseRevision": data["base_revision"]})


def _render_native(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"workspace": data["workspace"], "approve": bool(data.get("approve"))}
    if data.get("language"):
        body["language"] = data["language"]
    if data.get("shot_ids"):
        body["shotIds"] = data["shot_ids"]
    if "base_revision" in data:
        body["baseRevision"] = data["base_revision"]
    if data.get("only_changed"):
        body["changed"] = True
    path = f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/native-render"
    return {"job": request("POST", path, body=body)}


def _native_job(action: str) -> Callable[..., dict[str, Any]]:
    def run(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
        path = f"/api/v1/series/native-render/jobs/{_quote(data['job_id'])}"
        if action == "status":
            return {"job": request("GET", path, query={"workspace": data["workspace"]})}
        return {"job": request("POST", f"{path}/{action}", body={"workspace": data["workspace"]})}
    return run


def _from_script(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body = {"workspace": data["workspace"], "script": data["script"], "check": bool(data.get("check")),
            **({"episodeId": data["episode_id"]} if data.get("episode_id") else {}),
            **({"number": data["number"]} if data.get("number") is not None else {})}
    return request("POST", f"/api/v1/series/{_quote(data['series_id'])}/episodes/from-script", body=body)


def _script_get(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    path = f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/scripts"
    listed = request("GET", path, query={"workspace": data["workspace"]})
    revisions = listed.get("revisions") or []
    if not revisions:
        return {"revisions": [], "script": None}
    revision = data.get("revision") or "latest"
    return {"revisions": revisions, "script": request("GET", f"{path}/{revision}", query={"workspace": data["workspace"]})}


def _produce(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"workspace": data["workspace"], "burnSubtitles": data.get("burn_subtitles", True) is not False,
                            "rerender": data.get("rerender") is True}
    if data.get("languages"):
        body["languages"] = data["languages"]
    return {"job": request("POST", f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/produce", body=body)}


def _produce_job(action: str) -> Callable[..., dict[str, Any]]:
    def run(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
        path = f"/api/v1/series/produce/jobs/{_quote(data['job_id'])}"
        if action == "status":
            return {"job": request("GET", path, query={"workspace": data["workspace"]})}
        return {"job": request("POST", f"{path}/{action}", body={"workspace": data["workspace"]})}
    return run


def _plate_path(data: dict[str, Any]) -> str:
    return f"/api/v1/series/{_quote(data['series_id'])}/locations/{_quote(data['location_id'])}/plate3d"


def _start_plate(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body = {"workspace": data["workspace"], **{key: data[key] for key in ("scene", "document", "seconds", "quality") if key in data}}
    return {"plate": request("POST", _plate_path(data), body=body)}


def _plate_status(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return {"plate": request("GET", _plate_path(data), query={"workspace": data["workspace"]})}


def _guide(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    if data.get("series_id"):
        return request("GET", f"/api/v1/series/{_quote(data['series_id'])}/guide", query={"workspace": data["workspace"]})
    listed = request("GET", "/api/v1/series", query={"workspace": data["workspace"]})
    return {**request("GET", "/api/v1/series-agent/guide"), "series": [_series_summary(item) for item in listed.get("series") or []]}


def _episode_get(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    path = f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/compact"
    episode = request("GET", path, query={"workspace": data["workspace"]})
    estimate = episode.get("estimate") if isinstance(episode, dict) else None
    return {"episode": episode, **({"estimate": estimate} if estimate else {})}


def _review_path(data: dict[str, Any]) -> str:
    return f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/review"


def _review_get(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return {"review": request("GET", _review_path(data), query={"workspace": data["workspace"]})}


_REVIEW_FIELDS = (("shot_id", "shotId"), ("plan", "plan"), ("preview", "preview"), ("attempt_id", "attemptId"),
                  ("note", "note"), ("remove_note_id", "removeNoteId"))


def _review_change(item: dict[str, Any]) -> dict[str, Any]:
    return {target: item[source] for source, target in _REVIEW_FIELDS if source in item}


def _review_write(data: dict[str, Any], request: Callable[..., Any], shots: list[dict[str, Any]]) -> dict[str, Any]:
    body: dict[str, Any] = {"workspace": data["workspace"], "shots": [_review_change(item) for item in shots]}
    if data.get("mode"):
        body["mode"] = data["mode"]
    if data.get("base_revision") is not None:
        body["baseRevision"] = data["base_revision"]
    saved = request("POST", _review_path(data), body=body)
    entries = (saved.get("review") or {}).get("shots") or {}
    return {"revision": saved.get("revision"), **(saved.get("summary") or {}), "noteIds": saved.get("noteIds") or {},
            "shots": {item["shot_id"]: entries.get(item["shot_id"]) or {"plan": "pending", "preview": "pending", "notes": []}
                      for item in shots}}


def _review_set(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return _review_write(data, request, data.get("shots") or [])


def _shot_review_set(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    change = {key: data[key] for key in ("shot_id", "plan", "preview", "attempt_id", "note", "remove_note_id") if key in data}
    return _review_write({key: data[key] for key in ("workspace", "series_id", "episode_id")}, request, [change])


def _list_templates(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return request("GET", "/api/v1/series/templates", query={"language": data["language"]} if data.get("language") else None)


def _create_from_template(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body = {"workspace": data["workspace"], **{key: data[key] for key in ("title", "language") if data.get(key)}}
    created = request("POST", f"/api/v1/series/templates/{_quote(data['template_id'])}", body=body)
    return {"series": _series_summary(created)}


def _list_series(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    listed = request("GET", "/api/v1/series", query={"workspace": data["workspace"]})
    return {"series": [_series_summary(item) for item in listed.get("series") or []]}


def _get_series(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    series = request("GET", f"/api/v1/series/{_quote(data['series_id'])}", query={"workspace": data["workspace"]})
    return {"series": series}


def _create_series(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    created = request("POST", "/api/v1/series", body={"workspace": data["workspace"], "series": data["series"]})
    return {"series": _series_summary(created)}


def _update_series(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    updated = request(
        "PUT", f"/api/v1/series/{_quote(data['series_id'])}",
        body={"workspace": data["workspace"], "series": data["series"], "baseRevision": data["base_revision"]},
    )
    return {"series": _series_summary(updated)}


def _approve_canon(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    approved = request(
        "POST", f"/api/v1/series/{_quote(data['series_id'])}/canon/approve",
        body={"workspace": data["workspace"], "baseRevision": data["base_revision"]},
    )
    return {"series": _series_summary(approved)}


def _create_episode(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"workspace": data["workspace"], "episode": data.get("episode") or {}}
    if data.get("season_id"):
        body["seasonId"] = data["season_id"]
    episode = request("POST", f"/api/v1/series/{_quote(data['series_id'])}/episodes", body=body)
    return {"episode": episode}


def _update_episode(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "workspace": data["workspace"], "episode": data["episode"], "baseSeriesRevision": data["base_revision"],
    }
    if data.get("sync_shot_dialogue"):
        body["syncShotDialogueFromScript"] = True
    path = f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}"
    return {"episode": request("PUT", path, body=body)}


def _matching_take(series: dict[str, Any], owner_id: str, asset_id: str) -> Any:
    episodes = (series.get("episodesById") or {}).values()
    for episode in episodes:
        for shot in episode.get("shots") or []:
            if shot.get("id") != owner_id:
                continue
            for item in reversed(shot.get("attempts") or []):
                if asset_id in (item.get("outputAssetIds") or []):
                    return item
    return None


def _import_asset(data: dict[str, Any], request: Callable[..., Any], *, workspace_file: Callable[[str, str], Path], uploads_dir: Callable[[], str]) -> dict[str, Any]:
    source = workspace_file(data["workspace"], data["file"])
    target_dir = Path(uploads_dir()) / "series-imports"
    target_dir.mkdir(parents=True, exist_ok=True)
    upload = target_dir / f"{uuid.uuid4().hex[:12]}-{source.name}"
    body: dict[str, Any] = {
        "workspace": data["workspace"], "uploadPath": str(upload), "ownerType": data["owner_type"],
        "ownerId": data["owner_id"], "kind": data["kind"], "asTake": data.get("as_take") is True,
        "name": data.get("name") or source.name, "metadata": data.get("metadata") or {},
    }
    if data.get("reference_role"):
        body["referenceRole"] = data["reference_role"]
    try:
        shutil.copy2(source, upload)
        imported = request("POST", f"/api/v1/series/{_quote(data['series_id'])}/assets/import", body=body)
    finally:
        upload.unlink(missing_ok=True)
    series = imported.get("series") or {}
    attempt = None
    if data.get("as_take"):
        attempt = _matching_take(series, data["owner_id"], imported["asset"]["id"])
    result = {"asset": imported.get("asset"), "attempt": attempt, "revision": series.get("revision")}
    # The server checks a plate for people (``series_plate_checks.with_plate_warning``); it is not scanned again here.
    warnings = imported.get("warnings") if isinstance(imported.get("warnings"), list) else []
    if warnings:
        result["warnings"] = warnings
    return result


def _approve_take(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    path = (
        f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}"
        f"/shots/{_quote(data['shot_id'])}/attempts/{_quote(data['attempt_id'])}/approve"
    )
    body = {"workspace": data["workspace"], **({"language": data["language"]} if data.get("language") else {})}
    shot = request("POST", path, body=body)
    return {"shot": {"id": shot.get("id"), "approvedAttemptId": shot.get("approvedAttemptId"),
                     **({"language": shot["language"]} if shot.get("language") else {})}}


def _start_assembly(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    path = f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/assembly/start"
    body: dict[str, Any] = {"workspace": data["workspace"]}
    if data.get("language"):
        body["language"] = data["language"]
    if data.get("burn_subtitles"):
        body["burnSubtitles"] = True
    if data.get("force"):
        body["force"] = True
    return {"job": request("POST", path, body=body)}


def _version_path(data: dict[str, Any]) -> str:
    return (f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}"
            f"/language-versions/{_quote(data['language'])}")


def _set_language_version(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    version = {key: data[key] for key in ("title", "dialogue", "cards", "music") if key in data}
    return request("PUT", _version_path(data), body={"workspace": data["workspace"], "version": version})


def _translate_episode(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return request("POST", f"{_version_path(data)}/translate", body={"workspace": data["workspace"]})


def _shot_path(data: dict[str, Any]) -> str:
    return f"/api/v1/series/{_quote(data['series_id'])}/episodes/{_quote(data['episode_id'])}/shots"


def _shot_get(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return request("GET", f"{_shot_path(data)}/{_quote(data['shot'])}", query={"workspace": data["workspace"]})


def _shot_update(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    keys = ("workspace", "shot", "changes", "append", "instruction", "check", "render", "approve", "produce")
    body = {key: data[key] for key in keys if key in data}
    return request("POST", f"{_shot_path(data)}/edit", body=body)


def _shot_voices(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    query = {"workspace": data["workspace"], **({"language": data["language"]} if data.get("language") else {})}
    return request("GET", f"{_shot_path(data)}/{_quote(data['shot'])}/voices", query=query)


def _shot_voice(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    body = {key: data[key] for key in ("workspace", "line", "retake", "language") if key in data}
    return {"job": request("POST", f"{_shot_path(data)}/{_quote(data['shot'])}/voices", body=body)}


def _shot_voice_status(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    return {"job": request("GET", f"/api/v1/series/voice-jobs/{_quote(data['job_id'])}", query={"workspace": data["workspace"]})}


def _assembly_status(data: dict[str, Any], request: Callable[..., Any], **_extra: Any) -> dict[str, Any]:
    job = request("GET", f"/api/v1/series/assembly/jobs/{_quote(data['job_id'])}", query={"workspace": data["workspace"]})
    return {"job": job}


_RUNNERS: dict[str, Callable[..., Any]] = {
    "characters.list": _list_characters,
    "characters.get": _get_character,
    "characters.save": _save_character,
    "characters.styles": _character_styles,
    "characters.rig.flat": _rig_flat_character,
    "characters.rig.flat.preview": _preview_flat_rig,
    "characters.rig.check": _check_flat_rig,
    "series.episode.prepare": _prepare_episode,
    "series.episode.stage": _stage_episode,
    "series.episode.render_native": _render_native,
    "series.episode.render_native.status": _native_job("status"),
    "series.episode.render_native.cancel": _native_job("cancel"),
    "series.episode.render_native.resume": _native_job("resume"),
    "series.episode.from_script": _from_script,
    "series.episode.script.get": _script_get,
    "series.episode.produce": _produce,
    "series.episode.produce.status": _produce_job("status"),
    "series.episode.produce.cancel": _produce_job("cancel"),
    "series.episode.produce.resume": _produce_job("resume"),
    "series.location.plate3d": _start_plate,
    "series.location.plate3d.status": _plate_status,
    "series.guide": _guide,
    "series.episode.get": _episode_get,
    "series.episode.review.get": _review_get,
    "series.episode.review.set": _review_set,
    "series.shot.review.set": _shot_review_set,
    "series.templates": _list_templates,
    "series.create_from_template": _create_from_template,
    "series.list": _list_series,
    "series.get": _get_series,
    "series.create": _create_series,
    "series.update": _update_series,
    "series.canon.approve": _approve_canon,
    "series.episode.create": _create_episode,
    "series.episode.update": _update_episode,
    "series.take.approve": _approve_take,
    "series.assembly.start": _start_assembly,
    "series.episode.language_version.set": _set_language_version,
    "series.episode.translate": _translate_episode,
    "series.assembly.status": _assembly_status,
    "series.shot.get": _shot_get,
    "series.shot.update": _shot_update,
    "series.shot.voices": _shot_voices,
    "series.shot.voice": _shot_voice,
    "series.shot.voice.status": _shot_voice_status,
}


# The character animation tools live in their own module (services/character_animation_commands.py).
from services.character_animation_commands import OPERATIONS as _ANIMATION_OPERATIONS, RUNNERS as _ANIMATION_RUNNERS  # noqa: E402
OPERATIONS.update(_ANIMATION_OPERATIONS)
_RUNNERS.update(_ANIMATION_RUNNERS)
# So is the card tool (services/series_card_commands.py).
from services.series_card_commands import OPERATIONS as _CARD_OPERATIONS, RUNNERS as _CARD_RUNNERS  # noqa: E402
OPERATIONS.update(_CARD_OPERATIONS)
_RUNNERS.update(_CARD_RUNNERS)
# So are the plate stage tools (services/series_stage_commands.py).
from services.series_stage_commands import OPERATIONS as _STAGE_OPERATIONS, RUNNERS as _STAGE_RUNNERS  # noqa: E402
OPERATIONS.update(_STAGE_OPERATIONS)
_RUNNERS.update(_STAGE_RUNNERS)
# So is the voice band (services/voice_band_commands.py).
from services.voice_band_commands import OPERATIONS as _VOICE_BAND_OPERATIONS, RUNNERS as _VOICE_BAND_RUNNERS  # noqa: E402
OPERATIONS.update(_VOICE_BAND_OPERATIONS)
_RUNNERS.update(_VOICE_BAND_RUNNERS)
# So is the parametric blob face (services/blob_face_commands.py).
from services.blob_face_commands import OPERATIONS as _FACE_OPERATIONS, RUNNERS as _FACE_RUNNERS  # noqa: E402
OPERATIONS.update(_FACE_OPERATIONS)
_RUNNERS.update(_FACE_RUNNERS)
# So are making a person in one go and finding a character by name (services/character_create_commands.py).
from services.character_create_commands import OPERATIONS as _CREATE_OPERATIONS, RUNNERS as _CREATE_RUNNERS  # noqa: E402
OPERATIONS.update(_CREATE_OPERATIONS)
_RUNNERS.update(_CREATE_RUNNERS)


def _run_operation(name: str, data: dict[str, Any], request: Callable[..., Any], workspace_file: Callable[[str, str], Path], uploads_dir: Callable[[], str], workspace_dir: Callable[[str], str] | None = None) -> Any:
    if name == "series.shot.direct":
        from services.shot_direction import direct
        if not workspace_dir:
            raise SeriesCommandError("The workspace is not ready", status=503)
        try:
            root = workspace_dir(data["workspace"])
            result = direct(data, root)
            if any({"kitId", "kitRevision", "reference"} & actor.keys() for actor in data["cast"]):
                from services.character_shot_references import for_cast
                result["references"] = for_cast(data, root, uploads_dir())
            return result
        except ValueError as error:
            raise SeriesCommandError(str(error)) from error
    if name == "series.asset.import":
        return _import_asset(data, request, workspace_file=workspace_file, uploads_dir=uploads_dir)
    if name in ("series.episode.kits.pin", "series.episode.kits.update"):
        from services.series_kit_pins import KitPinError, run_episode_kits
        if workspace_dir is None:
            raise SeriesCommandError("The workspace is not ready", status=503)
        try:
            return run_episode_kits(name, data, workspace_dir)
        except KitPinError as error:
            raise SeriesCommandError(str(error), status=error.status) from error
    runner = _RUNNERS.get(name)
    if runner is None:
        raise SeriesCommandError("Unknown operation")
    return runner(data, request)


def _run_once(name: str, data: dict[str, Any], intent: Any, run: Callable[[], Any], workspace_dir: Callable[[str], str]) -> Any:
    """Replay the stored result of ``intent`` (services/mcp_intent.py); the same id with other input conflicts."""
    from services.mcp_intent import IntentConflict, check_intent_id, intent_digest, load_intent, store_intent
    try:
        intent_id = check_intent_id(intent)
        digest = intent_digest(data)
        root = Path(workspace_dir(data["workspace"]))
        previous = load_intent(root, name, intent_id, digest)
    except IntentConflict as error:
        raise SeriesCommandError({"code": "intent_conflict", "message": str(error)}, status=409) from error
    except (OSError, ValueError) as error:
        raise SeriesCommandError({"code": "intent_conflict", "message": "Stored intention is unreadable"}, status=409) from error
    if previous is not None:
        return {**previous, "replayed": True}
    result = run()
    store_intent(root, name, intent_id, digest, result)
    return result


def _error_detail(error: SeriesCommandError) -> dict[str, Any]:
    """The tool error an agent reads: the route's own code, message and fields (a script's problems) when it gave them."""
    fallback = "conflict" if error.status == 409 else "not_found" if error.status == 404 else "invalid_command"
    route = error.detail if isinstance(error.detail, dict) and isinstance(error.detail.get("message"), str) else {}
    return {**route, "code": route.get("code") or fallback, "message": route.get("message") or str(error.detail),
            "retryable": error.status in (409, 503)}


def command_handlers(app_url: Callable[[], str], workspace_dir: Callable[[str], str],
                     uploads_dir: Callable[[], str], *, opener: Callable[..., Any] = urllib.request.urlopen) -> dict[str, Callable[[Any], Any]]:
    def request(method: str, path: str, *, query: dict[str, str] | None = None, body: dict[str, Any] | None = None) -> Any:
        base = app_url().rstrip("/")
        if not base:
            raise SeriesCommandError("The HocusPocus server address is not ready yet", status=503)
        url = base + path + ("?" + urllib.parse.urlencode(query) if query else "")
        data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
        headers = {"Content-Type": "application/json"} if data is not None else {}
        # The route records who asked (an agent, the Wizard, a server render) on what it approves.
        from services.agent_activity import loopback_actor
        actor = loopback_actor()
        if actor:
            headers["X-Hocus-Actor"] = actor
        try:
            with opener(urllib.request.Request(url, data=data, method=method, headers=headers), timeout=120) as response:
                return json.loads(response.read().decode() or "null")
        except urllib.error.HTTPError as error:
            try:
                detail = json.loads(error.read().decode()).get("detail")
            except (ValueError, AttributeError):
                detail = error.reason
            raise SeriesCommandError(detail or f"HTTP {error.code}", status=error.code) from error

    def workspace_file(workspace: str, name: str) -> Path:
        root = Path(workspace_dir(workspace)).resolve()
        candidate = (root / name).resolve()
        if root not in candidate.parents or not candidate.is_file():
            raise SeriesCommandError("Use an existing file inside the workspace", status=404)
        return candidate

    def run(name: str, data: dict[str, Any], intent: Any = None) -> Any:
        if intent is None or name not in INTENT_OPERATIONS:
            return _run_operation(name, data, request, workspace_file, uploads_dir, workspace_dir)
        return _run_once(name, data, intent, lambda: _run_operation(name, data, request, workspace_file, uploads_dir, workspace_dir), workspace_dir)

    def handler(name: str) -> Callable[[Any], Any]:
        properties, required, _, _ = OPERATIONS[name]

        async def handle(arguments: Any) -> dict[str, Any]:
            from fastapi import HTTPException
            from starlette.concurrency import run_in_threadpool
            data = arguments.get("input") if isinstance(arguments, dict) and arguments.get("version") == 1 else None
            _reject_input(data, properties, required)
            try:
                result = await run_in_threadpool(run, name, data, arguments.get("intent_id"))
            except SeriesCommandError as error:
                raise HTTPException(error.status if error.status < 500 else 502, _error_detail(error)) from error
            return {"version": 1, "status": "completed", "operation": name, "result": result}
        return handle

    return {name: handler(name) for name in OPERATIONS}


__all__ = ["OPERATIONS", "SeriesCommandError", "command_catalog", "command_handlers"]
