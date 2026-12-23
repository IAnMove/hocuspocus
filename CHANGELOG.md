# HocusPocus Changelog

Product version comes from the repo-root `VERSION` file. Historical Maestro
releases below 0.9.0 are the upstream lineage. WanGP pipeline history lives
in [app/docs/CHANGELOG.md](app/docs/CHANGELOG.md).

## [Unreleased]

**Fixed: more requests that could read any file on the computer.** Blend, the AI prompt tools and the Director now take pictures, videos and sound only from uploads and workspaces, also through `..` or a symlink. Starting a Director film now stops with an error that names the field and the file when a reference, voice, soundtrack or comic panel you chose is missing or not allowed, instead of rendering without it. Editing the plans of a paused run checks the files you change. Blend and the picture to describe also answer with an error. Elsewhere, and for leftovers in the generation settings, the file is left out and the log says so.

**Resume right after a failure works.** Resuming a Series episode render in the instant its previous run was closing did nothing and gave no message. It now starts.

**Fixed: a batch of small defects from the December review.** Storage reclaim compares the whole files before it deletes one. The log no longer fills with successful task polls. Anthropic errors, refusals and truncated replies are reported instead of turning into empty text, the model list has Claude Sonnet 5.6, Opus 5.6 and Haiku 5.5, and each request carries only what its model accepts. The Director reports streamed replies cut at the length limit, reads «not anime» as not anime and uses the graphics card for its local text model when none was chosen. Files in the Uploads view open, an oversized upload stops while it arrives, the CivitAI key goes only to CivitAI, an unreadable JSON body answers 400 instead of 500 and What's New reaches December. Reset also removes See-through, the anime face model and the template-search weights.

**A lighter, steadier app.** The server now compresses the text it sends, the page loads the texts of one language first and fetches the other just after, and the task list the screen polls leaves out what nothing reads (`GET /api/v1/tasks` stays complete unless you ask for `view=summary`). Submitting a generation, translating lyrics and writing video copy no longer hold up the server. The storage report is reused for a minute, with a Refresh button. Old finished jobs and old task history are cleared automatically; failed, interrupted, active and receipted tasks stay. A running generation that reports nothing new for 15 minutes now says so and offers Stop; nothing is stopped for you.

**Comic and media path fixes.** Comic transitions, Retake, frame extraction, Edit Anything, Inpaint and its preview, Outpaint, Recast and Repaint now read media only from a workspace, uploads or outputs, with one shared rule; a pick from another workspace still works and a clip from Uploads works in the comic transition. A comic transition no longer blocks other Video 3D changes while it renders, is not loaded over another workspace or a timeline you edited meanwhile, and keeps a montage that was saved meanwhile (the result goes to a copy). A comic panel re-roll keeps running when you leave Comics, is not started twice and is watched again after a reload. Panels that fail to load offer Retry, old unused panel prints are cleaned, Inpaint no longer overwrites `<video>_sam_scaled.mp4`, a comic plan can be cancelled from Activity, and comic error messages are translated.

**A 3D export no longer comes out black.** When the graphics card drops the picture, the export starts again with less antialiasing, and fails with a clear message if that is not enough. Finished scenes and montages are now [checked by themselves](docs/development/VIDEO3D_GEOMETRY_CHECKS.md) for black or still pictures and wrong length; the result is in the task message, the review panel and the receipt. The review also says when a character is hidden behind something.

**A narrated video in eight steps, for any agent.** `montages.guide` explains the whole job with examples that can be copied, and `/api/v1/mcp/narrated` offers only the tools it uses, for small models. `montages.narration.plan` turns the recorded lines into the length of every shot and the start of every line. `montages.review` (**Review** in the Video Editor) looks at a montage before the export: the same picture on both sides of a cut, black or still shots, and lines that overlap, cross a cut or pass the end. See [the montage guide](docs/video-editor/MONTAGES.md#3-http-and-mcp).

**Ready pieces for a 3D scene.** A building, a house, a room with three walls, a street lamp, a tree and a television join the furniture, at real size: choose the floors and which windows are lit, and change them later. A piece left in the air is reported. They are in **Add › Props** in Video 3D, and in `furniture` of `world3d.scene.patch`. A camera move can now be written in scene metres (`framing.space: "world"`), and `sky` and `ground` set the colours a named light leaves alone.

**Voices without the graphics card.** VoxCPM2 can speak on the processor: tick **Make this voice on the processor**, or send `speech_device: "cpu"` to `generation.speech`. It is about ten times slower than real time, never waits in the graphics card's queue and does not touch its memory.

**Add people by the folder, or by telling an agent.** Name files after each person (`Rosa.jpg`, `Rosa_voz.mp3`, `Rosa busto.glb`, `Rosa notas.txt`) and add them all with **Import folder** in Character Creator, `scripts/import_characters.py`, or the new MCP tools `characters.add` and `characters.import`. You see who each file goes to before anything is saved, a repeat adds nothing twice, and a character that exists is completed. The Wizard adds to saved characters too. See [Add many people](docs/character-kits/HOWUSEIT.md#add-many-people-or-let-an-agent-do-it).

**Keep everything about a character.** The limit of 8 photos is gone, and **Other files** in the character details holds any number of 3D models, recordings, videos and documents. Making a 3D character or its drawn face again now keeps its voices, photos, notes, models, animations and own poses. Unsaved profile edits survive leaving Characters or changing workspace, and saving another character no longer blocks the one you are editing.

**Draw a new 3D object by describing it.** In the [3D world workshop](docs/generation/WORLD_WORKSHOP.md), **Draw an object** lets your text model write an object, a posed character or a set as a few lines you can edit, and builds a painted model from them. Agents and the Wizard ask `world3d.workshop.catalog` for the `guide` and send the lines to `world3d.workshop.make`. LowPoly64 objects also accept a `finish`, from PS1 to metal and shine. Needs LowPoly64 0.10; older versions keep working as before.

**A 3D bust and a 3D body per character.** The character details have a 3D models section: a bust (head and shoulders) and a full body in a T or A pose, each a `.glb` from the computer or from HocusPocus, shown in 3D and kept where it lives. `characters.find` returns them as `models3d`. The new MCP tool `characters.model3d` and the Wizard action `set_character_model3d` set or remove them through the same profile edit. They are separate from the character's Video 3D model. See [The character's own 3D models](docs/character-kits/HOWUSEIT.md#the-characters-own-3d-models).

**One favorite picture per character.** In the character details, click **Make favorite** under a drawing, pose or photo. Agents (`characters.find`, the new `characters.favorite`), shot references, the Story Lab still and the «From character» dialog take that picture first. New animations start from it when it is the base or identity drawing. See [The favorite picture](docs/character-kits/HOWUSEIT.md#the-favorite-picture).

**See every character at once.** Character Creator now has two tabs. [Create character](docs/character-kits/HOWUSEIT.md#load-or-create-a-profile) makes or edits a character. View characters lists the characters of every workspace as rows, with filters for workspace, kind, pictures, voices, voice language and model, lip sync, blink and 3D readiness, use, creation date and description. Click a row to edit that character and see its drawings, poses and voices. `GET /api/v1/character-kits/references` and `characters.find` now return `traits`. Characters saved before identities open again instead of reporting that they no longer exist.

**Take a 3D shot to another workspace.** [Transfer project](docs/generation/WORLD_WORKSHOP.md) is available in the Video 3D editor and in both server modes. A scene package can carry the picture for each shot, its models, audio, workspace lighting and colour grade. Importing keeps the open edit intact. The Video Editor now loads each montage thumbnail from the same workspace as its clip, even when another device switches workspaces. The workshop also measures each tree separately so the space between trees stays clear for moving objects.

**Build editable shots with local 3D tools.** The [3D world workshop](docs/generation/WORLD_WORKSHOP.md) brings LowPoly64 objects and Skell characters into Video 3D, the Wizard, MCP and a terminal client. Stage a shot with a seeded landscape, camera movement, lighting and animated models, or add one GLB to an existing shot. The tools are optional. Morph animation now keeps its original scale, and geometry checks distinguish a street from the buildings around it.

**Prepare an episode before rendering.** [Compare camera angles and check who can speak](docs/series-lab/PREPARE_EPISODE.md) in Series Lab, the Wizard, MCP or a terminal. Save selected shots together and render a small test before a full episode. Solo shots leave spare actor marks out of the picture.

**Series Lab keeps an actor on screen during dialogue.** A model with a matching Character Kit face now keeps its body, movement and held props when its lines are added. [Using a prepared scene](docs/series-lab/IMPLEMENTATION.md#dialogue-and-effects-in-a-rendered-scene).

**Keep a camera rehearsal through dubbing.** [Approve the camera in the silent player](docs/development/procedural-video/SHOT_REVIEW.md#conservar-la-cámara-al-doblar-un-ensayo) and use `--rehearsal-camera` when adding the voices. Check where each directed shot starts before and after recording. Repeating a shot also stays on the selected cut when the audio clock rounds a seek down.

**Episode direction.** Pin a whole quoted line in a storyboard, reuse a cast and choose the reveal or final reply before the script is written. Try [El código de la abuela](docs/development/procedural-video/ANIME_DIRECTOR.md#conservar-el-remate-de-un-capítulo). Direct the camera with `--motion` or assign the selected lines to a local model with `--camera-at`.

**Reflected light in drawn anime.** Let fireflies, a comet, the aurora or a lighthouse light the cast as they move. Try [Luz del faro](docs/development/procedural-video/faro.story.json), select reflected light in Video 2D, pass `reflectedLight` to `scenes.anime.direct` or rehearse with `--reflected-light`. Limit suggestions from a local camera director with `--camera-limit`.

**Shot direction and review.** Let a gesture wait for a pause in a recorded line, or rehearse it from punctuation. Choose `afterPause` in a script, `--after-pause` by phrase or give a local model one [acting note](docs/development/procedural-video/SHOT_REVIEW.md#encargarle-la-actuación-al-modelo) with `--acting-brief`. In Video 2D, pin one camera setup, try another on the same recorded line and compare both at the same frame. Check for foreground shoulders and decorations covering an eye or mouth. A wind chime, wisteria, reeds and train handles join the drawing library. Ask the Wizard or MCP for a compact shot list with `scenes.anime.direct` and `director: {}`. Use `--edit-camera` to try different moves in a portable offline player. [Bring the notes back](docs/development/procedural-video/SHOT_REVIEW.md#dirigir-desde-otro-equipo) into Studio or use `--recut` with `--camera-file` to keep the original recordings, score and cuts.

**From dialogue to an anime short.** Rehearse a script in Video 2D, ask the Wizard or call `scenes.anime.direct` via MCP. Try two editable Spanish stories without loading a model. Animate the entrances, camera, sky whale and its shadow across a city rooftop. Add Qwen voices and optional background paintings, then audition, check or replace a single line. With `--storyboard` a local writer can turn a paragraph into a staged conversation. Cue a reveal such as the northern lights on a line and keep its timing tied to the recorded voices. Use `--must-say` to preserve an important phrase before recording. Voice checks flag unusually long audio before or after a correct line. Use `--strict-voices` to check even a single changed word before choosing a take. Smaller sky whales can swim across the frame without clipping their fins and tails at the layer boundary. Continue a shot across episodes and pick up a moving effect where it left off. Ask the local writer for another scene with `--continue-from` to keep the cast, voices and last set. The writer checks explicit A/B turn orders and saves a playable `draft.json` before directing the dialogue. Pin a visual cue to a line with `--reveal` or choose a reaction without an effect. Adjust eyelid closure per pose or hold the speaker’s eyes closed for a line without changing the lip sync. Join finished episodes with `scripts/assemble_anime.py` to get chapters, switchable subtitles and an optional quieter music mix without rendering the frames again. Add `--web` for a browser copy with external subtitles. The [terminal guide](docs/development/procedural-video/ANIME_DIRECTOR.md) covers local writers, story outlines, reusing takes, speech checks, soundtracks and export.

**Drawn anime in Video 2D.** Four editable characters can speak, gesture, walk, run and jump without an image or video generator. Reuse designs, direct a shot from either side or inspect a face one frame at a time. Ordered recordings can drive automatic timing, reactions, lip sync, cuts and over-the-shoulder shots. Twenty-eight scenery and effect layers and nine camera moves share the preview and export renderer. The terminal can save one or more episodes as a single offline HTML player with live drawing, mixed sound, optional captions and switches for each group of layers. Ask the Wizard, use `scenes.cels.compose` through MCP or run [the rooftop example from a terminal](docs/development/procedural-video/DRAWN_ANIME.md). Scene recipes also retain the dialogue mix when reopened. Fixed an intermittent FFmpeg stall when effects outlast a voice.

**Pick a reference picture from a character.** Every field that takes a reference image (Studio image and edit references, video start and end frames, Omni, Labs, Series, Comics...) has a **From character** button next to **From HocusPocus**. Its dialog lists the characters made in Character Creator, starting on the field's workspace, with a workspace menu, a search and an order by creation date, last use, number of uses or name, ascending or descending. A picture of the field's workspace, or a source photo, is read where it lives. A picture of another workspace is added once to the uploads folder under a name taken from its content, like a file from your computer, so every field can use it; choosing it again reuses that file. `GET /api/v1/character-kits/references` serves the same list to the app and to agents.

**Create a person or character from photos and voice, in one go.** Character Creator has a new section, **A person or character from photos and voice**. It takes a name, whether it is a real person, inspired by one or fictional, up to 8 photos and an optional voice recording. The server stores the recording as a 3–30 s mono WAV reference for VoxCPM2. Without a transcript, Whisper writes one on the CPU, and the result shows it for correction. The MCP tool `characters.create`, the Wizard action `create_character` and the form all call `POST /api/v1/character-kits/create`. A name that already exists returns that character and changes nothing. `characters.find` lets an agent find a saved character by name and get its reference pictures. Character Kits keep the new `personKind` field (`fictional`, `real`, `inspired`).

**Dialogue and sound effects.** Video 2D and 3D exports lower effects around speech, with extra reduction for loud hits over quiet voices. Video 3D preview keeps a single effects player running across playback ticks. [Mix settings](docs/series-lab/IMPLEMENTATION.md#dialogue-and-effects-in-a-rendered-scene).

**Video 3D test reliability.** The dialogue preview test records actual playback and the peak number of simultaneous audio players in the browser. Slow trace collection on Windows can no longer consume the media check’s timeout.

**Series Lab episode videos.** Review can play and download previous exports and imported masters, including subtitled versions and short edits. Agents can label each finished video with `reference_role: "episode-master"` on `series.asset.import`. Failed copies and library saves clean up new media from Series and Story imports.

**Gallery search and selection.** Search song descriptions, lyrics and H3 window prompts. Updated or deleted prompts leave the search index on the next scan. Broken metadata no longer hides the gallery. The selected file keeps its settings through reorders, and replacements load their own settings. The Multi-clip tab now shows sliding-window finals with ordinary filenames.

**Studio and gallery recovery.** Late media downloads respect the current video and manual edits. Favorites and clip groups follow the visible workspace. Filtered searches keep only matching outputs and cached pages refresh file sizes for visible rows. Rejoining a group asks before skipping shots and publishes each completed cut separately. Queue recovery keeps a copy of damaged data and reports it in Studio and MCP.

**Added ACE Music V1 Flash.** Studio, Story Lab, production, MCP and Ask the Wizard can generate original songs or instrumentals through the official local service. See the [terminal and prompting guide](docs/generation/ACE_MUSIC_FLASH.md). Existing music defaults stay the same.

**Plan shots for the whole cast.** Video 3D suggestions and multi-shot plans check open positions for listeners as well as speakers. Series checks pose availability, kit revisions and model clips. The read-only `series.shot.direct` command compares camera moves and estimates face visibility before rendering. See the [animation review](docs/development/ANIMATION_AUDIT.md) and [sample episode](scripts/examples/luz_de_guardia/README.md).

**Preview and reuse procedural assets.** A `production.run` dry run lists first-pass image, mesh and rig counts plus the shots and template slots using each asset. Productions can select a local mesh engine per model. The runner reuses completed surfaces and meshes when an edit only affects a different stage. A metric room can use `engine: "procedural"` with supplied cutouts. Series keeps the previous room and approved takes if a replacement fails.

**Share references in scene recipes.** A model can take named image views via `imageAssets`. Multiple shots or local mesh engines can share one image. The editor keeps completed sources after a failure, isolates the active workspace and image settings, and avoids a hang when an automatic camera name is already in use. See the [examples and testing guide](docs/development/PROCEDURAL_ASSETS.md).

**Experimental character swap guide.** The [Swap character guide](docs/generation/SWAP_CHARACTER.md) describes the external MiniMax H3 Ref2VA workflow by Alissonerdx. It includes settings, references and a proposal for using a recorded performance to guide a 2D character. Native Studio integration and local generation tests remain pending.

**Fixed: a quiet voice no longer loses the last syllable of its lines in a Series render.** The silence trim of each spoken line used a fixed −42 dBFS threshold, so a take from a quiet reference voice (peak near −16 dBFS) had its soft ending cut with the silence ("unanimously" came out as "unanimous") and a retake gave the same cut. The threshold now follows the take's own peak (40 dB under it, never above −42 dBFS and never below −70 dBFS); a voice near full scale is trimmed exactly as before.

**Added character profiles from photos.** In Character Creator, keep up to eight local photos, appearance notes and voices together. Draw a 2D pose or review a 3D design before creating its GLB with Hunyuan3D. See [the character workflow](docs/character-kits/HOWUSEIT.md#make-a-recurring-character-from-photos).

**Added: painted patterns and moving window views for room skins.** A skin entry takes `pattern` (`leather`, `fabric`, `plastic`, `quilt`, `carpet`, `metal`, `wood`, `plaster`, `tile`, and the once-over faces `dials`, `radio`): a tile the room paints itself, tinted by `color`; and `view` (`road_night`, `road_day`, `road_dawn`, `space`, `night_window`, `day_window`, `speed_mps`): an animated window picture drawn from the scene second with a 1/60 s shutter, so a drive is as smooth as the frame rate, never jumps at a loop and the windows of one wall show one continuous roadside. The default skins of the vehicle cabins and the bedroom use them: no picture, no clip, no download.

**Changed: the vehicle cabin is rebuilt and has a car and a spaceship recipe; the bedroom is rebuilt.** `stage-cabina` gains seat wings and headrests, a B-pillar between **two windows on each side**, frames, vents, a glovebox, a dome light; `stage-coche_interior` is its car recipe and the new `stage-cabina_nave` its spaceship cockpit (`scripts/dev/make_cabin_mold.py`). `stage-dormitorio` (`scripts/dev/make_bedroom_mold.py`) has a headboard, pillows, a duvet, lamps, curtains, a framed window and door, a rug, a picture and a wardrobe that no longer stands in front of the window; its block ids, surfaces, marks and cameras are unchanged. A `sit` mark over a seat now lowers the subject onto the cushion when a card is instantiated, and the cabin marks face the windshield. Mold validation takes the extent of a turned block.

**Added: `world3d.scene.fix_placement`.** Writes the position fixes of the placement check as one revision (`scene_id`, `base_revision`, optional `only`); MCP, Ask the Wizard and the Series profile call the same operation.

**Fixed: a white mask on faces nobody painted.** A model with a `face` material and no face kit, decal or face pack showed a white patch hanging off the skin of the head (a bird's beak in profile); that patch is now hidden until something paints it.

**Added: turned blocks in room molds (`rot`) and a reusable vehicle cabin (`stage-cabina`).** A block may carry `rot: [x, y, z]` (Euler, radians, about its own centre): a raked seat back, a tilted dashboard, one slat of a wheel rim. `cabina` uses it for a car front / van / cab / cockpit: two seats with raked backs and headrests, a console, a dashboard with an instrument binnacle and a radio stack, a tilted steering wheel, pillars, a mirror, visors, armrests, and one skin surface per kind of window (windshield, window_side, window_rear). Skin it for a car, a van or a spaceship; the geometry stays. New interior light preset `cabin` (a low roof needs a dimmer lamp). Authored by `scripts/dev/make_cabin_mold.py`.

**Added: `layout.placement` and `placement_*` warnings in `world3d.scene.inspect` / `patch`.** The numbers of a scene now say what is wrong with where STILL objects stand, with the position that fixes it: `sinks_into_support` (a sleeper in the mattress), `overhangs_support` (a body hanging off its couch), `outside_room`, `below_floor`, `floating`, `cropped` and `tiny` (a character cut by the camera at the start, middle or end, or a dot), plus one `placement_fix_all` position when an object has several fixes. Characters are judged by their idle body, not the T-shaped bind pose. No render, no picture.

**Added: a real night for the meadow and clearing worlds.** `atmos.timeOfDay: "night"` paints a dark palette (grass, ground, fog, clouds, hills), a night sky gradient, stars and a lit moon with a halo, and dims the forest's self-glow; before, a night scene was a day world at very low exposure (lime grass, bright fog, a grey sphere for a moon). The meadow also gains `timeOfDay: "dawn"` and its clouds follow the `motes` setting (0 = clear sky); the clearing drops its falling leaf at night.

**Fixed: a repainted texture or re-rendered clip showed the old picture.** `/api/v1/file/` answers `Cache-Control: no-cache` (the browser revalidates on the ETag; a URL pinned with `sha256` stays cacheable), so a file rewritten under the same name is picked up.

**Added: a painted block front can name the colour of its ends.** A room skin entry `{"image": …, "sideColor": "#rrggbb"}` colours the sides of a seat, desk or bed whose front carries a painting; before, the ends always took the mold's own colour (a tan side on a dark car seat). `texture` + `tile_m` still repeats a tile, `image` stretches one picture.

**Changed: the TV studio set (plato_tv) defaults to a lit blue studio with walnut desks instead of the generic beige room.**

**Fixed: the faces of one scene no longer blink at the same frame.** The first blink of every talking face fell at 0.9 s, and each shot starts at 0, so three hosts closed their eyes together in every shot. It now falls 0.9-2.5 s in, chosen by the kit's seed (still deterministic).

**Fixed: a seated mould character's skirt tore open, and beds have a head.** A skirt is one open tube: seated, its hem tipped toward the camera and the inside of the cloth was not drawn, and the knee's weight crept 30 cm up the thigh and pushed it through the cloth. A skirted body is now drawn from both sides, nothing above the hem follows the shins, and the thigh under the skirt keeps the cloth's colour; characters made before keep the old skirt (make them again). `beside` on a bed takes `head`, `foot`, and `left`/`right` as for someone lying in it, by the head end, and a nightstand with no side goes there. `world3d.scene.preview {still: true}` paints real frames with the export's renderer (a few seconds each on CPU), the blank stage is light, and a furniture GLB with no height is said to be 1.70 m before anyone sits at it.

**Fixed: a mould character in a skirt bent at the hem.** The rig read the legs from the gap between them, which ends at a skirt's hem, so a 1.62 m body in a skirt had its hips at 0.49 m and its knees at 0.26 m. `model3d.blob.make` and `model3d.anime.make` now give the rig the mould's own leg layout when a skirt hides the legs, and the skirt follows the thighs to the hem; bodies in trousers keep exactly the joints they had. Seated people also rest their hands (on the table, beside the hips on a bed or bench, or on the thighs), a mould character is drawn at its recorded height, a stage's own bed or desk can be sat on or at, and `world3d.scene.instantiate {template_id: "blank"}` starts an empty scene.

**Fixed: a sitter on a stage chair, sofa or tall cabin seat is judged on the cushion.** Those boxes are drawn as tall as their back. The contact check read the lid, so the hips were reported sunk into the seat, and the repair set `height` on the block id, which `world3d.scene.patch` rejects. The hips are now measured on the cushion (a share of a tall box; a cushion no taller than 0.6 m keeps its top), a limb inside that backrest is not a collision, and a seat that is still the wrong height says to add a chair.

**Added: people seated at a table or on a bed in Video 3D, by intent.** A `world3d.scene.patch` binding can now say `furniture: {kind: "chair" | "table" | "bed" | …}` (plain pieces with named parts at real size, made in the workspace), `height: 0.75` (the real height, the same as `fit: {heightM}`), `beside: {object, side, gap}` (chairs round a table) and `rest: {pose: "sit", on, at}` (a rigged character sits with its hips on the seat, feet on the floor, hands on the table, held for the whole shot). The server turns them into plain positions, turns and a baked seated clip in a derived copy of the character (`world3d-rest/`), so the editor opens the result and other scenes are untouched. Inspect and patch replies carry `layout.contacts`, judged from the character's joints against the furniture's real faces, with warnings (`seated_without_seat`, `seat_height_unusual`, `at_height_unusual`, `limb_through_object`…) that end with the binding to paste. The Video 3D inspector has Sit on, At the table and Real height, which call the same resolution (`POST /api/v1/world3d/templates/arrange`).

**Added: a realistic (PS2-style) 3D person made in one go, and remade with other clothes or another face.** `model3d.real.make` takes a name, `man` or `woman` and two English texts, the clothes and the face, and makes the whole character on the server: Qwen paints the body and the head, the character is rigged, and a photo face kit lets it talk. The Studio 3D panel «Realista (PS2)», the Wizard (`make_real_character`) and MCP start the same job. Each character keeps its recipe next to its model: reopen it in the panel (or `model3d.real.get`), change the clothes and only the body is painted again; change the face and only the head and its kit are. The reply lists what went wrong (a flat picture, no face relief, a mouth the kit did not find). Ready outfits and faces come with it (`model3d.real.presets`). `scripts/dev/real_character.py` now calls the job. See [CHARACTER_STYLES.md](docs/agents/CHARACTER_STYLES.md).

**Added: `world3d.templates.plan` chooses the Video 3D cards of every shot of a video in one call.** A list of shots in, a primary card and two alternates per shot out, with the `scene3d` keys to copy (`template`, `roomCamera`, `world`). It ranks each shot with the catalog search, then chooses down the list: no template twice in a row, none more than twice, shot sizes and camera moves alternating, `avoid` ids never taken, a still card last, the `seed` deciding near-ties. A place word (`cocina`, `kitchen`) is searched on its own, so a long line no longer drops it; shots at one place keep one stage with another `roomCamera` each time, or one scene and the cards played in its `world`. A portrait frame with too few portrait cards takes landscape cards marked `adapted`. The Wizard asks it as `plan_3d_templates`, and the Series MCP profile now has the plan and the catalog. `world3d.templates.suggest` and `.catalog` take `compact: true` for cards of about 200 bytes.

**Added: a production plan with an unknown 3D template or a cast role the template lacks is refused before any GPU work.** The compiler used to find out after the song, the cast and the models had been made. `production.run` and its dry run now refuse `unknown_template` (with the closest ids) and `cast_role_not_on_card` (naming the roles the card has); `allow_thin` never skips them. The dry run also warns `template_format` (a card drawn portrait for a landscape frame, or the reverse) and `template_repeated` (one template with one camera in two shots in a row), and `looks_samey` now counts the camera, so alternating `roomCamera` no longer trips it.

**Fixed: the arms of an anime 3D character hung like hoops, and the mould is better.** A tall slim body in trousers (the one in green of the vertical cards) had its upper arms weighted to the clavicle, so the arms bowed outward at idle: the arm now has a ring every few centimetres, so every bone owns its own part of it, and its hands end at mid-thigh instead of near the knee. The hands are relaxed (palm toward the thigh, fingers side by side), the shoulders slope into a shorter, slimmer neck with no lump from behind, the chin is round, the fringe ends above the brows with a clean edge (a bob no longer hides half the face in three-quarter view) and the drawn face has larger eyes and a bolder mouth. Only the anime style changed: the realistic (PS2) style bakes the same model. Characters already made keep their old look; make them again with `model3d.anime.make`. See [ANIME_CHARACTERS.md](docs/agents/ANIME_CHARACTERS.md#round-9-arms-that-hang-hands-neck-shoulders-chin-fringe-and-a-larger-face).

**Fixed: the side of the head of a realistic (PS2-style) 3D character.** The front, side and back portraits of the head are now joined into one head map when the character is made, instead of being blended by angle in the viewer. The profile's eye and hairline no longer show as a second face beside the face, the ear is drawn once, and the face has no visible border. Characters already made keep their look: make them again to get the new head (`head_join: "blend"` keeps the old one).

**Changed: every animation job now says whether its sheet is good, in every approval mode.** The automatic checks that only ran in one-shot mode, and the gait each walk pose measured against its guide, are reported in the `result` of every finished job (`checks`, `verdict`, `gait` and `warnings`, each warning with the way out: make only the poses that are off again with `pose`, or a catalog walk with `method: "puppet"`). Approval is unchanged: only `autoApprove` approves. The Characters › Animaciones card names the failed checks and marks the poses whose legs missed the guide, and a set lists each sheet's failed checks in review mode too. The four-pose `walk` is now read for `figure_height` and `repeated_poses`, so its one-shot approval is stricter. Making one pose again keeps the gait the other poses measured, and the Wizard's knowledge names `method puppet` beside `video`.

**Added: four new walk checks read the order of the poses, which foot is lower, whether the cycle closes and whether a cell looks the other way.** `walk_gait` only compared the width of the lowest 28 % of each figure, which is flat for a front or a back walk and the same at the phases *p* and *p + 1/2* from the side, so it could not see a cycle drawn in another order, the two contact poses swapped or a pose turned around. `services/walk_gait_metrics.py` reads the silhouettes of the cells (numpy only, no GPU) against the same reading of the guide's mannequin: `walk_foot_order` (profile and three-quarter), `walk_foot_alternation` (failing only in the front view), `walk_loop_seam` (a number) and `walk_facing`, each listing the `cells` it blames. Calibrated on 30 real twelve-pose sheets with no false failure, and on the same sheets rolled, reversed, shuffled and with a mirrored cell; the seam and the alternation of the back and three-quarter views only report because they did not separate good from bad (numbers in the module). A profile sheet drawn half a cycle late cannot be told from a right one by any silhouette. The LTX clips start two cells after the contact (the two real keyed clips) and fail `walk_foot_order`.

**Changed: a walk drawn pose by pose draws again the poses that fail before the sheet is joined.** After the first pass the job reads the keyed pictures as the checks will and redraws only the poses whose legs missed the guide or that a failing check blames, up to two rounds of four poses with two new seeds each (`guide.remake` in the catalog; 0 turns it off), keeping the best drawing of each. Every attempt is recorded in `autoRemake` and has its own file. If the sheet still fails, the warning says what was remade and offers `method: "puppet"`; the job never switches method itself and approval is unchanged. Each pose is also scaled by its torso (the CPU pose model, falling back to the shared scale) so a pose drawn smaller does not make the figure pulse.

**Fixed: the puppet no longer fails on a bad drawing, starts at the contact and says which way it looks.** The reference drawing is checked before it is cut (the pose model must find its joints; a pose of a walk must have the legs of its guide), drawn again up to three times, and the See-through layers are made only after that. A drawing that cannot be cut makes the job draw the walk pose by pose with the warning `puppet_fell_back` instead of failing. Frame *i* of *n* now shows phase *i/n*, so the first cell is the contact of the near leg like the guides and the checks assume, and a reference that looks left makes a sheet with `facing: "left"`.

**Fixed: walking figures move at the speed their feet need in the Video 2D cards, the Series walk-in and the 2.5D sprites.** A catalog walk now stores `stride` (the ground a cycle of its feet covers, in heights of the figure; the guide's is 0.897). The `walk-cycle-sheet` and `walk-two-pose` cards, the Series walk-in sheet and the directional sprites move the figure by it instead of three unrelated constants (0.42 a step, the author's `enterStep` over the entrance's time, 0.75 m a step whatever the height), so the boots do not slide; a sheet made before keeps the old constants. The Video 2D walk cards also mirror the sheet when the card walks the other way from the one it looks (`sheetFacing`). The footfall sound of a Series walk-in still follows `enterStep`.

**Added: reference photos can stay together in one image, or each row can be its own generation.** Pictures in the same row keep their order. Add row starts another generation, and one prompt per line combines every line with every row. A finished image shows up in the image gallery without a reload. The HocusPocus picker remembers sidecars it has already read and shows 60 at a time.

**Changed: sharing the studio on the local network no longer asks for a token.** The gate starts off. Set `LOREFRAME_LAN_AUTH=1` to require the startup token from other devices. This machine at `127.0.0.1` stays open either way.
**Fixed: a first install that failed or was stopped no longer offers Start and Update.** The menu treated the app as installed as soon as `app/env` existed, which happens at the start of an install, so a failed or cancelled first install looked finished and its only way out was Advanced > Reinstall. `install.js` now writes `app/.install.incomplete` before anything else when `app/env` does not exist yet and removes it after the setup succeeds; `pinokio.js` offers Install while that file is there. Working installs, including the ones made before this change, have no marker and look the same, and adding extras to a working install never writes it.

**Fixed: the comic view finds an uploaded clip the same way the Video Editor does.** A bare file name is looked up in uploads first, then in the workspace, so an imported clip gets a panel.

**Fixed: placing a 2D face again keeps the expression line already on the model.** A later edit that omits pose, expressions, centre or radii leaves those as they were. An empty expression list clears the line. A kit id with a slash is refused before any file is written.

**Fixed: a comic insert no longer silences the shots that follow it.**

**Fixed: a comic chapter change saves the editor draft first.** The transition no longer replaces the unsaved montage with the last saved one.

**Fixed: changing a 2D face expression in Video 3D no longer drops a mesh or plane head.** The inspector rebuilt the face from the kit and forgot the projection the scene already stored. Lofted anime and voxel heads went back to a cap. Placement, span, taper and talk cues stay.

**Fixed: the puppet walk no longer keys to an opaque black rectangle.** `studio.key` reads colour only, and the puppet frames were transparent with black under the alpha. The frames now lie on the screen colour of the job before they are keyed; a test runs the real keyer on a stored frame.

**Fixed: a lip redo takes the series library lock without importing the router.** The save used to import `routers.series_library` to reach that lock. The series library bind now hands the same lock to the save.

**Fixed: a puppet does not reuse a half-written layer folder.** The cache is read only when `.complete` is present. That marker is written after the layer files.

**Fixed: a puppet's See-through pass takes the GPU lane.** Cutting the clothes used to run the worker with no lane. It now takes `local_gpu:0`, the same lane as the flat-rig layers.

**Fixed: a landmark mouth is not reported missing, and a hand-placed mouth is a hint.** `mouth_not_found` was added whenever the painted mouth was absent, including when the anime landmarks had placed one. Locking a mouth by hand used to leave `mouthSource` as `landmarks`.

**Fixed: a Video 3D face pack does not also paint estimated lips.** A model with a Head bone and a face pack used to draw both. The Head-bone estimate is skipped while the pack is on. A face someone calibrated still wins.

**Fixed: See-through accepts two eyes only when they are a real pair.** A speck next to one eye, or one blob cut in half, is no longer two eyes. A pose whose eyes are covered still does not blink.

**Fixed: an ink mouth from See-through layers hangs from the painted line.** The openings used the box centre and the raw width. They now use the median ink row and `_ink_sprite_width`, the same measurement as the other ink mouths.

**Fixed: a mouth measured from See-through layers is not saved as the user's hint.** The point places that rig. It is not stored with `exact: true`, so a later rig and the anime landmarks can move it. A mouth the caller placed stays.

**Fixed: a flat rig does not keep `faceSource: layers`.** Asking for See-through layers runs it for that call. A later rig that leaves `faceSource` out keeps the mouth style and does not run See-through again. A missing install or a machine that is not Linux still refuses the call and leaves the kit unchanged.

**Fixed: an InfiniteTalk lip redo uses guidance 5 and audio guidance 4.** The Wan handler sets those defaults and does not ask for a distillation LoRA. Guidance 1 forced the audio term off.

**Fixed: a lip-sync QA failure names the exception, and DWPose stays on CPU.** `score_take` used to hide every error as `qa_unavailable`. It now returns `qa_error:<class>`. The pose session asks only for `CPUExecutionProvider`.

**Fixed: a lip redo deletes the temporary audio it cut.** The span cut and the placed series line (`lipsync-audio*.wav`) are removed when the call ends.

**Fixed: a lip redo saves with the same locks as the other writers.** A production take now holds the music/Director edit slot, bumps `shots.json` revision, and refuses a stale `expected_revision`. A series take uses the series library lock, and it checks that the shot exists before copying the file.

**Fixed: a second lip redo of the same take does not queue another job.** While that redo is still waiting on the generation job (same workspace, production or series and episode, shot, take and engine), the server returns `already_running`. No fixed `intent_id` is sent: it would replay the stored result on every later redo of the take. The media handler has no queued reply, so the first call still waits until the job finishes.

**Fixed: the lip redo button sends the take it sits on.** A production take row and the series inspector sent only the shot id, so the server redid the current clip. They now send `source` as that take's file. The Wizard is told to pass the same field.

**Fixed: a series lip redo uses the recorded line, not the score.** The score cue is background music and was read from the start of the cue. The redo now places each `ln-<episode>-<beat>-<key>.wav` at the line's start. A shot with no recorded line asks for `audio` instead of guessing.

**Fixed: a series or clip lip redo without a span lasts as long as the source take.** `video_length` used the 81-frame window whenever `span` was omitted. Series and clip now take the source duration from ffprobe and count it at 25 fps. A production shot with no start and end still uses the window.

**Fixed: lip-sync QA scores a spanned take from the span start.** A clip that begins at 45 s was measured with offset 0, so the window held no frames and the verdict was unreliable. `offset` is now described on `shot.lipsync.redo` and `qa.lipsync`.

**Fixed: a lip redo counts frames at InfiniteTalk's 25 fps and sends `force_fps`.** `generate_video` drops a `fps` argument. A 5 s span counted at 16 fps was clamped to the 81-frame window, about 3.2 s at the model's 25 fps.

**Fixed: a lip redo no longer offers LongCat Avatar.** `longcat_avatar` stays in the model catalog. Its generator declares `input_frames` and `image_start` and never reads them, so a control video does not keep the person in the shot. The redo engine is InfiniteTalk.

**Fixed: a lip redo sends the shot's video and audio as absolute paths.** InfiniteTalk and LongCat are not `wangp_1272` models, so a workspace-relative name was looked up in the process directory and dropped, and the job failed as "Generation failed." The queue now gets the resolved file, and a failed job reports `error`.

**Fixed: a second comic chapter change no longer overwrites the first scenes' panels.** `scene3d.comic.transition` used to stage `comic-panel-0.png`… and export `comic-panel-exit.mp4` / `comic-panel-enter.mp4` every time. A later transition in the same workspace replaced those files, so the earlier published scenes (and their clips) silently showed the new chapter. Each transition now writes its own `comic-<token>-…` files.

**Added: the Video Editor can show a montage as comic pages.** Vista cómic sits next to the timeline and edits that same montage. `montages.comic.panels` prints one panel per clip; edits are `montages.save`.
**Added: remake a clip from the comic view the way it was made.** «Rehacer» on a panel offers a new take of the same generation, its settings in Video creation, its Video 2D/3D scene, or another video; the new video comes back to that panel.
**Fixed: Regenerar / Usar take from the comic view no longer reloads the saved montage over the editor draft.** Duplicated panels, replaced sources, trims and unsaved lettering stay; a selected take updates only that clip.

**Fixed: hat brims and elbows read as one piece.** Top-hat and bucket-hat cylinders use the head's 32 segments, so the brim is not a 12-sided coin. A sleeve-coloured sphere sits where the upper arm meets the forearm. Blob shoulders stay low on the torso: higher, and a wave puts lanky's hand through the egg.

**Added: blob bodies come in three families that share one rig.** `family` is `blob`, `anime` or `chibi` (omit it for a blob). Nine presets join the original six: `blob_chef`, `blob_pirate`, `blob_scout`, `anime_girl`, `anime_boy`, `anime_senpai`, `chibi_kid`, `chibi_mage`, `chibi_knight`. Hair (`none`, `short`, `bangs`, `spiky`, `long`, `ponytail`, `twin_tails`, `bun`) and clothes (`skirt`, `jacket`, `sleeves_long`, `shorts`, `school_collar`, `cape`) are smooth pieces on that same Mixamo skeleton. A hollow skirt is `covered_legs` when the feet show. See [MODEL3D_BLOB.md](docs/agents/MODEL3D_BLOB.md).

**Added: `model3d.compose` can build a capsule or a frustum, and can shade rounds with smooth normals.** `smooth: true` on a piece or on the input uses radial normals and keeps flat caps axial. Omit it and the old box, sphere, cylinder and cone meshes stay byte for byte the same. A capsule's scale is diameter × length × diameter. A frustum takes `taper` from 0.2 to 1. See [MODEL3D_COMPOSE.md](docs/agents/MODEL3D_COMPOSE.md).

**Added: one call builds a round-headed person and rigs it (`model3d.blob.make`).** Traits or a preset (`sailor`, `cashier`, `boss`, `kid`, `big`, `lanky`) become an overlapped body on CPU. The same call rigs the humanoid clips (`idle`, `walk`, `talk`, `nod`, `wave`, `shrug`, `point`, `run` by default). MCP, the Wizard action `blob_make` and the Studio 3D panel share that call. A refusal keeps the rig's reason (`hands_stuck` and the rest). The face and set textures are not part of this body. See [MODEL3D_BLOB.md](docs/agents/MODEL3D_BLOB.md).

**Added: a parametric 2D face for a round 3D head.** `characters.face.make` (Characters › Crear cara, and the Wizard's `make_character_face`) draws eyes, brows, nose, moustache and nine mouths into a Character Kit. `world3d.scene.face` paints that kit as a cap on a model's Head bone; `world3d.scene.talk` then drives the same cues, blink and soundtrack and leaves the slot a model. `traits.style: "anime"` gives the same kit big shaded eyes, a blush and small mouths. See [BLOB_FACE.md](docs/agents/BLOB_FACE.md).
**Changed: every form field is tied to its visible label.** The name is the same Spanish and English text as the label on screen (`aria-label`, and `htmlFor` when the label is a sibling). Clicking the label focuses the field. Hunyuan3D quality presets are named by preset id, so Spanish no longer shows the server's English description. The Story Lab language field asks "Elige o escribe cualquier idioma". A source budget fails when a new `<input>`, `<select>` or `<textarea>` has no label.

**Changed: more of the app speaks the active language, and the busiest disabled controls say why.** The literal-string and silent-disabled guards now cover Video 3D and the workbench, and they also count catalogue fields named label, title, description, placeholder, tooltip, hint and name. A line marked `i18n-ok` may keep a brand, a model id, a unit or a prompt that is sent to a model. Resolution presets, workflow types and workflow states map to a key and fall back to the server's own text. Scene-template cards, media, LoRA, diagnostics, story writing, the panorama comparison, the Director chat, the theme picker and narrative slot names follow Spanish or English. A prompt that is also a scene name stays the stored text. The face workshop, comic panels, scene animator and template library name the first missing condition on a disabled control. Workspace, Workspaces, Animate, Edits and the wizard's Video 3D suggestion use the active language. A job state on the wizard uses the shared status names and keeps an unknown word as the server sent it.

**Changed: startup notices, the runs footer, and where Replace character lives.** The CUDA warning and the provider notice sit in a bell on the top bar, and the CUDA warning also stays as a dot on the activity footer. The footer button that opens the runs panel is named Runs. Replace character is a mode of Direct generation › Edit, and the old destination still opens it. Opening another section afterwards stays on that section. Media filters wrap onto a second line. Projects open on the current workspace. Director hides its two coming-soon skills. Lips import cards, the video project name, Face Rig without a subject image, and an empty game studio are clearer. What's new lists the user-facing work since PR 813.

**Changed: an icon-only control has a name, and a disabled control says why.** The name is the same Spanish and English text on `aria-label` and `title` (what the control does, not which icon it is). A disabled control's `title` says the first thing that is missing, such as an action still running, a locked layer, a production profile that is still loading, or an install that has to finish. Video 3D and the workbench are unchanged. Two budgets fail if a new unnamed icon button or a new silent `disabled` appears outside those trees.

**Changed: user-visible chrome goes through the Spanish and English catalogs.** Gallery actions, settings, the CUDA banner, the Director welcome and skills, untitled titles, language names, 2.5D template and rig catalog names, the Wizard title, asset badges and the activity footer now have a key in both languages. Prompts sent to a model stay English, inside a collapsed section. A literal-string budget fails when a new hardcoded JSX string appears outside Video 3D and the workbench, which another change owns.
**Changed: Video 3D is the first screen on the shared work desk.** The page does not scroll: the viewport stays in view, the outline and the inspector scroll on their own, and the transport sits under the picture. Effects, props, sounds, animated text and demos share one searchable picker. A free view orbits, zooms and pans without writing the shot until the user chooses "Put the shot camera here". The selected object is outlined, and a model rotates on X, Y and Z. A scene that only stored a yaw opens unchanged. Image cutouts stay yaw-only.

**Changed: the Video 3D desk keeps pitch and roll, and the picture fills the free centre.** Slot `rotationX` and `rotationZ` survive save, reload, the scene commands and the MP4 export the same way yaw does. A document without them is unchanged. Image cutouts and backdrop plates stay yaw-only in the editor and in the export. The desk is one bar, the outline lists the scene and adds from one menu, and position, size and rotation are full-width rows. Voice and lip-sync is a section.

**Added: a catalog walk can be cut from one drawing (`method: "puppet"`).** Characters › Animaciones (Marioneta), MCP `characters.animation.make` and the Wizard share it. The front walk uses `idle` / `rest`; the other directions use `contact-a`. A missing reference is drawn in the same job and is not saved as a second animation. See-through layers are optional (`puppet_no_layers`). The gait check still runs. See [WALK_PUPPET.md](docs/generation/WALK_PUPPET.md).

**Added: Meshy can rig a textured humanoid in the cloud (`engine: "meshy"`).** The user's own key spends 5 credits to rig and 3 per library animation; walking and running clips are free. The model must face +Z. Make-It-Animatable stays the local engine for a pose the standard rig refuses.

**Added: an agent can tell a Video 3D scene as beats.** `world3d.scene.beats` takes who does what when (`appear`, `go`, `face`, `do`, `fx`) and turns that into motion, clips, appearance and effects the editor can still change. A move can name a start and an end, and a reply lists the collisions those moves cause.

**Added: an agent building a Video 3D scene can read each object's size in metres and ask for a fit.** `world3d.scene.inspect` and `world3d.scene.patch` reply with the camera, the light and `layout.items` (bounds in metres, capped). A binding can set `fit` to a height, width, depth or the longest side in metres. A document the editor would refuse is warned about and still accepted.

**Añadido: los modelos cuya licencia no rige en la UE, el Reino Unido o Corea del Sur lo dicen al elegirlos o instalarlos.** Hunyuan Video (Avatar y Custom incluidos), Hunyuan Video 1.5, Hunyuan3D y MiniMax H3 (también Estados Unidos) muestran una línea y un enlace en el selector de modelo, Ajustes, el selector del Director, la pestaña Instalación, el texto de modelos del Asistente y el listado MCP. No se bloquea nada.

**Added: optional multilingual template search on CPU.** When the Template semantic search extra is installed (`intfloat/multilingual-e5-small`, MIT, about 0.5 GB, via the existing Installation catalog), Video 3D and Video 2D search, suggest and the Wizard share one hybrid score: the lexical points plus up to 24 from the cosine, which breaks ties. A query whose words no card knows is filled only when a few cards stand clearly above the rest; a flat neighbourhood stays empty. The report gains `semantic: true`. Without the weights the scores, order, unknown words and partial flag stay as they were (`semantic: false`; a Video 2D response that was not a text search does not grow the field). Card vectors are cached by catalogue fingerprint and model id.

**Fixed: a machine without the DWPose model files says so.** Without `ckpts/pose` the flat rig kept working but placed mouths by the painted-mark search alone (a Lucky mouth came out less than half the size) and nothing said why. The first use logs the missing files once, and `characters.rig.flat` returns `notices: [{code: landmark_models_missing, files}]` that the Character Creator shows next to the rig review. `world3d.scene.talk` with no usable cue (usually `audio.mouth_cues` failing because Rhubarb is missing) answers with the `talk_no_cues` warning instead of a talk that never moves.

**Fixed: a directional 2D figure that walks is drawn by the larger part of its movement, not by a three-quarter sheet.** The sheet came from the angle between the way the figure goes and the line to the camera in equal sectors of 45°, so a walk only 25° off the camera's line already used the front three-quarter sheet (a near-profile stride) and a crossing near the edge of a wide room used the three-quarter sheets at its ends. While a figure walks, or stands facing where it went, front, side and back now take what the larger part of the movement says and the three-quarter sheets only a really diagonal walk (`walkDiagonalDeg` 12 in `app/shared/directional_sprites.json`: 33° to 57° and the same from the back; 22.5 gives the old sectors, 0 turns them off; `walkHysteresisDeg` 4 keeps a straight walk from flickering). A kit with no three-quarter sheet for the motion splits that band at 45° and 135° instead of always giving the tie to the front (before, 50° off the camera's line drew the front sheet and 140° the side one); this holds for a figure that stands too, so a heading of 50° with no three-quarter idle sheet now draws the side sheet where it drew the front one. A standing figure whose kit has all five directions, turned by its heading or by the camera orbiting it, keeps the equal sectors; the server check (`direction_sheet_missing`) reads the same numbers and the same kit directions, so a crossing no longer asks for sheets it will not draw and a missing three-quarter sheet is a split band, not a gap.

**Changed: the walks of front, three-quarter and back hold their view in words (`walkViews`), and the views that drift have a negative of their own.** The default Turbo model takes no negative prompt, so the anti-drift negatives of the views never reached it, and Qwen turns the body to draw a stride (on Lucky's `walk-back` seven of twelve poses are turned, and the five widest strides are among them; ten of the twelve poses of its `walk-front34` have the shoulders of a profile). A walk entry of the catalog now says after its view that the body keeps its turn and that the step shows in the feet; a side walk, an idle and the author's own animations are asked as before. Not validated with the model yet: the walk guides of the open walk-guides work are the real fix.
**Fixed: an implausible anime landmark mouth no longer replaces a painted mouth.** The landmark mouth is used only when it is at least 0.35 of the eye-pair width, its centre is below the eyes, and the five mouth-point scores average at least 0.35. A mouth the white search already found stays, and the pose warns `mouth_landmarks_implausible`.

**Added: optional anime face landmarks for the flat rig.** When the Anime face landmarks component is installed, `characters.rig.flat` uses its 28 points for the eye boxes, blink, brows and mouth line if the white-eye search fails or disagrees; a hint still wins, and each pose records `eyesSource` and `mouthSource` (`whites`, `landmarks` or `hint`). A brighter box whose points are not sure, such as a buckle drawn like a face, is skipped. The Face Rig editor names the source that was used. Without the component the rig is unchanged. The component is in the install catalog (CPU, about 1 GB; Linux x64, Windows x64 and Apple Silicon). The package and the Hugging Face weights are MIT; vendored mmpose, mmdet and mmcv are Apache-2.0.

**Added: an optional Linux NVIDIA See-through component can place a flat rig's blink and mouth from real layers.** Settings > Installation offers See-through (Apache-2.0 code, OpenRAIL++ weights, pinned checkout, its own env). `characters.rig.flat` with `style.faceSource: "layers"` runs the low-VRAM worker once per pose on the GPU lane, saves the class PNGs on the kit (`anchors.<pose>.layers`) and builds the lids from eyewhite, irides and eyelash and the mouth from the mouth layer. Leaving `faceSource` out is the same rig as before and does not call See-through. Windows and macOS are told the component needs Linux; a machine without the install is told to use Settings > Installation and the kit is left unchanged. The Face Rig button, the MCP operation and the Wizard share that call.

**Added: Make-It-Animatable (`engine: "mia"`) as an optional Linux rig for humanoids the standard rig refuses.** The same rig operation accepts it from the rig panel, MCP and the Wizard. A humanoid refusal of `turned`, `hands_stuck` or `not_upright` names `mia` when that engine is installed, and does not switch by itself. Code is MIT; the demo weights are Apache-2.0.

**Added: redo the lips of a finished shot as a new take.** `shot.lipsync.redo` takes a production shot, a series shot or a clip, and `engine` `infinitetalk` (Apache-2.0, the source camera) or `longcat_avatar` (MIT, anime and stylized). It queues that Wan2GP model with the shot's video and its audio, saves the result as a new take, and leaves the selected clip and any series approval in place. It then runs `qa.lipsync` and returns the verdict. The same operation is the button on a video take, the Wizard action `lipsync_redo` and the MCP tool. When the int8 weights are missing it returns their size on disk and does not download until the existing model download is confirmed. The 24 GB choice is 832×480, 20 steps for InfiniteTalk and 30 for LongCat.

**Added: a Video 3D set can be a Gaussian splat already in the workspace.** `spec.sets` kind `splat` with `file` (a `.ply` or `.spz`), `floorY` and `scale` is drawn by Spark (`@sparkjsdev/spark`, MIT) in the editor and in the export, with an invisible floor the cast stands on. `scene3d.splat.apply` (Video 3D, MCP and the Wizard) stores it in `splat-sets.json` and can place it in a scene. `image` and `prompt` are refused: FlashWorld's weights are CC-BY-NC-SA-4.0, so that generator is not integrated. A painted or diorama set is unchanged.

**Added: a comic-page chapter transition in Video 3D.** `scene3d.comic.transition` (MCP, Wizard, the Video 3D editor and a "Comic transition" action between two clips in the Video Editor) saves two editable scenes, `comic-panel-exit` and `comic-panel-enter` (plus a portrait pair). The camera pulls out of one panel, yaws about 8° and holds the whole page for a moment, then flies into the next panel. The cut panels are the frames of the cut at their own resolution, so both cuts match the source. The page has the frame's shape, is tiled with three to six panels in a seeded layout, and is generated paper; filler art is original. Each subject is cut out as a paper sticker 10.8 cm in front of its panel, with the picture behind it filled in, so the layers slide about 5% of the panel width without a doubled figure. When the background matte is mostly guesswork (busy scenes, small figures) the panel stays flat and the result says so. By default (`paper`) the page is printed newsprint with hand-inked borders lying on a desk with more pages under it: every panel has a printed twin (ink lines, halftone, paper fibre, one lamp) and stickers get a white die-cut edge and a shadow. The leaving panel fades into print as the camera pulls away and the arriving one fades back, so the cuts still match. When the arriving panel comes from a video (or with `replace`), it plays its own frames up to the cut (`live_enter`), so it is already moving before the camera arrives; in `replace` those are the frames the trim removed, so the picture stays in time with the song. Video 3D image layers can fade over a shot (`imageLook.fade`), and a screen can ask for more canvas rows (`screen.lines`) so a 9:16 clip fills the frame 1:1. An optional `pop` lets one filler break its border. The operation also accepts a montage and `between` (a clip index or a time): `insert` adds the two clips, `replace` keeps the duration so a song stays in sync, and the previous montage is kept as `<stem>.rN.montage.json`.

**Fixed: dressing a crowded interior no longer overflows the production cast.** Installing CC0 furniture on `stage-hemiciclo` used to add all 14 benches on top of the speakers. Three people made 17 cast entries, past the 16-model limit, and the shot refused to compile. Furniture now takes only the seats that still fit; the rest stay boxes.

**Fixed: a stage dressed with CC0 furniture can be exported.** Opening or instantiating the stage copies each GLB into the workspace (`cc0/<sha>.glb`) and the scene points at that file, so the export still finds it after the pack is removed. A document that already names `/api/v1/library/files/…` is copied the same way at export time.

**Added: interior molds can use a CC0 low-poly furniture library instead of grey boxes.** The optional `cc0-furniture` collection (Kenney Furniture Kit, CC0, 21 GLBs, about 297 KB) installs through the asset library. When it is installed, a mold block of a known kind becomes that GLB, fitted to the block and standing on the floor; `furniture: "box"` keeps the boxes, and a missing pack keeps them too. `props.list` with `pack: "cc0"` lists the models, and `scene3d.item.add` with `{library}` places one at an anchor.

**Docs: Settings > Installation has an operator guide.** `docs/install/HOWUSEIT.md` covers the catalog, Pinokio vs the tab, what Remove actually frees (uv hard links), the `/api/v1/system/install` surface and the usual refusals; HOWUSEIT, the user guide, FLUX 3 / TRELLIS and the runtime recipes point at it.

**Fixed: removing an extra no longer promises space it does not free.** uv fills each environment with hard links to Pinokio's shared package cache, so removing SAM (listed 7 GB) really freed 0.3 GB. The Installation tab now measures what a removal frees (files that nothing else links, over every folder the removal deletes), says it in the confirm button («frees about 0.3 GB») and, when most of the folder is shared, explains that Pinokio's Disk Saver can reclaim the rest.

**Changed: the Install dialog only offers extras this computer can run and that are not installed yet.** Before, it listed all six: UniRig on Windows could be ticked and was skipped without a word, and a Reinstall offered what was already there. The list is now computed when the dialog opens, the dialog is skipped when there is nothing to offer, the line that repeated the extras («Optional, from the Advanced menu») is gone, and the final dialog says what is installed instead of repeating the pre-install summary.

**Changed: the Install dialog's button says «Install», and the sizes of the extras are the measured ones.** Pinokio labelled the only button of «Choose what to install» «Done». A real install measured FLUX 3 / Drama 3 at 6 GB (was 7), SAM at 7 (was 6), UniRig at 11 (was 8) and TRELLIS.2 at 13 (was 10), so the dialog and the Installation tab promise what the disk really holds.

**Fixed: a fresh Linux install no longer stops at "decord was built for a different platform".** decord 0.6.0's Linux wheel is named `py3-none` but its embedded `WHEEL` file says `cp36-cp36m`, which the current uv rejects in `uv pip check`, so the base install (and the SAM add-on) failed at the final check. Install now corrects that one known tag first, after `decord` imports, on Linux x86_64 only; Windows and macOS are untouched and existing installs are not marked out of date.

**Added: Settings > Installation lists every optional engine and installs, updates or removes it from the app.** Each row shows its state (installed, needs update, not installed, not available on this computer and why), its measured size or an estimate, and the free disk space; Install runs the component's own Pinokio script so the menu and the tab cannot drift, and the installer output follows live while it runs. Remove deletes only that engine's environment (never downloaded models, which stay in the Storage Manager) and refuses a shared link or a running engine. One change runs at a time and survives a page reload or a server restart; outside Pinokio the tab still shows state and can remove, with Install disabled. Backed by `GET /api/v1/system/install`, `POST /api/v1/system/install/{id}/install|uninstall` and `GET .../{id}/output`; the components come from `app/runtime/install_catalog.json`, so a new one appears in the install dialog, the Advanced menu and this tab at once.

**Changed: Install asks which optional engines to add instead of installing H3 Legacy by default.** After the hardware check, a dialog lists FLUX 3 / Drama 3, Hunyuan3D, TRELLIS.2, SAM, UniRig and MiniMax H3 Legacy (ComfyUI) with their sizes and the free disk space; the studio and local generation (about 11 GB, native H3 included) are always installed. Native H3 is the default workflow, so a fresh install no longer downloads the 6.4 GB Legacy environment and its second Torch; it is installable from **Advanced > Install MiniMax H3 Legacy (ComfyUI)**. Existing installs keep it and Update still refreshes it, and its install fingerprint is unchanged. The optional components now come from one file, `app/runtime/install_catalog.json`, which drives the dialog, `runtime_setup.js`, the Advanced menu, the probe summary and diagnostics.

**Added: a catalog walk can be made from one pose-guided LTX-2.3 clip.** `method: "video"` on `characters.animation.make` (Characters › Animaciones, MCP and the Wizard) renders the gait guide as an OpenPose control video, sends it with the character's picture to LTX-2.3 distilled and the union-control IC-LoRA, keys the clip and samples the same 12-frame sheet. Omitting `method` keeps the pose-by-pose path. Without those weights the video method refuses with `ltx_not_installed` and a pose-by-pose request is unchanged. Licence: LTX-2 Community License (commercial use for an entity under USD 10,000,000 annual revenue).

**Added: every pose of a walk is drawn over a 3D gait guide, and the poses whose legs miss it are drawn again.** Asked in words, Qwen drew twelve walk poses as three leg positions in no order and let the three-quarter and back views drift toward a profile. `services/walk_guides.py` computes a human gait in 3D and projects it from the camera of each of the five directions (OpenPose skeleton or shaded mannequin); the guide goes as picture 2 of every walk pose, the pose is measured after keying (leg spread against the guide's) and drawn again with another seed when far off (`guide` in `app/shared/character_animations.json`), and the new sheet check `walk_gait` fails a pose at the wrong moment of the step or seen from the wrong side. Frames keep `guide` and `gait`.

**Added: MiniMax Image-01 (`minimax:image-01`) can be chosen as an image model in the full runtime, like Qwen Turbo, without the GPU.** The owner's GPU is often busy and he has a MiniMax subscription, but `generation.image` refused the model (`unsupported_model`) and `/api/v1/generate` answered "Unknown model"; only Director, Comic and the core profile could use it. Now the catalog lists it (family MiniMax, tier remote, marked `API` with no VRAM badge, on by default in Model Visibility), `generation.image` v1/v2 (UI, MCP, Wizard), the legacy generate route and the character animation job (`model` accepts the provider prefix) run it as an ordinary job that never enters the local GPU queue. Steps, guidance and seed may be left out. Image-01 takes one character reference: the first is sent and every other reference, a negative prompt and LoRAs are listed in `receipt.notes`. Without a key the request is a 409 `provider_key_missing` that says where the key goes, before anything is admitted. One definition (`services/remote_image_generation.py`) serves the full and the core runtime.

**Added: the official FastVideo FastH3 V2 8-Step and FastH3 Trim 8-Step text-to-video models next to the H3 entries (not yet run on a GPU).** FastH3 is MiniMax H3 distilled to eight evaluations with DMD2 by Hao AI Lab; both entries download one pinned INT8 ConvRot file (V2 22 GB, 50 blocks; Trim 19 GB, 42 blocks and rank-16 timestep curves) and reuse the app's own H3 text encoder and VAEs. They run `res_multistep` at video shift 10 / audio shift 3 with a locked eight-step schedule, dense attention by default (SLA stays selectable) and text to video only, because FastVideo did not distil the image, reference or soundtrack workflows. The loader now reads the block count from the file, takes the video and audio shifts from the model definition and drops the VSA `to_gate_compress` tensors that dense attention cannot use. Production, the typed `generation.video` command and Series are unchanged. The tensor layout of both files is checked against the fused INT8 checkpoint by `tests/test_minimax_h3_fasth3.py` from a committed header fixture (`scripts/h3_checkpoint_header_fixture.py` rebuilds it); `app/models/minimax_h3/H3_FASTH3_NOTICE.md` has the revisions, hashes and the MiniMax H3 Community License terms (European Union, United Kingdom, South Korea and United States are excluded territories).

**Fixed: a directional 2D figure no longer cuts the figure behind it with the rectangle of its plane.** The sprite wrote depth wherever its alpha was above 5 %, so the faint alpha of a keyed sheet (a soft edge, a baked glow) hid a character standing beside or behind it as a box. It now cuts at half alpha with alpha to coverage; during the 0.12 s fade the two sheets add up where they overlap and the silhouettes swap at the middle. The Chromium proof has an `overlap` shot (two pairs of figures at one depth over a kit with a faint halo) that failed before.

**Added: 2D characters in 3D shots turn to the camera like the sprites of Octopath or Paper Mario.** A cast entry of a 3D Series shot with `heading` (degrees against the first camera or `toward|right|away|left`) or `walkTo {x, z}` with `walkSpeed` (1.2 m/s), `walkAt` and `lightTint` is drawn as a flat figure that shows the walk or idle sheet of the angle between where it looks and the camera (front, three-quarter, side, back; the left is the mirror unless the kit drew it as `side_r`, with 10° of hysteresis, a 0.12 s crossfade between sheets, a missing direction takes the nearest), plays its walk by the ground it covers (a cycle is two steps of 0.75 m), is unlit and tinted by the key light, is hidden by the set and its props (real depth test), and stands to speak (lip-synced on a sheet with a `mouth` anchor, else its talking pose); the check warns `direction_sheet_missing`, `direction_sheet_no_mouth`, `mirror_flips_detail`, `walk_path_outside_room` and `walk_blocked_by_speech`; the script, the 3D cast part of the inspector and the `directional` binding of `world3d.scene.patch` carry it, and a figure without those fields is drawn as before. A Chromium CPU proof (`ui/scripts/directional-billboards-proof.ts`) renders an orbit, a walk that stops to speak, a fade and an occlusion with a five-direction synthetic kit.

**Added: a painted plate can be the back wall of a metric room (`walls: {file}` + `stage`), with the floor in front made of the plate's own floor rows.** `scene3d.room.put` builds an unlit card, floor strip, baked side walls and ceiling and cut-out props (alpha masks with real depth) so the 3D shot at the plate's camera equals the plate (mean difference 0.03/255); `camera.lensShift` is a new optional camera field (absent: nothing changes, so `RENDER_RECIPE` stays), `scene3d.room.paint` with a picture swaps the plate, and a shot that moves the camera past the room's `range` warns `camera_breaks_plate`.

**Added: the twelve-pose walk, five directions and `characters.animation.make_set` (the base for characters that move in a 3D set).** The catalog gains `walk-12` (side), `walk-front`, `walk-front34`, `walk-back34` and `walk-back` (twelve poses at 12 fps, a 6 x 2 sheet) and `idle-side`, `idle-front34`, `idle-back34`, `idle-back`; custom animations take up to 12 poses in the views `bust`, `front`, `side`, `front34`, `back34` and `back`; each animation of a kit carries `motion` (`walk` | `idle`) and `dir` (`side` | `front` | `front34` | `back34` | `back`; deduced from `view`, `group` and the id when missing, and the left-facing versions are these sheets mirrored at render time, never generated). One resumable server job makes the sheets a character lacks in turn (`POST /api/v1/character-kits/animations/make-set`, MCP `characters.animation.make_set`, Wizard `make_character_animation_set`, the button «Crear andares completos»), taking the neighbouring direction's first pose as a second reference and the same one-shot approval; the sheets of a long cycle also pass `figure_height` (±3 %), `repeated_poses` (at most two cells in a row) and `direction_mirror` (not the copy or the mirror of another direction). `enterGait: "walk"` plays the approved `walk-12` before `walk`. Identity between directions with real Qwen is not validated yet.

**Added: a 2D person's size now comes from the plate's perspective, not from the framing alone (`series.location.stage.set` / `.check`, cast `depth` and `heightM`).** Series 2D sized the cast only by the framing (a `wide` figure was about 58 % of the frame with its feet at 94 %), so in an interior with a 2 m door at 62 % of the frame an adult in the foreground was drawn smaller than the door. A location can now carry `layout2d.stage` `{horizon, ref: {baseY, heightPct, heightM}, floorTop?}` (measured once, by looking at the grid `series.location.stage.check` draws over the plate, with a cheap horizon guess and the camera height the numbers imply) and a `wide` or `two` cast entry takes `depth` (0 far to 1 near, default near) and `heightM` (default the character's `layout2d.heightM`): `height = h / ref.heightM * ref.heightPct * (feet - horizon) / (ref.baseY - horizon)`, so Bigman (1.4 m) stands at 0.78 of Lucky (1.8 m) at the same depth and a shorter person further back stays in proportion. `medium` and `close`, busts, a manual `transform` and perched characters keep their placement; without a stage nothing changes (compiled documents are identical). The script check and `series.shot.update check: true` warn `figure_scale_off` (a figure under 0.75 or over 1.35 times what the perspective gives) and `stage_missing` (a plate with people in wide shots and no calibration); only the 2D shots of a located stage render again. Same operation in Series Lab's location panel, MCP and the Wizard.

**Added: TRELLIS.2, an optional official Microsoft image-to-3D generator.** Advanced > Install TRELLIS.2 builds an isolated Linux/CUDA 12.4 runtime (NVIDIA 24 GB, Ampere to Hopper) that the normal Install and the central start-up never load; Settings > Model Visibility > 3D shows it as not installed until the runtime exists and downloads the pinned weights (they include gated DINOv3 and RMBG-2.0) only on an explicit click, and a generation is refused before the queue unless both are ready; the default 3D and image models do not change (`docs/development/TRELLIS2.md`).

**Docs: the FLUX 3 / Drama 3 operator runbook and the Tools, workspace-folder, Director and Series assembly guides now match the code.** `docs/generation/FLUX3_DRAMA3.md` documents the warm runtime, the memory cgroup, the 15-minute stall and cancel-while-loading; the Tools guide documents `image.remove_background` (`auto` skips a PNG that already has transparency); the workspace-folder tools are told apart from `collections.*`; Repeat `wait: false`, take ranges with 16-clip assembly blocks and the `series.shot.voice` result fields are listed (Cursor PR #1161).

**Fixed: a superseded `scene3d.room.paint` can no longer overwrite the pictures of the newer one.** Two overlapping paints of the same room wrote the same `rooms/<name>/<surface>.png`, so the older job woke up after the newer had published and left its own pictures under the newer look's fingerprint (a later rebuild then baked the wrong look). Each request now writes to `rooms/<name>/.paint-<fp>/`, skips processing once it is no longer the room's current paint, and moves its pictures onto the canonical names only under the store lock while it still owns the room (Cursor PR #1164).

**Fixed: a production GPU render of a metric box room no longer paints the studio floor over it.** `stageRoomBox` wrote `floorStyle: 'none'` only when the document already had an `environment`; cinema templates such as `two-shot` have none, so the compiler treated the shot as a painted set (a `backdrop` floor plus a giant background plane). It now always sets the environment, as a mold room does (Cursor PR #1155).

**Fixed: a production GPU render of a metric box room now mounts the room.** `resolve_media` keeps the built GLB on `background.file` beside `background.roomBox`, but the Video 3D production compiler passed only the spec to `stageRoomBox`, so no `room-box` slot was created and the camera looked into an empty interior (the CPU preview still painted a checkered floor, so it failed silently). The compiler now joins `file` to the spec (Cursor PR #1154).

**Fixed: a voice-band retry that never speaks no longer deletes the line's recording.** A recording outside the kit's pitch band is spoken again onto the same wav, and each empty seed discarded that file, so a later render could lose the only take and fail with `speech_empty`. The previous take is now copied aside first and put back when none of the three seeds speak; the line keeps it with `voice_out_of_band` (a first-ever line that never speaks still fails with `speech_empty`) (Cursor PR #1153).

**Fixed: applying the same Series shot card with the same inputs no longer overwrites the scene a person edited in Video 2D.** `series.shot.card.apply` rewrote `<series>-<episode>-<shot>-card-<card>.scene.json` with a fresh compile before noticing it already had the take (`reused: true`), so mouths, timing and layers drawn in Video 2D vanished and the scene no longer matched the take's MP4. It now looks for the take first and only writes the scene when the take is new or the file is gone; other inputs still replace it (Cursor PR #1150).

**Fixed: `systemd-run` no longer inherits the FLUX 3 / Drama 3 engine's conda `LD_LIBRARY_PATH`.** The confined runtime handed the engine environment to `systemd-run` itself, so the system binary loaded the conda `libcrypto` instead of its own and could die at start-up with a shared-library error. `systemd-run` now gets the server's session environment (as the probe does) and ComfyUI receives the engine environment through `/usr/bin/env -i`; the PID, `runtime.json` and the orphan sweep are unchanged. The scope carries a fixed description, because systemd would otherwise name it after the command line and keep the engine environment (API keys among it) in `systemctl --user show` and the user journal (Cursor PR #1146).

**Fixed: an inpaint or mask preview no longer shares the GPU with a warm FLUX 3 / Drama 3 runtime.** `ensure_sam_running` evicted the idle creation runtime only when it started SAM; a live SAM service (whose `/health` stays `available` after the model unloads) skipped it and then reloaded onto ~50 GB of resident ComfyUI weights. It now evicts before returning a live service too; a job that is already sampling is unchanged, and a missing SAM install touches nothing (Cursor PR #1143).

**Fixed: cancelling a Studio SFX job that is already generating no longer pretends the GPU is free.** Standalone MMAudio never entered the WGP task stream, so it never flipped `producing` and Cancel published `cancelled` during the non-cooperative sample; SFX now marks producing before `video_to_audio` (and `mark_producing` is atomic with the cancel check), so the job stays `cancelling` until the worker releases it (Cursor PR #1141).

**Added: box rooms are never flat any more: they wear procedural materials, and `scene3d.room.paint` repaints them with the image model.** `scene3d.room.put` now gives the floor, walls, ceiling, door and trim a deterministic, tileable material chosen from the words of the spec (eleven, drawn with numpy: plaster, concrete, boards, parquet, metal and riveted steel, tile, carpet, brick, stone, linoleum), each at its real metres per repeat, and builds skirting, a cornice, door and window frames, raised door panels and a handle, with a small self-lit share so no wall goes black. `scene3d.room.paint` (MCP, `POST /api/v1/scene3d/rooms/commands` and the Wizard action `room_sets`, polled with `scene3d.room.paint.status`) asks the project's Qwen Image 2.1 for a seamless floor, walls, ceiling and trim and a front view of the door in the background, heals each wrap with the `location.set3d` inpaint pass and edge-blends what is left; a surface the model cannot paint keeps its procedural material and the status says so. The same room, words, style and seed ask nothing twice, and a repaint renders again only the Series shots standing in that room (`roomLook` in the render fingerprint). See `docs/3d-video-compositor/HOWUSEIT.md` (Box rooms).

**Changed: ten Series presence effects are drawn with Three.js, not 2D vector paint.** `anime_aura`, `shield`, `fog`, `smoke`, `dust`, `stars`, `aurora`, `bubbles`, `embers` and `meteor_shower` are now noise-shader and instanced-particle passes on an orthographic WebGL stage (volumetric smoke and fog, an aura that wraps its figure, a hex-skinned shield, nebula and glinting stars, soap bubbles, aurora curtains, flaming meteors) with the same ids, parameters, class and default duration, the same frame giving the same pixels, 22-54 ms per 1280x720 frame for two of them on the CPU, and the old 2D painter when WebGL is not there; see `docs/development/SCENE_EFFECTS_AND_MCP.md`.

**Changed: a Series screen effect with no `duration` or `size` now lasts and covers what its kind needs.** An aura that a script wrote without a duration lasted 1 s and drew small (the owner's review of the queued shorts called it "cutre"). `app/shared/scene_effect_classes.json` classifies the 56 effects as `presence` (aura, shield, light, weather, grade: lasts the shot, covers the person it names or the whole screen) or `hit` (impact, burst, flash, beam: 0.25–1 s, sized to the framing). What a script writes is kept as it is, and a layout saved with its `duration` written out compiles as before; only an omitted value changes, so such a shot renders again with the new look. A normalized layout now leaves `duration` out when the script did (it used to store 1). `check` warns `fx_presence_too_short` for a presence effect given under 2 s in a shot over 4 s (it does not block). The guide's «keep effects off faces» is now «put an aura, shield or light on its person; hits stay off faces». See `docs/development/SCENE_EFFECTS_AND_MCP.md`.

**Fixed: screen effects no longer end in a box.** An audit (`node scripts/fx-footprint-audit.mjs`, in CI as `scene-fx-footprint.spec.ts`) paints every catalog effect alone in Chromium with and without WebGL and measures paint that stops flat at its own rectangle. It found `bubbles` and `stars` (a field the shape of a rectangle: now it thins out toward an ellipse), `aurora` (bands cut at both ends: now they fade), the 2D `energy_beam` (flat far end), `fire` and `tornado` (the 3D sheets faded over too little of their card, so the sprite stood on a straight line) and `scanline` (a box of lines inside the picture: it now covers the whole frame like the other grades, `size` the pattern height). Effects that were already clean keep their look. See `docs/development/SCENE_EFFECTS_AND_MCP.md`.

**Added: a voice cleanliness gate, so a hissy or rumbling take is spoken again.** Voices made with Drama `voicedesign` came out with a noise floor of -47 to -55 dBFS and a rumble under 100 Hz ("speaking too close to the microphone"); clones of a clean VoxCPM2 reference measure -93 dBFS. The server render now measures the raw take of every line (`services/voice_cleanliness.py`, numpy only): noise floor (5th percentile of 50 ms frames), SNR and the 40 to 100 Hz share. A take over -60 dBFS, under 45 dB or with 35 % bass is spoken again like an out-of-band take (3 seeds); the cleanest is kept and, if none is clean, the render goes on and the item warns `voice_unclean` with the numbers and the remedy (design the reference with VoxCPM2, clone it with `drama3_base`). A clip under 1.5 s or without a pause is `inconclusive`: never retried, never rejected. `qa.speech` returns the same `cleanliness`. Recordings already made are reused as before. See `docs/character-kits/HOWUSEIT.md` (Voice band).

**Changed: Qwen Image 2.1 Turbo (`qwen_image_21_turbo`) is the default image model of the app and of the internal pipelines.** Productions and their style presets, the Character Creator animation job, game assets, the Lips Creator plan and new production profiles now start on it, with its 8 steps, CFG 1 and no negative prompt (`generation.image` refuses one, so the game, animation and Lips paths send none); the image selector and the character pickers prefer it once installed and keep the base `qwen_image_21` when only that is installed. Cards of 10–16 GiB keep the Q4 GGUF of the base (no quantized Turbo exists). An explicit model or step choice, saved productions and saved profiles are untouched.
**Fixed: a character-made sheet no longer plays over its own character's voice either.** The guard of the previous fix covered only the `expression` group, so full-body sheets made with `characters.animation.make` (group `custom` or none, e.g. `determined-full`) and gestures still hid the speaker's mouth and left the protagonist mute and staring; now every approved animation but a `cycle` and `walk` is moved before the line, into a silence, or dropped (`allowDuringSpeech: true` opts out), the window is measured as the compiler plays it (one pass; 2.5 s only for an expression), and the `character-reaction` warning uses the same criterion.
**Fixed: an expression no longer plays over its own character's voice.** Expression sheets have no lip-sync, so a character that spoke while its `animation` expression played kept a still mouth. When the server renders a shot it now moves an expression whose window overlaps a line that same character speaks: right before its first line (0.2 s before), else into its first silence of at least the expression plus 0.4 s, else it drops the expression with a non-blocking `expression_dropped_during_speech` (`expression_moved_for_speech` says from and to). The warnings are on the render job's item. A character that listens, a gesture or cycle, and a shot without recorded lines are untouched; `allowDuringSpeech: true` on the animation opts out; saved scripts are not changed. `series.shot.card.apply` of a `character-reaction` card warns `expression_during_speech` when the character speaks in the shot.

**Added: a metric box room, so a full-body interior shot stands on a floor at real size.** `kind: "room"` with `size: {w, d, h}` in metres and no `mold` builds an open box (the mold rooms are unchanged). The floor is y = 0, the open side faces the camera, a door defaults to 0.9 × 2.0 m and the ceiling to 2.6 m. The wide frame is `app/shared/room_box_camera.json` (eye 1.6 m, field of view 48). A Series `kind: "3d"` shot names `set` and each person `at` (`{x, z}` metres, or `near`, `mid`, `far`); a person outside the floor, on the door or on furniture is an error, and a location that already has a mold room is not merged. `scene3d.room.put` and `scene3d.room.get` (MCP, `POST /api/v1/scene3d/rooms/commands`, and the Wizard action `room_sets`) store and read the room plus a flat-colour placeholder GLB. Painted textures stay on a production `spec.sets` entry. Without the new shape, sets and scenes behave as before. See `docs/3d-video-compositor/HOWUSEIT.md` (Box rooms).

**Fixed: an expression sheet matches the snapped pose, and stays up long enough to read.** In a medium or close shot the sheet was sized from the pose before the edge snap, so it was smaller and lower than the figure (a both-sides bust went from scale 1.22 to 1.855, and the sheet stayed at 1.22). The sheet now uses that final transform, centered on the character, with no extra zoom. A face sheet on a tall pose is the head only. An expression with no duration lasts at least 2.5 s and fades in and out; an explicit duration under 1.5 s warns `expression_too_short` and is still played. Gestures and cycles keep their own timing.

**Added: a voice band, so a screechy take of a typed character is spoken again.** A kit voice may store `voiceType` (`man`, `woman`, `child`, `robot`), `pitchBandHz`, `maxBrightness` and `maxCentroidHz`. With none of them, recording is unchanged (`pitch_out_of_range` still only warns). With any of them, the server render measures each take and retries one outside the band, up to 3 seeds; if none lands inside, it keeps the best take and warns `voice_out_of_band`. A man whose median pitch sits in the woman register is retried even inside a custom band. Defaults are in `app/shared/voice_bands.json`. `POST /api/v1/character-kits/library/kits/{kit_id}/voice-band` is the one operation behind MCP `characters.voice.band` and the Wizard's `set_voice_band`. A bad value is HTTP 400. See `docs/character-kits/HOWUSEIT.md`.

**Fixed: applying a card on a language version no longer rejects a take a person approved in Series Lab.** `series.shot.card.apply` superseded earlier takes of the same scene using only that version's `approvedAttemptIds`. A take made for English and then approved with Series Lab's Approve (which stamps `shot.approvedAttemptId`) was treated as an unapproved candidate on the next English apply: `reject_shot_render_attempt` marked it rejected and cleared the original approval. The new take stayed a candidate, so the episode lost the take the person had kept. Supersede now leaves alone a take approved in any language.

**Added: `series.shot.card.apply`, a whole Video 2D card as a Series shot's take in one call.** Putting a card (`walk-cycle-sheet`, `walk-two-pose`, `walk-toward-camera`, `walk-follow-back`, `walk-behind-foreground`, `character-reaction` or any card of `scenes.templates.catalog`) on a shot took five steps by hand (find, compile, edit, export, import and approve), and an agent never did it. `POST /api/v1/series/{series}/episodes/{episode}/shots/{shot}/card` is the one operation behind the MCP tool and the Wizard's `apply_series_shot_card`: it binds the card's character slots to the shot's people (pose pictures, or for the sheet cards the character's APPROVED animation sheet, with the words of the script check for a pending or rejected one) and its background to the shot's plate, compiles it with the code of `scenes.template.compile` at the series frame and as long as the shot, lays the shot's recorded lines into it as speech and subtitles, saves the scene as `<series>-<episode>-<shot>-card-<card>.scene.json` (opens in Video 2D; a second apply replaces it), exports it with `scenes.video2d.export` and imports it as a new candidate take. The same inputs find the same take; `approve: true` approves it only in «Modo un solo disparo» and never over a take a person approved. An export that is not ready after 60 s answers `exporting` and the same call finishes it. Nothing changes for shots and commands that do not use it. See `docs/character-kits/HOWUSEIT.md` §4.9.

**Added: «Modo un solo disparo», so an agent can approve a character's animation and a whole request can finish without a person.** Settings › Services has a switch (`agent_autonomy`: `review`, the default, or `one_shot`; stored through `PUT /api/v1/services-config`, which now returns it). Off, nothing changes. On, one operation, `review_kit_animation`, lets an agent approve or reject an animation of a saved character from every door: MCP `characters.animation.review`, Ask to the Wizard `review_character_animation` (both through `POST /api/v1/character-kits/animations/review`) and the make job's new `autoApprove`. In `review` mode they answer an error that says to approve it in Characters › Animaciones. The review is stamped on the animation (`reviewedBy` person or agent, `reviewNote`, `reviewedAt`; old data without them stays valid), a rejected animation keeps its poses for a remake, an agent never overturns a decision a person gave, and the card shows «aprobada por el agente» with the note as its tooltip; Aprobar and Rechazar take it back. `characters.animation.make` / `make_character_animation` accept `autoApprove`: after joining the sheet the job reads the PNG back and approves it only if the automatic checks pass (cell count and size, filled cells, clean alpha, silhouette, ground line, scale spread and measure, tolerances in `services/character_animation_checks.py`, measured against 57 real Qwen sheets); otherwise it stays pending and the job reports `autoApproved` and the failed `checks`. The `services config` characterization golden gains the `agent_autonomy` key. See docs/character-kits/HOWUSEIT.md.

**Added: a Series shot can play a kit animation (walk, gestures, anime expressions).** A `layout2d.cast` entry of a script takes `animation`: an id of the character's Character Kit (`wave`, `angry`, `happy`, `walk` or one of the author's own) or `{id, at, duration, loop}` (seconds inside the shot; `duration` defaults to one pass of the sheet, `loop` to the sheet's own). While it plays, the sheet takes the pose's place at the pose's height and ground line, drawn as the Video 2D `walk-cycle-sheet` and `character-reaction` cards draw it, and the pose, its mouths and its eyes are hidden until it ends. `enterGait: "walk"` now uses the kit's approved `walk` sheet for the whole entrance (same slide and pace, no body bob, one cycle per two `enterStep`s so the footfalls still land on the feet, mirrored when the character enters against the way the sheet looks); a kit without an approved `walk` sheet keeps the bob, and the check warns `walk_sheet_not_approved`. Only an approved sheet can be played: the script check (and `series.shot.update`) refuses a pending or rejected one with «approve it in Characters › Animaciones». A Video 2D `sheet` sequence gained two optional fields, `start` (the scene second it plays from) and `mirror`; scenes without them paint as before. Scripts without `animation` and kits without a walk sheet compile to the same scenes.

**Added: a Series shot can play a kit animation (walk, gestures, anime expressions).** A `layout2d.cast` entry of a script takes `animation`: an id of the character's Character Kit (`wave`, `angry`, `happy`, `walk` or one of the author's own) or `{id, at, duration, loop}` (seconds inside the shot; `duration` defaults to one pass of the sheet (an expression holds at least 2.5 s), `loop` to the sheet's own). While it plays, the sheet takes the pose's place at the pose's snapped size and ground line, drawn as the Video 2D `walk-cycle-sheet` and `character-reaction` cards draw it, and the pose, its mouths and its eyes are hidden until it ends. `enterGait: "walk"` now uses the kit's approved `walk` sheet for the whole entrance (same slide and pace, no body bob, one cycle per two `enterStep`s so the footfalls still land on the feet, mirrored when the character enters against the way the sheet looks); a kit without an approved `walk` sheet keeps the bob, and the check warns `walk_sheet_not_approved`. Only an approved sheet can be played: the script check (and `series.shot.update`) refuses a pending or rejected one with «approve it in Characters › Animaciones». A Video 2D `sheet` sequence gained two optional fields, `start` (the scene second it plays from) and `mirror`; scenes without them paint as before. Scripts without `animation` and kits without a walk sheet compile to the same scenes.

**Fixed: a memory shortage kills or slows the FLUX 3 / Drama 3 runtime, not the server.** On 2026-10-16 `systemd-oomd` killed the whole `hocus-latencia-42072` unit because Drama 3 (about 42 GB of RAM, ComfyUI pins up to 57 GB) lived inside the server's cgroup. On Linux with a systemd user manager the runtime now starts as `systemd-run --user --scope --quiet --collect -p MemoryHigh=H -p MemoryMax=M`, in a cgroup of its own: `MemoryMax` is `creation_runtime_memory_percent` of the physical RAM (80 % by default, held between 30 and 95, 0 turns it off; settable through `PUT /api/v1/services-config`) and `MemoryHigh` is 90 % of that, so the kernel throttles and reclaims (slower) before it kills, and a kill lands inside that cgroup. Windows, macOS and Linux without a systemd user manager run the plain command as before, with one log line saying why. The scope lives outside the server's cgroup, so `creation_models/runtime.json` records the runtime and its server and a new server (at import and before it starts a runtime) stops a runtime whose server is gone. A runtime killed with SIGKILL (exit -9/137, or an `oom_kill` in its `memory.events`) now fails the job with an honest out-of-memory message and is never reused. `runtime_status()` also reports `confined` and `memory_max_gb`; the log says `runtime confined: memory.max ...` once the kernel holds the limit, or `NOT confined` if it does not. `MemorySwapMax` and the pinned-memory flags are untouched. The scope also gets `MemorySwapMax=0`: past its limit the runtime is stopped by the kernel instead of thrashing the swap shared with the server and your other programs.

**Fixed: a hung FLUX 3 / Drama 3 runtime no longer holds the GPU for an hour.** The creation runtime now stamps every line it prints. While a prompt is pending and the runtime has printed nothing for 15 minutes (a prompt takes 70-158 s on Drama 3, 323 s at worst), the runtime is stopped and the job fails with "The creation runtime made no progress for 15 minutes and was stopped; try again". Time a warm runtime sat silent before the prompt does not count. The one-hour limit and the cancel path are unchanged.

**Changed: the FLUX 3 / Drama 3 runtime stays warm between jobs.** Every creation job used to start a new ComfyUI process and kill it at the end, so each Drama line paid the process start and rebuilt the 6 GiB GPU expert cache and the ~40 GB of INT8 weights in RAM (226 starts for 226 prompts in one production). Now a successful job leaves the process running for `creation_runtime_idle_seconds` (300 s by default, 0 restores the old stop-at-once; settable through `PUT /api/v1/services-config`) and the next job of the same family (`drama3_*` or `flux3_*`) reuses it. A failure, a cancellation, a dead process, a failed health check or a job of the other family restarts it. Because the warm process holds about 50 GB of RAM and VRAM, every other GPU-lane owner (WanGP models, H3, a local CUDA LLM, GPU audio analysis, UniRig, Hunyuan3D, Video 3D GPU renders) and the manual `release-model` stop it first, and so does starting the SAM service; CPU-lane work such as `qa.speech` does not. `runtime_status()` reports `{warm, family, idle_seconds_left}` and the log says `runtime kept warm for N s` and `released after idle`.

**Fixed: a fade no longer leaves the next shot's picture one frame behind its sound.** The fade trims the outgoing picture to a whole frame, and a clip that lasts an exact number of frames but whose length ffprobe prints with six decimals (26/24 s is `1.083333`) was rounded down to the frame before, so every later shot of the join kept that frame of lag. The rounding now tolerates that print noise (a thousandth of a frame) and still never ends after the sound. Found by Grok's review of the day's merges.

**Fixed: `qa.export` no longer calls a dark picture black.** A black frame is near zero on every channel (the brightest channel at or under 12/255), so a dark-blue or dark-gray card is an informational `dark` note and does not change the verdict. A real black gap is still a `black` warning.

**Fixed: cancelling a job that is still loading its engine returns immediately.** A retake cancelled while Drama 3 (or any queued engine) was still starting stayed `cancelling` until that load finished, so the caller waited through the whole startup (74s on one retake). Cancel now marks the job `cancelled`, drops its queue slot and signals the worker without waiting for the load. The worker does not start sampling. A job that has already started producing still stays `cancelling` until the worker releases it.

**Fixed: `image.remove_background` in auto mode no longer segments a PNG that is already transparent.** When at least 1% of the pixels have alpha below 250, the operation copies that picture to the result (named like a cutout) and records `background_already_removed`. An opaque picture, and an explicit U2Net or screen request, still run as before.

**Fixed: a character kit can store a Drama 3 voice, and Series regenerates a line with it.** `drama3_base` is a clone preference (recording plus its exact transcript, no speaking style). `drama3_voicedesign` is a designed voice (`voiceId: "design"`, optional direction, no recording). Series `produce` and a line retake send the same `generation.speech` command Studio uses, including the `[language: en|es]` hint. The default new voice stays VoxCPM2.

**Fixed: an approved take's `startTimeSeconds`/`endTimeSeconds` is applied when the episode is joined.** The assembler used the whole file, so a trimmed range came out longer than the plan. A range that is present and inside the file is cut first (frame-accurate picture, the sound on the same times, the source frame rate); a take with no range, or a range that is already the whole file, is joined unchanged. A range that runs backwards, or starts past the end of the file, is refused; an end past the file (a new attempt carries the shot's planned length) means "to the end".

**Fixed: a finished Director run with no live job can be edited, and Repeat can answer at once.** `POST .../clips/{n}/rerun-video` waits for the whole clip by default (the Studio review reads the new take from that reply); a client that cannot hold a request open that long sends `"wait": false` and gets 202 with the same `filename` and `clip_index` fields (`filename` is null until the clip exists) while the clip finishes in the background. Before, a client that gave up after a minute left the run saying `completed`, and every later edit answered "Pipeline is still active" with no hint why. A run that is already completed, failed or cancelled blocks a new edit only while a job is actually running, and that 409 names the job and the stage. Two edits at the same time are still refused.

**Fixed (defence): a Video 2D export no longer ships silent black frames.** Exports at `final` could contain 1 to 6 frames of exact black (RGB 0,0,0) at random places (36 of 87 shots of one chapter), and the headless page never reported an error. The cause is inferred, not reproduced: a canvas that is lost reads back as transparent black. The page now reads every frame back, repaints one whose alpha is zero everywhere (on freshly allocated canvases) and stops the export with the frame time if it stays blank; it also reuses its two supersample canvases instead of allocating two new ones per frame. The server checks the rendered PNGs before the encode and fails the task instead of encoding black frames. A fade to opaque black is not affected. The renderer-device policy is unchanged.

**Fixed: assembling a long episode no longer runs out of memory and takes the service down.** One ffmpeg filter graph kept a decoder and its frames for every clip it joined (about 75 MB per 1080p clip, more with transitions), so the 90-shot Profesion episode exhausted a 62 GB machine and the kernel killed the whole service. A join of more than 16 clips is now cut into balanced blocks from one plan and the blocks are joined by the same filter, so the held tails, dissolves, fades, the final length, the frame count and the sound position are the single pass's (the 90-clip join peaks at 2.7 GB instead of 8.8 GB, and 2.9 GB instead of more than 14.5 GB when the episode has transitions). The filter chain no longer re-stamps the picture between two dissolves, which had doubled the frames ffmpeg buffered. ffmpeg children now ask the kernel to stop them before the server, and an ffmpeg stopped for lack of memory fails the job with "Out of memory while assembling..." instead of an opaque error and a harder retry.

**Fixed: a `fade_black` or `dip_white` transition no longer shifts the next shot's sound up to a frame late.** The join that renders a fade took the longer of the picture (whole 24 fps frames) and the sound as the length of everything before it, so the narration after the fade sounded up to 41 ms late (50 ms on Profesion, which the sound check refused). The outgoing picture now ends on a whole frame at or before the planned join, so the sound decides where the next shot starts.

**Fixed: the last burned subtitle of a line is never a lone word or a flash.** The two-line limit left "ellas?" alone at the end of an 85-character line for about 0.4 s. The last cue now has at least 3 words and enough of the line to stay up 0.8 s: words move across from the cue before it, back to the nearest clause end when there is one.

**Added: MCP can create and list workspaces (`workspaces.create`, `workspaces.list`).** An agent could not make the workspace its tools take as an argument and waited about two hours for one to be created by hand. The tools call the same routes the UI calls, with the same name rules; creating an existing name returns it unchanged, so a retry is safe. They are in the series and game profiles.

**Added: optional local FLUX 3 Klein and Drama 3 generation.** FLUX 3 distilled
INT8 provides text-to-image and editing with up to ten images. Drama 3 INT8
provides speech generation and single-reference voice cloning, including English
and Spanish hints. The models use the native generation queue, tasks, cancellation
and workspace metadata through an isolated, pinned ComfyUI runtime installed from
Pinokio's Advanced menu. The guide documents account access, memory needs and the
current feature limits; existing WanGP and MiniMax H3 environments stay separate.

**Fixed: an inpainted picture keeps the transparency of its source.** A PNG with a transparent background that was inpainted with a mask came back with that background as opaque grey: the app flattens a guide with alpha onto grey before the engine, and the engine returns plain RGB. After the job the source's alpha is put back on the same file: exactly the source's outside the mask, opaque inside the edited region, with the grey taken out of soft edges; the sidecar records `alpha_restore`. A JPEG output, an opaque or RGB source, an outpaint, or a picture of another shape are left as the engine wrote them.

**Fixed: `characters.rig.flat` with a `poses` filter that leaves out the base no longer answers `missing_base`.** The blink and the shared mouths come from the base, so an approved base is now rigged together with the poses asked for (the same rig as before, from its recorded original). The error stays for a kit that really has no base.

**Fixed: the blink frame closes the iris of three-quarter faces.** With the eyes looking aside, the iris sits at a corner of the white and a closed lid left it (and its highlight) showing on small faces. The face landmarks' outline of each eye now adds the iris and pupil to the part that is covered; on the real poses of one chapter the cover grew 18-29% where this happened and 0-3% elsewhere.

**Fixed: making a character animation from the Character Creator, the MCP or the Wizard no longer stops after the first pose.** The job keyed the first drawn pose but then said "studio.key returned no file", because it read the tool's reply as a finished generation instead of a keyed picture. It now takes the keyed file from the reply, goes on with the other poses and saves the pending sheet.

**Fixed: inpainting and outpainting accept a source or mask PNG with an alpha channel, and an edit without `model_mode` uses the model's default method.** A PNG made by the app's own Compose tool carries an alpha channel and made the job fail in its first stage; the picture is now flattened before the job is admitted (a mask onto black, a source onto grey; the original file is not changed). Leaving `model_mode` out of an inpaint or outpaint request was refused even though the schema says the default is 0; it now runs the model's default method.

**Fixed: an image-to-video clip no longer loses its last frames when the model's audio is shorter than the picture.** With a start image the final audio step cut the finished video to the generated audio: LTX clips came out 49 -> 45 frames and H3 clips 226 -> 222, so Series and Director shots ran a little short and the Blend assembly drifted. The audio is now padded in both branches and bound to the end of the picture (rounded up to the next millisecond), so the clip keeps every frame the model made; text-to-video was already correct. This patches the vendored `shared/utils/audio_video.py` (one filter option and a `-t` bound).

**Added: Blend "Insert" mode now does what its label says.** Insert adds new footage between the two clips and keeps both whole, so the result is Clip A + the transition + Clip B. Until now the mode was only stored: the server always overlapped the clips (A + B - overlap) and the Transition Duration slider was never sent. The transition now starts on A's last frame, lands on B's first frame and is as long as the slider (the length snaps to the model's frame schedule, 17 frames at least); the motion-prefix, motion-suffix and hint controls do not apply to Insert and are not used. The API takes the length as `transition_sec` (an old caller that only sends `overlap_sec` keeps working). Overlap mode is unchanged.

**Fixed: a scripted Series video is remade when its named end frame is replaced in place.** The clip is interpolated to `video.end`, but only the start frame's pixels were compared, so overwriting the end image kept the old clip. The end file's pixels now count too (carried from Cursor #1119, reworked). Clips made before this, and shots with no named end, are never remade because of it: nothing regenerates after the upgrade.

**Fixed: a Blend now comes out exactly as long as the overlap it announces.** The finished Blend was 0.32 s short (no motion prefix) or 0.44 s long (the default mode) against "A + B - overlap": the engine dropped 8 landing frames off every transition and the motion-prefix frames were counted twice. Blend transitions are no longer trimmed at the tail, and the prefix and the generated length are sized together so the transition has exactly the overlap's frames. When the overlap is too short for the prefix plus the model's 17-frame minimum, the motion prefix is shortened (or dropped in favour of a single start frame) instead of lengthening the clip. Insert mode is unchanged.

**Fixed: Outpaint on the legacy LTX path now fails clearly when its IC-LoRA cannot be downloaded.** Without that LoRA file (offline, a failed download, a full disk) the legacy path only printed a warning and carried on, so the job spent the GPU time and published an unrelated picture as "Done". It now stops with "Legacy Outpaint IC-LoRA ... is unavailable", like the official stack already did.

**Fixed: a finished Director run can be edited and deleted at once, without waiting for the video model to unload.** A run already said `completed` while its worker was still unloading the H3 model, and for 1-6 seconds every edit (prompt, tag, Repeat, rerun, rejoin, repair) answered "Pipeline is still active" and DELETE said "still running, stop it first". The worker now leaves the registry before the unload, which only touches the model under the GPU lock.

**Fixed: the owner's pending pull requests, in one go.** Series: a line's delivery (`emotion`, `delivery`) now
reaches the voices that take a direction (VoxCPM2 references and Qwen3 presets) and changes the recording only then;
the library's `natural` placeholders are not a direction. A 2D shot that shows the picture of the shot before it goes on
from that shot's camera (or frames a `detail` of the plate), a lone close-up shows its side of the room, and
`from_script` warns about the same picture twice in a row; an episode made before this regenerates nothing, because the
new neighbour fingerprint (take version 4) only counts for takes made from now on. A screen effect can run slower or
faster (`speed`), a 3D set can choose its light (a night street), and a sound effect job owns only the file it wrote.
Characters: a new pose goes on the screen its character was made on, an eyes hint keeps light hair out of the eyes and
both halves of an eye blink, `blink: false` is a hint per pose (transparent glasses), a kit keeps the whole animation
catalog (48 per kit; a full kit refuses a new one before any GPU work), the animations panel lists only models that
accept a picture reference, and a `jobs.wait` HTTP error ends the animation job instead of holding the GPU lock. Scene 3D
export hides an empty cast mark like an empty cutout, and MCP intent records survive a power cut.

**Fixed: a workspace cannot be deleted while a character animation is being made.** The new
animation job writes poses, keyed pictures, the sprite sheet and the kit into the workspace
folder, but it lived only in `.character-animation-jobs-v1` — not in `jobs()` or the busy
registry. Deleting the folder while a pose was being keyed (or the sheet saved) wiped the
library; `_workspace_dir()` then recreated an empty folder for the leftover worker. Delete
now waits for that job, the same way it waits for game produce or a Director plan. A
checkpoint a restart left as `running` still does not block.

**The Character Creator keeps your work, and its options are easier to judge.**
Leaving the tab (or the page) used to cancel the three options that were being
drawn and forget the name and description. The creator's work now belongs to a
session that goes on while you look at something else, and is saved in the
browser per workspace: coming back shows the name, the options and the pick, and
a reloaded page follows the image jobs that were still drawing. *Start over*
begins a new character. You can ask for 1, 2 or 3 options (3 by default; the
same count is used for a new pose). All the pictures are drawn first and the
backgrounds are removed afterwards, one at a time, so the keying no longer
interrupts the image model between pictures; as soon as you pick one, only that
one has its background removed (a drawn option you pick later is keyed then).
The options sit in a full-width row, and each opens large when the mouse rests
on it, when it is pressed and held on a touch screen, or when it has the
keyboard focus. Code: `characterCandidates.ts`, `characterCreatorSession.ts`,
`CandidateGrid.tsx`; the style prompts no longer leave `{screen}` unreplaced
(`replaceAll`), which made every graphic-novel run fail, and an option whose eye
white was cut away by its limits no longer makes `/rig-check` answer 500 (it
lost that option's "Ready for the rig" note).

**Six Video 2D cards for a figure that walks into a shot (candidates, for the
owner's review).** A cut-out figure that slides in with a bob shows legs that
never move. These cards hide the legs, or move them, instead of faking them:
`walk-follow-back` (from behind, waist up: the figure keeps its size and the
room comes toward it with parallax), `walk-toward-camera` (reverse tracking from
the front, the camera backs away), `walk-behind-foreground` (a whole figure in
profile crosses behind a counter or wall that covers its legs), `walk-shadow-first` (a
huge shadow crosses the wall, then the figure is already on its mark: cut on
action), `walk-two-pose` (a wide shot where a two-cell sheet of a
figure in profile, the stride and the legs together, changes cell every half step
over a contact shadow that beats, paced so the boots do not skate) and `walk-cycle-sheet` (a
sprite sheet of the gait, four poses by default, plays at the step's pace: with
`walk-two-pose`, the cards whose legs move). Profile figures walk the way they
look (`facing`). A figure held on screen takes `parallax: 0` with
`parallaxZoom`, so the camera move belongs to the room. A walk takes a whole
number of steps and a longer shot takes more steps, not slower ones. New
`walk` trait (derived from the card id, as `product` and `documentary` are),
walking words in the 2D search groups and a built-in `shadow` graphic. The
cards have no narrative twin, so they sit on the composer shelf; they stay
`candidate` until their real-asset renders are reviewed. Production shots
(`scene2d`) still reach only the `music-*` cards: giving Series entrances these
grammars is a separate decision (docs/development/VIDEO2D_TEMPLATE_MODEL.md).

**Small animations of a character (walk, gestures, anime expressions) and the cards that play them (candidates, for the
owner's review).** Characters › *Animaciones del personaje* makes, for a saved character, a few poses of the same figure joined
into a sprite sheet: `walk` and `run` in four poses of the gait (side view), `step` (two poses), `idle` and `jump`, `wave`, `nod`, `shake`, `point`, `shrug`, `bow`, `clap`, `cheer`, `salute`, `facepalm` and `think`, and eighteen anime
expressions in two poses each (`angry`, `surprised`, `sad`, `happy`, `embarrassed`, `scared`, `smug`, `confused`, `determined`,
`tired`, `love`, `disgusted`, `bored`, `worried`, `nervous`, `laughing`, `wink`, `pout`). Each pose is one Qwen picture made with the character's own picture as the identity reference, keyed on its
screen as it arrives; a failed pose stops the run and the retry keeps the ones already made, and one pose can be made again
alone. **One server job, three ways in:** the panel, any MCP client (`characters.animation.make`, `.status`, `.cancel`) and Ask to the
Wizard (`make_character_animation`, with confirmation) start the same job (`POST /character-kits/animations/make`, `GET .../jobs`),
so what an agent makes is reviewed in the app and a run survives a reload or a restart; nothing approves an animation but a person.
The sheet is built on the server (the poses cropped and scaled so the figure keeps its size by its height, the width of its legs (a gesture) or the size of its head (a bust, read with the face landmarks), boots on one line, torso centred) and the animation
joins the kit as `animations.<id>`, pending until a person plays and approves it. The catalog is
`app/shared/character_animations.json`; HTTP `GET /character-kits/animations/catalog`, `POST .../prompt` and `POST .../sheet`;
MCP `characters.animations` and `characters.animation.sheet` for an agent that makes the poses itself. New Video 2D card `character-reaction` (a figure on its mark plays
a sheet once or in a loop and breathes) next to `walk-cycle-sheet`; the walking cards that move the legs are `walk-two-pose`
(a two-cell sheet, one cell per half step, paced by the step so the boots do not skate) and `walk-cycle-sheet`, and the profile cards walk the
way they look (`facing`). New `reaction` trait and gesture/expression words in the 2D search groups.

**Fixed: the file link a finished 3D or rig job reports now works when the job ran in another workspace.** The `url` in `GET /api/v1/model3d/status/{id}` and `GET /api/v1/rig/status/{id}` was a bare `/api/v1/file/<name>`, which is looked up in the active workspace only, so a REST client reading a job that ran in a different workspace got a 404 from its own link (the MCP commands already added the workspace themselves). The job now reports `/api/v1/file/<name>?workspace=<workspace>` for local, simulated and Meshy/Hi3D jobs, on the full and the core server.

**Fixed: the NSFW switch now works for a LoRA that comes from a linked model folder.** `/api/v1/loras/nsfw-override` looked only in the primary LoRA folder, so a LoRA shown in the installed list because another install's folder is linked answered "LoRA not found". It now finds linked LoRAs too and keeps the setting in the primary folder (a linked install stays read-only), starting from a copy of the linked LoRA's own information so the row keeps its name, trigger words and preview; clearing the switch goes back to CivitAI's flag.

**Fixed: starting a second HocusPocus no longer kills the first one's rig job.** Several copies of the app (the live one, a worktree, a test or lent instance) can link the same `ckpts` folder, and each one used to end whatever rig worker was listed in the shared `ckpts/rig/jobs` the first time it looked at rigging, so a rigging job running in another copy failed with "exited with code -15" (for UniRig, after minutes of GPU time). Rig job files now live in the copy's own `settings/rig-jobs` folder, like the 3D jobs, and a restart only ends workers that this copy started (it checks the worker's request file, not only its name). The old shared folder is left alone, and the humanoid rig worker an interrupted run left behind is now ended on restart as well.

**Fixed: on the core server, the gallery shows picture previews again.** Core listed every image and video with a preview address that it did not serve, and the gallery tiles asked for a sized preview route that core did not have, so each tile showed a text placeholder after three retries (and the pickers of the Series and Wizard screens showed a broken image). Core now serves `/api/v1/outputs/thumbnail/...` for the outputs and for the Uploads view, with the same code as the full server.

**Fixed: on the core server, a web page from another site can no longer create, switch or delete workspaces.** The full server already refused browser POST, PUT, PATCH and DELETE requests that carry another site's `Origin`, but the core server (Apple Silicon and machines without a local AI recipe) did not. A page could send a plain-text POST to the local port and make a workspace folder. Core now installs the same check, from the same code, so the app, Pinokio's `https://<port>.localhost` address, other local tools and scripts without an `Origin` header work as before.

**Fixed: a song you queue in Story Lab is no longer marked interrupted by the next task screen that opens its workspace.** Queuing a song wrote its task through a private second task registry for the workspace folder. The first time anything else opened the shared registry of that folder, the queued song was treated as a leftover from a crash and flipped to interrupted. Queuing now uses the folder's one shared registry.

**Fixed: on the core server, the first Series plan or canon job of a workspace is no longer cancelled the moment it starts, and a workspace you delete and create again works.** The core server kept two task registries for the same workspace database. The first time the second one was built (for example when the planner made its first model call) it marked every running task of that workspace as interrupted, so the first plan job after each start ended with "was cancelled while waiting for remote". The registries are now one per folder, as on the full server, so the same fix lets a workspace deleted and created again with the same name answer its task routes instead of failing with an internal error.

**Fixed: producing the video shots of a script now starts their clips.** `series.episode.produce` asked the video tool for each scripted H3 clip and then looked for the job in the wrong place of the answer, so every take failed with "generation.video returned no job" and no scripted clip was ever made. It now reads the job from the receipt the tool really returns (`receipt.result.job_id`).

**Fixed: a script with video shots no longer makes the clip before checking the series may use it.** A video shot is an `imported_video` shot, but a new series allows `generated_video` only, so the clip was generated and its take refused afterwards. `from-script` with `check: true` now warns (`imported_video_not_allowed`), writing the script turns the method on for the series, and `produce` refuses before it composes the start frame or asks for the clip.

**Fixed: a finished Series H3 render is registered instead of marked failed.** The clip was named after its prompt, with spaces and brackets, which the Series asset path refuses, so every real shot failed after its GPU time. The render now names its clip `series-<shot>-<job>`, unique for each run.

**Fixed: a silent episode cut no longer stops the Series Lab from loading.** A cut with no sound stored a loudness of minus infinity, which the library saved as `-Infinity`; from then on every Series read of that workspace answered 500. The loudness is now stored as null, a non-finite number is repaired when the library is written, and a library saved by an older version loads again.

**Fixed: a Series render that a restart interrupted is shown as interrupted.** Its checkpoint kept saying running, so the recovery list showed it running and the series and its episode could not be deleted. It is now settled as interrupted (once). It still owns its episode: resume it (each unfinished shot gets a new attempt), or cancel or discard it, before rendering that episode again.

**Fixed: a known-series bible whose ids collide still ends as a draft you can review.** A small model that reuses one id for a character, a location and a fact made the ten-minute job fail while applying its own draft. Repeated ids now get distinct ones, and if the library still refuses the draft the job completes with `autoApplied: false`, the reason in `applyError` and the proposal kept.

**Fixed: a wrongly typed Director v2 plan field is refused with a 422.** `lyrics`, `clips` or `characters` that are not lists of objects used to create a plan job and fail inside it with a Python error (and again on every resume). The answer now names the field and no job is made.

**Fixed: a cancelled Story Lab generation can be resumed.** The resume route answered "Story generation resumed" and reopened the Activity row as queued, but nothing ran, because a cancelled job ignored every update. A cancelled generation now restarts from its last completed stage, like a cancelled Series plan, and its Activity row follows it; the Resume button after Cancel works. A late write from a stopped worker still cannot reopen it. A worker that is still writing `cancelled` keeps its claim until that write lands, and that write is ignored if Resume already left `cancelling`, so Cancel-then-Resume cannot be undone by the dying worker.

**Fixed: a generation in which WanGP skips every task now fails, with WanGP's reason.** When WanGP's validation refused every task of a job (for example a turbo model asked for the wrong number of steps) the job ended "completed", "Done", with no output, and the reason appeared only in the server log. The job now ends failed, and the job status, the Activity row and the failed card show WanGP's own text. A job where only some tasks are skipped, and others finish, is unchanged.

**Fixed: a protected Recast and the finished Outpaint no longer lose their last frames.** The ffmpeg pass that restores the people around a Recast target, and the pass that puts the source audio and pixels back on an Outpaint, ended the file when the audio ended. The video encoder still held the last 1 to 6 frames at that moment, so a protected Recast came out shorter than the clip WanGP made, and an Outpaint whose source audio was shorter than the picture lost more than a third of it in the worst case. Copied audio is now left alone, and re-encoded source audio is padded first, so it can only shorten a longer track, never cut the picture. Film grain and voice clone, which copy the picture and put an audio track back, no longer cut the picture to that track either. Real-ffmpeg tests check 8.1 and 6.1.

**Fixed: a generation asked for as an image now saves an image.** WanGP chooses a picture or a clip from `image_mode`, and a request that only said `generation_mode: "image"` came back as an MP4. The submission door now adds `image_mode=1` and `video_length=1` to such requests (REST and MCP), and the simulation decides picture or clip the same way WanGP does, so it can no longer hide this. Image jobs also stop paying the two-stage VRAM penalty meant for video. Studio's image Outpaint on LTX-2 still saves a one-frame MP4: WanGP drops the outpainting settings of that model unless `image_mode` is 0, so it is left as it was.

**Fixed: a polling client no longer loses a request while a model loads.** During model loads the whole server could stand still for 5 to 30 seconds, longer than Uvicorn's 5-second idle limit, and the expired timer then closed the connection with the client's request unread: polls failed with a connection reset and a scripted or MCP Cancel was lost. Idle connections now stay open for 75 seconds. This is a mitigation: what freezes the server is still unknown and needs a GPU session to find.

**Fixed: Blend, Retake, Edit Anything, Inpaint, frame extraction, segment preview and Recast answer 400 with the field name for a value that is not a number, not 500.** Thirty numeric request fields were cast without a check. The segment preview also turned its own 503 "SAM service not available" into a 500, and Inpaint read its sampling numbers only after SAM had run. All numbers are now read first by one helper, so a bad value is refused before any clip is decoded, SAM starts or a job is registered.

**Fixed: the Outpaint source-lock overlay uses the rectangle the model receives.** Planning resolved the protected rectangle from exact numbers while the job carries the percentages as 8-decimal text, so the two disagreed by one pixel (a 384-pixel source planned as 383).

**Fixed: a shot-aware Recast sidecar no longer keeps the worker's private source path and protection flag.**

**Fixed: the `generation.music` tool text names `yue2` too.** It listed two of the three model types the command accepts.

**Fixed: a generation's sidecar records the size that was produced.** WanGP fits the canvas to the start image (a 640x480 request with a square image gives 480x480); the sidecar now adds `output_resolution` next to the unchanged requested `params.resolution` when they differ.

**Fixed: re-generating or loading the settings of a Speech or Music output works again.** The pencil and the re-generate button on a Speech or Music output used to fail before anything was sent, because restoring the settings left video and H3 values in the form that the Speech and Music commands refuse. Restoring an audio output now clears them.

**Fixed: Edit-tab jobs show up in the Edit tab queue.** The "Submitting…" and queued cards of Retake, Inpaint, Edit Anything, Outpaint, Recast and Repaint were hidden on the Edit tab, and the running card vanished after the first status update or a page reload. The server now reports which edit a job is (`edit_sub_mode`), and the cards carry it from the moment you press Generate.

**Fixed: visiting Tools no longer breaks the saved model choices.** Leaving the Tools area recorded a `tools` model that the server refuses, so every later save of your per-mode model choices failed, and the bad entry came back on every start. Only the five generation modes are saved now, a stored `tools` entry is dropped on load, and a recipe's model is saved the moment you apply it.

**Fixed: the first SFX generation after Speech no longer fails on duration.** The SFX slider showed 20 s while the request carried the Speech model's leftover duration (60 s, or 0 for auto), which the SFX command refuses. A text-only SFX request now sends the 1–20 s the slider shows.

**Changed: Load settings and Re-generate are switched off for Extend and Blend outputs.** Restoring such an output landed on the plain Frames tab with no source video, so re-generating it silently produced a text-to-video instead of an extension (wasted GPU time). The two buttons are disabled for those outputs, with a tooltip, until the Extend and Blend working sets can be restored; use "Extend this video" or start a new Extend or Blend.

**Fixed: an uploaded SFX video clip stays attached when you switch sub-tabs.** Coming back to SFX from Speech, Music or Mixer used to show the raw upload URL instead of the clip you had chosen.

**Fixed: the SFX and Mixer tabs no longer request LoRAs for the virtual MMAudio model.** Each visit produced two 404 errors in the network log.

**Fixed: a Director repair that was running when you reloaded the page shows its progress again** without opening the Productions dashboard.

**Fixed: an LLM provider failure is reported as a bad gateway, not an internal error.** A missing or rejected provider key made `POST /api/v1/llm/generate` answer 500; it now answers 502 with the same readable `detail` and a stable code in the `X-Hocus-Error-Code` header (`provider_auth_failed` for a 401/403, `provider_failed` otherwise). The MCP `analyze` tool still reports the provider's message.

**Fixed: the Wizard keeps snake_case names intact and long tokens wrap.** Names such as `qwen_image_21` or `http_code` used to lose their underscores and turn italic, and a long unbroken token (a provider error, a path) pushed the Wizard bubble wider than the panel.

**Fixed: the SIMULATE pill no longer blocks clicks.** In simulation mode it floated over the header buttons of full-screen panels such as the Director dashboard.

**Fixed: a Story Lab song in Cover mode now goes to MiniMax with the reference you uploaded.** A new project starts on the local ACE-Step model, so switching the Manual song panel to Cover used to make Generate write an original local song and ignore the reference (or fail asking for a story cue). In Cover mode Generate now always asks for MiniMax `music-cover` after the paid confirmation, the button waits for the MiniMax key, and the readiness line says MiniMax instead of "ACE local ready". An old save with an unchosen paid model still reads as the local default, as before.

**Fixed: the LAN, video-command and operator documentation now matches the code.** The README said LAN token protection was optional; on the full server it is on by default whenever the app is shared, and the new LAN authentication page says so, with the token, cookie and MCP exceptions. It also says plainly that the core server has no LAN gate and prints no token, so it should not be shared on an untrusted network. A new page documents the `generation.video` command (Wan 2.1 version 2, H3 and LTX-2.3 version 3, validate-only checks) and who calls it; the Wizard and MCP guide no longer says the command is unpublished. The guides also describe VoxCPM2 as the default voice engine, Qwen 2.1 Turbo, and the ground styles of Video 3D.

**Fixed: producing a game asset no longer moves files that belong to something else.** After a successful produce, the files at the workspace root whose names started with the asset id were moved into the attempt's `raw/` folder, so producing `heroe` also moved a `heroe-portrait.png` made by another job. The tools now record the files they wrote, and only those are moved, together with their `.meta.json` and `.preview.png` sidecars. The leftovers of an attempt that failed stay at the root.

**Fixed: a Production model can no longer point at a file outside its workspace.** `models[].glb` was joined to the workspace folder without a check, so a path such as `../x.glb` or an absolute path (on Windows also a drive path such as `C:/x.glb`) was read, and a cleaned copy was written next to it, outside the workspace. Such a path is now refused when the spec is validated and again when the models are made. A file in a sub-folder (`pack/x.glb`) still works.

**Fixed: a Video 2D (scene2d) scene is exported again when the song's tempo changes.** The card takes the score's tempo, but a re-analysis of the song or a `production.song.use` that kept the shot windows left the old MP4 playing the old tempo. The scene record now keeps the tempo it was exported with, and a shot whose card takes the tempo (and that does not set its own `bpm`) exports again when the tempo, held to the card's range, changes. Scenes exported before this was recorded keep their file and learn the tempo on the next resume.

**Fixed: a Video 2D (scene2d) shot is exported again when a set or a model it names was remade.** A scene2d shot whose background or cast slot names a set (`scene2d.background: "alley"`) or a model that the run made did not notice when that set or model was redrawn, so the old MP4 stayed. The re-export key now includes the named sets and models. A shot that names none keeps the key it had.

**Fixed: re-doing a Video 2D (scene2d) shot no longer trusts a leftover H3 clip.** A scene2d shot that still carried an old H3 take used that take's file name to decide whether its scene was up to date, so a new cut-out or a new background was not exported again on resume. The scene now compares what the card is really made from (its drawn frame and cut-outs).

**Fixed: a resumed production redoes exactly what an edit changed, and nothing else.** Changing a shot's image model or steps, the start-frame size (`resolution.frames`), the video look (`style.video`), the clip size (`resolution.clips`) or the audio window of a shot now draws the frame, shoots the clip and exports the scene that depend on it, each as a new job. Naming the default size is not a change, and small moves of a shot's window add up instead of being forgotten on every resume. A production made before this was recorded keeps all its pictures and clips when you resume it with the same spec: nothing is drawn or shot again until you change something. A `production.song.use` that does not move a shot's window no longer forgets that an edit already asked for a new clip.

**Fixed: editing a cast member's look now redraws it.** Rewriting a character's `sheet_prompt` or `single_prompt`, changing its seed or image model, or editing `style.image` used to keep the old reference sheet and portrait, so every shot built on it kept the old character. A resumed production now draws that character again (a new job, not the old one), redraws a group plate when a member changed, and redraws and re-shoots only the H3 shots that show it. A production made before this was recorded keeps what it has.

**Fixed: a production no longer overwrites another production's montage.** When two productions once shared a title, the second one's saved montage pointer could still name the first one's timeline, and a rerun, a re-package or a shot retake then wrote over it. Now the production keeps the file only if its own clips are in it. Otherwise it writes its own `<id>.montage.json`. A shot edit on such a pointer is refused with `montage_foreign` and asks you to run the montage stage again.

**Fixed: a series made from a template keeps the language you picked.** A Spanish template used to keep an English language contract, so the writing helpers, the comic hand-off and the providers followed English. The contract now matches the labels.

**Fixed: a story you turn into a series keeps its protected quotes.** Lyrics and dialogue the story had locked as written are no longer dropped on the way to the series.

**Fixed: a series that turns portrait renders its 2D shots again.** The 2D take fingerprint did not know the frame, so the cut covered a 1920x1080 take into 1080x1920. A portrait frame, the text a pronunciation dictionary rewrites in a line and a line's cast index (which copy of a kit speaks) now count: changing one renders only the shots it touches. A dictionary entry no line of a shot uses renders nothing again. Takes you already have stay current, so the first produce after the update renders nothing again, unless a line of the take was already rewritten by a dictionary or already named a cast index (that shot renders once). A dictionary entry or a cast index you change later is seen on every take; turning the series portrait is only seen on takes rendered after the update.

**Fixed: a scripted video clip is made again when what it was made from changes.** A series turned portrait, a moved cast member, a character given another kit, a pose image added since or a replaced location plate on a "plan" start, and a start image overwritten in place or a remade pose on a named start now make a new clip; the old one stays as an attempt. Clips you already have keep matching, so the first produce after the update makes no clip again (a legacy clip that was already out of date is not detected; remake it by hand).

**Fixed: producing a scripted video shot points its approval at the clip it asks for.** After a size change away and back, produce used to skip the shot and leave no approved take (the cut stopped at "Approve shot N") or the clip of the other size. It now approves the matching clip, but only when the shot has no approval or is approved on a clip produce made for another request; a clip you imported, an older clip you chose and a clip you (an agent or the Wizard) approved by hand are never replaced, and language versions keep their own approvals.

**Fixed: the Director no longer re-attaches the previous run after Start over.** Pressing Start over (or arriving from Story Lab) cleared the Director editor, but a timer that re-checks live jobs every two seconds saw no run attached and bound the old live run into the cleared editor again, refilling its plans. The editor now remembers it was reset and ignores live jobs until you start or resume a run; they stay listed in the footer and in Dashboard.

**Fixed: Director Generate and Apply to clips no longer turn into an Edit job.** If Studio had been left on Edit (Retake, Inpaint) or on audio, pressing Generate or Apply to clips in the Music Video Director ran that mode instead of a normal clip batch (a retake, a silent no-op, or "audio is not generative"). Both now put Studio on video first.

**Fixed: Repeat on an H3 shot uses the prompt you saved in Workspaces.** Saving a new prompt for a MiniMax H3 shot only changed the shot text; its 5-second segments kept the old prompts, so Repeat regenerated the old shot. Saving now cuts the new text into one slice per segment (each segment performs only its part, as when you regenerate with a new prompt), replaces the old planner windows and segment prompts it came from (so resuming the production renders the new text too), and marks for regeneration the segments whose part changed and the ones after them. Saving the same text again changes nothing.

**Fixed: text you write in Workspaces survives Regenerate and Repeat.** A shot prompt edited in Workspaces (typed by hand, or a rewrite you accepted) was not remembered as yours, so Regenerate and Repeat put the "no visible text" lock back on and stripped any lettering you had added (sung projects only). The edit is now marked as typed, like text typed at the review pause; saving the same wording again changes nothing.

**Fixed: Inpaint and its mask preview find a clip picked from the gallery.** Picking a workspace clip in Inpaint sent its file name and workspace, but both the mask preview and the inpaint job only looked in the uploads folder and answered "Video not found". They now look in the clip's workspace first, like Retake and Edit Anything, and fall back to uploads for a dropped file.

**Fixed: cancelling a generation at the very start no longer leaves it on "Cancelling..." forever.** A cancel that arrived after the job took the GPU slot but before the worker registered its stop handle was never acknowledged, so the job (and its task in Activity) stayed Cancelling. The worker now settles it as Cancelled and releases the slot and the saved request. Outpaint, repaint, revoice and Blend have the same short window and are not changed yet.

**Fixed: an H3 video started by a command no longer holds the GPU queue while its prompts are being planned.** When a video asked for through the Wizard or MCP still had to have its window prompts written by the language model, the job took the head of the GPU queue at once and made every later Studio job wait on an idle GPU. It now stays off the queue while the prompts are planned, like a job started from the Studio, and joins the queue when they are ready.

**Fixed: joining two clips with a generated transition (Blend) works again on ffmpeg 6.x.** The final join used the `-/filter_complex` option, which only exists in ffmpeg 7 and later, so every real join failed on ffmpeg 6.1 (the version Ubuntu 24.04 and the CI image ship). It now uses `-filter_complex_script`, which works on 4.x to 8.x.

**Fixed: Meshy and Hi3D no longer start a paid new model when asked to retexture a GLB.** Those two providers only generate a new mesh, so a "Retexture" request used to ignore the source GLB and quietly queue a generation. The 3D panel now disables the Retexture button for them, and a retexture request sent through the API, the Wizard or MCP is refused with a clear message (retexture a GLB with local Hunyuan3D instead).

**Fixed: the LoRA guide can no longer be written outside the LoRA folder.** Asking for a guide with a file name such as `../../other/real.safetensors` or an absolute path used to write the guide and its CivitAI sidecar next to that path. Generating or reading a guide now answers 400 "Invalid filename" for any name that is not a plain file name, the same rule the LoRA delete already uses.

**Fixed: deleting a workspace while work is still running in it is refused, and only for that workspace.** A video-editor export, a MiniMax Music or comics image request, a rig or 3D job (on the core server too), a Story Lab, Comic, Director or Series plan, a Series render, voice or assembly, a game produce, a music production run or shot edit, a Quick Video batch (also while it waits for another batch) and a World3D or Video 2D export used to let the delete wipe the folder while they were still writing into it; the worker then created an empty one again. The delete now answers 409 with a plain sentence naming each job (for example "video-editor export-1 (running)"), together with `code: "workspace_busy"` and the list in `blocking`. A job in one workspace no longer stops you deleting another (names are compared without case, as Windows and macOS folders are), and a run a crash cut off does not block the delete for ever. Creating a workspace again under the name of one you deleted no longer fails with "no such table: tasks".

**Fixed: on the core server, Cancel and Resume in Activity reach the job.** A video-editor export, a Series plan (Cancel and Resume), a rig or 3D job, MiniMax Music and a Series assembly (Cancel, Resume and Discard) used to answer "Task not found" because only MiniMax images were wired. Each router now registers what its own Cancel and Resume do (`services/task_controls.py`), so only what the core server mounts is wired.

**Fixed: polling or cancelling the audio analysis of a song adopted from another workspace no longer answers 404.** The Director poll and `POST /api/v1/cancel/{job_id}` send no workspace, and the job was compared with the active one, so Whisper kept running after Cancel. An explicit workspace must still match.

**Recast and its preview left the launch module.** POST /api/v1/recast and POST /api/v1/recast/preview still answer the same way. A preview still returns the same picture of the people it found. A recast job still starts in the background, still tracks the person with the same mask, and still hands the same work to the generation worker. A Viggle recast and MCP still call that same recast function.

**Storage duplicate tools, the managed LoRA download, model-file helpers, generation option helpers and the request guards left the main server file.** The duplicate scan, reclaim and linked-install removal still answer the same way. A generation still downloads a managed LoRA that is missing, and still reads the same registry. The model list still reports the same weight groups and the same missing image-model files. Prompt types, SCAIL-2 steps and guidance, the output seed and the MiniMax H3 options are still normalised the same way. A policy refusal is still a 409, a browser mutation from another origin is still refused, and a traced mutation is still recorded. LAN authentication is still the first check. The main server file is about 700 lines shorter.

**Canonical tasks left the main server file (no behaviour change).** The helpers that read a job's id, status, time and progress, the functions that publish a generation, a Series plan or render, an assembly, a Director pipeline and the older job kinds, and the functions that list those tasks, retry or cancel one, and reopen one for resume, moved unchanged. The server hands each module its own objects once, and the old names on the server are those same functions. A Series, Story or comic service still reaches them through a forwarder that looks the name up when it is called.

**Fixed: a generation started by a command (picture, speech, music, sound effect or video, from the Studio, the Wizard or MCP) works again on the full server.** Since the generation job core moved into the kernel, such a job was cancelled and marked interrupted ("dispatch_failed") before its worker started. The job now joins the GPU queue and starts as before.

**Generation job status, cancel and the job list left the main server file.** GET /api/v1/status/{job_id}, POST /api/v1/cancel/{job_id} and GET /api/v1/jobs still answer the same way. The core server keeps its own copies of these routes.

**Generation queue recovery left the main server file.** GET /api/v1/jobs/recovery, POST /api/v1/jobs/recovery/resume and POST /api/v1/jobs/recovery/discard still answer the same way. A recovered job still starts again from the beginning. Leftover files are still prepared, started or discarded the same way, and intermediate files are still released when the server starts.

**Generation preparation and the simulated run left the main server file.** A job still prepares the same way before the worker runs. A simulated job still walks the same steps. The local GPU owner is still prepared the same way. The worker still receives those same functions.

**The H3 idle-release timer and the hardware probe left the main server file.** A native H3 model still stays loaded while another H3 job is waiting and still releases after the same idle wait. The legacy H3 release and the Wan interrupt are the same functions. The hardware probe still runs once and still reports no VRAM when the probe fails. The coefficient pass and the director pipeline still call that same probe.

**Recast shot planning, the shot manifest and shot generation left the launch module.** Finding the camera shots, recovering a person the first pass missed, building each shot's prompt and reference, and joining the generated clips still work the same way. The assembler still calls the same generation worker. A cancel while the clips are joined still drops the unfinished file.

**Blend left the launch module.** Joining two clips with a generated transition still answers the same way. The blend worker still asks the generation worker to render the transition, then finishes the job itself.

**Outpaint left the launch module.** Extending a picture or a clip, including the official LTX-2 path and a clip with several camera shots, still answers the same way. The generation worker still does the outpaint audio and pixel pass itself.

**Repaint planning left the launch module.** Checking region mappings, the edited frame's aspect, the prepared frame, the preview image, and the shot prompt, conditioning and manifest still works the same way. The Repaint routes call those same functions.

**Repaint shot assembly left the launch module.** Writing the shot sidecar and assembling the shot videos still work the same way. The Repaint route calls that same assembly.

**The Repaint routes left the launch module.** Previewing changed regions and starting a Repaint still answer the same way, including a request the server refuses before any model work.

**Recast masks, mattes, and reference pictures left the launch module.** A character mask, a mask-locked video, a cut-out reference, and the prepared reference a replacement uses are still built the same way. The background-removal model still loads once, on CPU, and its cache stays one object. The relighting LoRA is still the same file with the same hash, and a job still waits for that download.

**The generation worker left the main server file, split into small steps (no behaviour change).** One function used to run every picture, video, speech and sound job on the full server, in a single block of about 1,800 lines. It is now a short frame that keeps what must always happen (take the GPU, report an error, clean up, even after a cancel) and hands the job from one step to the next: start, legacy H3 route, preflight, task manifest, queue, tasks, collecting the files, the post-processing passes, and finishing. The steps are the old code moved without edits into `app/services/generation_worker/`, so a job does the same things in the same order and ends the same way on a cancel or an error, and every route that starts a job still calls the same `_run_generation`. The main server file is about 1,800 lines shorter. The server hands the new package its own objects once, at start-up.

**Sound-effect generation left the launch module.** A sound-effect job still prepares MMAudio, writes the clip, and publishes the same sidecar.

**FlashVSR chunked upscaling left the launch module.** A long clip is still upscaled in memory-bounded chunks, and the tools upscale still uses that same function.

**Film grain and spatial upsampling left the launch module.** A finished video is still grained in place, and a spatial upscale still replaces the file and keeps its audio.

**The per-job VRAM coefficient left the launch module.** A job still tightens the safety coefficient for its own weights and puts the saved base value back when the job finishes.

**Hugging Face LoRA import left the launch module.** An empty import, a URL the server does not recognize, and a target directory that leaves the folder still answer the same way. The download registry that import writes is the same object the CivitAI downloads use.

**CivitAI browsing, CivitAI downloads, and checkpoint import left the launch module.** The filter list, the architecture picker, a cached search, a cached model, a refused download, and an empty download list still answer the same way. Installed checkpoints, an update check on an empty folder, and a guide for an unknown checkpoint still answer the same way. The download registry and the CivitAI response cache stay one object each.

**SAM status and segment preview left the launch module.** GET /api/v1/sam/status and POST /api/v1/segment/preview still answer the same way.

**Edit-anything and inpaint left the launch module.** POST /api/v1/edit-anything and POST /api/v1/inpaint still answer the same way.

**Retake and frame extraction left the launch module.** POST /api/v1/retake and POST /api/v1/extract-frames still answer the same way.

**Submitting a generation left the launch module.** POST /api/v1/generate still answers the same way. A Viggle recast, a series shot and MCP still call that same function.

**LoRA guide generation left the launch module.** Asking for a guide, starting a scan, and reading a scan that does not exist still answer the same way. Generating a guide still needs a loaded language model. The scan registry stays one object.

**The LoRA library left the launch module.** The directory list, the installed LoRAs, a model's LoRA list and details, deleting a file, and the NSFW override still answer the same way. The update manifest still answers the same way.

**Model visibility, selections, the production profile, the model catalog and model options left the launch module.** Showing or hiding a model, remembering the model chosen for each mode, and saving the production profile still answer the same way, including a list or a mode the server refuses. The catalog, a model's debug view, its defaults, its options, the resolution list, and the download status still answer the same way. Deleting a model that is not installed, or one that is in use, and downloading a model that does not exist, still answer the same way. The visibility write lock and the download map stay one object each. The core server keeps its own copies of these routes.

**Director v2 plan jobs left the main server file.** Planning a v2 production, listing its saved jobs, reading one job, resuming it, and reading plan progress are the same routes with the same answers. A plan still checkpoints the same batches and still shows up in Activity. The set of public model providers is still the main server's set. The core server does not plan a v2 production.

**Director planner and short-film pipeline routes left the main server file.** Classifying sections, planning prompts and images, planning dialogue scenes, planning a short film's prompts, and planning a short film's script are the same routes with the same answers. Starting, continuing, previewing, updating a preview, stopping, and resuming a pipeline are the same routes with the same answers. Editing a clip's prompt, tag, or chosen video, repairing a pipeline, cancelling that repair, rerunning an image, a video, or a segment, rejoining the clips, and deleting a pipeline are the same routes with the same answers. The pipeline is still prepared once, the first time a route needs it, and music generation, a quick-video batch, and the Activity cancel and resume actions call that same function and those same stop and resume routes. The core server does not start, continue, or rerun a pipeline.

**Alternative songs left the launch module.** Listing the songs on a videoclip, attaching one, deleting one, and refusing a mount that has no song still answer the same way. A remount still uses the video editor's job registry. A real FFmpeg remount was not run here.

**Gallery thumbnails, metadata, extra info, rejoining clips, and moving or deleting an output left the launch module.** A still still gets a preview. A missing file is still not found. Metadata still comes from the sidecar, or from the file, or is empty. Extra info still reads the saved prompt and refuses a language it does not know. A group that is not on disk still has no clips. Rejoin still asks for a group and for two clips before it concatenates. Moving a file still stays inside the workspace, and deleting one still removes the file the gallery was listing.

**Director comic planning left the main server file.** Planning a comic, rewriting or translating one page, and revising the story are the same routes with the same answers. Starting a plan, reading it, resuming it, and recovering the newest completed plan are the same routes with the same answers. The job list, the set of plans that are running, and their lock live in one place, and the main server still uses those same objects. A plan still writes the same checkpoints and still shows up in Activity. The core server does not plan a comic.

**Comic page checks and the comic animatic left the main server file.** A panel's characters, captions and dialogue are normalised the same way. A page is still rejected for the same shape problems, and lettering is still trimmed to the same budget. English that shows up in another language is still detected and repaired. The animatic still finds the same panel images, writes the same sidecar, and renders through the same video-editor job. The comics route that starts an animatic is unchanged. The Story Lab storyboard check now imports the comic page check directly instead of waiting for the main server to hand it over, so it also works outside the main server. The core server does not render an animatic.

**Favorites and scene save left the launch module.** Marking a clip as a favorite, saving a scene, and uploading a scene recording still answer the same way on the main server. The core server uses the same scene and recording routes, so it checks input the way the main server does. Saving a scene on core needs a JSON object sent with the JSON content type: a body that is not an object, a broken body, or JSON sent as plain text or with no content type is now rejected as invalid input (it used to be saved, or to fail with a server error). A core recording sent without a file is rejected as invalid input too, and one whose metadata field is far too large now gets a plain 400 instead of a server error. The web app always sends the right content type and a file, so it is not affected; a script that posts to core by hand must set `Content-Type: application/json`.

**Audio upload, trim, mix, and analysis left the launch module.** Uploading a clip, adopting one the machine already has, trimming it, mixing tracks, and reading an analysis still answer the same way. An unknown analysis job is still not found. Asking for clips or a structure without an analysis is still refused. The analysis jobs stay in the same job registry as every other job.

**Story Lab planning left the main server file.** Checking a story stage, normalising its ids, and the problem checks now live with the Story Lab schema. Analysing uploaded images, generating one stage, translating lyrics, and starting, reading, resuming and cancelling a Story Lab job are the same routes with the same answers. The job list, the set of jobs that are running, and their lock live in one place, and the main server still uses those same objects. A plan still writes the same checkpoints and still shows up in Activity. The comic page check it relies on lives with the comic helpers. The core server does not plan a Story.

**Director music and character-reference description left the launch module.** Asking for a song, or for a description of character reference images, still answers the same way. An empty description still asks for the images. An empty music request still stops before any track is generated.

**Presets, system settings, and service settings left the launch module.** Saving a preset, changing a memory profile, and reading or updating service settings still answer the same way. An empty update is still refused. The core server keeps its own copies of the settings routes it already served.

**Upscale and revoice left the launch module.** Asking the full server to upscale a clip or replace its voice still answers the same way, including a request it refuses before any model work. The core server still blocks those two routes when the local tool is not available.

**System status, hardware detection, and model release left the launch module.** The full server still answers the same system stats, hardware detection and apply, preflight, runtime capabilities, resource lanes, WanGP processor list, debug user-action, and release-model requests. The core server keeps its own torch-free copies of the routes it already served.

**The core server lists the gallery the same way as the full server, and shares the 3D model and rig routes.** On core, the gallery can be searched, ordered oldest first, and filtered by where a clip came from and what kind of result it is. An image row includes its width and height. Saving the core configuration, which holds API keys, now replaces the file atomically and leaves it readable only by its owner. Core can delete a workspace, and creating one creates the folder. A missing output answers "File not found", the same text as the full server. Generating a 3D model or a rig uses the same routes on both servers. A rig keeps the provenance of the submission, accepts a model that was uploaded, and publishes an Activity task. A finished remote model job writes an asset manifest and an Activity task. A Hi3D prompt with no photo draws a still through MiniMax when that image provider is configured, and a request the execution mode refuses answers 409. The full server's answers for these routes do not change. Choosing which files a model download needs now lives in one helper; the full server still downloads the same files.

**The core server uses the full server's Series library.** Deleting a series or an episode answers 409 while one of its jobs is still active, and the series stays. The episode list includes an episode that no season lists. Approving canon checks the world summary, the cast and the locations as three separate answers, and a stale canon revision names the current revision. An imported asset has to be a real file under the uploads folder, given by the full path the upload route returns; a bare file name no longer works. An unknown kind is stored as other, a missing character, location, prop, episode or shot answers 404, a metadata key is kept to 100 characters, and metadata cannot replace the reference role or the import time. The core server also answers canon commit, reference routing, shot duration preview, and attempt approve, bulk approve and reject. Those are the routes the Series UI already calls.

**Series render jobs left the main server file.** Starting a Series render, reading it, cancelling it, resuming it, discarding it, and listing renders that can be recovered are the same routes with the same answers. The job list, the set of renders that are running, and their lock live in one place, and the main server still uses those same objects. A render still takes the GPU slot the same way, writes status in the same order, and recovers the same checkpoints. The render still shows up in Activity. The core server does not render a Series.

**The core server plans a Series with the same jobs as the full server.** A stage that breaks a production rule is sent back to the model, up to two extra tries, and a broken JSON answer is repaired before that. Resuming a plan re-checks stages that already finished. A later episode is planned with a summary of the earlier ones. Cancelling a running plan stays cancelled, and a second worker cannot pick up a job that already has one. An edited proposal cannot change internal ids. Applying a plan keeps the canon snapshot and writes the reference manifest for each shot. Starting a plan checks the series again under the library lock, so a delete that wins answers 404. The job shows up in Activity. The core server answers the recovery list and can discard a plan job. Preparing canon answers 400 when the title, the premise or the visual style is missing, where it used to start a job that failed. Plan apply uses the same library lock as a series edit, so one cannot drop the other.

**Generation, the job queue, and Director pipeline reconnect left the main Studio store.** Starting a picture, a video, speech, music, a sound effect, or an avatar edit still uses the same Generate button, including a prompt split across several lines. Stopping a job, dismissing one, and picking the queue back up after a reload still work the same way. A Director pipeline still checks its own progress and reconnects on its own. Director post-processing, the storage manager, the LoRA list sort, the streaming text from the language model, and the Viggle restore message now sit with the code that uses them. The screen still reads and writes all of it through the same `useStore` hook. The main store file only wires the slices together.

**Loading a finished clip's settings, and the Studio form, left the main Studio store.** Opening an output still fills in the same mode, model, prompt, and edit settings. Switching mode, changing a setting, picking a model, and resetting Image Studio still work the same way. The screen still reads and writes them through the same `useStore` hook.

**The full server's shared state now lives in a kernel package (no behaviour change).** The workspace helpers, the generation job registry with its GPU queue, abort states and durable queue, the atomic save of the server configuration, the path and upload rules and the canonical task accessor moved out of `app/_launch_runtime.py` into `app/services/kernel/`. The full server builds one runtime context right after it binds WanGP and keeps its old names as aliases to the same objects, so every route and worker still shares one job dictionary, one GPU lock and one durable queue. `tests/test_import_layers.py` now enforces the import rules: a service does not import a router, nothing but the two servers imports a server file, and the kernel imports only its allowed neighbours. The Director pipeline no longer imports the server file: it is handed the server's cached hardware probe, and when that probe failed it measures the hardware again itself, as it did before.

**Music-video Director actions, and five Studio edit submissions, left the main Studio store.** Blend, outpaint, restyle, recast, and retake, inpaint, or edit-anything still start from the same Generate button. Adopting or uploading a track, writing a song, planning a music video, generating start images, and generating the video still work the same way. The screen still reads and writes them through the same `useStore` hook.

**The core server shares five more paths with the full server.** Saving a production profile still uses each server's own checker and default model. The shared model loader reloads the client when a DeepSeek URL changes, and the Director sends the DeepSeek key and reloads when the local device changes. Core keeps its local-LLM gate and its MiniMax-M3 default. A scene recording on core now transcodes off the request thread, two jobs at a time, refuses an oversized upload before reading it, and drops that folder from the output scan cache. Returned scene URLs on the full server still have no workspace query. A Series asset path that points at a missing file fails closed on both servers. Director plan prompts, angle prompts, and the pipeline list, active, get, and status routes are one router. On core, a stale running checkpoint is listed as crashed and the status carries the same summary and preview fields as the full server; starting, continuing, or rerunning a pipeline stays blocked. Story music jobs use one store and one router. Core still answers 409 when local music is unavailable. It now reserves a music attempt, replays a repeated idempotency key without a second worker, reloads an interrupted job from its checkpoint, and publishes the job and its candidates to Activity. Candidates are generated one at a time.

**The Director dashboard, short-film planning, the Director pipeline, and Studio video editing left the main Studio store.** Opening the pipeline dashboard, planning a short film, and starting or continuing a Director pipeline still work the same way. Studio edit, continue, blend, and outpaint, including sending a frame to Image mode and applying it back as an anchor, still work the same way. The screen still reads and writes them through the same `useStore` hook.

**The model catalog, which models are shown, and the selected model's options left the main Studio store.** Loading the catalog, showing or hiding a model, and filling in that model's settings still work the same way. The screen still reads and writes them through the same `useStore` hook.

**The core server edits video, keeps Wizard work, and reports the same machine identity as the full server.** On a Mac, or any machine without a local AI recipe, the core server now mounts the same video editor as the full server. A timeline can use Video 2D layers, an export stays inside the workspace, a clip with an invalid trim is rejected, and an export can be cancelled. The core MCP endpoint uses the same router as the full server. A non-ASCII authorization header is refused instead of failing the request, a call is attributed to the external agent, tool answers can include structured content, and status reports a real remote job. Wizard conversations and workflows are saved by the same router on both servers. A workspace name that is not allowed still answers 400. Saving a conversation as a JSON array, which the core server used to reject as 400, now answers 422, the same as the full server. System stats on core include the runtime identity, so an open tab can tell that the server restarted, and they include the GPU compute percent. Memory figures use the same two-decimal rounding as the full server, and a machine with an NVIDIA GPU reports that GPU instead of a blank reading. Starting the core server binds its port before it prints the address, moves to the next free port when that port is taken, writes `settings/server-endpoint.json`, and prints the same address banner as the full server. A task update on core can complete a task the ordinary status rules would refuse, and it keeps that task's reserved title and workflow. A finished 3D model job records the same lineage references, and a provider default, as a Studio job.

**Tools, recipes, services, and LoRAs left the main Studio store.** Those controls still show up in the same places, and the screen still reads and writes them through the same `useStore` hook. Saving a mode's settings, including the chosen model and the LoRAs that were on, works the same way as before.

**The Studio store is starting to split.** System settings, generation presets, foreground activity, and the CivitAI browser now live in their own slices. The screen still reads and writes them through the same `useStore` hook.

**Security fix: the macOS "core" server no longer serves uploaded pages and
scripts as pages of the app.** On the core server, `POST /api/v1/upload` kept
any extension, so an uploaded `x.html`, `x.svg` or `x.js` was stored under that
name and `GET /api/v1/uploads/...` sent it to the browser as a page on the
app's own address (stored cross-site scripting). Both servers now use one
uploads router, `app/routers/uploads.py`: only the known media, model, text and
archive extensions are kept, every other name is stored as `.bin`, and every
file it serves back carries `X-Content-Type-Options: nosniff`. The full server already did
this, so its answers do not change. The core server also gets what the full
server had: files are streamed to disk instead of held in memory (500 MB cap),
a name that is not an upload falls back to the workspace outputs, MP3, M4A and
AAC files become WAV (with the ffmpeg program when the install has no
ffmpeg-python package, as the core install does), and a video upload reports its `fps`, `frame_count`,
`duration_seconds` and `has_audio`. The core server's old raw-body upload
(`?filename=`) and a multipart upload without a `file` part now answer `422`,
as on the full server, and `GET /api/v1/uploads/` no longer accepts a name with
slashes in it. Core also had four wrong or hidden routes, now fixed: `POST
/api/v1/llm/load` ignored the stored provider key and the LLM routing and loaded
with an empty key; `GET /api/v1/series/{id}` and `POST /api/v1/llm/plan-h3-windows`
were each defined twice, so one copy never ran; and `GET /api/v1/jobs/recovery`
offered the jobs that were running as leftovers of a crash, which the recovery
dialog would have offered to resume. It now answers an empty list.

**The Wizard says which defaults it chose, and no longer invents a "cinematic" style.** When the Wizard creates a Story or a Series from a short request, it still does not stop to ask about style, model, duration or format, but it now says so: if the style or the tone was left unset, its reply ends with one line ("Choices I made: style not set (the model decides), tone not set. Tell me if you want something else.") and lists only what really stayed empty. Before, it filled the style with a generic sentence ("Coherent cinematic direction..."), the tone with "Cinematic" and a Series camera with a television camera language. Story Lab then turned that sentence into a "VISUAL STYLE LOCK" prefix on every image and video prompt, so every Wizard story looked like the same "cinematic TV". Now a Story or Series made by the Wizard with no style has an empty style (no lock), an empty tone and an empty camera language; new projects made by hand also start with an empty tone, and a style or tone you write is kept exactly. The Story Lab writer and the Comic planner leave the "Tone:" line out of their prompt when there is no tone. Projects already saved keep what they have. Risk: a Wizard story with no style gets no style lock from Story Lab, so its look can drift between shots until you write one; the reply line tells you. The same holds when such a story is staged for the Director: with no style of its own it is staged with no style (before, the Director's own sentence "Match the approved Story reference artwork exactly... keep it illustrated..." took its place and became a lock that forced an illustrated look), so the Director adds no style lock. A story that has a style it does not enforce keeps that sentence.

**A safety net for the coming split of the two largest files (no behaviour
change).** Tests can now import the full server with a fake WanGP engine, with
no GPU. `tests/characterization` records what read-only routes answer
(workspaces, Series, jobs and tasks, the model catalog, the gallery, the video
editor probes and settings) and which routes the server serves, so each PR that
moves code out of `_launch_runtime.py` or `useStore.ts` can prove it changed
nothing. CI runs these tests in their own step. The static route table now
follows routers that include other routers and requires literal route paths;
the four Series shot routes written as f-strings are now literals with the same
paths. `scripts/size_ceilings.json` caps the line count of `_launch_runtime.py`,
`core_runtime.py` and `useStore.ts`, and the caps can only go down.
`scripts/boot_smoke.sh` boots a worktree on a free port with its own folders and
no model, checks its routes and stops it by its process id; it puts the
worktree back even when it is interrupted, also by Ctrl+C in the middle of a
rename or of the cleanup. It refuses a worktree whose full or core server
already runs, and `--cpu` without `--core` (the full server needs a GPU).
Neither the boot smoke nor the test harness touches the live install's temp
folder (the server sweeps old `hocuspocus-*` folders out of it at start) or its
Numba cache. A test checks the fake engine's names and parameters against the
real WanGP source, also for a function WanGP imports from another module, so
the fake cannot drift unnoticed.

**New stories, series, songs, and comics follow the interface language.** A new project uses the language selected in the UI, which is English on a fresh install. The server uses English when a request does not name a language. A project that already has a language keeps it. A saved project without a language label takes it from its saved language intent, then English; the UI language is never used for saved work. Wizard replies, progress text, errors, and the remaining Spanish labels in Studio, Story Lab, Series Lab, Comics, the video editor, Video 3D templates, and Settings now come from the English and Spanish catalogs. The game asset list also accepts English option words (`player`, `enemy`, `boss`, `effect`, `layers 3`, `variants 3`, `loop 60 s`, `size 64`, `method strip`, `anim spin`), so the English example list in the paste dialog parses.

**Director's hidden house rules are now visible.** With no reference image,
Director still draws one shared picture from shot 1 and draws every shot from
it, but the Dashboard now shows that picture, its prompt and the run's options
above the shots, and can replace it with another image of the run or stop
using it for repairs and reruns. Settings › Services › *Director shared
reference* chooses Always (default), Only when there are no character
references, or Off (each shot from its own prompt); a run can override it with
`reference_anchor`, and the step-by-step Director chat follows it too. The
shared picture's prompt no longer says "cinematic".
"Use lighting and color temp from reference image" is gone from the guide used
when no reference exists, and elsewhere it follows *Light from the reference*
(default: only with your own reference image, so a story with character
portraits alone no longer copies the anchor's light). *Keep clothes from
references* (on by default) can be turned off to describe clothes per shot;
the clothing words then also survive the optional third-pass polish.
*Raw prompts* now also skips the planner's cleanup of image prompts, as its
description promised; otherwise Extra info says how many clothing words,
motion sentences and filler phrases that cleanup removed. The music-video
treatment shows its coverage cycle and what choruses do (return to the first
set by default, rotate through the sets, or the planner chooses), and the
Dashboard shows each shot's planned set and coverage. When the planner returns
no shots and Director builds a simple plan itself, the Dashboard says so and
that plan no longer says "cinematic" either.

**The code-health check now recognizes moved code and no longer misses new
folders.** It checks every pull request against its base, and the coming
refactor moves functions out of `_launch_runtime.py` and `useStore.ts`. Before,
moving a complex function word for word into a new file failed as a "new
complexity hotspot", and nothing could waive that. Now the check records a
fingerprint of each complex function. A Python function that moves with the
same name and the same code is reported as `moved: X from A to B` and passes.
Comments, docstrings and the route decorator may differ. A UI function passes
when it keeps its name and its complexity does not rise. A changed body, a
rise in complexity or a copy left behind still counts as new code. The limit of
five new complex functions per pull request no longer counts pieces split out
of an existing function, as long as that function gets simpler by at least as
much and the pull request adds no logic overall. The development → main
release check gives the same split credit at each merge. A new file over 1,200
lines still fails, moved or not. The check also fails when Python code is added
under `app/` in a folder it does not measure (for example a new
`app/features/`). Vendored engine folders and the eleven files that are already
outside the measured folders are exempt, but those eleven files can no longer
grow by more than 75 lines (in a pull request, or over a development → main
release) or gain a complex function, and new vendored files are listed for
reviewers. A waiver now covers only its own rule and exactly its file, and its
expiry must be a real date. No limit changed.

**Music videos show their defaults, and the agent can change them.** Auto-planned
music videos no longer turn the brief's call to action into every chorus's sung
action, or its theme into every verse's: the theme is now only where the shots take
place (`section_actions.scene`) and the call to action stays on the end cards. Content
shots no longer share one "Wide cinematic shot… slow camera" text: they rotate four
framings, each with its own camera move in words (H3 makes the move), and a trailer
beat opens on a framing of its own scale. `dry_run` shows what the planner filled in
(`auto_plan`), which windows are sung, and each trailer beat's action.
`spec.video` picks the H3 model and steps (Fused Turbo at 4 steps stays the
default; base, full and legacy H3 can be chosen; steps must be in the model's range,
4-8 for Fused Turbo); `dry_run` and `production.status` show it as `video_model`, and
a change shoots the kept clips of unlocked shots again instead of mixing models, while
going back to the earlier model keeps the clips it shot. Painted sets keep the
empty-floor recipe by default and can ask for a `backdrop` or no staging
(`sets.<name>.staging`); `dry_run` shows each set's prompt and the look sentences it
leaves out, and a look that names its medium or material ("figurine look",
"doll-like", "cast iron") keeps it. Productions that already ran resume unchanged:
the same spec, seeds and jobs, and no set or clip is made again. A new set, or a model
drawn from a prompt, whose look names a figurine or doll medium now keeps that
sentence, and a sentence about a crowd is now left out. A scene2d shot that draws its
own background from such a look draws it again on its next run (lock the shot to
keep it).

**Music never uses paid MiniMax by default.** Every music default is now the local,
free ACE-Step 1.5 XL model, the one Studio and `production.*` already use. The paid
MiniMax API models (`music-3.0`, `music-2.6` and covers) run only when you pick one
in Story Lab, where they are labelled "MiniMax API (paid)", and confirm the cost
before each request. The Wizard, MCP tools, `production.*` specs and the core
profile no longer offer them and refuse an explicit request with the local model
IDs to use instead. Stories saved with `music-3.0` as their old default now read as
the local model and Story Lab tells you so; the file on disk is not rewritten.
`media.options` lists the installed local music models.

**Honest defaults.** Regenerate makes something new: a Director image, clip or
H3 segment rerun draws a fresh seed and records it, so the seed shown is the one
that made the result (comic films keep the seed their approved PRE pinned). Every
new `production.*` run draws its own seed base, kept in its record, so two
productions no longer start from the same noise and a resume asks for the same
jobs; Hunyuan3D and the external 3D engines draw a seed when none is set (-1),
and a game asset's Regenerate gets its own. Auto-planned music videos give each
sung shot its own framing and seed, and a style with no named look keeps the
brief's own words instead of falling back to anime. Published pages no longer
carry another production's tagline or Nintendo disclaimer.

**Prompts reach the model as written.** Director prompt polish is off by
default (opt-in in Settings › Services); the 1,450-character cut is gone (only
MiniMax Image-01 needs one, and its own `prepare_prompt` keeps it); a prompt the
user types for a rerun, changes at the review pause or approves in the
direct-video review screen keeps the lettering it asks for. *Raw prompts* in
Settings › Services sends every Director prompt exactly as planned: no
art-style prefix, locks, motion-word removal or polish, in planning (the plan
endpoint, the orchestrator and the legacy planner), after the review pause, in
the H3 validation pass and on every rerun; the planner's own words are not
compressed either. Continuity anchors of bounded shots, the spoken-language
line and H3's own contracts still apply. When a model handler rewrites a
prompt (H3 window timing, outpainting), Extra info shows *What the model
received* for each window. Until a production profile is saved, a dismissible
notice says which providers text and pictures use; a saved profile that cannot
be read is reported instead of silently replaced.

**Narrower Director layers.** The no-visible-text lock now goes only on music
videos, where planners used to put the song's lyrics on screen, and only on the
prompts the LLM wrote. Stories, audio short films and comic movies send their
prompts without it. A direct-video H3 segment the user types keeps its
lettering too, and so does a regenerated H3 segment of a shot the user typed at
the review pause. The project's *allow text* switch still turns the lock off. The
"Maintain the same … art style." prefix, and the vision call that names the
reference's style for it, are used only with Flux.2 Klein models, the only ones
it was tested with, and the call is skipped with *Raw prompts*. Other image
models get the prompt as planned.

The Video Editor routes now come from one place. The main server mounts the
extracted Video Editor router and the second copy inside the launch runtime is
gone, with the same paths, answers and job list as before. Saved montages and
the agent that asked still reach the export's metadata. A new CI test fails when
a router is not mounted and not listed with a reason, when a server defines the
same method and path twice, or when a route of the core server or the route table
is missing from the main server. A new UI check (`npm run unreachable:check`, in
CI) fails when a file in `ui/src` cannot be reached from an entry point and is not
listed with a reason; 11 files that nothing used are deleted.

**A hard rule about minors is now in every LLM system prompt, with NSFW mode on or
off.** It forbids sexual or sexualized content with minors or with characters who
look like or are described as minors, whatever the fiction, claimed age or art
style, and asks for clearly adult characters in any sexual content. The LLM service
adds it to every request to every provider, so Director, Story, Series, Wizard,
comics, songs, production commands and the prompts the UI sends all carry it; the
WanGP prompt enhancer adds it too. The PG-13 rules that NSFW-off mode used to add
are gone (`nsfw_off_safety_rules.md`, the inline PG-13 enhance text,
`get_safe_content_guidance` and the unused `PUBLIC_PROVIDERS`). The NSFW toggle
itself does not change: it still filters models and LoRAs and still adds the
mature-content guides. The Director shot-length examples about sex scenes and
the undressing examples in the Qwen image-edit guide now appear only with NSFW on.

**A quality-gate refusal now says what to fix, and there is an explicit way past
it.** When `production.run` refuses a plan before any GPU work (`quality_gate`),
the message no longer just says "the plan would look thin". It names the shots,
the picture, model or camera involved and the limit, and says how to fix each
problem. The three checks that only make a video look static still refuse by
default: one still picture in three or more shots, too much of the song on still
pictures, and a full-frame title over a moving shot. Send `allow_thin: true` to
run such a plan anyway; those problems come back as warnings, and
`production.status` lists them as `allow_thin` while that spec runs. A clip a
model will not have, or a camera that does not exist, is always refused. The dry
run takes the same flag and reports the same warnings, each problem once. The MCP
schema now declares `allow_thin`, and it accepts `allow: ["title_card"]`, which
the gate already honoured. A dry run names a shot with no key by its place
(`shots[2]`).

**Series video resolution can be chosen, 480p by default.** The H3 clips that a
Series script asks for were always 480p. Series setup now has a *Script video clip
resolution* (480p, 540p, 720p or 768p), and each video shot can pick its own size in
its editor, with `series.shot.update`, or in the script (`resolution`). The
backend's own default for the Series Lab render is now 480p too, as the setup screen
already showed (a series that follows the global production profile still takes the
profile's size), and H3 now keeps a 540p or 768p choice instead of rendering it at
720p. Shots and takes made before this change keep their digests, so nothing already
made is generated again. A series on H3 (not H3 Legacy) saved at 540p or 768p now
renders its new takes at that size; its earlier takes stay 1280x704, and the cut
scales every clip to the episode frame. Choose 720p to keep the old size.

**Series camera, finish and episode format are now visible choices.** A 2D Series
shot could only hold still or push in, every 2D shot got the same paper finish, and
agents were told one fixed episode shape. The camera can now also pull out, pan left,
pan right or drift (in the shot's *Framing and timing*, `series.shot.update` and the
script's `camera`); a pan or drift frames the plate a little closer so its edge never
shows. The finish is chosen for the series in Setup (`look.finish`: paper, none, any
Video 2D finish such as film or noir, without its letterbox bars, or an agent's own
amounts) and for one shot.
Setup also has an *Episode format*: the episode planner and agents follow it, and
when it is empty agents keep the default sitcom format, which Setup now shows.
Nothing changes for a series that chooses nothing: paper stays the default, only a
camera's own name (`pan-left`) moves it, so words such as "slow pan" stored in old
shots still render static, and every stored shot keeps its digests, takes and
approvals.

**VoxCPM2 is the default voice engine.** Once its weights are installed, Studio
speech, the Wizard, scene recipes, lip previews and game voices use *VoxCPM2 Voice
Design*, and the Character Creator voice designer and new reference voices start on
VoxCPM2. Installs without it keep KugelAudio in Studio; Qwen3 stays available
everywhere, and saved character voices keep their engine.

**VoxCPM2** joins the local speech engines next to Qwen3 TTS: OpenBMB's 2B model
speaks 30 languages at 48 kHz. *VoxCPM2 Voice Design* makes a voice from a written
description and *VoxCPM2 Voice Clone* clones a recording (with its transcript for
the closest match), with two-voice dialogue and an optional speaking style. The
Character Creator voice designer and reference voices can pick it as their engine,
and series lines, auditions, Studio, Wizard and MCP `generation.speech` use it like
Qwen3. Weights (~5 GB) download on first use. See [VoxCPM2](docs/development/VOXCPM2.md).

Story Lab and Series Lab add optional **Help me write** panels with essential
questions, examples, missing-answer suggestions, section development and editorial
review. Answers share existing story fields; editable proposals persist until
reviewed, apply by field and support guarded undo. Episode advice respects frozen
canon. See the [writing guide](docs/story-lab/WRITING_GUIDE.md).

Every Video 3D shot card now tells an agent what the built shot does, read from
the document itself: `shot` (close, medium, wide, far, plate) with the camera
distance, `moves` (push, pull, slide, rise, descend, arc, orbit, zoom, roll,
ride, track, shake), `moving` (what the template animates on its own), `still`,
`subjects`, `props`, `screens`, `authoredFor`, `floor`, `uses` (dialogue, talk,
reaction, figure, establishing, action, reveal, product, music, drive,
transition, title, look, plate) and the authored requirement notes of the
action, campaign and anime shots. `world3d.templates.list`, `catalog` and
`apply_query` understand intent words in Spanish or English («diálogo», «plano
general», «persecución», «girar alrededor») through one shared vocabulary, ignore
the words that name the search itself, rank a literal word over its synonyms,
match plurals, take the filters `shot`, `use`, `move`, `subjects` and `format`,
accept a tag as `category`, and return the best cards marked `partial` when no
card has every word (never applied, never planned). Lines are no longer cut at
180 characters, three pairs of shots no longer share a title, the editor's
gallery search finds shots by the same traits, and a production dry run warns
`template_still` when a shot uses a template that animates nothing without a
clip, a motion, a camera or a world. See
[Video 3D templates for agents](docs/development/WORLD3D_TEMPLATES_AGENTS.md).

The Video 3D library is chosen on axes instead of a flat list. Every card now
carries `kind` (scene, stage, camera, look, transition, title), `place` (a
dressing, world or mold id), `travel` (a subject crosses the set), a `reference`
film still of the real technique and, on stages, `cameras`; `uses` gains `speed`
and `impact`, and `dialogue` and `reaction` follow stricter rules. The search
reads both languages through one vocabulary whose place words are split the way
a director tells places apart (kitchen, bedroom, office, classroom, bar, church,
hospital, court, TV studio, street, rooftop, forest, sea, space...), plus
emotions, walking, sitting, entering and crowds; every reply lists
`unknown_words`, which never count against the match, and returns the best cards
with at least half of the known words as `partial` when none has them all. New
filters `kind`, `place` and `travel` on `world3d.templates.list`, `catalog` and
`apply_query`, and a read-only `world3d.templates.suggest` that takes a shot as a
writer phrases it (`line`, `speakers`, `place`, `mood`, `beat`, `format`, `kind`)
and returns up to three cards with a `reason` in plain words, reachable from
MCP, the Series profile and the Wizard.

Room molds become shots. Thirteen shape molds (`sala`, `sala_ventana`,
`mostrador`, `filas`, `pasillo`, `umbral`, `escalera`, `escenario_publico`,
`vehiculo` and the exteriors `calle`, `plaza`, `orilla`, `azotea`, with no
ceiling and a sun preset) join the fifteen named interiors, and every mold is a
`stage-<mold>` card (`kind: stage`) with its cameras, speaking marks and a
measured shot, accepted by `world3d.templates.get`, `world3d.scene.instantiate`,
`apply_query`, a production `scene3d.template` and a Series `kind: "3d"` shot
(`roomCamera` picks the camera; the location's set brings the skin). Every
staged room carries dust motes and a key light that breathes, so no stage is
still.

Six packs of short cards by intent, 32 in all: `transition-*` (whip pan, iris
in, flash white, wipe by a prop, match on shape, eyecatch, smash in, rise off;
0.6–2.5 s), `speed-*` (run toward camera, foot chase, fly-by, rush lines, side
dash), `dialogue-*` (over-the-shoulder A and B with matched eyelines, table,
triangle, embrace, phone split), `reaction-*` (push, orbit, turn to camera, look
up, impact), `group-*` (arc of five, line of four, performer with audience,
circle) and `title-*` (lower third, kinetic title, chapter card, end card). Their
traits are read from the built documents like every other card's; the catalog
holds 801 cards plus the 28 stages.

Named modifiers on any Video 3D shot, shared by the production compiler and
`world3d.scene.patch` through `app/shared/world3d_modifiers.json`: `light` (21
names from `noon` to `dawn`, or a directional light object), `grade` (`natural`,
`teal_orange`, `bleach`, `noir`, `sepia`, `flashback`, `dream`, `giallo`, `cold`,
`warm`, `vhs`, `film`: exposure and tone mapping, a gel over the lamp and
existing screen effects), `lens` (`14mm` to `200mm`: the camera fov, with a
framing's fov move scaled) and `camera_template` (a `kind: camera` card whose
camera and framing any shot takes while keeping its duration, cast and place).
The honest effect cards (`cine-film-grain`, `cine-vignette`, `cine-lens-flare`)
now carry the screen effect that does the thing.

Production dry runs warn `stage_unskinned` when a stage or room shows only its
mold colours and `looks_samey` when the same template and background run for
more than four shots in a row, next to `template_still` and `template_reused`.
The contract behind all of it is
[TEMPLATE_LIBRARY_MODEL.md](docs/development/TEMPLATE_LIBRARY_MODEL.md).

Every shipped and stage card's `preview` is now the URL of our own picture of
the shot, `GET /api/v1/world3d/templates/{id}/thumbnail`: the built template at
mid-shot, 640×360 (portrait 360×640) WebP, painted by the same headless renderer
as the 3D export with empty slots drawn as the editor's placeholders, and cached
in the outputs' `.world3d-thumbs` once per template version (the compiled
document and `RENDER_RECIPE`). One picture renders at a time; when it cannot be
painted now the route answers 503 `thumbnail_unavailable` with `retryable: true`,
never a broken image. `world3d.templates.get` returns `previewUrl`; `reference`
stays a film still for inspiration. `scripts/render_template_thumbnails.py`
pre-warms the cache of a running instance and reports times and failures.
A card that shows optional example media this installation has not downloaded
(122 of 829 cards use the creative, dark-fantasy and other collections) answers
409 `examples_not_installed` with the `collections` to download, at once and
without a render; the pre-warm reports it as skipped. Before, each one held the
render lane for minutes. The shipped scene `stage-crane` compiles again: only an
existing mold makes a `stage-<mold>` id.

A picture bound where a model stood through `world3d.scene.patch` (Series and
MCP) now turns toward the camera as a production cast does: at most 60° from
facing it along the shot, unless the binding gives `rotationY`. The editor's
«All» shelf ends with the stages that match the search, and the Stages shelf
reads every page of stages instead of the first 50. The humanoid auto-rig no
longer takes a dress's waist for the neck when long hair half hides the neck: a
neck that would leave more than a third of the figure above it gives way to a
notch higher up. The pilot doll's Head bone moves from 66 % to 87 % of its
height and its shoulders become level. `RIG_VERSION` 5, so a production rigs
its GLB humanoids again on the next run.

Video 3D adds eight complete procedural motion sets: beat landings, a contact
music machine, sunset flight, a seasonal carriage, data assembly, a lighthouse
journey, volumetric poster lettering and particle morph typography. Editor, MCP
and Wizard share their controls; visible music contacts and local notes share
one deterministic timeline. MCP previews rasterize the native geometry. See
[native motion templates](docs/development/WORLD3D_MOTION_LAB.md).

Series approvals keep pending note drafts and ignore saves and render polls
from another episode. Changed dialogue pauses and saved 3D scenes invalidate
their takes; reviewed imported/generated videos promote correctly and prepare
their foley. Media tools serialize retries and publication, and Wizard and
Production use the shared command paths in full and Core runtimes. Failed
named asset publication restores the previous files. New named scene export
receipts verify their exact video bytes, including on download; an overwritten
version is reported unavailable. GPU profile checks respect visible-device
identity and report uncertain CUDA ordering explicitly. See the
[audit corrections and regression tests](docs/development/DEVELOPMENT_AUDIT_FIXES_2026-10-07.md).
Release code-health verification fingerprints the analyzer dependency graph
and installation hooks, allowing unrelated type-package cleanup while keeping
the existing budgets and historical checks. Eye detection, frozen canon snapshots
and frame encoding move to focused helpers; smaller rig and score functions clear
the release gates without changing their limits.

Series 2D shots keep look room: HocusPocus now knows which way each pose looks
(left, right or front), read on the pose's face with DWPose on the CPU or set on
the kit pose as `facing`; the flat rig stores it on each pose and the series
bible lists it. `series.episode.from_script` stands a character facing left
right of centre and one facing right left of it, swaps two people who look away
from each other, and reports every move (`lookRoom`) and who still looks out
(`lookRoomKept`: three or more people, a pose held on its cut side by edge snap).
`lookRoom: false` on a cast entry or a shot keeps its `x`; `series.shot.update`
never moves anyone and only warns.

Series Lab's **5 · Validation** tab is now a grid of every shot of the episode,
grouped by scene: each tile shows the shot's latest take (or its plan sketched
from the location and the cast's poses when nothing is rendered), its number,
length, method and review state, a quick approve and a clear **Open**. An opened
shot (the shot inspector) plays its take on top, with the other takes to switch
to, its review and notes, and one call to action, **Re-render this shot**, that
says what it regenerates (the voice of the lines that changed, the 2D or 3D
scene, its foley). Below it every part of the shot has its own section with
**Edit**: characters on screen (pose, position, entrance; Open goes to the
character's face rig on that pose and comes back to the shot), dialogue (speaker,
text in every language, emotion, delivery, pause, room; each line plays and can
be recorded again on its own), location and set (variant, the location's
background chosen or generated, set layers), props, screen effects, sound effects
(in/length, on a line or an entrance; they play), music, foley and the voices'
room (with the episode score and the location ambience it plays under), framing
and timing, title cards, the 3D scene (its objects, clips and hand holds; **Edit
in Video 3D** opens the shot's own scene and saving there writes it back to the
shot), a generated or imported clip (its prompt, start frame and seed, how its
own sound plays at the cut, another clip as its take) and the takes (use one,
open its Video 2D or 3D scene). Each part saves through the shot edit, so it is
checked like a script shot and resets the shot's approvals; an unsaved edit is
kept across a trip to an editor and shown on the tile. Arrows go to the previous
and next shot, Escape closes, and it fits a phone. Agents record one line with
`series.shot.voice` (+ `.status`; `series.shot.voices` lists each line's
recording) and the Wizard with `regenerate_series_line_voice`.

What agents and the Wizard make is easier to find, open and trace back. The
Wizard's own changes (a Character Kit, a story, a series episode, a Video 3D
template or scene) get a row in Activity's Agents view, badged Wizard, with
buttons that open each one. The gallery details say who made a file (an agent
and its tool, or the Wizard), a song's style, a line's voice and language, what
a tool output was made from, and the saved scene or montage behind an export;
feed cards badge agent work. A Video 2D or 3D export names the saved scene file
it rendered, and an agent's scene without a picture takes the export's middle
frame as its preview. Series shot exports keep the shot id in their name
(`…_video2d-Plus-Ultra-Mas-alla-del-Plan-La-confesion-e1s163_…`), published
Video 3D scenes are named after their template, and the Video 3D Open dialog
lists the working scenes an agent never published. A montage export has **Edit
montage**, and the Wizard saves its Video Editor draft as a montage before
exporting it. `audio.shorten` and the flat-rig images have provenance sidecars
like `studio.key`. Takes record who approved them (`approvedBy`: a person, an
agent, the Wizard or the render itself) and Render & Review shows it; the
staged review's plan and preview decisions record who made them
(`planBy`, `previewBy`) and the Validation cards show it; music production
reviews say whether people or agents decided. Render & Review also
lists the episode's productions with their steps, chapter files, Stop and
Resume.

The last open items of that work are done. What the language model translates
in a series language version is marked **Machine translation** per line, card
and title (with who asked for it) until a person edits it or marks it
**Checked**; Language versions now also shows and edits the version's title and
cards. Every script `series.episode.from_script` writes is kept per episode as
it was sent, with who sent it: the Episode tab lists the revisions, shows and
downloads each one, and rewrites the episode from it (checked against the
series first), and agents read them with `series.episode.script.get`. A music
production card links the page `production.publish` made, says when it is a
review preview and who published it. The gallery listing carries each file's
`origin`, so **Media → Made by agents** lists what agents and the Wizard asked
for and grid tiles badge it.

Series Lab can make an episode in three production modes, and the user
validates every shot from inside HocusPocus, also from a phone over the LAN.
`direct` renders everything, as before, and is what every existing episode
is. `plan` asks for each shot's plan (cast and poses, lines and speakers,
framing, camera, set, effects) to be approved before it renders. `preview`
adds a preview render that the user approves or sends back with notes before
the final: a 2D shot's preview is its normal render and is promoted to the
final take without rendering again, a 3D shot's preview is exported at draft
quality and its final at the shot's own. The new **5 · Validation** tab shows
every shot in order, grouped by scene, as a card with its latest take (played
in place), number, method, duration, location, framing, camera, cast with
poses, lines with speakers and a summary of its effects, sounds, set layers or
3D template, with Approve / Request change, a notes box that saves itself,
filters, a progress counter and the next step of the episode. A card edits
its shot in place, opens exactly its take's scene in the Video 2D or Video 3D
editor and takes the export back as the shot's take, renders it again, and
opens each character's Face Rig on the pose the shot uses. The review is the
server's (`episode.review`): a change to a shot's content puts its approvals
back to pending and keeps the notes, `series.episode.render_native` and
`series.episode.produce` render only what the review lets through (the rest
is listed as waiting, not failed; a production stops as `waiting` before the
cut and resumes after the approvals), and the assembly of a staged episode is
refused until it is approved unless forced. Agents read the user's requests
and answer them with `series.episode.review.get`, `series.episode.review.set`
and `series.shot.review.set`.

Painted characters that talk with their own drawing are now a repeatable path.
Character Creator has a **Graphic novel (painted)** style (`graphic-novel`,
also in MCP `characters.styles`): bold ink, flat black shadows, both eyes with
clean white sclera out of the shadow and the rest mouth painted as one short
line, on a plain screen, so the rig finds the eyes and the mouth. Its rig look
is `{"mouthStyle": "warp"}`: saving a character rigs it with warp mouths, and
the rig review names the poses whose mouth line was guessed or unsure, to place
by hand in Prepare 2D speech › **Mouth line**. A kit also keeps its look: every
`style` key a `characters.rig.flat` call leaves out is the kit's (its last
rig's, else the rig of the preset it was made in), so adding a pose or an
agent's re-rig no longer turns warp mouths back into paper ones; only
`style.mouthStyle` changes them, and the result's `style` is the look used.
The agent guide (`series.guide`) and the Wizard describe the path, what to
check and that a bust pose reads better in dialogue than a full figure.

Warp mouths read on small faces too. On a full figure the head is under 160 px
and the mouth 20–45 px, and the face landmarks, made on the whole figure, put a
small mouth's lips on the philtrum and its corners past the painted ones. Such
a face is now read again on the head alone, its mouth line is snapped and its
nine states are warped on the face enlarged to a bust's size, and each state
is fitted back to the pose's own pixels: `closed` is still the drawing
unchanged, the openings have smooth edges, and every opening is a few pixels
deep at least, so an "a" still reads when the figure is drawn small in a wide
shot. Busts warp exactly as before, except one whose landmarks were unsure:
read on its head alone, its mouth is found where a manual hint had to put it.
Per pose `faceSize` (in the rig result, the review sheet and the Face Rig's
Mouth line editor) says how big the face was and whether it was enlarged.
Rig a kit again to get the new mouths.

Flat-rigged characters can talk with their own drawing. On painted busts
(graphic-novel art with ink lines and flat black shadows) the ink mouths still
looked like Flash animation, not like the painting. `characters.rig.flat` with
`style: {"mouthStyle": "warp"}` keeps the upper lip and moves the lower lip,
chin and beard down, the drawing's own pixels, and fills the gap between the
lips with a flat mouth in the character's ink: muted teeth only in `wide` and
`bite`. The mouths are per pose, square patches of that pose's lower face saved
as `anchors.<pose>.mouthSources` and used by Video 2D, Series shots, native lip
sync, Video 3D talking cutouts and the review sheet; `closed` is the drawing
unchanged, so the rest pose shows no seam. The mouth line is snapped onto the
painted stroke between the lips, not a nose fold or a moustache's edge, and
the Face Rig has a **Mouth line** editor: drag a point onto the line and two
handles to the corners, on a phone too, and the warped rest, i, e, a, o, u
follow live (`characters.rig.flat.preview`) before saving the line as the
pose's hint. Rig every pose with `mouthStyle: "warp"` to switch a kit.

Series Lab voice rooms, looping ambience beds and looping score cues work on
ffmpeg 6 (the one Ubuntu 24.04 ships). There every room failed with `Option not
found`, because the convolution asked `afir` for `irnorm`, an option only
ffmpeg 7 and later have, and a bed or cue that loops a file shorter than itself
came out silent, because ffmpeg 6's `acrossfade` ends without the crossfade when
both of its inputs are cut from one file. Both are now built from filters that
every ffmpeg from 6.0 on runs alike, and they sound as before: a looped bed is
the same sample for sample, a room the same to within a thousandth of a dB.

Everything an agent did outside HocusPocus to finish a series episode is now
done in the app, so its files can be found, redone and edited. One shot is
edited by its number or id with `series.shot.update` ("edit the fifth shot and
put a hat on him": `changes` and `append` in the script vocabulary, or an
`instruction` the server's LLM turns into the edit against the real shot, cast,
poses and files); only the changed fields are written, the takes stay and a
take that no longer fits loses its approval. The Wizard does the same with
`edit_series_shot`, renders one shot again with `rerender_series_shot`, and runs
the new media tools with `media_tool`. `studio.key` reads the screen from the
image border and keys relative to it, so a weak generated screen no longer
leaves a semi-transparent haze over the whole background; it takes the screen
colour off the edges and reports the residual semi-transparent share, which the
Character Creator shows. Generated and imported takes get their shot's `sfx`,
`music` and `foley` at the cut (keeping or dropping the clip's own sound), and
every clip in another size, frame rate or pixel aspect is conformed to the
episode's instead of failing the join. A sound cue can play part of its file
(`in`, `length`). New MCP tools save a frame of a clip (`media.frame`), compose a
still from cutouts (`media.compose`; `scenes.video2d.preview` with `still`
keeps a full-size frame of a scene), cut a sound exactly (`audio.trim`) and copy
a file from another workspace with its provenance
(`assets.import_from_workspace`); Video 3D and Video 2D exports take an
`output_name` for a stable file a set layer can name.

The light screen effects read in dark, painted frames. In a tenebrist episode
a `shockwave` in gold, used as a prayer spreading over a city, came out as a
thin flat yellow-green ellipse, and a gold `shield` around a praying woman at
`intensity` 0.4 was barely visible. In 2D overlays both filmed their 3D world
sprite: a ground ring seen from the sprite camera, whose overdriven colour
clipped channel by channel, so gold (red already at its peak) kept gaining
green. They are now painted on the frame with additive light. The
`shockwave` is a white-hot flash with a thin flare, then a front that eases
out and dims, made of a long soft trail of lit air, a band of light, a glowing
line and a thin hot core, uneven along the ring, with brighter patches, two
softer echoes behind it and sparks it throws off. The `shield` is a
see-through dome brighter toward its rim (never more than 25 % light), with an
uneven bright line, a glow stronger above, slow shimmer and ripples, a
highlight and drifting motes; it swells in, breathes and fades out, and
`intensity` sets its light on a square-root curve so 0.4 still reads. Every
layer keeps the hue of `color`: on the episode's background the brightly lit
pixels of the old shockwave added light with equal red and green (86 % of
them yellow-green), the new ones add it in the proportions of the gold. The
parameters are the same. `embers` are glowing sparks that rise on curved paths
and cool from near white to a darker glow of their colour; `stars` and
`bubbles` no longer line up on diagonals; `smoke` is a lumpy column lit from
above; the flames of `anime_aura` no longer end on a straight cut at the
bottom of their card.

A `laser` or `lightning` cue can start at `from` and run to its `x`/`y`. In a
Series shot, `"from": {"cast": 0, "point": [95, 46]}` in `layout2d.fx` is a
point in % of that cast member's pose image (`cast` is an index in the shot's
cast or a character id), so a rifle's beam leaves its muzzle wherever the
cutout stands, however big it is drawn and while the camera pushes in;
`{"point": [70, 40]}` is a point of the frame. A Video 2D cue stores
`from: {x, y}` (frame %) or `{layerId, x, y}` (% of that layer's picture), and
the 2D painter, the export and the editor preview place it at every frame.
`scenes.effects.apply` and the `screenFx` of `world3d.scene.patch` take it too
(a 3D shot keeps a frame point only); the catalog marks the two beams with
`"aim": true`.

Series 2D shots no longer show the straight cut of a cutout cut by its image
border, stand grounded props on the floor, and can give a video layer its own
clock. The render reads each pose's alpha (`series_cutouts`): a cut is a run of
opaque pixels along the left or right border at least 8 % of the image height
long, or along the bottom at least 15 % of its width, so a stray pixel, a
strand of hair or feet resting on the border are not cuts. The Series compiler
then slides a cutout whose side cut would show until that cut is just past the
frame edge, at the same size; a bottom cut goes past the frame bottom (slid
down in a wide shot, enlarged with the eyes on the eye line in the other
framings); cut on both sides, it is enlarged proportionally until both cuts are
out of the frame, at most 2.5×. A cut that is already out of the frame moves
nothing, and `"edgeSnap": false` on a cast entry keeps the old placement. A
prop with `"ground": true` (or `"grounded": true`) stands its lowest opaque row
on the floor the cast stands on in that framing, or on its anchor, and ignores
`y`. A video layer with any of `start`, `speed` (0.1–4) and `loop` (`"loop"`,
`"hold"`, `"pingpong"`) plays on its own clock in the editor preview and in the
headless export (`layer.playback` in the Video 2D document); without them it
loops from its first frame as before. Take digests do not change, so no shot is
rendered again by itself; a shot rendered again after this change gets the new
placement when its pose is cut.

Series Lab voice rooms are subtle now, and only the people in a shot are in
its room. The first presets made a cathedral so wet that the dialogue was hard
to follow: a 3.5 s tail 5 dB under the voice, nearly all of it diffuse. Every
place is re-tuned to be felt, never to cost a word: the room sits 14–22 dB
under the voice and is mostly early reflections, its tail is short (the
cathedral 2.2 s) and starts after a predelay (50 ms in the cathedral), and the
room's own sound is band-limited (low cut 200–350 Hz, high cut 4–6 kHz), so it
masks neither the words nor the consonants. Measured on the rendered response,
the cathedral went from STI 0.53 to 0.92 and from C50 (500 Hz–2 kHz) −0.9 dB to
+12.2 dB, the hall from 0.65 to 0.96, and on real lines STOI against the dry
voice went from 0.73 to 0.96 in the cathedral. The preset names stay; the
processing version is now 2, so the copies are made again and every shot that
hears a room renders again once. A place (every preset but `none` and `radio`)
now reaches only the speakers in the shot (its `layout2d.cast`, else
`visibleCharacterIds`; a 3D shot's `scene3d.cast`), so a narrator over a church
plate stays dry. `radio` is a transmission, not a place, and reaches every
line of its shot. A line can carry its own `voiceRoom` (on a dialogue beat, or
on a line of `series.episode.from_script`), which wins over the shot and the
location for that line, also off screen. The take digest holds the room of
each line, so only the shots whose lines change room render again, and a shot
whose lines are all dry keeps the digest it had without rooms.

A character can walk into a 2D shot in time with its footsteps. A cast entry
with `enterFrom` used to slide in from 0.2 s to 1.4 s while its sound effects
were placed by hand, so a monk entered silently and his steps sounded after
he had arrived. `enterAt` and `enterDuration` time the entrance (a slow 3 s
walk-in), and `"enterGait": "walk"` replaces the quick hop with a walk: the
body is down on every footfall and up mid-step, leaning `enterSway` degrees to
alternating sides, at `enterStep` seconds a step (default 0.5), stretched a
little so the walk is a whole number of steps. A sound or screen effect with
`{"anchor": "enter", "cast": 1}` (an index into the shot's cast or a character
id, plus `offset`) starts with that entrance, and an sfx with `"repeat":
"steps"` plays on every footfall of the walk (or of the hops), so one footstep
sample walks with the character. Shots without the new fields keep their
digests. `series.episode.from_script` checks an unknown gait and an entrance
cue that names nobody, or someone who does not enter.

A timed screen effect (`layout2d.fx`) of a Series shot now keeps the length
its author gave it. A `duration` above the 30 s maximum was dropped and read
as the 1 s default, so a vignette, film grain or candle light written with 99
to cover the whole shot vanished after one second (673 cues on one real
episode). A `duration` outside 0.1–30 s is now clamped to the nearest limit
and only a missing or non-numeric one takes the 1 s default. `"duration":
"shot"` is the explicit way to say "until the end of the shot": it is stored
as written and `fx_cues` ends the cue just before the end of the shot, however
long the shot is. It is documented in `series.guide` and in the
`series.episode.from_script` description. The script path needed no change: it
passes the cues to the same normaliser. A shot whose effect durations were
valid, missing or non-numeric keeps the same take digest and is not rendered
again; only a shot whose stored duration changes because of the clamp (such as
99 turning into 30 instead of 1) gets a new digest. Other cues keep their
earlier handling: a sound effect's `volume`, `offset` and `at`, a line's
`pauseBefore` and the `timing` values outside their range are still dropped to
their defaults.

The flat rig (`characters.rig.flat`) now handles faces drawn with realistic
proportions, such as graphic-novel or tenebrist art with flat black shadows,
eye bags drawn as strokes, round spectacles and moustaches. It was tuned on
cartoons, where the mouth sits just under the eyes, so it took the first dark
mark under the eyes: an eye bag or the lower rim of the spectacles. It wiped
that mark into a smudge under an eye and anchored the mouth there, 15–45 px
above the real one. The rig now measures each face first. A face is realistic
when the taller eye opening, measured on the eyes' whole whites, is at most
0.1 of the head's width at the eye rows and at most 0.3 of the eye pair's
width. On the poses at hand, realistic faces measure 0.058–0.079 and cartoon
or anime faces 0.123 or more. On a realistic face the mouth is the thin,
roughly level pen stroke 0.45–1.35 eye-pair widths under the eye line, nearest
0.9. A stroke is thin when its dark run down each column is short and it is a
few pixels long across, so flat shadows, moustaches, nostrils and beard
strands are never taken. The search and the fallback placement use the eyes'
whole whites, because the eye search cuts a long almond white in two. Bolívar's
mouth anchor moves from −35.4 to −31.9 % (on the line between his lips) and
Anselmo's from −31.7 to −32.5 % (the slit under his moustache, not the top of
his chin tuft). Cartoon faces keep the earlier search. On every keyed pose in
the Plus Ultra, Uncanny Valley and Moncloa Park workspaces, rigged with and
without `screen`, and on the kit sources rigged with their recorded styles,
only those four realistic poses change. Every other run keeps the same boxes,
anchors, warnings and rigged image.

`style.mouthStyle: "ink"` is the mouth for this art; the default stays
`paper`. The painted mouth is not wiped and is the rest shape, so `closed`
and `pressed` draw nothing. The other shapes are hard-edged openings in the
painted mouth's own ink, sampled from it. They hang from the painted line and
are sized from its width. Only `wide` shows a hint of teeth and tongue. The
blink and eye anchors do not change. Placement hints fix what the search still
gets wrong: `hints: {"<pose id>": {"mouth": [x, y], "eyes": [x, y]}}`, in %
of that pose's keyed image before cropping. With a mouth hint, the rig takes
the mark nearest the point, or places the mouth there and wipes nothing.
With an eyes hint, it takes the pair of light eyes at the point anywhere in
the figure. The kit provenance keeps the hints and later rigs reuse them;
`null` clears a pose's hints. The result reports per pose `face` (`realistic`
or `cartoon`) and `mouthFound`. `unwipedPoses` still lists the poses whose
painted mouth was not found.

Series Lab 2D shots can now have a set in layers, so a slow push reads as depth.
Before, a shot had one background and the camera push scaled the whole frame,
which looked flat. A location's `layout2d.layers` holds up to 8 images with
alpha or looping mp4/webm videos (`assetId` or `file`). Each one has a `depth`
from 0 (the background's far plane) to 1 (nearest), plus `front`, `opacity`,
`x`/`y` and `scale`. Layers with `front: true` (a pillar, a candle, a bed frame,
fog in the foreground) are drawn in front of the cast. The others go behind it,
above the background, farthest first. `x`/`y` place a layer on the background,
so it keeps its spot when a tighter framing zooms and pans the background. With
layers, the push moves every plane by its depth. The far wall grows less than
the cast and a near pillar grows more, linearly in depth. The cast stands at
`castDepth` (default 0.6). `drift` (frame pixels per second) slides a layer on
its own, which suits fog. A shot's own `layout2d.layers` replace its location's,
and `[]` turns them off. The same keys work on a `from_script` shot. A bad layer
is refused when it is saved or checked. The renderer has a new layer flag,
`parallaxZoom`, which lets a layer take only its parallax share of the camera
zoom; layers without it render as before. A shot without layers compiles to a
byte-identical document and keeps its take digest. When a location's layers
change, only its 2D shots that draw them are marked out of date.

A new collection of screen effects, `cinematic` («Luz de cine y película»),
grades the whole frame for candle-lit, tenebrist scenes. `candlelight` («Luz de
vela») is a warm key light from a flame at `x`/`y`: the picture is lit by colour
dodge inside a pool of light (`size`, the radius in % of the frame height, 45 by
default), a glow is screened near the flame and the frame darkens slightly away
from it; a flicker of three layers of smooth noise near 1.6, 3.7 and 7.9 Hz
(at most ±16 %, no strobe) makes the flame breathe and sway. `vignette`
(«Viñeta») darkens the edges in `color` (black), `size` how far in it reaches.
`film_grain` («Grano de película») is monochrome grain, new on every frame and
drawn with `overlay` around mid grey, so the picture keeps its mean; `size` is
the grain size in % of the standard. `light_rays` («Rayos de luz») are soft
god rays from `x`/`y` pointing at `rotation` (from high on the left by default),
`size` long, that sway and shimmer slowly. `glitch` corrupts the frame in
bursts: tears that move bands of the real picture sideways with red and blue
split apart, displaced and noisy blocks, and green phosphor lines and flashes.
`canvas` («Lienzo pintado») multiplies a woven-cloth and brush-stroke texture
with a warm tint over the frame. `intensity` sets the strength of each. They
work in Video 2D, in Series `fx`, in Video 3D `sfx` and in `screenBackdrop`;
the previews copy the stage for the ones that blend with it, so they look as in
the export. The frames are a pure function of seed and time and repeat over the
cue, so a plate as long as the cue loops with no seam. A catalog entry can now
carry its own default `x`, `y` and `rotation` as well as `size` (light rays use
it); the editor, `scenes.effects.apply` and both showcases honour them, and the
"all" showcase grows to 55 effects and 165 seconds. A showcase label in a very
dark colour (the black vignette) is drawn in white.

Series Lab voices now sound like the place they are in. Lines are recorded
dry, so a monk in a stone cathedral and a captain on an open deck sounded the
same. `soundDesign.roomByLocation` maps a location id to a room (`none`,
`small_room`, `room`, `hall`, `cathedral`, `cockpit`, `outdoor` or `radio`),
and a shot's `layout2d.voiceRoom` (or `voiceRoom` in a script shot) overrides
it. When the server render builds a shot in a room, it plays a processed copy
of each line instead of the dry recording: a short generated impulse response
(decaying noise, darker as it dies, with early reflections) convolved with
ffmpeg and mixed under the voice, plus a tone filter. The cathedral rings
for 3.5 s, 5 dB under the voice, through a dark tail; the cockpit is small and
metallic, with dense reflections inside 10 ms and a presence peak; the outdoor
room has no reverb, only a gentle low cut and one very slight slap; the radio
is band-passed from 420 Hz to 3.3 kHz and lightly distorted, for telepathy and
transmissions. The copy is made once, next to the recording and named by
recording, room and processing version, and the dry recording is never
touched. Timing and lip-sync stay the dry line's, and every copy is levelled to
the dry line's loudness, so a room never makes a voice louder or quieter. The
only thing a room adds is a tail that may ring past the end of a line, for at
most 0.8 s, faded out. A shot that cannot get its room fails with that error
instead of rendering dry. A series without `roomByLocation` renders and
digests exactly as before, and with rooms set only the shots with lines whose
room changed are out of date. An unknown room in `roomByLocation`,
`layout2d.voiceRoom` or a script is rejected.

A Series Lab episode can have a score: background music that the assembly
lays across runs of shots, so dialogue scenes are no longer bare voices. Set
`episode.score` with `series.episode.update` to a list of cues, each
`{"fromShotId", "toShotId", "file", "volume": 0.18, "fadeIn": 1.5,
"fadeOut": 2.0, "duck": true}` or `{"sceneId", "file", ...}` for the shots of
one scene. A cue plays from the cut before its first shot to the cut after its
last on the clips actually joined, loops its file with a crossfade if it is
shorter, fades in and out inside the cue, and is balanced against the dialogue
like a shot's music. It dips 9 dB under every recorded line (0.25 s down
before the line, 0.6 s back up after; lines less than 1.5 s apart share one
dip), timed from the same lines the subtitles come from, as a deterministic
volume envelope rather than a sidechain on the mix. A shot with its own
`layout2d.music` keeps it, and the score is silent under that shot. The score
is mixed after the ambience and before the -16 LUFS pass, in every clip kind
and language version, and the cut's metadata records each cue. No take
depends on it, so changing the score needs only a new cut. Cues that overlap
or end before they start are rejected, and so is a new cue that names a shot
the episode does not have; a cue left behind when a rewrite removed its shots
is kept and skipped by the assembly, which says why. Episode-mode ambience can
dip under the lines the same way with `soundDesign.ambienceDuckDb` (0-24 dB,
default 0: off).

A Series shot can get foley made from its own picture. Add
`foley: {"prompt": "wooden airship creaking, wind, cannon shots", "volume": 0.5}`
to a shot (2D or 3D; the same key works in `series.episode.from_script`), and
the server render, after the shot's export, asks `generation.sfx` (MMAudio
v2) for sound guided by that exported video, then mixes it under the take's
own lines, music and effects before importing it. `volume` (above 0, up to 2,
default 0.5) is relative to the dialogue and balanced by the generated
sound's loudness, like a shot's music and effects; the picture is
stream-copied. The render has a new `foley` stage, so a resume continues
there, and the generated sound and the mixed take are kept by export digest,
prompt and volume, so a resume or a render of the same picture reuses them and
a new volume only mixes again. Foley never fails a shot: when MMAudio is not
installed, fails, or is not done within 30 minutes, the take is imported
without it and the render item shows a warning. Changing a shot's foley marks
its take out of date; shots without foley keep the take digest they had.

Series Lab can lay a location's ambience once under the whole episode instead
of in every shot. With `soundDesign.ambienceMode: "episode"` (the default stays
`"shot"`), shots no longer mix `ambienceByLocation`, so the bed does not
restart at every cut, and their takes no longer depend on it: a new file or
level for a location needs only a new cut, not new takes. The episode
assembly lays one continuous bed per run of consecutive shots in the same
location, placed on the clips actually joined (probed, with the freeze-tail
dissolve or the hard-cut fallback accounted for). A file shorter than its run
loops with a 1 s crossfade at each seam; a bed fades in and out over 0.8 s
inside its run and crossfades with the next location's bed, centred on the
cut. Its `volume` (default 0.22) is balanced against the dialogue like a
shot's, and the beds are mixed before the -16 LUFS pass. Shots in a location
without an entry get none, and every clip kind and language version gets the
same beds. A series in shot mode renders and digests exactly as before;
switching the mode renders every shot once. The cut's metadata records the
beds, and `ambienceMode` other than `"shot"` or `"episode"` is rejected.

The flat cutout rig (`characters.rig.flat`) now finds and wipes the painted
mouth on a face drawn as a texture, such as a face made of falling code
glyphs. On such a face the gaps between the glyphs are as dark against them as
a pen line is against skin, so every mark under the eyes merged into one
face-sized mark (or, with `screen`, the glyphs were the only light marks): the
pose was reported in `unwipedPoses`, the painted mouth stayed, and the
animated mouth was drawn under it, so the video showed two mouths. When the
usual search finds nothing and the skin under the eyes is a texture, the
mouth is now the wide, flat mark near the middle that is darker than the
texture's own dark ink and thicker than its glyphs, and it is wiped with a
copy of the face just above or below it, chosen so the texture runs on across
the edge, instead of an inpainted smudge. The animated mouth then sits where
the painted one was. The texture is measured with the eye pair scaled to a
fixed width, so the wrinkles and beard strands of a small face are not taken
for one. Plain faces are found and inpainted exactly as before: the other 104
keyed poses of three rigged casts give the same result, with and without
`screen`.

Short lines in a cloned voice are spoken again when the reference recording
has long pauses. Qwen3 Base continues its reference recording, and a reference
that waits 0.5 to 1 s between sentences taught it to wait: lines of two to
four words came back as 0.05 s of a click or only silence, in every take and
with every seed, while the same recording with its pauses shortened spoke them
all. Before the model reads a Qwen3 Base reference
(`audio_guide`, and `audio_guide2` for the second speaker), the generation
worker now shortens every pause longer than 0.3 s to 0.25 s, half kept on each
side, and the silence at the start and end to 0.25 s. No speech is cut, so the
reference transcript stays valid. Silence is anything under -35 dBFS and at
least 30 dB under the recording's peak, so a quiet recording keeps its quiet
words. The shortened copy is a WAV in `cache/voice-references/`, keyed by the
recording's bytes, and every later line reuses it; the user's file, the job
parameters and the generation metadata keep the original. A reference without
long pauses is used as it is, and when ffmpeg is missing or fails the original
is used. This covers every path that clones a voice: Series native renders,
`generation.speech`, Character Kit auditions and a designed voice used as a
reference.

Video 3D clouds, fog and smoke (`worldSfx` `fog`, `smoke`, `dust` and every
other effect drawn with the shared effect noise) no longer show hard square
blocks on NVIDIA GPUs, with or without the toon look. The noise hashed each
lattice corner with `fract(sin(dot(p, k)) * 43758.5453)`; the GPU compiler may
compute the same corner as `dot(i, k) + k.x` in one cell and `dot(i + 1, k)` in
the next, and the sine turns that last-bit difference into an unrelated value,
so the noise jumped at every cell border. The hash now mixes the integer cell
coordinates, so two cells always agree on the corner they share. The software
renderer was not affected. Rain, snow and spark points now also grow with the
`scale` of their effect, as its sheets do: a `rain` cue scaled up to fill a set
drew drops of the unscaled size, under a pixel wide a few metres away, so it
looked empty.

A Series native render no longer keeps a voice take that came out empty. Some
cloned voices sometimes stop before speaking a short line: the take is only
silence, or a click of a few hundredths of a second. Trimming the silence left
an empty file, and the shot failed with `could not convert string to float:
'N/A'`; a click was kept as the line and then failed lip-sync. A take shorter
than 0.1 s per word (0.25 s at least) is now spoken again with the next seed,
before the transcription check. When all three takes are empty, the shot fails
with `speech_empty` and names the line. An empty recording left by an older
render is recorded again instead of reused.

A new screen effect, `code_rain` («Lluvia de código»), paints digital code
rain over the whole frame: columns of half-width katakana, digits and Latin
capitals fall at their own speed, with a near-white head and a trail that fades
to the effect colour (`#39ff6a` by default) and then out, and the glyphs change
as they fall. `size` is the glyph height in % of the frame height (3 by
default: the catalog entry now carries that default size), `intensity` the
density and brightness; `x`, `y` and `rotation` are not used. It works in Video
2D, in Series `fx`, in Video 3D `sfx` and in `screenBackdrop`. The frames are a
pure function of seed and time and repeat over the cue: every column makes a
whole number of trips and every glyph a whole number of changes between `start`
and `end`, so a cue as long as a Series location plate loops with no seam. When
the browser has no font with katakana it draws digits, Latin capitals and
symbols. The Video 3D shot `anime-code-rain` (6 s, 1920×1080) uses it as a black
backdrop behind an optional `subject` cutout with a slow push-in. An export now
draws nothing for an image cutout that has no picture, so a shot whose figure
was left empty renders as a clean plate; the editor still shows the placeholder.

Publishing a reviewed take under an exact name with `assets.upload` no longer
overwrites or deletes the metadata of another output. Generation sidecars are
keyed by the name before the extension, so `song.wav` and a cover `song.png`
share `song.meta.json`: copying a take to `song.wav` replaced the cover's
metadata with the take's, or deleted it when the take had none, and a source
like `clip.wav` took `clip.meta.json` even when it described `clip.mp4`, so the
copy claimed the video's prompt and seed. A sidecar is now copied only when it
names its source file. A copy is refused with `sidecar_conflict`, before
anything is written, when the destination's sidecar belongs to another file
that still exists, or when it would create a sidecar that such a file would
read as its own. A sidecar left by a deleted file is still replaced.

A production or a Series render that waits for the GPU no longer waits
forever. With `HOCUS_PRODUCTION_EXTERNAL_VRAM_MB` set, each music, image,
speech, SFX, H3 or video export admission waited in 30-second steps for as long
as another process held the GPU, and a cancel had no effect until that process
finished. The wait now lasts at most `HOCUS_PRODUCTION_GPU_WAIT_SECONDS`
(default one hour; `0` keeps waiting). After that the run stops with
`resource_gpu_busy`, naming the processes that still hold the GPU, and can be
resumed. Cancelling a music-video production or a Series render job ends the
wait at once. A Series render job now stops at the shot that ran out of GPU or
disk instead of waiting again for each following shot, and a cancel during its
last shot ends the job `cancelled` instead of `failed`.

The flat cutout rig finds small painted mouths again. Since the rig started
skipping narrow nose strokes, a mouth narrower than a talking mouth (a small
open «o», or a short line on a small face) was skipped too: the pose kept its
painted mouth under the talking mouths and was reported as `mouth_not_found`. A
mouth wide enough for the face is still preferred, so a nose above it stays.
When there is none, the largest small mark in the middle of the face, below the
nose's place right under the eyes and not upright, is taken as the mouth, and
nothing beside it is wiped with it. A nose stroke, a nose right under the eyes
and marks off to the side (a jaw line, stubble) are never taken, so an already
rigged pose still gets no wipe. Rig the character again to wipe such a mouth.

The humanoid rig accepts characters in capes and long robes. A cape over the
shoulders and upper arms joined the arms to the torso in the front silhouette,
so the shoulders were put at the cape's edge (or the model was refused with
`not_humanoid: hands_stuck`), and a robe or skirt down to the ankles hid the
gap between the legs (`legs_too_short`, or a crotch at the hem with the shoes
taken for whole legs). Rays along the depth axis now tell cloth from body:
cloth with air inside (a cape over the arms, the hollow of an open robe) or
hanging behind the body (a hero's cape, coat tails) is set aside, and the arms
and legs are found on the body under it (warnings `covered_arms`,
`covered_legs`). Legs hidden in a robe are placed from the feet that show under
its hem (`legs_hidden`); a robe down to the floor with no feet showing is still
refused (`single_leg`). The skin weights follow: a robe, skirt or cape over the
legs hangs from the hips and blends into both thighs across the middle without
the knees, so a stride sways it instead of tearing it down the middle and a
bent knee does not fold it, and a cape over the shoulders has its weights
blurred so a raised arm stretches it smoothly. Landmarks of models without such
cloth are unchanged.

The flat cutout rig closes anime eyes. Its blink covered only the white of each
eye, so on an anime eye (a big dark iris against a thick upper lid, with the
white a thin crescent beside it) the iris, the pupil and a dark corner of the
lid showed through the closed eye, and the cover took its colour from the iris
and lashes around it, so it came out darker than the face. Each eye is now
covered whole: the white grows into what is drawn in and beside it (iris, pupil,
highlights, lid and lash lines) up to the skin, then into the dark lid line
resting on it, no thicker than that line is across the middle of the eye, so
brows and bangs above stay. The cover takes its colour from the face pixels
around it only. The pupils that showed on large round cartoon eyes are covered
too, and the faint ring around each closed eye is gone. Rig the character again
to get the new blinks.

A Series 3D shot can have a narrator or a voice on the radio. A line by a character
with no object in `scene3d.cast` stopped the render with `unbound_speaker`; it is
now heard over the shot and ducks the music like a talking cutout.
`world3d.scene.patch` takes `voiceOver` [{audio, start, gain}].

A Video 3D model that follows its path (`motion.faceTravel`) can say where its nose
is: `motion.headingOffset` (radians) is added to the travel heading. Generated
ships and airships often point their nose along -X, so they flew sideways;
`headingOffset: 1.5708` makes them fly nose first, also on waypoint curves.
Series `scene3d.objects` keep it.

The Video 3D toon look renders in the headless exporter. Hunyuan3D GLBs have no
normals; three flat-shades PBR materials then, but not toon materials, so their
light was NaN: a draft export came out entirely black (the bloom spread the NaN
over the frame) and a final export drew every model as a black silhouette.
Those meshes now borrow smooth normals for the toon draw. Toon models also get
the scene's environment light back as flat fill, so scenes lit mostly by the
room environment keep their colours, and the ink no longer shows as black
specks through holes in scanned meshes.

Video 3D has eight anime shots (tag `anime`, 1920×1080 at 24 fps) for the
classic 1980s TV-anime tricks: `anime-speedline-charge`, `anime-impact-frame`,
`anime-snap-zoom`, `anime-sword-clash`, `anime-face-off`, `anime-airship-flyby`,
`anime-fleet-approach` and `anime-eyecatch`. Characters are empty flat cutouts
and vehicles empty GLBs, bound by object id like any other shot; a GLB, static
or with a clip, can take a cutout's place (with `renderLook: "toon"` it is drawn
in cel bands to match). The objects, timings and bindings are
in [docs/development/WORLD3D_TEMPLATES_AGENTS.md](docs/development/WORLD3D_TEMPLATES_AGENTS.md).
They need four small engine additions, all available to every shot:
`camera.shake` (seeded windows in scene seconds, the same in the editor, the
MP4 export and the software preview; `world3d.scene.patch` validates it),
`camera.framing.moveStart`/`moveEnd`/`ease: "snap"` for a crash zoom inside part
of the shot, `screenBackdrop` (a colour and screen effects painted behind the
world, so speed lines sit behind the characters), and the screen effects
`impact_flash` and `impact_invert`, full-frame impact frames that Video 2D and
Series shots can use too. The magic/anime effect showcase is now 14 effects and
42 seconds. `speedlines` now reads `intensity` (the number and weight of the
lines; 1 draws the original 65), and a production subject that is a GLB turns a
cutout object into a model, and a picture turns a model object into a cutout.
`world3d.scene.patch` with `retime` also stretches the shake windows and the
backdrop's effects.

Series 3D shots play their sound effects and screen effects. A 3D shot got the
location's ambience, the stinger and its music but dropped `sfx` and `fx`, so an
explosion or a laser in a 3D shot was silent and anime speed lines or a manga
impact could only go on 2D shots. They are now timed on a line or at a second
as in a 2D shot; `world3d.scene.patch` takes `screenFx` (ids `shot-*`), which
replace the shot's earlier effects and keep the template's own.

The humanoid rig accepts characters with long hair and a skirt. Hair down to the
shoulders hides the neck in the front silhouette and a skirt makes the waist the
narrowest row, so the waist was taken for the neck, the arms for part of the head
and a clean T pose was refused with `not_humanoid: hands_stuck`. The neck is now
looked for above the T-pose arm line.

A Series 3D shot can ask for the toon look: `scene3d.renderLook: "toon"` (and
optional `scene3d.toon`) draws its 3D models as cel anime with ink, so a rigged
character or a vehicle sits with the episode's flat cutouts and painted sets.

Video 3D has a toon / cel render look («Anime (cel)» in Spanish). With
`renderLook: "toon"` the 3D model slots are drawn with flat bands of light and
an ink outline, so rigged or static GLB characters, vehicles and props sit next
to flat anime cutouts and painted backgrounds instead of looking like glossy
plastic. Images and cutouts keep their look. The outline is an inverted hull
that follows skinned animation and morphs, keeps the same width at any model
scale and frame size, and skips glass and alpha-cut cards. Optional
`toon: {steps, outline, ink}` sets 2 to 4 light bands, the ink width in pixels
of a 1080p frame and the ink colour. The editor offers it under Render look
(where N64 can now be chosen too), agents set it with `world3d.scene.patch` or a
production shot's `scene3d.renderLook`, and preview and export match.

Series 3D shots mix 2D and 3D. `scene3d.objects` places what does not speak in
a Video 3D shot: a model from `model3d.generate`/`model3d.animate` with its
clip by name (looked up in the GLB), speed, position, scale and a path across
the shot, or an image cutout, on a template object or added to the scene; the
talking cast stays a Character Kit cutout. The template's effects, texts,
appearances and clip cues are stretched to the shot's length, so an impact
authored at 4 s of an 8 s template lands at 2.5 s of a 5 s shot instead of
after the cut. `world3d.scene.patch` gains `add` (a new prop object),
`clipPlayback` and `retime`.

`series.update` (and `PUT /api/v1/series/{id}`) keeps every top-level field it
is not sent. It replaced the whole project, so an agent that sent only
`allowedProductionMethods` emptied the episodes, characters, locations and
assets of a finished series; send an empty list to clear a field.

A restart keeps its port. The socket bound before the start-up banner had no
`SO_REUSEADDR`, so the previous server's connections in TIME_WAIT blocked the
port for a minute and the app moved to the next one (42004 instead of 42003).
It is set on POSIX, which still refuses a port another process listens on;
Windows binds exclusively.

Typed H3 and LTX video (`generation.video` version 3) can be queued. Its
commands carry content-fingerprint version 3, which the task admission store
refused, so every real request failed with «Unsupported command fingerprint
version» and only `validate: true` worked.

Flat-rigged characters close their eyes properly in every pose. Video 2D fits
each layer into a 16:9 box, so a blink sprite wider than that (a pair of round
eyes is about 2.5:1) was drawn at about 70% of its anchor and the white of the
eye showed around the lids; the rig now grows the blink crop vertically to at
most 16:9. The rig also drew a blink for each pose but the kit kept only the
base one and scaled it onto the others by eye height, so wherever a pose had
its eyes wider apart or larger the white of the eye showed around the lids.
Each pose now stores its own closed eyes (`anchors.<pose>.blinkSource`), used
by Video 2D, Video 3D talk and the rig review sheet; kits rigged before keep
the old behaviour until they are rigged again. Series shot effects keep
`rotation`, so a laser can leave the muzzle of a gun aimed left instead of
always firing right.

Native Series renders again on an install without the optional phoneme
model. Since #821 every line with dialogue failed there; the render now asks
`audio.mouth_cues` for `engine: "auto"` (phonemes when installed, Rhubarb
otherwise) and each line reports the engine that drew it and, for Rhubarb,
`fallbackReason: phoneme_not_installed`. A line without any mouth cue still
stops the shot.

A local app without a login keeps its keys and files to itself. The server
answers only to its own host names (IP literals, `localhost`, the machine
name, a Cloudflare quick tunnel, `HOCUS_PUBLIC_URL`, `HOCUS_TRUSTED_HOSTS`),
so a web page cannot reach it through a rebound domain; `/api/v1/llm/models`
and `/api/v1/llm/load` never send the OpenAI or Grok key to a URL the caller
supplies; served files are never content-sniffed and uploaded HTML or SVG
download instead of running as the app; uploads keep only known media and
document extensions (anything else is stored as `.bin`); the MCP OAuth
endpoints cap request bodies at 64 KiB, throttle registrations per peer and
never evict a connected client. Sharing on the LAN turns the access token on
by default (`LOREFRAME_LAN_AUTH=0` opts out), the session cookie lasts 30 days
and a key with non-ASCII bytes is simply wrong instead of a server error. The
settings file (`wgp_config.json`, API keys and workspaces) is written
atomically with owner-only permissions, and a truncated copy is set aside with
a clear message instead of stopping the app from starting.

Long jobs no longer wait for a state that cannot come. A server render or a
production whose job file says «running» after a restart is marked
`interrupted` the first time anyone looks at it, and «Resume» continues it
(the recording of each line is reused, only what is missing is spoken again);
a new render of the same episode is no longer refused as «already running».
A shot whose export was interrupted, discarded or forgotten by the server is
asked for again under a new intent, up to three times, instead of waiting
forever. The headless renderer is watched by its frames, not by the clock:
every frame it writes now moves the task's progress bar, and when no new
frame arrives for ten minutes (`HOCUS_RENDER_STALL_SECONDS`) the browser and
its process group are killed and the export fails with that reason; its
output goes to `browser.log` in the staging folder instead of a pipe nobody
drained. A production whose cut failed recuts once per run, so «Resume» also
recovers a failed assembly, and a render the server forgot is started again.
`series.episode.from_script` with an `episode_id` now replaces the episode:
shots the script no longer has are removed (`removedShots`) and a shot whose
lines, cast, location or layout changed starts without takes instead of
keeping a video of other content (`replaceShots` on `series.episode.update`).

What comes out sounds and reads as intended. Video 2D and Video 3D exports
share one mixer (`services/audio_mix.py`) that ends in the same limiter, and
the browser hands the server a 32-bit float mix, so overlapping voices or a
loud effect no longer clip in a 3D take. A `volume` of 0 silences a music or
effect track instead of restoring the default. Music and effects may live in
a workspace subfolder (`music/theme.wav`) and are found there by the mixer,
the loudness balance and `from_script`. A 3D shot now plays the scene's
ambience, stinger and music, balanced like a 2D shot and ducked under the
dialogue by the page (`soundtrack` on `world3d.scene.patch`). A dubbed
scene keeps its language in its name even when the name is cut to length.
A language version is refused before anything is spoken when a speaker's kit
has no voice designed for that language, both in `from_script check` and in
the server render. H3 and imported takes with dialogue get subtitles in a
mixed episode: their shot's lines are spread over the clip. The Director's
content scanner, which aborted innocent scripts («comic strip», «son
riding»), is gone.

The LLM and H3 paths agree with each other. DeepSeek is a remote provider
like Grok (it used to be loaded as a local GGUF and tried to download one).
A reply the model cut at `max_tokens` is reported: a warning in the log, and
an error (`LLMTruncatedResponse`) when JSON was asked for, instead of a half
JSON that planners filled with fallbacks. Remote calls (OpenAI-compatible and
Anthropic) try again after a 429 or a 5xx or a dropped connection, waiting 1,
2 and 4 seconds (or `Retry-After`), so a transient rate limit no longer kills
a pipeline of dozens of calls. One H3 frame lattice
(`services/h3_frame_lattice.py`: 17n+5 frames, 124 to 345 per pass, rounded
up) is read by the sidecar, the Series renderer, the dialogue duration
contract and the Director's segmenter (whose continuation segments keep their
107-frame floor, so saved pipelines regroup as before); the sidecar's own
362-frame cap with nearest rounding is gone, so a shot that fits in one path
fits in all. One speech
rate (2.16 words/s, derived from the syllable estimate) replaces the
Director's 2.1, the shot validator's 2.5 and the sidecar's separate figure.

Intermediate files are released when their job is done. A Video 2D/3D export
drops its frames and audio mix when the MP4 is published, a completed
production drops the copies it put in uploads, the series render drops each raw
voice take once trimmed, and the speech analysis no longer leaves a copy of
the audio in the system temp folder. At startup the app releases what a restart
or an older version left behind (export staging of finished exports, old raw
takes, stale temp folders) and keeps only the last ten revisions of the kit
library history. One installation held 28 GB of frames from published exports,
another 122 GB. Results are never touched; `HOCUS_KEEP_EXPORT_STAGING=1` keeps
export staging for debugging. See `docs/development/STORAGE_CLEANUP.md`.

## [0.10.0] - 2026-10-04

Animated series end to end. Series Lab makes a whole episode locally:
characters in one click (style presets, a flat rig with nine paper mouths and a
blink, a designed voice per language checked with speech QA), an episode
written as one compact bilingual script (`series.episode.from_script`, checked
against the series before anything is written) and made with one call
(`series.episode.produce`): every shot rendered on the server with its voices,
phonetic lip-sync and an editable Video 2D or Video 3D scene, takes approved,
and each language cut at -16 LUFS with SRT/VTT and burned-in subtitles. A
language version lives inside the episode with its own lines, cards, music,
takes and cut. Shots declare their rhythm (pauses, intro, tail), timed sound
and screen effects, props on background anchors, characters seated on their
prop, and 3D dialogue shots; locations can use a looping Video 3D plate. Audio
is balanced: lines are levelled, music and effects follow their own loudness,
and both dip under the dialogue in 2D and 3D. Series templates start a new
show with its cast, places and pilot.

Agents and chat assistants: the `/api/v1/mcp/series` profile serves only the
series tools, `series.guide` returns the working guide and the live series
bible, and a single-user OAuth 2.1 sign-in lets connectors such as ChatGPT
connect with their own revocable token. Video 2D is fully authorable over MCP
(published schema and catalogs, small edit operations, templates, lyrics,
contact-sheet previews), and MCP gains asset upload, `media.options`, Video 3D
shot search, Model3D generation and UniRig rigging jobs.

Productions and music videos: a music video from one spec over MCP, with
resume, retakes, review split into execution, technical and artistic checks,
cheap animatic previews and dry runs, quality profiles, shot-by-shot editing
of a finished video and publishing to local pages; comic to film and trailer
structure; many fixes that keep finished cuts, locked takes and project
identity intact across resumes.

Video 3D: new atmosphere sets (waterfall, lunar, desert oasis, sunset beach,
crystal cave, Mars, snow, silicon and more), an N64 look and PS1 backplates,
beat-synced performances, environment lighting, a humanoid rig for real meshes
(walk paths without sliding, IK sit/reach/look, foot contacts, held props),
clip sequences with fades, and cartoon lips with Lips Creator.

Export quality: draft, final and master levels with supersampling, MSAA and
deterministic motion blur, 4K, an optional ProRes master with a single final
encode, geometry and audio warnings before a render, ffmpeg probes and a
review panel on the receipt, and per-platform loudness when publishing. Assets
gain a CC0 library contract with a safe downloader and GLB import; Qwen Image
2.1 is the default image model when installed.

Install on any computer: AMD, Intel and CPU-only PCs, Linux ARM and NVIDIA
drivers below the CUDA minimum now install the core studio (projects, editors,
3D worlds, comics and remote providers) without Torch instead of stopping at
preflight. Each machine installs exactly one main runtime; NVIDIA x64 keeps
WanGP and never installs core. Start boots the core runtime on those installs,
the studio reports `coreRemote` and hides local engines, and the launcher hides
LoRAs, compiled start and CUDA-only installers. Also fixes the macOS core
install (`KeyError: 'cuda'` in the package helper) and reports the bundled
Rhubarb as available. The first Update re-runs NVIDIA engine setup because a
shared install helper changed.

Hunyuan3D is optional: Install no longer compiles it or requires Visual Studio
on Windows; install it from Advanced > Install 3D Generation (Hunyuan3D), and
Update refreshes it only where present. Procedural rigging runs with the main
app Python on every computer, including the core studio. Install ends with a
plain summary of what this computer installs, what it cannot run and why.
The optional Hugging Face login now prints its code and link in the terminal,
opens the browser, reports whether it worked, and can be retried from the
Advanced menu. Core installs no longer replace the FFmpeg that Pinokio pins.

## [0.9.0] - 2026-08-24

First HocusPocus preview. Product versioning is independent of the Maestro
lineage. The UI reads this number from `VERSION` via `/api/v1/system-config`.

## [1.6.5] - 2026-08-08

MiniMax H3 performance and memory: rebalanced transformer residency and
activation workspace, added bounded QKV/MLP processing, and made Studio and
Director choose native H3 window lengths from the selected resolution, model,
and detected GPU memory. The main resolution menu now uses an aligned
1280x704 consumer 720p tier, exposes 1080p as an experimental option with
shorter hardware-aware windows, and keeps the former 768p tier available for
saved settings and API compatibility without presenting it as the default.
Users can lock a manual window override, and an optional experimental First
Block Cache offers selectable speed/quality thresholds.

H3 Turbo and LoRAs: Turbo now runs on both Pruned 20B and Full 33B checkpoints
through automatic AdaLN adapter conversion. The managed preset uses six steps
and a default strength of 0.50 while remaining editable in Advanced and
Director settings. Full-model jobs that are unnecessarily expensive receive a
Pruned recommendation instead of a hard failure. The CivitAI browser now has
an H3 filter, and both CivitAI downloads and pasted Hugging Face H3 LoRA URLs
route to the shared MiniMax H3 LoRA folder. Required conversion support assets
are revision-pinned, verified, and atomically published before generation.

H3 long-form prompting: Studio can turn one long-video idea into a structured,
window-local storyboard. Each continuation receives its own complete
Context-IR prompt with stable subject and setting continuity but distinct
actions, dialogue, camera coverage, ambience, effects, and music. This keeps a
multi-window story from finishing and repeating in its first pass. Exact
generated prompts are saved with the job, remain editable before submission,
show the currently generating window, and expand to their full content without
nested scrollbars.

Director H3 execution: Director now uses the same model-specific resolution,
frame-grid, VRAM, and Turbo rules as Studio. It divides long scenes into valid
native shots before queueing, rejects unsafe runtime shrinkage, preserves one
native pass for Turbo shots, and supports per-LoRA strength controls. Prompt-
only independent shots receive self-contained world, cast, wardrobe, blocking,
dialogue, sound, and continuity anchors rather than rolling-window commands.

## [1.6.1] - 2026-08-06

MiniMax H3 Turbo: added the pinned Turbo adapter to the Full FL2VA and Ref2VA
LoRA catalogs as a managed first-use download. Full H3 models now expose an
experimental one-click Turbo mode that selects the adapter, sets six inference
steps, and starts at strength 0.70. The adapter remains visible in Advanced so
its strength can be tuned per generation, and the backend preserves that
user-selected value while preventing duplicate Turbo adapters. Turbo remains
hidden and rejected for incompatible Pruned H3 checkpoints.

## [1.6.0] - 2026-08-06

MiniMax H3 in Director: added model-aware bounded-shot workflows for both H3
families. FL2VA now powers story-generated short films with native 5-15 second
shot planning and start/end continuity when a scene is divided into multiple
parts. Ref2VA now supports music videos, uploaded-dialogue films, and
story-generated films using per-shot composition, character, location,
soundtrack, and voice-reference manifests. Dashboard repair and regeneration
rebuild the same inputs, while audio-driven projects condition each shot on its
exact source segment and retain one clean continuous soundtrack for the final
join.

MiniMax H3 Omni Reference: added the separate H3 Base Ref2VA checkpoint and an
ordered Studio reference workflow for images, videos, embedded video audio,
and standalone audio. References receive exact Picture/Video/Audio labels,
can be reordered by drag and drop, and retain optional role notes for Prompt
Enhance. The runtime follows the official reference packing, VAE conditioning,
shared audio/video timing, and target-only denoising path while sharing the
existing H3 conditioner and VAEs. Output-matched reference detail is the
consumer-GPU default, with the official maximum-detail preparation available.

H3 Omni prompting: added a dedicated six-section Prompt Enhance guide that
maps ordered reference labels to subjects, motion, voices, retained details,
dialogue, soundscape, and music without changing the working FL2VA Context-IR
workflow. Standalone audio can be explicitly used as a voice reference,
performance-driving/reused audio, or a sound and music style reference. Raw
prompts now receive automatic media relationships, voice references no longer
copy source speech by default, scene ambience and effects begin at the first
frame, and malformed local-LLM enhancements retry or fall back safely instead
of being truncated into an unusable prompt. Standard H3 and Omni Prompt
Enhance now validate that every user-written line survives verbatim inside an
H3 dialogue block and that vague discussion requests receive actual scripted
dialogue. Raw Omni prompts are compiled into full six-field Context-IR and
identity pictures are prevented from introducing their source background,
framing, pose, or an opening still. Both H3 enhancers now allocate short
dialogue inside duration-aware speech intervals, fill the opening and remainder
with active nonverbal action, and explicitly suppress voices, grunts, breathing,
and speech-like filler outside dialogue tags. Dialogue is no longer duplicated
as ordinary quoted text, and visual terms such as cinematic or epic no longer
cause an unrequested musical score.

MiniMax H3 model and memory options: the existing FL2VA and Ref2VA entries are
now clearly labeled as the recommended Pruned 20B variants, with optional Full
33B entries for both workflows. Advanced settings can select the recommended
NVFP4-AWQ Qwen3-VL encoder or lower-RAM GGUF Q2/Q4, Quanto INT8, and BF16
alternatives. H3 now probes full versus pruned checkpoints at load time,
restores ConvRot layouts where needed, splits fused Q/K/V projections for
streaming, and profiles the Qwen language and vision towers independently.

MiniMax H3 Turbo LoRA: added the optional LarryVRH low-step adapter for Full
33B FL2VA/Ref2VA models with true 4/6/8-evaluation sampling and independent
video/audio schedules. Fixed active LoRAs bypassing the Full model's ConvRot
activation math and corrected fused-QKV adapter splitting, which previously
produced colorful tiled noise even though the same Full model worked without
the adapter. Incompatible Pruned 20B selections are rejected before loading.

H3 Omni video-reference memory: fixed Match Output references being silently
expanded to a 768-pixel short edge even for 480p/544p output. Reference video
area is now bounded to the requested canvas, long packed projections are
chunked, and video-reference jobs reserve dedicated attention workspace and
reload an already-resident profile when it was loaded with too much transformer
weight on the GPU. This substantially reduces first-denoise VRAM peaks while
keeping Maximum Detail available as an explicit high-memory option.

H3 Studio timing and continuation: Ref2VA/Omni is now limited to its native
single-shot maximum of 345 frames (14.375 seconds at 24 FPS), with incompatible
sliding-window controls hidden and rejected by the backend. FL2VA/First & Last
uses the same 345-frame native window but can continue longer Studio timelines
by feeding each completed window's final frame into the next. One-frame overlap
is removed during assembly, the optional end image is reserved for the final
window, and joined video and audio are trimmed to the exact requested duration.
Portrait, landscape, square, and automatic aspect-ratio selections now remain
native throughout the H3 pipeline.

Director planning and dialogue reliability: model selection is now filtered by
the capabilities required by each Director workflow, preventing image-only,
control-only, fixed-length, or native-audio-output models from being routed into
incompatible jobs. H3 story planning can omit unnecessary image generation,
retains project/world, wardrobe, blocking, and location context in every
independent shot, and compiles locked screenplay dialogue into stable speaker
IDs and native H3 dialogue blocks. Duration-aware shot coalescing permits
multi-speaker exchanges and internal camera changes while preserving complete
lines, and deterministic repair paths recover incomplete local-LLM plans without
silently changing, moving, duplicating, or truncating scripted dialogue.

Interface and diagnostics: simplified H3 model names distinguish First & Last
from Omni while explaining recommended Pruned 20B versus optional Full 33B
weights. Native audio-output badges are no longer presented as audio-input
support, Turbo LoRA compatibility is identified before generation, and
successful high-frequency system-stat polling is filtered from the console
without hiding errors or meaningful API activity. Saved Director jobs whose
process disappeared are now reported as interrupted instead of missing.

## [1.5.5] - 2026-08-04

MiniMax H3: added native local H3 Base FL2VA generation for text, first-frame,
and first/last-frame video with synchronized 32 kHz stereo audio. The initial
integration supports approximately 5-15 second output at 24 FPS across native,
portrait, square, and lower-VRAM resolutions, with revision-pinned automatic
provisioning of the compact scaled-FP8 transformer, NVFP4 Qwen3-VL conditioner,
video/audio VAEs, tokenizer, and processor assets. Ref2VA reference-video/audio
conditioning and hosted 2K regeneration remain outside this initial release.

H3 prompting: added a model-specific local Context-IR Prompt Enhance workflow
with the required multimodal-description, soundscape, music, stable speaker-ID,
and dialogue-tag syntax. Vague discussion requests can be converted into short,
duration-aware scripts; supplied dialogue remains verbatim; and unused time is
assigned to silent visible action to reduce invented speech. H3 enhancement now
bypasses the generic cinematic enhancer and remains one native timeline rather
than receiving sliding-window paragraph instructions.

H3 runtime reliability: corrected compact Qwen3-VL prompt conditioning,
row-scaled INT8 embedding loading, NVFP4 scale application, and causal attention.
Fixed mixed-dtype MMGP profiling and start-frame CPU/CUDA mismatches. Added
bounded activation chunking, explicit transformer working-memory reservation,
and dtype locks so the large packed audio/video sequence can stream on consumer
GPUs without exhausting memory before denoising. Expanded model-free and runtime
regressions for prompt conditioning, quantization, keyframes, scheduling, native
audio, activation memory, and Context-IR formatting.

SCAIL-2 Recast: improved continuous multi-character shots by detecting cast
transitions and supplying late-arriving identities through hidden pre-roll
conditioning instead of publishing artificial visible cuts. Recast assembly
now verifies every generation segment and preserves the exact source timeline.

## [1.5.0] - 2026-08-02

SCAIL-2 editing: rebuilt Recast around native replacement conditioning with
automatic reference isolation, face-detail conditioning, optional official
relighting, bystander preservation, and VRAM-aware 480p/512p/704p profiles.
Added stable color-mapped replacement for up to five people and shot-aware
SAM3 tracking so identities are reacquired and correctly routed across camera
cuts, close-ups, wide shots, and group shots. Added Repaint as a first-class,
shot-aware Edit mode that preserves the source timeline and audio while
changing characters, objects, or scene styling.

LTX-2.3 editing: rebuilt Outpaint around the official In/Outpainting IC-LoRA
and mask-preserving source conditioning, including bounded seam blending,
marker-spill cleanup, accurate canvas geometry, and model-correct sampling.
Multi-scene sources are now split at camera cuts, processed independently,
and reassembled at the exact original length with source audio. Retake now
supports distilled and two-stage LTX-2.3 pipelines. This resolves #28 and #37.

Krea 2: added RAW and Turbo Identity Edit v1.2 models with Qwen3-VL vision
conditioning, instruction editing, inpainting/outpainting, background removal,
and multi-reference support. Added current Diffusers/Kohya LoRA and GGUF
compatibility, a dedicated CivitAI/My LoRAs Krea 2 filter, accurate companion-
weight readiness checks, and default visibility for all four Krea 2 models.
This resolves #35 and #43.

Studio and reliability: model visibility now persists server-side across
Pinokio ports and restarts; newly installed CivitAI checkpoints appear without
a restart; control-video motion is independent of generated, uploaded, or
source audio; Temporal Depth assets are provisioned and verified on demand;
and Voice Reference is enabled independently of experimental features.
Director no longer duplicates single-clip outputs, SCAIL-2 LoRA phases are
normalized correctly, and installed apps survive early GPU-detection failures.
This resolves #19, #36, and #40.

## [1.4.0] - 2026-07-20

Storage and library management: added the Storage Manager with usage
analytics, safe workspace/pipeline/LoRA deletion, duplicate detection and
reclamation across linked installs, and opt-in linked-copy removal through the
Windows Recycle Bin. LoRA views now show sizes, download/release dates, age
chips, and newest-first sorting; CivitAI browsing is cached to reduce repeated
requests and rate-limit pressure.

Director workflow: reference-free runs now create and persist a shared visual
anchor before generating shot images. The Dashboard gained a server-owned,
cancelable repair workflow that skips valid work, survives browser reloads,
resumes interrupted batches, and rejoins completed clips. Fixed missing
thumbnails and clip mappings, generated start images not reaching video jobs,
repairs stopping after one item, and unsafe rejoin of missing or stale media.

Music-video timing: Dashboard reruns now use the same model FPS, frame lattice,
carried frame schedule, and audio window as the original Director run. Rejoin
also preserves the planned source-audio origin while retaining one continuous
soundtrack, fixing shortened replacement clips, cumulative lip-sync drift, and
leading-silence offsets without reintroducing audible clip-boundary artifacts.

Reliability and safety: job cancellation is terminal and race-safe, pipeline
state writes and output ownership are deterministic, and failed media joins
clean up partial files. Model/LoRA downloads now validate complete payloads and
archives before atomic publication, prevent concurrent destination writes, and
offer clearer progress and retry states. Restored expanded Director minor-
content scanning, fixed conditional React hook crashes, tightened NVIDIA-only
launcher gating, and enabled Python regression tests on both public branches.

## [1.3.3] - 2026-07-17

Recast tracking resilience (cocktailpeanut's second report). When the
replace target left the scene mid-clip, or was absent from frame 0,
SAM3's propagation crashed the whole job with "No points are provided".
The mask driver now anchors on a frame where the keyword actually
detects, propagates both directions, and re-anchors past a mid-video
tracking collapse, keeping all masks produced so far; absent-target
frames get empty masks (original footage passes through). Also clamps
the batched grounding chunk window to the video length (latent upstream
IndexError exposed by re-anchored propagation). Both root bugs are
inherited from upstream WanGP's SAM3 tree.

## [1.3.2] - 2026-07-17

Community-report round. Fixed: the first Recast on a fresh install
crashed with "SAM3.1 checkpoint not found" (the masking pre-step runs
before the model download that carries the detector; it now fetches it
on first use); downloaded badges lied for weight-aliased models
(SCAIL-2 Fast, Z-Image ControlNets) because the checker iterated the
alias string character by character - resolution is now recursive and
also counts weight modules and bundled LoRAs; deleting a finetune
leaves shared base weights in place for its siblings; SCAIL-2's
image-reference mask falls back to broader keywords when the configured
phrase matches nothing. New: the download icon in Settings -> System ->
Enabled Models is a real button that pre-downloads everything a model
needs (GPU-free, progress in the banner) via the new
/api/v1/models/{type}/download endpoint.

## [1.3.1] - 2026-07-17

Fix #20: a stale local Hugging Face token made HF reject public files
with 401 ("OAuth token signature verification failed"), surfacing as
"Repository Not Found" for the SCAIL-2 checkpoint. All model-download
paths now retry anonymously when the token is rejected; valid tokens
are still tried first so gated repos keep working. Also hides Recast's
inert resolution/window controls (the endpoint pins SCAIL-2's native
operating point).

## [1.3.0] - 2026-07-17

SCAIL-2 character animation, ported from upstream WanGP v12.3 onto
Maestro's engine with the SAM3 "Magic Mask" stack. Added: SCAIL-2 14B
and SCAIL-2 14B Fast (bundled lightx2v distill, 6 steps, ~13x faster)
as default-enabled Video models; the Recast sub-mode in the Edit tab
(replace a person in a video with a reference character, automatic
keyword-driven masking, preview, scene and audio preserved); a Control
Video input tile for guide-driven models; and a "use current frame as
reference" button on gallery videos. Hardened through field testing:
model-default hydration plus server-side operating guards (sliding
windows, source-fps follow capped at 30, audio remux, true duration
math), a SCAIL-2-aware VRAM budget (in-context tokens), GPU-serialized
Recast detection, and mode-scoped model selection and validation. See
the [README Updates section](README.md#updates).

## [1.2.8] - 2026-07-16

Fix #16: the My LoRAs library view only walked Maestro's own loras
folder while the guide scan and Studio selectors already enumerated
Linked Model Folders. The installed-LoRAs endpoint now uses the scan's
enumeration (primary + linked roots, deduped, mirror-joined sidecars/
guides) and entries carry a Linked badge in the browser.

## [1.2.7] - 2026-07-16

Fix #17, the second domino behind #15 on Linked Model Folder installs:
the internal gemma folder v1.2.6 creates for the text-encoder weight
shadowed the linked install's complete folder for locate_folder, so
the tokenizer load crashed (sentencepiece 'not a string'). The
downloader now completes a partial target folder even when a linked
root holds the full set (self-healing, ~40MB once), and locate_folder
gained required_files so the gemma tokenizer lookups skip folders
without an actual tokenizer inside.

## [1.2.6] - 2026-07-16

Fix #15: on Linked Model Folder installs, text encoders (Gemma 13GB,
Qwen 8B) re-downloaded on EVERY generation and then crashed the load.
download_file moved the weight toward a folder that was never created
(the linked install had satisfied the tokenizer download read-only),
and shutil.move to a nonexistent directory renames the file to the
folder's own name - invisible to the locator forever after. The folder
is now created before the move, the misnamed leftover is cleaned up
automatically (existing victims self-heal), and a missing text encoder
raises a clear error instead of 'Loading Text Encoder None' plus a
TypeError two layers deeper.

## [1.2.5] - 2026-07-16

UI delivery hardening after a community black-screen report: MIME
types for the module bundle are forced server-side (Python reads them
from the Windows registry, which some machines have hijacked to
text/plain - browsers silently refuse module scripts served that way);
a boot watchdog replaces any silent load failure with a diagnostic
page after 10 seconds; and the /classic link works with or without
the trailing slash (the printed banner URL was a 404).

## [1.2.4] - 2026-07-15

Director art-style lock: a vision pass names the reference's medium
once per run and the validated lead sentence ("Maintain the same ...
art style.") is prepended to every image prompt deterministically at
generation time - trailing "preserve the art style" anchors provably
did nothing. Photographic references skip the prefix. Also: motion-
blur/speed-line language is stripped from start-frame prompts in code
(planner energy language leaked into stills), and the performer is
anchored to the reference image so the image model stops inventing a
new design for the star. See the
[README Updates section](README.md#updates).

## [1.2.3] - 2026-07-15

Community-driven round. Added: an Uploads view in the workspace
switcher (browse + reuse uploaded media), a manual model-unload button
in the System panel, and collapsible model families with whole-family
toggles (#14). Fixed: Director Stop aborts the in-flight clip instead
of letting it finish (#12); the Director composer auto-grows upward
(#11); stylized reference images keep their art style; instruction-
example content no longer bleeds into prompts (the dragon) and
user-specified locations are binding; speaker identification actually
runs now (checkpoints auto-download ungated) with music-tuned
clustering; the music Load Settings pencil restores caption, song
description, and the correct audio sub-tab. Changed: a page refresh
starts clean instead of restoring every edit (reverses v1.2.0
save-as-you-type restore; in-session mode-switch persistence stays).
See the [README Updates section](README.md#updates).

## [1.2.2] - 2026-07-14

Director "Analyzing" hang fix for smaller GPUs: the generation model's
VRAM is released before audio analysis loads the vocal separator and
Whisper (Windows' CUDA sysmem fallback made the overflow look like a
silent hang rather than an OOM). Also ships an int8 quanto variant of
the ACE-Step XL SFT transformer (5.5 GB vs 10 GB) so int8-quantized
installs download and load half the model.

## [1.2.1] - 2026-07-14

Fix for existing installs updating to v1.2.0: the enabled-models
whitelist stored in the browser never re-read the shipped defaults, so
the new ACE-Step XL SFT entries stayed hidden and the music default
stayed on Turbo. The curated defaults list is now versioned - new
entries merge into existing installs exactly once - and installs still
on the old music default follow it to XL SFT LM_4B with the model's
recommended settings applied.

## [1.2.0] - 2026-07-14

Two features: light themes (Ivory / Daylight / Pearl as daylight
variants of the three theme families) behind a Dark / Light / Auto
appearance mode that follows the OS, with a large legibility pass so
every status color works on paper; and ACE-Step v1.5 XL SFT, the
premium CFG music model, first shipped anywhere - consolidated weights
hosted at Blizaine/Maestro-Models, a new APG classifier-free guidance
sampling path, and set as the default music model.

Fixes: the vllm LM engine was silently disabled on Windows by a faulty
triton probe (song planning now dramatically faster); LM sampling
defaults now hydrate into the UI (temperature was stuck at 1.0);
Director planning crash on same-sized reference images + false OOM
popup; truncated song durations in the gallery (atomic audio writes);
edits persist as you type and the lyrics prompt survives refresh; new
ACE-Step models classify under Music. See the
[README Updates section](README.md#updates).

## [1.1.3] - 2026-07-12

Fixes: Director-mode start-image thumbnails no longer broken (uploads
endpoint falls back to output-workspace resolution, repairing existing
sidecars too); two-phase "a;b" LoRA multipliers accepted for
user-selected LoRAs on LTX-2 two-stage models (validation now uses the
model's phase capability instead of the request's guidance_phases);
Director LoRA selector uses theme-stable indicator colors so CivitAI
recommendations read green instead of amber on Golden Hour.

## [1.1.2] - 2026-07-12

Director dashboard repair arc: Re-join uses the real concat API with the
source song overlaid; clip reruns generate as a single window at full
planned length (a legacy 129-frame sliding-window default fragmented them
and kept only the first ~5s, breaking rejoin alignment and lip sync);
reruns record the final cumulative save; gallery refreshes after
dashboard actions. Verified end to end on a real 10-clip music video
(rejoined output sample-exact at 150.00s against the 150.00s song).

## [1.1.1] - 2026-07-12

Fixes: Director clip reruns keep the music video's soundtrack (sliced to
the clip's window); dashboard missing-count and Re-join repaired for
multi-clip runs (existing pipeline files backfilled on load); ACE-Step LM
runaway progress display corrected (generation was fine, the counter was
not); Auto-Tune now assigns audio its own memory profile so 12 GB+ cards
get the fast LM decoder instead of the legacy fallback. See the
[README Updates section](README.md#updates).

## [1.1.0] - 2026-07-10

See the [Updates section of the README](README.md#updates) for the
user-facing summary. Highlights: Linked Model Folders (reuse checkpoints
and LoRAs from other installs, read-only), Krea 2 models (Raw + Turbo),
10Eros v1.4 + Reference Pipeline toggle, the LTX-2 Dev quality fix
(leaked euler_ancestral sampler), working STG slider, Load Settings
pencil fix, theme contrast fix (#7), sticky NSFW toggles, and the UI
version badge backed by the repo-root VERSION file.

## [1.0.0] - 2026-07-08 - first public release

Initial public release of Maestro: a local AI video, image, and music studio
built on the [Wan2GP](https://github.com/deepbeepmeep/Wan2GP) pipeline.

### Highlights

- **Studio mode** — manual generation across Video (Frames / Multi-Shot /
  Extend / Blend sub-modes, each with its own isolated working set), Image,
  and Audio. Unified media-driven Inputs panel: drop images/audio/video onto
  tiles and the pipeline (start/end frame, injected keyframes, soundtrack,
  control video, references) is selected automatically.
- **Director mode** — describe a music video or short film and a local LLM
  plans it end-to-end: writes the song (ACE-Step 1.5), analyzes the audio,
  plans per-clip prompts, and renders the full video. Multi-pass planning
  with JSON-grammar-constrained output for reliability on small local LLMs.
- **Music mode** — ACE-Step v1.5 XL music generation with an LLM song-writer
  (describe → Style + Lyrics, editable guide).
- **Edit modes** — Retake (regenerate a time region), Inpaint (SAM 3.1
  text-driven segmentation), Restyle, and Edit Anything (IC-LoRA).
- **Tools** — FlashVSR DiT video upscaling (2x/3x/4x, chunked for long
  videos) and SeedVC revoice with background preservation, usable on any
  gallery or uploaded clip.
- **Voice** — TTS voice cloning, per-speaker voice references, ID-LoRA voice
  identity preservation (experimental), cross-clip voice consistency.
- **Hardware auto-tune** — detects GPU/VRAM/RAM on first launch and picks a
  performance profile; OOM recovery banner with one-click fix.
- **LoRA management** — CivitAI browser with per-LoRA auto-generated prompt
  guides, weight recommendations, and per-checkpoint enhance guides.
- **100% local** — no telemetry, no accounts, no cloud dependency. Optional
  external LLM APIs are opt-in and off by default.

### Requirements

NVIDIA GPU (6GB+ VRAM; 24GB recommended for the full experience), Windows or
Linux, installed via [Pinokio](https://pinokio.computer). Models download on
first use per model (the default set is ~30GB; the full collection exceeds
300GB).
