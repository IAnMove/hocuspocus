# Series Lab implementation

Series Lab is a top-level HocusPocus workspace for persistent episodic production. Its hierarchy is:

`Series → Season → Episode → Scene → Shot → append-only Attempts`

## Persistence and recovery

- Authoritative library: `<workspace>/.series-library-v1.json`.
- Durable planning checkpoints: `<workspace>/.series-jobs-v1/planning/`.
- Durable render checkpoints: `<workspace>/.series-jobs-v1/render/`.
- Imported references are copied below `<workspace>/assets/<series-id>/`; library JSON stores paths and metadata, never base64 media.
- Writes are atomic and workspace scoped. Project and canon commits use optimistic revisions.
- A restart exposes unfinished checkpoints as Resume/Discard cards. Discarding state never deletes approved media.

Every new episode freezes its approved canon, entity definitions, provider/capability profile and reference asset records. Later bible edits therefore do not silently change the old episode. Shot/attempt outputs created after the snapshot remain available to that episode.

## User flow

1. Create an original series or import a Story Lab bible as a new draft.
2. Complete Setup and choose explicit writing, image and MiniMax H3 defaults. Local concept-image generation never silently chooses a recommended model.
3. Prepare a durable canon proposal as text, optionally followed by missing identity/location images. Inspect the proposal before applying it.
4. Review World, Characters, Relationships, Locations, Props, Long arcs, Timeline and Voice bible. Approving the reviewed canon creates a new canon revision.
5. Create an episode, then generate an outline or a complete editable script and a duration-aware shot proposal. Planning uses the frozen canon and compact prior-episode summaries. Each generated video is 5, 10, or 15 seconds; longer episodes add shots instead of extending a clip.
6. Inspect or manually override each deterministic reference manifest. Loose portraits are never labelled as exact start frames; composed start/end frames are explicit shot assets.
7. Render selected, missing, failed or all unapproved shots. Cancellation records interrupted attempts and recovery appends a new retry instead of overwriting history.
8. Preview thumbnail-first attempts, approve/reject them, regenerate individual rejected shots, and open the approved sequence in Video Editor.
9. Accept/reject individual proposed continuity facts. Only accepted facts update canon for later episodes.

## HTTP surface

The `/api/v1/series` resource (routes in `tests/fixtures/route_table.json`) includes:

- series list/create/get/update/delete/duplicate and Story import; the whole library (`GET`/`PUT /series/library`); series templates (`GET /series/templates`, `POST /series/templates/{template_id}`) that create a show with its cast, places and a five-shot 2D pilot;
- episode list/create/get/update/delete, a compact read (`GET .../episodes/{episode_id}/compact`: script, shots with layout and lines, last takes, language versions) and **episode from script** (`POST .../episodes/from-script`): one compact bilingual script becomes a whole episode after every character, pose, location, file and effect is checked against the series; `check: true` only validates, `episode_id` rewrites an episode and keeps its takes by shot id;
- canon preparation start/status/cancel/resume/apply and reviewed-canon approval; one-click known-series bootstrap into an editable, unapproved bible;
- episode planning start/status/cancel/resume/apply, plan recovery/discard and shot duration preview;
- deterministic episode/shot reference routing and **reference refresh** (`POST .../episodes/{episode_id}/references/refresh`);
- H3 render start/status/cancel/resume/recovery/discard; attempt approve/reject and bulk approve;
- **[prepare an episode](PREPARE_EPISODE.md)** (`GET` and `POST .../episodes/{episode_id}/preparation`) checks readiness and offers a choice of scenes. A separate write saves only choices from that revision.
- **native render** (`POST .../episodes/{episode_id}/native-render`; jobs under `/series/native-render/jobs/{job_id}` with status/cancel/resume and `/series/native-render/recovery`): 2D animation and configured 3D shots rendered on the server, including explicit subsets checked against a preparation report, with each line in the character's voice for the requested language (checked with speech QA), phonetic mouth cues, an editable Video 2D scene and a take appended to the shot;
- **language versions** (`PUT`/`DELETE .../episodes/{episode_id}/language-versions/{language}`, `POST .../language-versions/{language}/translate`): the same shots and line ids with their own text, cards, music, takes and cut;
- assembly start/status/cancel/resume/recovery/discard (`/series/assembly/...`): the approved takes of one language cut into a chapter at -16 LUFS with SRT/VTT and an optional burned-in copy. A take's `startTimeSeconds` / `endTimeSeconds` is cut first (`services/series_take_range.py`: frame-accurate picture, the same times on the sound, source frame rate). Absent or `0`/`0` leaves the file; a backwards range or a start past the file is refused; an end past the file means to the end. A join of more than 16 clips is split into balanced blocks (`ASSEMBLY_BLOCK_CLIPS` in `mix_concat.py`) so ffmpeg does not keep a decoder for every shot; the blocks are joined with the same filter. ffmpeg children raise their OOM score so the kernel stops them before the server; an OOM kill fails the job with "Out of memory while assembling…";
- **produce** (`POST .../episodes/{episode_id}/produce`; jobs under `/series/produce/jobs/{job_id}` with status/cancel/resume): render the original and every language version with automatic approval, retry failed shots once, then assemble each language;
- **3D location plates** (`POST`/`GET .../locations/{location_id}/plate3d`): a Video 3D scene rendered once as the silent looping background of a location; 2D shots in that location use it;
- **plate stage** (`POST .../locations/{location_id}/stage` stores or clears `layout2d.stage`; `POST .../stage/check` draws a grid over the plate, as a workspace file, and returns the numbers to read it by): the plate's perspective (`horizon`, one reference object `{baseY, heightPct, heightM}`, `floorTop?`, all fractions of the plate height) so a 2D wide or two-shot sizes each cast member by `heightM` and `depth` (0 far to 1 near, default near; `medium` and `close` keep their framing) with `height = h / ref.heightM * ref.heightPct * (feet - horizon) / (ref.baseY - horizon)` (`app/services/series_stage.py`, mirrored by `ui/scripts/seriesStage.ts`). The replies tell the camera height the numbers imply (`eyeHeightM`, about 1.6 m is right) and `check` also gives a horizon guess with its confidence (a guess: a room has no visible horizon). Series Lab's location panel edits it; the script check warns `figure_scale_off` and `stage_missing`;
- **staged review** (`GET`/`POST .../episodes/{episode_id}/review`): the episode's production mode and each shot's plan and preview decision and notes (see below);
- **one shot** (`GET .../episodes/{episode_id}/shots/{shot}` and `POST .../shots/edit`, by id or number; `stored: true` also returns the stored shot, the episode's review and language versions for Series Lab to merge); **its lines' voices** (`GET`/`POST .../shots/{shot}/voices`, jobs at `GET /series/voice-jobs/{job_id}`): each line's recording and one line recorded (or retaken) now with the render's speech path; **its 3D scene in the editor** (`POST .../shots/{shot}/scene3d/editor` returns the shot's working scene before anyone talks, `POST .../scene3d/from-editor` saves the edited scene and returns the shot's new `scene3d`); and the workspace files a shot can name (`GET .../{series_id}/shot-files?kind=audio|image|video|model`);
- asset import (`POST .../assets/import`, also `asTake` for finished shot videos), selected CanonDelta commit, and the guides `GET /api/v1/series-agent/guide` (working guide) and `GET .../{series_id}/guide` (guide plus the live series bible).

All mutating requests carry a workspace in their JSON body, or a workspace query parameter for DELETE. Generated video metadata records the exact effective prompt, negative prompt, H3 model, seed, settings/frame count, reference manifest, request hash, job ID, creation/submission/completion timestamps and elapsed milliseconds.

## Finished episode videos

Series Lab → Review shows the latest local assembly, earlier exports, and imported episode videos marked as masters. Choose a version to play it inline, open it in a new tab or download it. For a delivery assembled outside the shot editor, use `series.asset.import` once for each cut, even if the episode has no native assembly. Give each version a distinct name.

```json
{
  "version": 1,
  "intent_id": "import-episode-1-subtitled-v1",
  "input": {
    "workspace": "documentary",
    "series_id": "series_1",
    "owner_type": "episode",
    "owner_id": "episode_1",
    "kind": "video",
    "reference_role": "episode-master",
    "name": "Episode 1 · Spanish subtitles",
    "file": "episode-1-es.mp4"
  }
}
```

Use the actual IDs from the project and an existing workspace file. Record the returned `result.asset.id` and reuse that ID for the same cut. A new import can create another copy. This works from an MCP client, the Wizard or a terminal client invoking the tool. For the HTTP import endpoint use `referenceRole` and a valid `uploadPath`. Keep `as_take` for shot-level clips. Importing an episode master leaves approved shots, native assembly history and canon unchanged.

Older projects can already have an episode delivery brief with `delivery.masters[].assetId`. Review resolves those IDs against local episode-owned video assets too. It ignores remote links and bare filenames from the brief. If local playback fails, the other versions and the file actions remain available.

## MCP surface

The same operations are published as `series.*` tools on `/api/v1/mcp` and on the reduced `/api/v1/mcp/series` profile, which serves only the series tools and tells the agent to start with `series.guide`; a single-user OAuth 2.1 sign-in lets connectors such as ChatGPT connect with their own revocable token (see [CHATGPT_MCP](CHATGPT_MCP.md)). The catalog and its descriptions live in `app/services/series_commands.py`:

| Tool | What it does |
| --- | --- |
| `series.guide` | Start here: the working guide (steps, shot format, conventions, pitfalls) and, with `series_id`, the live bible: characters with kit, poses and voices, locations with variants and anchors, workspace music and sound files, episodes so far and the next id prefix. |
| `series.templates`, `series.create_from_template` | List the series templates (cutout satire, host explainer, office sitcom...) and create a series from one in Spanish or English, pilot included. |
| `series.list`, `series.get`, `series.create`, `series.update`, `series.canon.approve` | Read the whole project, assets included; create one; update it at an exact revision (omitted top-level fields stay, a sent object or list replaces that field whole); approve the reviewed canon. |
| `series.episode.create`, `series.episode.update`, `series.episode.get` | Create an episode that freezes the approved canon, save its editor fields at the series revision, and read it compactly. |
| `series.episode.from_script` | Write a whole episode from a compact script: scenes, shots with framing, camera, cast, bilingual lines, cards, music, timed sfx and fx, props, timing and 3D dialogue shots; `check: true` only reports problems. The script written is kept as the episode's next script revision. |
| `series.episode.script.get` | Read the scripts written into an episode, exactly as they were sent: every revision (who, when, shots, languages) and one in full. Series Lab's Episode tab views, downloads and rewrites from them. |
| `series.episode.prepare`, `series.episode.stage` | Inspect coverage and compare camera choices. Save selected pairs of shot and choice IDs with the same revision, locale and mixed setting. |
| `series.episode.render_native` (+ `.status`, `.cancel`, `.resume`) | Render 2D and prepared 3D shots. Pair `base_revision` with a nonempty `shot_ids` to guard the selection. Supports approval, language versions and per-shot resume. |
| `series.episode.language_version.set`, `series.episode.translate` | Write a language version by hand (dialogue, cards, music per shot) or translate every line and card with the configured LLM for dubbing. Translated texts are marked `machineTranslated` until a person edits or checks them. |
| `series.take.approve`, `series.asset.import` | Approve one completed take (optionally for one language version); import a workspace file as a reference image or as a finished take. |
| `series.assembly.start`, `series.assembly.status` | Cut the approved takes of a language into a chapter with subtitles and read the job. |
| `series.episode.produce` (+ `.status`, `.cancel`, `.resume`) | Render and cut an episode in one call: every language, automatic approval, one retry per failed shot, burned-in subtitles unless disabled; `chapters` lists the files. |
| `series.episode.review.get`, `series.episode.review.set`, `series.shot.review.set` | Read an episode's staged review (mode, steps left, every shot's decisions and notes) and set the mode, decide shots or answer a note (`by: agent`); the setters take an envelope `intent_id`. |
| `series.shot.get`, `series.shot.update` | Read and edit one shot by id or its number in the episode, in the script vocabulary; only what changed is written and a take that no longer fits loses its approval. |
| `series.shot.voices`, `series.shot.voice` (+ `.status`) | List each line of a shot with the recording the next render reuses, and record one line now (or `retake` it) as a job; the take is untouched until the shot renders again. A completed job's `result` includes `filename`, `duration`, `wer`, `attempt`, `key`, `reused`, `retake`, `warning` / `warnings` and `cleanliness` (the same object `qa.speech` and the server render attach). |
| `series.location.plate3d` (+ `.status`) | Render a Video 3D scene or document as the looping plate of a location; when the export is ready it becomes the location video. |
| `series.location.stage.set`, `series.location.stage.check` | Calibrate a plate's perspective once (`horizon`, `ref {baseY, heightPct, heightM}`, `floorTop`) by looking at the grid `check` draws over it; the 2D wide and two-shots there are then sized by each cast entry's `depth` and `heightM`. |

The same module publishes the character tools the profile also serves (`characters.list`, `characters.get`, `characters.save`, `characters.styles`, `characters.rig.flat`), next to `qa.speech` and `studio.key` from the shared catalog; `tests/test_series_commands.py` and `tests/test_local_mcp.py` keep the HTTP and MCP surfaces aligned.

## Shot inspector

**5 · Validation** shows every shot of the episode as a tile, grouped by scene: the latest take's thumbnail, or the
shot's plan sketched from its location background and the cast's pose drawings (`planBackground`, `planCast` in
`ui/src/features/series/inspector/model.ts`), with its number, length, method, review state, a quick approve and
**Open**. The opened shot (`inspector/SeriesShotInspector.tsx`) reads the shot as `series.shot.get` returns it and
shows its take (switch takes, scrub), its review and notes, and one **Re-render this shot** that says what the render
regenerates: the lines without a recording for their text and voice, the 2D or 3D scene and the take, the foley. A
generated or imported take is not rendered: its cut sound is laid at the assembly. Every part of the shot is a
section with **Edit** (`inspector/*Part.tsx`):

| Part | Edits (script keys) | Also |
| --- | --- | --- |
| Characters | `cast` (character, pose, x, scale, `depth`, `heightM` on a plate with a stage, motion, entrance); a 3D shot's `scene3d.cast` poses | Open the character's kit on that pose; it returns to the shot. |
| Dialogue | `lines` (speaker, text in every language, emotion, delivery, pause, room) | Play each line (and its room copy); record it or a new take alone (`.../voices`). |
| Location and set | `location`, `variant`, `layers` (own list, `[]` turns the location's off), `castDepth` | Pick the location's background among its images or generate one (location-wide). |
| Props, screen effects, sound effects | `props`, `fx`, `sfx` (at a second, on a line's start or end, on an entrance; `in`/`length`) | Sound effects play here. An `fx` with no `duration` or `size` takes its class defaults: a presence effect lasts the shot and covers the person or the screen, a hit lasts 0.25–1 s sized to the framing (`SCENE_EFFECTS_AND_MCP.md`). |
| Music and foley | `music`, `foley`, `voiceRoom` | The episode score cue and the location ambience it plays under. |
| Framing and timing, card | `framing`, `camera`, `timing`, `duration`; `card` | |
| 3D scene | `scene3d` quality, look, objects (position, rotation, scale, clips, hold, motion, appearance) | **Edit in Video 3D**: see below. |
| Video take | `clipAudio`, `clipVolume`, `clipFit` | The source clip's prompt, start frame and seed (its sidecar); another clip as a new take. |
| Takes | | Use a take; open the Video 2D/3D scene it was made from (exported back as a new take). |

A section keeps its draft in session storage (`inspector/inspectorStore.ts`) until **Save** sends only what changed
through `series.shot.update` (`store.editShot`, which merges the stored shot, review and versions without reloading
the library); so a trip to an editor and back keeps it, and the tile says the shot has unsaved edits. **Edit in Video
3D** (`inspector/scene3dPlan.ts`) opens the shot's working scene (`series_shot3d.open_shot_scene`: template or saved
scene, length, look, sound, screen effects and objects) in the Video 3D editor; **Save to the shot** in the editor
banner saves the scene as a `.world3d.scene.json` without the shot's own `shot-*` effects and `scene-*` sound, makes
it the shot's `scene3d.scene` and refreshes its objects from the editor (an object deleted there leaves the list; a
speaking cast member's object must stay), then writes it with the shot edit and returns to the shot. One line's voice
(`services/series_line_voice.py`) is recorded with `SeriesNativeRender.record_line`, the render's own path, as
`ln-<episode>-<beat>-<key>.wav`; a retake records under another name (another seed) and replaces the recording only
when it is good. The finished job copies the render's `cleanliness` and `warnings` (`voice_unclean`,
`voice_out_of_band`, `expression_moved_for_speech` is a render-item warning, not this job). Nothing records while
the episode renders on the server.

## Dialogue and effects in a rendered scene

A saved Video 3D scene can keep an actor's body, animation and held props during
dialogue. Assign the model a face with `world3d.scene.face` using the same
Character Kit as the speaking role. In `scene3d.cast`, use the object's ID.
The shot uses the selected pose or the one on the face. A different kit on
the model is reported before publishing the scene. Empty template markers,
image actors and directional sprites continue to use their cutouts. A
previously approved take stays unchanged until you request a new take.

Keep dialogue and effects separate until export. In Video 2D, use `audioTracks` with `kind: "speech"` for
voice and `kind: "sfx"` for effects. The mixer combines file effects and the scene's generated effects,
then measures them against speech every 20 ms. The default effect reduction is 12 dB. A loud hit over a quiet
voice gets additional attenuation. Music keeps its original level unless the scene specifies `audioMix.duckDb`.
That setting gives the reduction for all background tracks, including the 10 dB chosen by Series for spoken 2D
shots. An explicit zero disables ducking.

Video 3D applies the same 12 dB target to screen and world effects, Series sound cues and shot ambience.
Audible character clips, `world3d.scene.talk` lines and production audio used for lip sync supply the voice
reference. Preview uses clip times and volume. Export measures the decoded samples, including trims and playback
speed. Both scene exporters protect the 300 ms around speech, with a gradual fade down and recovery.
The adjustment leaves the original voice untouched. It cannot separate sounds already mixed in an imported
video or adjust a new layer added later at episode assembly.

## Staged review (production modes)

Series Lab → **5 · Validation** lets the user validate every shot from inside HocusPocus, also from a phone over the
LAN. Each episode has a production mode (`episode.review.mode`, server-validated, default `direct`):

| Mode | Render (`render_native`, `produce`) | Assembly |
| --- | --- | --- |
| `direct` | Everything, as before. | Every approved take. |
| `plan` | Only shots whose plan is approved; the rest are listed as `waiting`, not failed. | Refused (409 `review_pending`) while a plan is not approved, unless `force`. |
| `preview` | A **preview** pass for an approved plan (2D: the normal render, which has one quality; 3D: exported at `draft`, no supersampling or motion blur; take `reviewStage: "preview"`, never approved); a **final** pass after the preview is approved (3D at its own quality; take `reviewStage: "final"`, approved); or a **promotion** when the approved preview already is the final (2D, draft 3D) and nothing it was made from changed: approved, nothing renders. | Refused while a plan or preview is not approved or a final is missing, unless `force`. |

`produce` in a staged mode stops before the cut with status `waiting` and `job.waiting` while shots wait; resuming it
after the approvals renders again (previews' finals) and cuts. Language versions follow the original's approvals and
render their takes as finals.

The state is server-owned (`app/services/series_review.py`, gating in `series_review_gate.py`) and stored on the
episode:

```json
"review": {
  "mode": "preview", "updatedAt": "2026-10-06T10:00:00Z",
  "shots": {
    "e1s05": {"plan": "approved", "planAt": "…", "planDigest": "3f1c…", "planBy": "user",
              "preview": "changes", "previewAt": "…", "previewDigest": "3f1c…", "previewAttemptId": "attempt_…",
              "previewBy": "agent",
              "notes": [{"id": "note_…", "at": "…", "stage": "preview", "text": "Inés más a la izquierda", "by": "user"}]}
  }
}
```

`planBy`, `previewBy` and a note's `by` say who decided or wrote: `user`, `agent` (an MCP client, through the
loopback's `X-Hocus-Actor`), `wizard` or `server`, the same words as a take's `approvedBy`.

A shot without an entry is pending. Each decision keeps the digest of the shot's content (lines with speakers, cast,
`layout2d`, `scene3d`, location, framing, camera, wardrobe, props); when that content changes by any path
(`series.episode.update`, a `from_script` rewrite, the editor) the decision goes back to pending and the notes stay.
A preview decision is about one take: a newer take that is not its final puts it back to pending. A whole-project
`PUT /series/{id}` keeps the stored review, so an older browser copy cannot undo a decision. Episodes without
`review` behave exactly as before and nothing renders again because of it.

## MVP boundaries

The optimized production path remains a manually reviewed short pilot, but episode planning scales to the saved target runtime with duration-aware shot counts. Every shot has a nominal duration of 5, 10, or 15 seconds, the generated H3 request stays below the hard 15-second ceiling, and dialogue is limited to one speaker per shot so speaker changes become separate clips. Native dialogue includes exact text/emotion but lip sync is explicitly best-effort. A one-click known-series bootstrap may seed a broader reusable draft bible (up to 12 recurring characters/locations, 24 relationships and 12 props) from the selected writing model's general knowledge. It performs no live web research, copies no scripts or dialogue, preserves uploaded assets, and never approves the generated canon; users must verify facts and rights before production or publication. Controlled TTS, training/fine-tuning, crowds with individually stable identities and automatic publication remain non-goals.

## Verification

From the existing environments:

```bash
cd app
env/bin/python -m pytest -q ../tests/test_series_library.py ../tests/test_series_reference_router.py ../tests/test_series_planning.py ../tests/test_series_jobs.py ../tests/test_series_render.py ../tests/test_series_lab_ui.py ../tests/test_video_editor_preview_canvas.py

cd ../ui
npm run lint
npm run build

cd ..
app/env/bin/python -m pytest -q tests
```

Broader Story Lab, Director, job lifecycle and Video Editor regression suites are required before release.

## Reference images and mixed production

In **Canon → Characters / Locations**, **Generate reference image** uses the subject description and the series visual style. The prompt can be edited before submission. Generation uses the configured image provider and the existing image job queue. A pending job can reconnect from the same browser without submitting another generation. Images are copied into the series asset library with their prompt, provider and job provenance. Choose the primary character image or remove a reference from its card; removing a reference preserves its file and earlier episode evidence.

Location references use a dedicated empty-environment prompt. Before a new location image job, the series writing model extracts the physical setting and environment rendering style, removing character-design instructions and occupants even when mentioned in the location description. **Prepare environment prompt** previews that editable result without generating an image. The same preparation is used by the Setup and Shots reference batches. Failed preparation does not submit an image; reconnecting an existing image job preserves its original prompt. Locations use 16:9 framing, an explicit zero-occupant instruction and clean local model defaults so an old character reference cannot leak in from Studio. The scoped writer uses `/api/v1/llm/generate` with optional `writingProvider`, `writingModel` and `writingBaseUrl`, preserving the configured global model.

Review the result and approve the canon. New episodes capture those references automatically. For an existing pilot, click **Use approved references in this episode** directly in Shots (the Episode room also retains its refresh action). This updates the matching characters' and locations' reference images, preserving the episode's frozen story, dialogue and existing takes. Active rendering and stale revisions block this update.

**Setup → Allowed production methods** stores a nonempty `allowedProductionMethods` list:

| Value | Shot workflow |
| --- | --- |
| `generated_video` | Automatic video-model rendering with the configured H3 variant. |
| `animation_2d` | Open the episode references as editable character/background layers in Video 2D. |
| `animation_3d` | Open an editable spatial composition using reference image planes; models can be assigned in Video 3D. |
| `imported_video` | Import a completed clip from another workflow or generator. |

Select several methods to permit a mixed episode. The planner chooses `productionMethod` per shot from that list; each shot can be reassigned manually. Existing legacy shots retain `generated_video`. H3 batch rendering processes only permitted model-video shots, and checks the permission again before running queued shots. Native/imported shot durations are editable independently of H3 duration quantization.

The same production-method checkboxes are available at the top of **Shots**, including in existing series. Enabling a method adds it to every shot's selector. To reassign an existing episode, choose the enabled method in **Method for shots without a take**, then click **Apply to shots without a take**. This updates eligible shots in the current episode, preserving completed/approved takes and queued/running/cancelling attempts. Each shot's **Configure series methods** link returns to the checkboxes. Changing the allowed list alone preserves existing shot assignments.

**Generate all** runs the existing Scene Animator automatically: prepare source-keyed transparent cutouts, generate each dialogue line with the exact linked Character Kit voice, measure its audio, extend the shot when needed, save editable keyframes and audio, export, then import a completed but unapproved take. It skips existing drafts/finals and active attempts. A visible batch banner offers stop-after-current-shot. Keep the browser tab open; completed takes persist independently and retry processes only missing takes. This is basic limited-animation blocking. Dialogue preflight requires the exact linked kit's approved base and four compatible, approved mouth states with saved placement. Missing setup links to Character Creator. The compositor mounts mouth overlays parented to the exact Series character layer and compiles held keyframes from offline phonetic analysis of each isolated recording. Four-state rigs use compatible fallbacks; nine-state rigs retain additional articulation. A wiped base uses its own source-keyed transparent derivative; the original image and its cutout cannot replace the mouthless pose. The batch does not create mouth rigs or complex acting.

**Generate all / Regenerate all** is the main 2D action. Generate processes missing shots; regenerate explicitly creates new versions of all permitted, inactive 2D shots, including current, approved and silent shots. Each shot has a matching **Regenerate this shot** action that scopes the batch to its exact ID. Existing saved scenes retain recorded audio and authored motion while refreshing the saved mouth setup; a shot without an editable scene uses the normal draft preparation path. Draft regeneration accepts structurally complete saved pending base/mouth assets; missing, rejected or incompatible assets block only their affected shots and link to Character Creator. Initial generation retains its approval checks. The batch appends unapproved takes and never changes character approvals or approved originals. A persisted receipt links to History, where new versions are labeled; assembly uses approved originals until the user chooses a replacement. Opening a generated shot previews its latest completed, non-rejected version. Production settings are grouped once, each card has a single **Edit shot** disclosure, ready reference preparation and irrelevant AI controls are hidden, and 2D voice/mouth settings link directly to Character Creator. The narrower changed-mouth planner remains available internally for selective updates. Offscreen speakers keep their audio without animating another character.

Character cards expose the same background-removal operation. A derived Series asset records the original source ID and cleanup job ID; the approved identity image and canon are preserved. Changing the source requires a new cutout. The saved scene filename accompanies each automatic take, so opening its production editor reloads its actual animation/audio.

The per-shot 2D/3D buttons also prepare scenes; further animation, model assignment, facial rigs and export can be completed in those editors. Import the exported video back into its shot using **Import video as a take**. The server verifies the video stream and duration, appends a completed take, and preserves earlier takes and approval. Approve the imported take in Review to include it in the normal episode assembly.

Both animation methods require an approved environment image and approved images for every visible character in the episode snapshot. Setup shows environment/cast preparation counts and links to their Bible cards. Each animation shot displays the assigned environment, its optional variant and the exact reference previews; preparation stays disabled until all required images are available. Video assets, derived thumbnails and unapproved references do not satisfy this requirement. Establishing shots can have an empty cast, but still need an environment. When a planning response omits an animation shot's location, it inherits its script scene's canonical location; a plan without either is rejected. Shots also shows **Generate all missing references**, which generates only the characters and locations used by this episode that lack an image. It deduplicates subjects across shots and skips completed imports on retry. Generation does not approve canon or replace the episode snapshot. **Review and approve canon**, then **Use approved references in this episode**, complete the workflow. References that already exist in the series are labelled as available for incorporation rather than missing images.

The normal project PUT API persists `allowedProductionMethods`; episode/shot updates persist `productionMethod`. To refresh approved references in an existing episode, POST `/api/v1/series/{seriesId}/episodes/{episodeId}/references/refresh` with `workspace` and the current series `baseRevision`:

```javascript
const result = await fetch(`${base}/api/v1/series/${seriesId}/episodes/${episodeId}/references/refresh`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ workspace: 'default', baseRevision: series.revision }),
});
if (!result.ok) throw new Error(await result.text());
const updated = await result.json();
```

```python
response = requests.post(f'{base}/api/v1/series/{series_id}/episodes/{episode_id}/references/refresh',
    json={'workspace': 'default', 'baseRevision': series['revision']})
response.raise_for_status()
updated = response.json()
```

```bash
curl -X POST "$BASE/api/v1/series/$SERIES_ID/episodes/$EPISODE_ID/references/refresh" \
  -H 'Content-Type: application/json' \
  -d '{"workspace":"default","baseRevision":12}'
```

Import a completed take using the existing `/api/v1/series/{seriesId}/assets/import` endpoint with `ownerType: "shot"`, `ownerId: shotId`, `kind: "video"`, `asTake: true`, and an `uploadPath` returned by `/api/v1/upload`. Both imports and reference refresh are supported by the full and core runtimes. The automatic H3 renderer remains part of the full runtime.

## Reusable character voice and lip-sync configuration

**Canon → Characters** owns the setup entry for each series character. It reports voice, 2D mouth-pack and 3D face-calibration readiness separately. An empty library no longer leaves the user with only an unlinked selector: **Configure in Character Creator** navigates to a dedicated, spacious editor in the Character Creator tab with the exact character name and reference image as a draft. Identity selection is locked to that subject. Voice and model drafts survive studio-tab navigation; the 2D workshop retains its existing scoped recovery. The sticky **Save everything and return to Series Lab** button merges voice/model fields with the mounted mouth workshop (or its scoped recovery draft) in one revision-checked Character Kit write, awaits the Series link, then returns to the source character and episode. Failed saves retain drafts and do not navigate. A fully saved session can yield to another character when navigating by studio tabs; unsaved sessions remain protected. Saving persists a Character Kit and its exact workspace/id link in the series. Editing that link opens the same identity; it never matches or merges characters by name. The compact Series card keeps a visible selector for linking an existing library character and separate readiness indicators for voice and lip sync. Saving links only the original series/workspace/character; changed selections are never silently overwritten.

Voice-only characters do not need a GLB. The 3D model is optional; configuring the 3D face still requires a verified GLB. The 2D workshop opens the saved character's exact ID and keeps its recovery draft separate from other characters and the general workshop. A missing image or unprepared mouth remains visibly pending. Opening or saving settings does not generate audio, images or video. The 2D workshop includes a prerecorded English sample and its bundled Rhubarb timing; playback uses the current draft mouth shapes without upload, TTS jobs or approval changes. The generic sample voice is distinct from the configured character voice. Eyes/blinking live in an optional collapsed section; missing eye overlays use the drawn eyes. **Apply placement to all mouths** copies the selected mouth transform and does not freeze animation.

Dialogue-shot speech controls open the same Character Creator destination directly. The advanced voice table links to the corresponding character card. The 3D speech workflow consumes the linked kit's model, face settings and local TTS preset. 2D mouth preparation continues through the existing workshop and compositor. Native-audio AI video does not consume the local TTS voice ID; its provider generates the voice. Scene audio and existing takes remain independent of character settings.

### Render actions and approval guidance

**Shots** and **Results** report reference readiness separately from video takes: not created, awaiting review, or approved. Missing reference names open the exact character/location card, and pending-take links select their shot or review slot. Approving a character image does not create a video take.

**Generate AI draft takes** creates unapproved takes only for shots assigned to permitted AI video generation. Results shows method-specific shortcuts for 2D/3D preparation and importing clips. Its history and playback actions send native/imported shots to their production controls instead of the AI regeneration form. Empty AI requests are blocked before submission in both the UI and Wizard. Failed retries use the latest attempt; explicit per-shot AI regeneration can still append an alternative while retaining an existing approved take. The automatic 2D batch runs those editor steps and imports its outputs; manual 2D/3D exports can still be imported and reviewed individually.

## Phonetic 2D speech and resting faces

Automatic 2D generation and regeneration analyze isolated recordings with the shared offline Rhubarb service. Saved scene beats retain nine-position phonetic cues and their audio/text provenance; four-state kits use compatible fallbacks. All configured visible actors use the saved mouthless base and resting mouth, including listeners and silent shots. Saving Character Creator also composes a reusable resting still. Twenty-six reusable styles (twenty of them added with this work) and ZIP downloads are included. See [speech quality, mouth packs and API](../character-kits/SPEECH_QUALITY.md).
