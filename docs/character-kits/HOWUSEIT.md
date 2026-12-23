# HOWUSEIT — Character Kits and Face Rig

Operator guide for reusable **2D cutout puppets**: one reviewed body or pose,
mouth overlays, an optional blink, and pose-local face anchors. This is not
Character Creator's Hunyuan turntable and not MiniMax H3 lip-sync.

UI: **3D Video** sidebar (`SceneAnimatorPanel` → Character Kits). Code:
`ui/src/lib/characterKit.ts`, `ui/src/lib/characterKitFaceRig.ts`, and
`ui/src/lib/cutoutDialogue.ts`. Persistence:
`app/services/character_kit_library.py`. Cleanup:
`POST /api/v1/character-kits/face-rig/cleanup`. HTTP boundary:
`app/_launch_runtime.py`.

Related: [3D Video compositor](../3d-video-compositor/HOWUSEIT.md),
[Character Creator orbit](../3d-video-compositor/HOWUSEIT.md#54-hunyuan3d-mesh),
[Studio Tools rembg](../tools/HOWUSEIT.md) (general image background removal;
Face Rig cleanup is a different endpoint).

---

## Load or create a profile

Character Creator has two tabs. **Create character** makes a character or edits one. **View characters**
lists the characters of every workspace as rows: picture, workspace, kind, photos and poses, voices,
what it is ready for (mouth drawings, blink, a Video 3D model, a 3D bust or body), use and creation date.
Search, sort and filter by any of these; each option shows how many characters it would leave. Click a
row to open that character in **Create character** with its details (drawings, poses, photos, 3D models,
voices) above the editor.

You can also go to **Studios → Character Creator → Load character** and search by name, description or workspace.
The results include kits with no reference pictures. Opening a result reads the original kit.
**Save changes** writes to the workspace shown above the form. If the library changed elsewhere,
reload before editing again. **New character** starts in the active workspace. All three kinds
(real, inspired and fictional) use the same editor.

* Select **Crop and resize**, frame the subject and adjust the output size. The crop is a new image.
  Cropping a kit drawing adds a reference without replacing its pose. The first photo is primary.
* **Record voice** needs microphone permission on HTTPS or localhost. Record 3–30 seconds,
  stop and preview the take. You can also import audio. Leave the transcript blank for Whisper
  when saving a new recording, then correct the words and save again.
* **Describe from photos** sends up to eight references to the configured vision model in batches
  of four. Crop group photos before sending. Review and edit the suggestion before applying it.
  Personality is written separately by the author. **Voices, poses and 3D models** opens the
  advanced editor for the saved kit.

Clients can PATCH `/api/v1/character-kits/library/kits/{kit_id}/profile` with `workspace`,
`baseRevision` from the library and the changed fields from `characters.create`. Use `lookNotes`
for appearance and `personality` for behavior. Omit unchanged media, send `photos: []` to clear
photos or `voice: null` to remove the primary voice. A stale revision yields HTTP 409.

The default vision provider is the one configured for multimedia prompts. To use a dedicated
OpenAI-compatible loopback service for these suggestions, set `HOCUS_CHARACTER_VISION_URL`,
`HOCUS_CHARACTER_VISION_MODEL` and optionally `HOCUS_CHARACTER_VISION_KEY_FILE` on the server.

### The favorite picture

In the character details, click **Make favorite** under one picture: a drawing, a pose or a photo.
Automatic tasks and agents take the favorite as the character's reference:

* `characters.find` returns it as `favorite`, and as `cover`.
* `series.shot.direct` picks it when no other picture matches the shot better.
* The **«From character»** dialog lists it first.
* Story Lab takes it as the character's still. When the favorite is the base drawing, the still
  keeps the base with its resting mouth.
* New animations start from it when it is the base or the identity drawing. A photo or a pose
  does not replace that drawing.

Click **Favorite** again to clear it. Save or discard the profile changes first: the button
saves at once. If you remove that picture, the character has no favorite. Without a favorite,
tasks take the first picture.

### The character's own 3D models

The character details have a **3D models** section with two places, both optional and
independent of the photos:

* **Bust · portrait**: the head and shoulders. Turn it to see the likeness from every side.
* **Body · T or A pose**: the whole body standing with the arms open. This is the pose
  `model3d.rig` detects when it adds a skeleton and animation clips. A bust cannot be rigged
  to walk.

Each one is a `.glb` file. Choose it from the computer (it is uploaded) or from HocusPocus. The
file stays where it is and is not copied. The section shows each model in 3D: drag to turn it.
**Remove** takes it away from the character and does not delete the file. If the file was moved or
deleted, the section says so. Save or discard the profile changes first: these buttons save at once.

These models are not the character's Video 3D model (`speech3d`, the GLB its 3D speech is set up
on, the «Video 3D model» filter). A bust is never offered for 3D speech. The **View characters**
tab filters by «3D bust» and «3D body». To rig the body, give `model3d.rig` an upload URL as
`source` as it is. For a workspace file (`/api/v1/file/<name>?workspace=W`), give `<name>` with
that workspace.

The same profile edit is open to agents. MCP `characters.model3d` takes `workspace`, `kitId`,
`slot` (`bust` or `body`) and `model` (a `.glb` URL, or `""` to remove it). `characters.create`
takes `models3d`, and `characters.find` returns `models3d` for each character. The Wizard
action is `set_character_model3d`.

## Make a recurring character from photos

In Series Lab open a character and choose **Configure in Character Creator**.
In its definition, give it a name and expand **Character from photos**.

1. Add local JPEG, PNG or WebP photos, as many as you have. Choose **Make primary**
   on the clearest front view. Only that picture conditions the next drawing.
   A full-length view with separated limbs works well for a mesh.
2. Describe the traits, outfit and palette that should stay consistent from
   episode to episode. For example, “Short dark curls, round glasses, a blue
   raincoat with yellow buttons and green boots”. Set the default voice or its
   language variants in the same editor. To use a reference voice, record or
   import a clean take and supply its transcript where requested. Save the
   character to reuse this setup even if no image model is installed.
3. For an illustration choose an installed local image model with reference
   support and select **Draw in 2D**. Review the picture before saving. A new
   kit gets a pending base. An existing base stays intact and the new image
   becomes a pending pose. Use the existing review and face rig tools to prepare
   the drawing for animated dialogue.
4. For a mesh choose **Design for 3D**, review the front-facing design and
   select **Create GLB with local Hunyuan3D**. The second step requires a
   working Hunyuan3D 2 Turbo installation and uses the drawing as input.
   When it completes, save the character to bind the GLB to the same kit.
   A mesh still needs speech/face preparation or a rig for motion.
5. Return to Series Lab and reuse the saved kit. Changing the primary photo
   or appearance clears the unsaved drawing preview. Generated files remain
   in Outputs. Existing episodes keep their own revision pins.

Use photos and recordings with permission, including guardian permission for
children. The kit stores local upload URLs in `portraitPhotos` (primary first)
and the description in `lookNotes`. Removing a reference unlinks it from the
current definition. Uploaded media, older revisions and outputs can still exist.
Keep private assets, kit JSON and workspace backups out of public repositories.

## Use a character as a reference anywhere

Make a character once, then reuse its pictures. Every field that takes a
reference image has **From character** next to **From my computer** and
**From HocusPocus**.

1. Select **From character**. The dialog opens on the field's workspace. If
   that workspace has no characters, it shows all workspaces.
2. Use the workspace menu to show another workspace. Search by name or by the
   description in `lookNotes`.
3. Order the list by **Creation date**, **Last used**, **Most used** or
   **Name**. Select **Descending**/**Ascending** to reverse the order. The
   dialog keeps your choice for the next picker.
4. Select a character, then select one of its pictures: the base, the identity
   reference, a pose or a source photo.

A picture of the field's workspace, or a source photo, is read where it
lives. Most Studio fields read files of the active workspace only, so a picture
of another workspace is added to the uploads folder, like a file from your
computer. Its name comes from its content (`POST
/api/v1/character-kits/references/stage`), so choosing the same picture again
reuses that file. Each pick counts one use, stored in `.character-kit-usage-v1.json` next to the
library. The count never changes the kit or its revision.

Agents read the same list from `GET /api/v1/character-kits/references`
(`workspace=*` or a workspace name, `q`, `sort=created|used|uses|name`,
`order=desc|asc`). Each picture URL names its source workspace. The typed
generation doors (`generation.image`, `generation.video`) accept it as a
reference.

## Create a person or character from photos and voice

Make someone once with a name, photos and a voice recording. Later, pick their
photos with **From character**, or tell an agent to use them by name.

1. In **Character Creator**, open **A person or character from photos and
   voice**.
2. Type the name. Under **Who is it**, select **A real person**, **Inspired by a
   real person** or **Fictional**.
3. Add their photos (PNG, JPEG or WebP), as many as you have.
4. Optional: import a recording of their voice (WAV, MP3, M4A, FLAC, OGG or
   WebM). It must have 3 to 30 seconds of clear speech. Leave **What the
   recording says** empty and Whisper writes it on the CPU. The result shows
   the text, so you can correct it in the voice section. A longer recording
   without a transcript keeps its first 30 seconds.
5. Select **Create**.

The server turns the recording into a mono 24 kHz WAV reference that the
VoxCPM2 voice clones. The new character has photos and a voice but no drawings
yet. Draw its sheet in Character Creator in the style you want. If the name
already exists in the workspace, nothing changes and you get that character.
If no transcript can be made, the character is created without the voice and a
warning says so.

The same operation has three doors. All of them post the same body to
`POST /api/v1/character-kits/create`:

- the Character Creator form;
- the MCP tool `characters.create` (`workspace`, `name`, `personKind`,
  `photos`, `voice {audio, transcript?, language?}`, `lookNotes`). An agent
  on the command line uploads the files first with `assets.upload` or
  `POST /api/v1/upload`, then passes their URLs;
- the Wizard action `create_character`, which takes photo and recording URLs. It
  uses `POST /api/v1/character-kits/add`, so it also completes a saved character.
  An image attached as visual evidence (one per message, with a
  vision-capable model) is passed by its URL. To use files from your computer,
  and for the voice, use the form.

The MCP tool `characters.find` searches saved characters by name in one
workspace or in all of them. It returns their pictures as reference URLs,
their voices and the `favorite` picture. To change the favorite, an agent calls
`characters.favorite` with `workspace`, `kitId` and one of the `pictures[].url`
values, or `""` to clear it. `characters.create` takes `favoritePicture`, one of
its `photos`. The Wizard takes the same value as `favorite_photo`.

## Add many people, or let an agent do it

Tell an agent «this photo is my aunt Rosa, she is always joking» or «this folder has my relatives,
each file has a name». You can also do it yourself with **Import folder** in Character Creator.

Name the files after the person:

| File | What it becomes |
|---|---|
| `Rosa.jpg`, `Rosa 2.jpg`, `Rosa/any name.jpg` | Rosa's photos |
| `Rosa favorita.jpg` | a photo, and her favorite picture |
| `Rosa.mp3`, `Rosa_voz.mp3` | her voice (the first recording, or the one that says `voz` or `voice`) |
| `Rosa busto.glb`, `Rosa cuerpo.glb` | her 3D bust and 3D body |
| `Rosa personalidad.txt` | her personality |
| any other `.txt` or `.md` | her notes (a text that does not fit goes to **Other files**) |
| any other model, recording, video or document | **Other files** in her details |

A document, 3D model or video such as `Rosa sentada.glb` is Rosa's when there is a Rosa. A photo named
`Rosa María.jpg` makes another person. A subfolder is one person. Capitals and accents do not make another person. A camera name such as
`IMG_1234.jpg` is left out and listed, unless you say whose it is. HEIC photos are not supported:
export them as JPEG.

Adding never loses data. Photos, notes and files join what the character has. A repeat adds nothing
twice, because files are compared by content. A second voice, bust or body is kept under **Other
files** with a warning. Use `replace` to make it the main one. A recording that is too short or
cannot be transcribed is kept as a file too.

**With an agent or a terminal on the same computer:**

```bash
# the workspace must exist: create it in the app, or with the MCP tool workspaces.create
python scripts/import_characters.py ~/Pictures/family --workspace family           # shows the plan
python scripts/import_characters.py ~/Pictures/family --workspace family --apply   # uploads and saves
```

`--people people.json` adds what you know about each one, and says whose the unnamed files are:

```json
[{"name": "Rosa", "personality": "Always joking", "lookNotes": "Round glasses", "fileNames": ["IMG_1234.jpg"]}]
```

Set `HOCUSPOCUS_URL` for another address, and `HOCUSPOCUS_TOKEN` if the network access has a token.

**With MCP:** `characters.add` for one person and `characters.import` for many. Both take file URLs.
Upload each file first (`curl -F file=@Rosa.jpg "$HOCUSPOCUS_URL/api/v1/upload"` returns its `url`).
The server never reads a folder of the disk by itself.

**With HTTP:** the same two operations.

```bash
curl -s "$HOCUSPOCUS_URL/api/v1/character-kits/add" -H 'Content-Type: application/json' -d '{
  "workspace": "family", "name": "Rosa", "personKind": "real", "personality": "Always joking",
  "photos": ["/api/v1/uploads/<name>.jpg"], "voice": {"audio": "/api/v1/uploads/<name>.wav"},
  "models3d": {"bust": "/api/v1/uploads/<name>.glb"}, "files": [{"url": "/api/v1/uploads/<name>.pdf", "name": "story.pdf"}]}'

curl -s "$HOCUSPOCUS_URL/api/v1/character-kits/import" -H 'Content-Type: application/json' -d '{
  "workspace": "family", "dryRun": true, "files": [{"name": "Rosa.jpg"}, {"name": "Rosa_voz.mp3"}]}'
```

`dryRun` answers who each file belongs to and changes nothing. Send the `url` of each file without
`dryRun` to save. The answer has a `status` per person (`created`, `updated`, `unchanged` or
`failed`), and one bad file only fails its own person.

### Choose a reference for a shot

New characters have a stable `identityId` across renames and edits. Older kits
use the workspace and kit ID. Keep original photos and approved drawings in
the same kit. To label a photo, expand its controls in Character Creator.
The labels follow the saved photo when it moves. Deleting a photo removes
its labels. A new recording clears the previous transcript and language.
If transcription fails, the result reports `transcribed: false` and
`transcript_needed`. Add the recording with its transcript in the editor.

Pass one optional `photoTags` entry per photo to `characters.create` or the
HTTP create route. Use `{}` for an unclassified picture. The Wizard uses
`photo_tags` and refuses invalid references before saving.

```json
{
  "workspace": "serie", "name": "Luna", "personKind": "fictional",
  "photos": ["/api/v1/uploads/front.png", "/api/v1/uploads/profile.png"],
  "photoTags": [{"view": "front", "style": "photo"},
                {"view": "left", "framing": "close", "expression": "happy", "style": "anime-2d"}]
}
```

Use the kit ID from `characters.find` in `series.shot.direct`. Supply
`kitRevision` on an actor to use a saved revision.

```json
{
  "workspace": "serie", "duration": 3, "mood": "joy",
  "cast": [{"id": "lead", "kitId": "luna", "height": 120, "facing": "left",
            "reference": {"style": "anime-2d"}}]
}
```

Read `references.lead.selected.url` and use it in the generation request.
Explicit labels override the view from facing, framing from height and
expression from mood. Matching style adds 6 points, view 5, framing 4
and expression 3. Mismatches subtract the same amount. Unknown labels
contribute zero. Inspect `matched`, `mismatched` and up to three alternatives.
The Director skips pending and rejected drawings and reports unavailable
files. With no usable picture, `selected` is null. Between pictures with the
same score, the character's favorite wins, and `selected.favorite` is `true`.
Selection reads existing files only and does not start generation.

## 1. What this system is

| Tool | Tab | Job |
|---|---|---|
| Character Creator | **Characters** | Identity photo → H3 360° orbit → Hunyuan multi-view **mesh** |
| Character Kit library | **3D Video** | Output-folder-scoped 2D puppet (base pose + mouth overlays + blink) |
| Face Rig | **3D Video** → Paso 2 · Labios / ojos | Generate, clean, place, and review overlays |
| Cutout dialogue | **3D Video** | Held/snap mouth keyframes from known text or speech |
| Recipe runner | **3D Video** | Compiles `dialogueBeats` and only **approved** kit pieces |

Use a kit when you need a **repeatable graphic character** that can speak with
four mouth sprites. Use Character Creator when you need a **3D mesh**. Use H3
when you need a **performed** face rather than a paper-cutout flap.

The compositor does not claim phoneme-perfect lip-sync. Cadence is bounded and
graphic.

### Output folder versus Workspace collection

Character Kit routes currently scope a **physical output folder**. Their
`workspace` query/body field retains that name for compatibility; it accepts
`default` or `[A-Za-z0-9][A-Za-z0-9_-]*`. It is **not** a logical Workspace
collection ID. The explicit Workspace collection registry
(`/api/v1/workspace-collections`) groups project, asset, and Production IDs
without creating or moving files. See the
[domain model and asset provenance contract](../development/DOMAIN_MODEL_AND_ASSET_PROVENANCE.md).

---

## 2. Hard limits and persistence rules

1. **Library file:** `{output-folder}/.character-kit-library-v1.json`. It holds
   at most **100** kits, **32** poses per kit, **20 MB** encoded JSON, and **500**
   provenance objects per kit.
2. **Compare-and-swap:** every write sends `baseRevision`. Stale clients get
   `409` with `code: character_kit_revision_conflict`, plus expected and current
   revisions. Reload the library; do not retry the same revision.
3. **Persistent sources only:** `blob:` sources are rejected. Use an
   `/api/v1/file/...` or `/api/v1/uploads/...` reference, or a filename in the
   output folder. Face Rig handoff also rejects transient browser images.
4. **Review gates:** only `approved` pieces mount or enter Recipe inventory.
   Generated Face Rig states, mouth packs, and cleaned overlays remain `pending`
   until reviewed and saved.
5. **Mouth states:** `closed`, `small`, `wide`, and `round`. Eye states are
   `open` and `blink`; the Face Rig generator calls the first one `open-eyes`.
   Unknown keys are rejected with `400`.
6. **Pose-local anchors:** offsets are relative to the character, not the 16:9
   frame. Defaults are mouth `{ offsetX: 0, offsetY: -18, scale: 0.05,
   rotation: 0 }` and eyes `{ offsetX: 0, offsetY: -28, scale: 0.12,
   rotation: 0 }`. Bounds are offset ±200, scale 0.001–20, rotation ±360.
7. **`lookNotes` persist:** style and trait notes are stored on the kit
   (max 4000 characters) and shown when Story Lab or Series links the
   character. Face Rig still uses them to build overlay prompts.
8. **Delete is record-only:** deleting a kit removes its library entry, not its
   pose PNGs, cleaned overlays, or scene layers.
9. **Voice is local only.** Presets use `qwen3_tts_customvoice` plus a named
   id (`vivian`, `serena`, `uncle_fu`, `dylan`, `eric`, `ryan`, `aiden`,
   `ono_anna`, `sohee`) and optional direction (max 1000 chars). Custom
   recordings use `qwen3_tts_base`, `voxcpm2_base`, or `drama3_base` with `voiceId: "reference"`;
   a VoxCPM2 recording may add a speaking style (`instructions`, max 300 chars).
   Drama 3 cloning requires the transcript and takes no style. `drama3_voicedesign`
   stores a designed voice (`voiceId: "design"`, optional direction, no recording).
   Do not store credentials on the kit.

---

## 3. Data model

```text
CharacterKitLibrary { version: 1, revision, activeId, kits{} }

CharacterKit
  id, name, style: cutout | children-illustration | anime-2d
  identityReference?, base?, poses{}
  mouth { closed?, small?, wide?, round? }
  eyes { open?, blink? }
  voice? PresetCharacterVoice | CustomCharacterVoice | DesignCharacterVoice
    preset: { provider: local, model: qwen3_tts_customvoice, voiceId, instructions? }
    custom: { provider: local, model: qwen3_tts_base | voxcpm2_base | drama3_base, voiceId: "reference",
              name, referenceAudio, transcript, language, instructions? (VoxCPM2 only) }
    design: { provider: local, model: drama3_voicedesign, voiceId: "design", name, language, instructions? }
  lookNotes?
  speech3d? { model, digest, settings? }
  favoritePicture?  one picture URL of the character index
  models3d? { bust?, body? }  GLB URLs (uploads or /api/v1/file/...?workspace=W), referenced in place
  files? [{ url, kind: image|model3d|audio|video|document, name, note?, addedAt? }]  anything else of the person
  anchors { [poseId]: { mouth, mouthStates?, eyes?, blink?, blinkSource?, mouthSources?, layers? } }
  animations? { [animationId]: { sheet, frames[], fps, loop, facing, reviewState, view?, prompt?, model?, createdAt? } }
  provenance[]
```

Each asset is `{ id, name, source, kind: image|overlay, alphaStatus,
reviewState, prompt?, model?, workspace? }`. The optional asset `workspace` is
the legacy physical output-folder token, not a Workspace collection ID.

`alphaStatus` is `unknown`, `transparent`, or `opaque`. An image is considered
transparent when at least 1% of pixels have alpha below 250.

`anchors[pose].mouthSources` (`{state: url}`) are a pose's own mouth drawings:
the flat rig's warp mouths, square patches cut from that pose's lower face.
They share the review of `kit.mouth[state]`, which holds the base pose's. While
it does, each pose mounts its own (`characterKitMouthSource`) and a pose with
none mounts no mouth, never another pose's face. A drawing put on `kit.mouth`
later is shared by every pose again.

`anchors[pose].layers` (`{class: url}`) are the See-through RGBA masks for that
pose (eyewhite, irides, eyelash, mouth, and any other class the pipeline
painted). They are written when a flat rig uses `style.faceSource: "layers"`.
A pose that starts from the base pose's anchors does not inherit them.

`mountCharacterKitLayers` parents each approved overlay to its pose, sets
`faceBinding`, and starts with the closed mouth visible. Mounting a kit pose
already present in a scene updates its existing layers instead of adding
duplicates.

Recipe inventory flattens only approved pieces. The active kit is ordered first
so a large output folder does not evict its complete face set under the global
inventory cap.

---

## 4. Operator workflow

### 4.1 From Character Creator

1. Stay on **character** (not object). Capture a turnaround view or upload the
   subject.
2. **Create / open CharacterKit Face Rig** stores the handoff in
   `sessionStorage` (`hocuspocus:character-kit-face-rig-handoff`) and switches
   to **3D Video**.
3. If a kit already uses that source as `base` or `identityReference`, the
   editor reopens it. Otherwise it drafts a new kit whose handed-off base pose
   is approved for the initial review step.

Character Creator does not generate visemes. Object mode is rejected with the
message *Face Rig is for Character Kits.*

### 4.2 From a compositor layer

1. Open **3D Video** and add a full-body cutout (generated image or transparent
   PNG).
2. Choose **New kit from selected base layer**, or assign **Selected → base /
   pose / mouth / blink**.
3. Review alpha and approve the pose before Face Rig generation.
4. Open **Paso 2 · Labios / ojos**: choose style and traits, generate missing
   states, optionally apply a mouth pack, **Clean**, place, **Lock all mouths**,
   then approve each state.
5. **Save kit** (PATCH), then **Mount pose** into the current scene.

Until **Save kit** is pressed, changes are editor state only; the LLM and other
scenes cannot see pending pieces.

### 4.3 Face Rig generation

Prompts are built by `characterKitPosePrompt` and `faceRigPrompt`. The user
supplies style and traits; the helper requests an isolated transparent overlay
or a full-body standing cutout for the pose.

Image jobs use the selected Studio image model with `strictReference: true` and
the approved pose as identity. The negative prompt forbids a full head/body,
skin rectangle, background, text, glow, and shadow.

The six generator states are `closed`, `small`, `wide`, `round`, `open-eyes`,
and `blink`. The first four populate `kit.mouth`; the last two populate
`kit.eyes`. Every generated state starts `pending`.

**Mouth packs** are static assets (no GPU generation):
`GET /character-kit-presets/mouths/manifest.json`. Available packs currently
include `paper-cut`, `children-illustration`, `limited-anime`, `felt-puppet`,
`comic-ink`, and `watercolor`. Applying a pack attaches pending overlays; place
and approve them before mounting.

**Wipe mouth box** paints an ellipse with nearby samples and uploads a new PNG
named like `<kit-id>-<pose-id>-mouthless.png`. It registers a new pose and does
not delete the original.

**Cleanup** (`POST /api/v1/character-kits/face-rig/cleanup`) runs rembg U2Net
and crop-to-alpha. `padding` is 0–64 (default 8). It writes
`{stem}.cleanup-{8hex}.png` and never overwrites the original. The endpoint
accepts an image inside the uploads root or the selected output folder; a full
body source will be cropped to its opaque bounding box, so cleanup is intended
for one overlay.

Placement warnings from `assessFaceRigPlacement` never auto-approve. Typical
mouth scale is ≤ 0.12 and blink scale ≤ 0.20. Full-body cutouts usually put the
mouth above the chest (`offsetY` more negative than −8).

**Lock all mouths** copies one calibrated mouth box to
`closed`, `small`, `wide`, and `round` for that pose. The equivalent eye action
copies the box to `open-eyes` and `blink`.

### 4.4 Preview speech (Face Rig only)

`previewFaceRigDialogue` plans **2–4 seconds** of visemes with the same cadence
as scene dialogue. Missing shapes fall back from `wide` to `small`, `round`, or
`closed` as available. The preview does not write scene keyframes.

### 4.5 Preferred voice (preset or recording)

`CharacterVoiceFields` on the kit (and Character Creator speech) stores a
public preference only. Audition generates a short sample; choosing a voice
does not create audio.

**Named preset** (`qwen3_tts_customvoice`): pick a catalog speaker and optional
acting notes. Tijeral ships these presets; they are not cloned actors.

**Add your own voice** (`qwen3_tts_base`, `voxcpm2_base`, or `drama3_base`):

1. Choose **Add your own voice: import or record**.
2. Name the voice (max 120 chars) and pick the **Voice engine**: VoxCPM2,
   the default (48 kHz, 30 languages, optional **Speaking style** such as
   «susurrando»; with a style VoxCPM2 clones from the sample alone), or Qwen3.
3. Import WAV/MP3/M4A/FLAC/OGG (or record on HTTPS / localhost).
4. Enter the **exact transcript** of that sample (max 4000 chars). This is
   not the dialogue to generate later.
5. Pick the language for new lines (`auto` or one of
   `CHARACTER_VOICE_LANGUAGES`).
6. Audition, then **Save everything** on the character.

Constraints from `uploadVoiceReference` / `parseCharacterVoice`:

- Duration 3–30 seconds. A microphone overrun keeps the first 30 s instead
  of rejecting the take. Imports longer than 30 s are rejected.
- File ≤ 20 MB, nonempty, decodable in the browser.
- `referenceAudio` is a persistent `/api/v1/uploads/…` or
  `/api/v1/file/…?workspace=` URL. Host paths, credentials, and query
  strings on uploads are rejected.
- Saved custom voices appear in the selector for other kits (`saved:<id>`).
  Existing takes stay; new or regenerated 2D/3D dialogue uses the stored
  recording + transcript.

### 4.6 Painted / graphic-novel characters that talk

Character Creator › **Style** › **Graphic novel (painted)** (`graphic-novel`
in `app/shared/character_styles.json`, MCP `characters.styles`) is the path
for painted art: bold ink, flat black shadows. Its prompts ask for what the
flat rig must find: both eyes with clean white sclera, never in the shadow,
and the closed mouth painted as one short dark line, on a plain screen.
**Save and make it talk** rigs with the preset's `rig`,
`{"mouthStyle": "warp"}`: each pose talks with its own drawing (the upper lip
stays, the lower lip, chin and beard move down, the gap is a flat mouth in its
ink). The kit records the preset (`provenance`
`{"method": "character-style-create", "style": "graphic-novel"}`), so a first
rig with no `style` uses it too, and every later rig (a pose added, a mouth
line saved, an agent's re-rig) keeps the kit's last look: style keys left out
are the last rig's. Only an explicit `style.mouthStyle` changes the mouths.

What to check after each rig:

- the review sheet: each pose opens between the lips, not at the nose or a
  moustache;
- the rig result's `poses.<pose>.mouthLine` and `warnings`. The creator names
  the poses with `mouth_line_guessed` (no painted line where the mouth was
  put) or `mouth_line_unsure` (unsure face points).

Fix a pose in **Prepare 2D speech** › Face Rig › **Mouth line**: drag the dot
onto the line between the lips and the ends to the corners, then **Save
mouth**. An agent does the same with `characters.rig.flat.preview` and
`hints: {"<pose>": {"mouth": [x, y], "mouthWidth": w}}`.

A face in a full figure is small and its moving lips read less: add a bust
pose (*bust, head and shoulders*) for close dialogue.

### 4.7 Animations: walk, gestures and anime expressions

**Characters › Animaciones del personaje** (a drawer right under "Crear personaje desde una descripción"; the character just saved is the one it opens on) makes small animations of a saved
character. Each one is a few poses of the same figure joined into a sprite sheet that the Video 2D cards play. The list is
`app/shared/character_animations.json` (MCP `characters.animations`):

| group | animations |
|---|---|
| Cycles (14) | `walk` (four poses of the gait, side view, looks right), `run`, `step` (two poses: the stride and the legs together), `idle` (breathing), `jump`; and for characters that move in a 3D set the **full walks** `walk-12`, `walk-front`, `walk-front34`, `walk-back34`, `walk-back` (twelve poses at 12 fps) and the breaths `idle-side`, `idle-front34`, `idle-back34`, `idle-back` (see «Full walks and the five directions») |
| Gestures (11) | `wave`, `nod`, `shake` (head no), `point`, `shrug`, `bow`, `clap`, `cheer`, `salute`, `facepalm`, `think` |
| Anime expressions (18) | `angry`, `surprised`, `sad`, `happy`, `embarrassed`, `scared`, `smug`, `confused`, `determined`, `tired`, `love`, `disgusted`, `bored`, `worried`, `nervous` (nervous laugh), `laughing`, `wink`, `pout`: two poses each, from a hint to the full expression (anger vein, shock lines, sweat drop, hearts) |

**Three doors, one job.** The Animaciones panel (**Crear**), any MCP client (`characters.animation.make`, then
`characters.animation.status` / `.cancel` / `.review`) and Ask to the Wizard (`make_character_animation`: "hazle una cara de enfado a
Heroína"; `review_character_animation`) all start the same server job, `POST /api/v1/character-kits/animations/make` (`services/character_animation_job.py`). The
panel only asks and follows it (a poll, quick while a job runs and slow otherwise), so a run survives a reload, a tab change or a
restart, and an animation an agent started shows up in the panel (and the other way round). One animation is made at a time on the
server (one GPU); asking for one already being made returns that job. The job is a small file under
`.character-animation-jobs-v1` of the workspace.

What the job does:

1. Each pose is one Qwen picture made with the character's own picture (`identityReference`, else `base`) as
   `image_refs`, one after another, on a plain screen colour (default model `qwen_image_21_turbo`, 8 steps and no negative prompt; another model runs its own steps and a
   distilled one takes no negative prompt). The style preset the kit was made in (`character-style-create` in its provenance)
   keeps its look through `animation.identity` in `character_styles.json`. Every picture has its own file name and intent id, so a
   pose made again never overwrites the picture the saved animation still uses.
2. Each pose is keyed (`studio.key`) as soon as it arrives. A failed pose stops the job and stays on screen; the next job for that
   animation (**Reintentar**, or the same request again) keeps the poses already made, also after a cancel or a restart
   (`interrupted`), and **Rehacer** under a frame (`pose` in the request) makes only that pose again of a finished animation.
3. The sheet is joined (`POST /api/v1/character-kits/animations/sheet` is the same step for an agent that makes the poses itself,
   MCP `characters.animation.sheet`): each keyed pose is cropped, scaled so the figure keeps its size (`scaleBy`, below), stood on
   one line (96 % of the cell) and its upper body centred (the mean of the top 55 % of the pose, so swinging legs and arms do not
   move the torso). It writes `<kit>-<animation>-sheet-<8hex>.png` and never overwrites one.
4. The animation joins the kit as `reviewState: pending`, read again from the library just before it is saved, so a character edited
   meanwhile keeps its edits. Play it (the player uses the card's own frame rule), then approve or reject it in the panel.
   **Approve** is a person's decision unless the owner turned on «Modo un solo disparo» (next section): nothing approves it otherwise.

**Marioneta (`method: "puppet"`).** A catalog walk can be cut from one drawing instead of one picture per pose. The panel, MCP `characters.animation.make` and the Wizard (`make_character_animation`) are the same job. The front walk uses the rest pose of `idle`. Every other direction uses `contact-a` of that direction's twelve-pose walk. `reference: {animation, pose}` overrides that pair. A reference the kit does not have (or has, but whose joints the pose model cannot find or whose legs are far from its guide) is drawn inside the same job, up to `guide.puppet.tries` times with a new seed, and is not saved as a second animation; a reference that never fits its guide stays with the warning `puppet_reference_off`. A drawing that cannot be cut (no joints, no limbs apart) no longer fails the job: it goes on pose by pose with a warning `puppet_fell_back` (and `fallback` on the job) and offers no puppet again. Frame *i* of *n* shows phase *i/n*, so the first cell is the contact of the near leg like the guides; a reference that looks left makes a sheet that says `facing: "left"`, and the sheet checks read it mirrored (the guide looks right). See-through layers, when installed, are cached in the workspace folder `puppet-layers/<hash>/`. The kit stores only `provenance.layers` (true or false), not the picture URLs. Without See-through the job warns `puppet_no_layers`. The panel shows that note whenever Marioneta is selected. The drawing then needs the legs apart and no skirt. The gait check still runs. Planted feet stay within one pixel. `make_set` stays pose by pose unless `method` is passed. Puppet on `idle-directions` refuses those sheets (`puppet_not_a_walk`). Details: `docs/generation/WALK_PUPPET.md`.

**«Modo un solo disparo» (one-shot mode).** Settings › Services has a switch (`agent_autonomy`: `review`, the default, or
`one_shot`) so that one request to an agent can go from the idea to a finished animation. Off, nothing changes: a person approves.
On, an agent may decide what a person normally decides, through the same operation from every door
(`services/character_animation_review.py`, `POST /api/v1/character-kits/animations/review`): MCP `characters.animation.review`
{character_id, animation, decision approve | reject, note} and Ask to the Wizard (`review_character_animation`). In `review` mode they
answer an error that says to approve it in Characters › Animaciones or turn the mode on. The review is stamped on the animation
(`reviewedBy` `person` or `agent`, `reviewNote`, `reviewedAt`; older data has none and reads as a person's) and the card shows
«aprobada por el agente» with the note as its tooltip; **Aprobar** and **Rechazar** on the card take the decision back and stamp
`reviewedBy: person`. A rejected animation keeps its sheet and poses, so **Rehacer** or `pose` makes one again; an agent never
overturns a decision a person gave.

`characters.animation.make` and the Wizard's `make_character_animation` take `autoApprove` / `auto_approve`. In `one_shot` the job
reads the sheet it wrote (`services/character_animation_checks.py`), approves it as the agent only if every check passes and reports
`autoApproved` and `checks` (id, ok, value, limit); otherwise the animation stays pending and the failed checks say why. In `review`
mode it is ignored and the job says so (`autoApproveNote`). Approval is the only thing that depends on the mode: every finished job,
approval asked for or not, reports on its own sheet in `result` (`services/character_animation_verdict.py`): `checks` (all of them),
`verdict` `{ok, failed: [check ids]}`, `gait` `{checked, missed: [pose ids]}` for a walk drawn pose by pose (each pose is measured against
its guide while it is drawn, and a pose that was kept by a remake keeps its measure) and `warnings` `[{code, message, hint}]`:
`sheet_checks_failed`, `gait_missed`, `checks_unavailable` (the sheet is saved all the same and is never auto-approved) and the
method's own (`puppet_no_layers`, `puppet_reference_off`, `puppet_fell_back`). The hint names a way out that exists: make only the poses
that are off again (`pose`) or, for a catalog walk, `method: "puppet"`; it says first what the job already did (see «Remake»). The job never
changes method on its own, except that a puppet whose drawing cannot be cut goes on pose by pose. The panel shows the failed checks and marks the poses that missed their gait on the card of a
finished animation, and a set lists each sheet's failed checks in every mode. The checks, set against 57 real Qwen sheets (all passed the picture checks):

| check | passes when |
|---|---|
| `cell_count` | the cells are the poses of the animation, in a grid that holds them |
| `cell_size` | the sheet is exactly columns × rows cells of the contract height (640) |
| `filled_cells` | every figure covers at least 3 % of its cell (real: 15 to 55 %) |
| `clean_alpha` | at most 25 % of a figure's pixels are half-transparent (real: 1 to 5 %) |
| `silhouette` | a figure fills at most 90 % of its box, so a key that left a rectangle fails (real: 53 to 75 %) |
| `ground_line` | the lowest row of every figure is on the line `feet`, within 2 % of the cell (real: 0.1 %) |
| `scale_spread` | the smallest figure is at least 80 % of the biggest (legs 80 %, head 70 %, measured before the sheet equalised them; jump and bow 45 %); real walks 0.93 to 0.99 |
| `scale_measure` | the sheet was scaled by what was asked, not by the height it falls back to when the legs or head cannot be measured |
| `figure_height` (the full walks and the four-pose `walk`) | every figure is as tall as the median of the cycle, within 3 % |
| `repeated_poses` (the full walks and the four-pose `walk`) | the same drawing (a hash of the figure) fills at most two cells in a row |
| `direction_mirror` (the full walks and the breaths) | the sheet is not the same drawing as another direction of the kit, nor its mirror (at least 75 % of the cells match) |
| `walk_foot_order` (the profile and three-quarter full walks) | the legs reach ahead of and behind the torso in the order of the guide's walk (`services/walk_gait_metrics.py`): the sheet's series is correlated with the guide's at every shift and both ways of time; it fails when a far shift beats the identity (shifts 0 and +1 cells) by more than 0.15 (0.2 in three-quarter) or, in profile, when the fit is under 0.3. Real sheets: fit 0.46 to 0.67 and gap at most 0.05 (17 profile sheets); the same sheets rolled by 2 to 4 cells all fail. A profile sheet drawn half a cycle late passes: the silhouette of the phases *p* and *p + 1/2* is the same from the side |
| `walk_foot_alternation` (the full walks) | the foot that steps toward the viewer is the lower one, alternating between the two contact poses (about +0.10 and -0.10 of the height in the guide). It fails only in the **front** view (real fit 0.45 to 0.75 on 4 sheets, a roll by half a cycle gives -0.6); in back and three-quarter views it is reported, never failing, because real sheets did not separate |
| `walk_loop_seam` (the full walks) | a number only: the silhouette distance of the last cell to the first over the median step between cells (real sheets 0.06 to 1.24; a step alone reaches 1.99, so no limit is safe) |
| `walk_facing` (the profile and three-quarter full walks) | no cell is nearer the others mirrored than as it is (least ratio of real sheets 0.96; fails below 0.92: a mirrored cell is caught 86 % of the time) |
| `walk_gait` (the full walks) | every pose has its legs as far apart as the guide's walk has them at that moment of the step, seen from the sheet's direction, within 15 % of the figure's height after one scale for the whole sheet (0.7 to 1.15). It fails a passing pose drawn as a full stride and a back view that turned three-quarter. Run on 12 sheets made from words alone (Lucky Starr, 2026-10-20) it failed 10: the front walk of Lucky and the two four-pose walks passed |

Each of the four `walk_*` checks beyond `walk_gait` lists `cells`, the indexes it blames. The LTX clips of `method: "video"` start two cells after the contact (best shift 2 mod 6 on the two real keyed clips), so they fail `walk_foot_order`.

The checks catch a pose drawn at another size, a bad key, a missing pose or a broken sheet. They do not judge identity (a walk sheet
of a younger-looking character passes): the agent still looks at the sheet and rejects it when it is out of model.

**An animation of your own** ("A medida" in the panel; `custom {title, view, poses}` in the request): a name, a framing (`bust`,
`front`, `side`, `front34`, `back34`, `back`) and one line per pose (up to 12, 600 characters each). The words stay on the kit with each pose, so any pose can be
made again alone, and on the job, so an animation not on the kit yet stays on screen after a reload. The defaults of one (fps, loop,
`scaleBy` and `facing` by framing) live in `custom` of `app/shared/character_animations.json`, one place for the panel and the server.

**Full walks and the five directions (for characters that move in a 3D set).** A character that walks around a room is seen from five
directions: `side` (the profile, looks right), `front34` (three quarters from the front, looks toward the camera and to the right), `front`,
`back34` (three quarters from behind, moves away toward the right) and `back`. The ones that look **left are never generated**: the renderer
flips the same sheet. Each direction has a twelve-pose walk at 12 fps (one cycle a second, a sheet of 6 columns x 2 rows): `walk-12` (side),
`walk-front`, `walk-front34`, `walk-back34`, `walk-back`. A cycle is the contact, down, lift, passing, up and reach of each leg, with the
arm opposite to the leading leg swinging back; the old four-pose `walk` stays, and a kit with only that one works as before. The breaths are
`idle-side`, `idle-front34`, `idle-back34`, `idle-back` (two poses; `idle` is the front one). The prompts of the new views ask for a
three-quarter or a back view (`views`, `viewNegatives` and `custom.views` in the catalog). The default Turbo model takes no negative prompt, so a walk of front, front34, back34 or back also says in words, after its view, that the body keeps its turn and that the step shows in the feet (`walkViews`: Qwen draws a wide stride by turning the body, so a back walk drifts to three-quarter and a front34 walk to a profile); `facing` is `right` for `side`, `front34` and
`back34` and `front` for `front` and `back` (`front` there means «looks neither way», so the walk-in never mirrors it).

*The data contract with the 3D engine* (`app/services/character_animation_directions.py`, `ui/src/lib/characterAnimationDirections.ts`):
each animation of `kit.animations` may carry `motion` (`"walk"` | `"idle"`) and `dir` (`"side"` | `"front"` | `"front34"` | `"back34"` |
`"back"`). The job writes them with the sheet. When they are missing (older data, a kit saved by hand) a reader deduces them: `dir` from `view`
(`side`, `front`, `front34`, `back34`, `back`; a `bust` has none) and `motion` from `group: cycle` plus an id that starts with `walk` or `idle`
(`run`, `jump`, `step`, gestures, expressions and the author's own have none). What is stored wins. `sheets_for(animations, motion, dir)`
lists the approved sheets of a direction, the one with more cells first (`walk-12` before `walk`); `walk_sheet` is the one a Series
entrance plays. A sheet is a grid of equal cells (`sheet.columns` x `sheet.rows`, `sheet.count` cells in the order of the poses), the boots on
the line `feet` of the cell, as always.

*One job for the five* (`services/character_animation_set_job.py`): the panel button **Crear andares completos** (and **Solo el andar de doce
poses**, **Respirar en cinco direcciones**), MCP `characters.animation.make_set` {character_id, set `walk-directions` | `walk-12` |
`idle-directions`, model?, autoApprove?} and the Wizard's `make_character_animation_set` start the same job, `POST
/api/v1/character-kits/animations/make-set` (follow it with `GET .../sets/{job}` or `characters.animation.status`, stop it with
`characters.animation.cancel`; the job id is `animset-...`). It takes the sheets the character does not have yet, one after another (the GPU
makes one animation at a time), each as an ordinary animation job: every pose with the character's own picture as the first reference
and, from the second sheet on, **the first pose of the neighbouring direction as a second reference** (`sets` in the catalog says which:
`walk-12` first, `walk-front34` after it, `walk-front` after that, `walk-back34` after `walk-12`, `walk-back` after that), so the identity
carries from direction to direction. A model that takes one reference only refuses the second and the job goes on with the character's
picture alone (`refsDropped`). Each sheet is saved pending, like any other. The set is **resumable**: a failure, a cancel or a restart stops it
where it was and keeps every sheet and pose already made, and asking again skips the sheets the character has and continues (the sheet that
stopped keeps its poses). With `autoApprove` and the owner's one-shot mode each sheet that passes the checks is approved by the agent
(a copy or a mirror of another direction stays pending and the set goes on). The job is a file under `.character-animation-set-jobs-v1`.
The kit keeps at most 48 animations; the catalog has 43, so a set that would not fit is refused before any picture is made.

*Pose guides* (`services/walk_guides.py`, `services/character_animation_guides.py`). Asked for twelve poses in words, one at a time, Qwen
draws three leg positions in no order, and a three-quarter or a back view drifts toward a profile from one pose to the next. So every pose
of a walk (`"guide": "walk"` in the catalog: `walk`, `walk-12` and the four directions) is drawn over a guide: a walk computed in 3D from
the joint angles of a human gait (hip, knee and ankle through the cycle, the arms swinging against the legs, the pelvis turning and swaying
over the leg that carries it, the body as high as the lowest sole lets it be) and seen from the camera of the sheet's direction, a little
above the hips, so the foot that steps toward the camera is lower in the picture. Pose *i* of *n* is the phase *i/n* of the cycle: phase 0
is the contact of the leg nearest the viewer in the profile (the character's right; in the back view the catalog starts with the viewer's
left, the character's left), the free foot passes under the body at a quarter of the cycle, and the second half is the first with the legs
swapped. The guide goes as picture 2 after the character's own (then the neighbouring direction, if the set sends it), and the prompt
starts by saying what each picture is (`guide.text` of the catalog for its `style`: `skeleton`, an OpenPose skeleton whose colours say
which limb is which and that has no face from behind, or `mannequin`, a grey figure with the near limbs lighter). The guide is a picture of
the workspace (`<kit>-<animation>-<pose>-guide-<job>.png`) and the pose keeps it (`frames[].guide`). After keying, the job measures the legs
of the pose against the guide's at that phase (`frames[].gait`: expected, measured, ok) and draws it again with another seed when they
are more than `guide.tolerance` apart, `guide.tries` drawings in all; the closest stays. A model that refuses a second picture draws the
walk from the words, and the poses are still measured. Breaths, gestures, expressions and the author's own animations have no guide.

*Remake* (`services/character_animation_remake.py`). After the first pass of a catalog walk with the `gait` check (the twelve-pose walks), the job reads the keyed pictures as the sheet checks will and draws again only the poses that fail: those whose legs missed their guide and those a failing `walk_*` check blames. `guide.remake` of the catalog: at most `rounds` rounds (2; 0 turns it off), `poses` poses a round (4, the worst first) and `tries` new seeds a pose (2). Of all the drawings of a pose the best stays: not blamed by a check, then legs near the guide, then the lowest cell score. Every drawing is recorded in the take's `attempts` and in `autoRemake` of the job and of its result (round, seed, pictures, score, which one was kept), each with a file of its own. A tool error while remaking keeps the sheet drawn so far; a cancel cancels the job. A single `pose` made again on request, the puppet and the video are not followed by more remakes. If the sheet still fails, the warning says what was remade and offers `method: "puppet"` (one drawing cut by the walk mould): it never switches method itself. Approval is decided as before.

*Scale.* A walk drawn pose by pose is joined with every pose scaled by its torso (neck to middle of the hips, from the CPU pose model; `services/walk_scale.py`) instead of one scale for all, so a pose drawn 8 % smaller does not make the figure shrink; the walk's own bob stays because the legs are not measured. With no model, uncertain joints, torsos that differ by more than 1.5 times or a scale outside 0.8 to 1.25 the sheet keeps its shared scale (`normalised` of the result says `torso` when it was used).

*Stride* (`services/walk_stride.py`). The job stores `stride` on the animation: the ground a cycle of the feet covers, in heights of the figure. The guide's is 0.897 (the distance between its ankles at contact, doubled); a profile sheet scales it by how far apart its feet are on the ground at the widest pose against the guide's (17 real sheets: 0.89 to 1.08), the other directions keep the guide's. The Video 2D cards `walk-cycle-sheet` and `walk-two-pose` (control `stride`), the Series walk-in (the compiler plays the sheet at the cycles the entrance's ground asks) and the 2.5D sprites (a cycle covers `stride x heightM` metres) move the figure by it, so the boots do not slide. A sheet made before has none and every player keeps its constant (0.42 of the height a step, the author's `enterStep`, 1.5 m a cycle). The footfall sound of a Series walk-in (`repeat: "steps"`) still follows `enterStep`.

What the checks cannot tell: that the three-quarter or the back view is **the same character** as the front one. Qwen may change the outfit
or the hair behind the head. A person (or an agent that looks at the sheets) approves or rejects each direction; **Rehacer** makes one pose again.

`scaleBy` keeps the figure one size from pose to pose, because the model draws every pose at a slightly different size and frames it a
little differently (up to 6 % between the cells of one wave, and 30 % in the head of one pair of busts, where the second pose showed
more of the body):
- `height` (cycles): all poses share one scale, the tallest fills 86 % of a cell, so a crouch stays lower than a stand.
- `base` (a whole figure making a gesture): each pose is scaled so its legs, the bottom 20 % of the picture, are as wide as in the
  others. A raised hand only makes a figure taller, and arms hanging beside the coat make the rest of the body wider than with the
  arms up (scaling by the whole lower body made the figure 20 % smaller in the cheer pose with its arms down), but the legs do not move.
- `face` (a bust): each pose is scaled so its head is as big as in the others. The head is read with the face landmarks of the flat rig
  (DWPose, on the CPU); when no face is found in some pose the sheet is joined by `height` and the reply says so (`scaleBy` is the mode
  used, `requestedScaleBy` the one asked for, `measures` what was measured). The width of the head was tried first and failed: a
  head turned or tipped back is narrower.
The catalog gives each animation its own (`front` → `base`, `bust` → `face`, `side` → `height`; a walk and the three new views `height`).

The Video 2D card that plays it is named in the list: `walk-cycle-sheet` for cycles (controls `frames`, `columns`, `facing`,
`step`: two steps make a cycle), `walk-two-pose` for `step` (one step is a sheet of two poses; the figure stops on the last cell) and `character-reaction` for gestures and expressions (`frames`, `columns`, `fps`, `loop`,
`framing`, `mark`). The panel prints the controls for the animation it shows.

Limits: 48 animations per kit, 12 poses per sheet. The server drops a sheet it cannot read (`400`). Qwen cannot tell the near leg from the far one in a side view: the second contact pose and the
second passing pose of `walk` often come out like the first ones (a fourth pose may even come out as a stride, not a passing).
The cycle then plays two drawings twice, which still reads as a walk; make a pose again until it differs, or keep it. A
bust is asked for with an explicit crop (`views.bust` and `viewNegatives` in the catalog) because a full-length reference
picture pulls the composition: without it an expression came out as a whole figure with a small face. A cutout pose is one
picture, so the animation is limited animation (a few poses a second), not fluid motion; a bust (`view: bust`) is made for
expressions and a whole figure for gestures and cycles. A figure looks the way the picture says: a layer cannot be mirrored,
so the card walks it the way it looks (`facing`); only a sheet `sequence` can be drawn mirrored (`mirror: true`), which is how a
Series shot lets a character walk in against the way its sheet looks. The walk cards do the same with `sheetFacing` (the way the sheet looks;
`auto` is the way the card walks, so nothing is mirrored): a card made to walk against it mirrors the sheet.

### 4.8 Animations in a Series shot

A Series script plays an **approved** animation of the kit (`app/services/series_cast_animation.py`,
`ui/scripts/seriesSheet.ts`). A pending or rejected sheet is refused by the script check (and by `series.shot.update`) with
«animation 'walk' of 'ana' is pending approval: approve it in Characters › Animaciones»: the person approves it first.

- **`animation` on a `layout2d.cast` entry:** an id of the kit (`"wave"`, `"angry"`, one of your own) or
  `{"id", "at", "duration", "loop"}`: `at` is seconds inside the shot (default 0). `duration` defaults to one pass of the sheet
  (its cells at its fps; a `pingpong` there and back); an expression with no duration lasts at least 2.5 s. An explicit duration
  under 1.5 s on an expression warns `expression_too_short` and is still played. `loop` is `loop`, `pingpong` or `once` (the sheet's own by default; a `once`
  sheet holds its last cell until the window ends). The cast entry still says where the character stands (`x`) and which pose it has.
- **What is drawn:** during the window the sheet uses the pose's final transform, after the edge snap, centered on the character's `x`, at that size and that base, with no extra zoom. It is drawn as the `walk-cycle-sheet` and `character-reaction`
  cards draw it (equal cells, the figure 86 % of a cell high, the boots on the line at 96 %). A body sheet is as tall as the pose and stands on the pose's feet. A face sheet (`scaleBy: face` on a pose taller than it is wide) is the head only: the figure is `pose height × 0.18 / 0.5` and hangs from the crown. An expression fades in and out over about 0.25 s; a gesture or a cycle does not. The pose picture, its mouths and
  its eyes are hidden meanwhile and come back when the window ends, so a character who speaks over a body sheet does not move its lips.
- **A sheet never plays while its own character speaks.** A sheet has no lip-sync and hides the pose with its mouth, whatever its
  group, so the server render (`app/services/series_expression_silence.py`) keeps every approved animation clear of the lines of the
  character that plays it, using the real length of the recorded takes. It covers an `expression`, a `gesture`, a `custom` sheet (the
  ones `characters.animation.make` creates) and one with no group; only a `cycle` and `walk` (continuous body motion) are left alone.
  If the window `[at, at + duration]` overlaps one of that character's lines, it is moved: first to end 0.2 s before the character's
  first line (when that fits inside the shot, and after the walk-in sheet), else to the first silence of that character that holds
  it plus 0.2 s on each side, else dropped and the character keeps its pose. A window with no `duration` lasts one pass (an
  expression at least 2.5 s), as the compiler plays it. The render job's item lists `expression_moved_for_speech` (from → to) or
  `expression_dropped_during_speech`; the script is not changed. A character who *listens* while another speaks keeps its sheet; a
  shot with no recorded lines is not touched. `{"id": "angry", "allowDuringSpeech": true}` opts one animation out. A `character-reaction`
  card plays its sheet from the first second and cannot be moved: `series.shot.card.apply` warns `expression_during_speech` (same
  criterion) when the character speaks in the shot.
  The sheet is its own layer (`kit-<kit>-sheet-<id>`, a `sheet` sequence with `start` = the window's start second); stop-motion
  holds (`motionStep`) apply to it like to every picture.
- **`enterGait: "walk"` with the kit's approved `walk-12` sheet, else its approved `walk`:** the sheet plays on loop for the whole entrance, on the same slide
  at the same pace, with no bob or sway (the drawings step), one cycle (two steps) per `2 × enterStep` seconds, so the footfalls
  and the `repeat: "steps"` sounds land on the feet. It is mirrored when the character enters against the way the sheet looks
  (`facing`: a sheet that looks right entering from the right). Without an approved `walk-12` or `walk` sheet the entrance is the bob it
  always was (the check warns `walk_sheet_not_approved` when a walk sheet exists but none is approved; a pending `walk-12` never hides an approved `walk`).
- **Limits:** one animation per cast entry; an `animation` that would start inside a walk-in that plays the walk sheet is refused
  by the check (start it at the walk's end; the compiler moves it there if it gets past the check). A bust expression goes with a bust pose in a `medium` or `close` shot and is sized from the head, not from the whole pose.

**Directions for a 3D shot.** A Video 3D shot draws a character that has `heading` or `walkTo` (see the 3D HOWUSEIT, Directional figures) with
the sheet of the angle to the camera. An approved animation carries `motion` (`walk` | `idle`) and `dir` (`front`, `front34`, `side`, `back34`, `back`);
`side` looks right and the left is its mirror. Ids: `walk` or `walk-12` (side), `walk-front`, `walk-front34`, `walk-back34`, `walk-back`, `idle-<dir>`.
Without them a `side` or `front` view and a cycle id starting with `walk` or `idle` say it. A kit with a badge or a weapon on one side marks itself `asymmetric: true`
and may draw the other side itself as `dir: "side_r"` (or `front34_r`, `back34_r`: they look left and beat the mirror). A sheet may carry `mouth` and `eyes`
anchors (`{offsetX, offsetY, scale, rotation?}`, % of the cell's longer edge) so the figure lip-syncs and blinks on it while it speaks.

### 4.9 A whole Video 2D card as a shot's take

`series.shot.card.apply` (MCP) and `apply_series_shot_card` (Wizard) put any card of `scenes.templates.catalog` on a 2D Series
shot as a **new take**, in one call: `POST /api/v1/series/{series}/episodes/{episode}/shots/{shot}/card`
(`app/services/series_shot_card.py`). Before it, a walk-in took five steps by hand (find the card, compile it, edit it, export it,
import and approve the take).

```json
{"workspace": "cast", "card": "walk-cycle-sheet",
 "cast": [{"slot": "subject_1", "characterId": "gloria", "animation": "walk"}]}
```

- **Characters:** the `subject_N` slots take the shot's own people (in the shot's order) or the `cast` you give. The sheet cards
  (`walk-cycle-sheet`, `walk-two-pose`, `character-reaction`) play the character's **approved** animation sheet: `walk` by default
  for the walk cards, always named (`wave`, `angry`...) for `character-reaction`; `frames`, `columns`, `facing`/`sheetFacing`, `step` and the sheet's `stride` (`services/series_shot_card_bind.py` `sheet_controls`, the same controls the Characters panel gives the card) or
  `fps`/`loop` come from the sheet. A pending or rejected sheet is refused with the words of §4.8. Every other card draws a pose
  picture (`poseId`, else the pose the shot gives that character).
- **The rest of the card:** `background` is the shot's location plate; `foreground` and props come from `assets`
  (`{slot: workspace file or URL}`); `controls` are the card's own. The card lasts as long as the shot (held inside the card's 3 to 12
  seconds; longer shots are refused) and the shot takes the take's length, as the server render does.
- **Lines:** a shot with spoken lines needs them recorded (`series.shot.voice`, or one render): the speech and the subtitles are laid
  into the scene (`audioTracks`, `dialogueBeats`), timed as the render times them. A card has no mouths.
- **What it leaves:** the scene `<series>-<episode>-<shot>-card-<card>.scene.json` in the workspace
  opens in Video 2D, and the take (`productionMethod: animation_2d`, `sceneFilename`, `cardId`, `cardBindings`, the shot's
  `renderInputs`) is a candidate in Series Lab. The same inputs again find the same take and leave that scene file alone
  (a person may have edited it); other inputs replace the scene, reject the earlier unapproved take as superseded and attach a new one.
- **Approval:** `approve: true` approves the take only in «Modo un solo disparo» (`agent_autonomy` = `one_shot`); in `review` mode it
  is refused (403 `agent_review_off`) and the person approves in Series Lab. A take a person approved is never replaced: the new one stays a
  candidate and the reply says so (`approvalNote`).
- **Export:** the scene is exported by `scenes.video2d.export`, the exporter the server render uses (a 5 s card takes seconds on a CPU).
  If it is not ready after 60 s the reply is `status: "exporting"`; send the same request again and it attaches the take.

### 4.10 Voice band

A kit voice may carry `voiceType` (`man`, `woman`, `child`, `robot`), `pitchBandHz` `[low, high]`, `maxBrightness` (share of power at or above 3000 Hz) and `maxCentroidHz`. With none of them, a render records the line as before: `pitch_out_of_range` still only warns and does not ask for another take. With any of them, each take is measured (median pitch, that brightness, spectral centroid) and a take outside the band is spoken again, up to 3 seeds. If none lands inside, the best take is kept and the line warns `voice_out_of_band`. A man whose median pitch sits in the woman register (150–249 Hz) is retried even when a custom `pitchBandHz` would have allowed it. A missing measurement is not a failure.

The default numbers are in `app/shared/voice_bands.json`, measured from real lines, not guessed: man 80–136 Hz, woman 108–249 Hz, child 180–230 Hz with centroid at most 510 Hz, robot 90–145 Hz. A stored field overrides its default. The type is never inferred from the character's description.

**Cleanliness.** Every take is also measured for noise, whatever the voice (`services/voice_cleanliness.py`, the raw take before the trim): the noise floor (5th percentile of 50 ms frames, dBFS), the SNR (90th percentile minus the floor) and the share of energy between 40 and 100 Hz. A take with a floor above -60 dBFS, an SNR under 45 dB or 35 % or more of its energy in the bass is "unclean" and is spoken again, up to the same 3 seeds as the band; the cleanest take is kept and, if none is clean, the render does not stop: the item warns `voice_unclean` with the numbers (`cleanliness`) and the remedy. A clip under 1.5 s, or one with almost no pause, cannot show its floor: it is `inconclusive` and is never retried or warned (only the bass check applies). Reused recordings are not measured again. `qa.speech` and a completed `series.shot.voice` job (`result.cleanliness`, `result.warnings`) return the same object for any workspace file. Voices made with Drama `voicedesign` measured a floor of -47 to -55 dBFS and 26 to 36 dB of SNR; a clone of a clean VoxCPM2 reference measured -93 dBFS and 76 dB. For final lines, design the reference with VoxCPM2 and clone it with Drama `drama3_base`; do not use `drama3_voicedesign`.

Three doors, one function (`services/voice_band.py` `set_voice_band`):

- `POST /api/v1/character-kits/library/kits/{kit_id}/voice-band` with `{workspace, voiceType?, pitchBandHz?, maxBrightness?, maxCentroidHz?, language?, baseRevision?}`. A bad value is HTTP 400.
- MCP `characters.voice.band` posts that same body (`character_id` is the kit id; `language` selects `voicesByLanguage`).
- Ask to the Wizard: `set_voice_band`.

```bash
curl -X POST "$HOCUSPOCUS_URL/api/v1/character-kits/library/kits/gary/voice-band" \
  -H "Content-Type: application/json" \
  -d '{"workspace":"default","voiceType":"man"}'
```

```javascript
await fetch(`${base}/api/v1/character-kits/library/kits/gary/voice-band`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ workspace: 'default', voiceType: 'man' }),
})
```

```python
import json, urllib.request
body = json.dumps({"workspace": "default", "voiceType": "man"}).encode()
request = urllib.request.Request(base + "/api/v1/character-kits/library/kits/gary/voice-band", data=body, method="POST")
request.add_header("Content-Type", "application/json")
urllib.request.urlopen(request)
```

### 4.11 How big a character is on a plate (stage)

A painted plate has no scale of its own: the compositor used to size a 2D person by the framing alone (a `wide` figure about 58 % of the frame, feet at 94 %), so next to a 2 m door an adult could come out smaller than the door. A location can now carry `layout2d.stage` `{horizon, ref: {baseY, heightPct, heightM}, floorTop?}`, measured once, and a `wide` or `two` cast entry then takes `depth` (0 far to 1 near, default near; also `far`, `mid`, `near`) and `heightM` (default the character's `layout2d.heightM`, else 1.75 times its `layout2d.scale`). The figure is drawn `h / ref.heightM * ref.heightPct * (feet - horizon) / (ref.baseY - horizon)` of the plate's height (`services/series_stage.py`), so Bigman (1.4 m) is 0.78 of Lucky (1.8 m) at the same depth and a shorter person placed further back stays in proportion. `medium` and `close` keep their eye-line framing; a bust, a manual `transform` and a perched character keep theirs; a location with no `stage` is sized as before.

Measure it by looking, not by guessing. All numbers are fractions of the plate's height from the top:

1. `series.location.stage.check` (Series Lab: the location's stage panel, «Mirar rejilla») draws a line every 10 % over the plate and saves it as a workspace image; open `grid.url` and read `baseY` (the foot of one object of known height, a door), `heightPct` (its top to its foot) and the `horizon` (the camera's eye line: an interior has none visible, it is about 1.6 m up any wall, so a 2 m door is 1.25 times as tall as its foot is below the horizon). The reply also gives a horizon guess with its confidence (a guess: it finds converging floor lines in a corridor, and in a room a horizontal edge is the wall-floor junction, not the horizon) and, for a proposal, `eyeHeightM`, the camera height the numbers imply (about 1.6 m; a `warning` appears outside 1.0 to 2.4 m: re-read the horizon or the reference).
2. Send `horizon` and `ref` to the same call to see them drawn over the plate (the horizon, the reference and three 1.75 m bars at depth 0, 0.5 and 1) before saving.
3. `series.location.stage.set` (Series Lab: Save; Wizard: `set_series_location_stage`) stores it; the reply lists the 2D shots it resizes, which render again on the next production.

The script check and `series.shot.update check: true` warn `figure_scale_off` (a figure under 0.75 or over 1.35 times what the perspective gives, by a `transform` or a `scale`) and `stage_missing` (a plate with people in wide shots and no stage). Both are suggestions. Limits: the camera is taken at eye height looking level, the plate as covering the frame's height, and a camera push grows the cast a little faster than the plate (up to about 6 % off at the end of a push).

```bash
curl -X POST "$HOCUSPOCUS_URL/api/v1/series/lucky/locations/office/stage/check" \
  -H "Content-Type: application/json" -d '{"workspace":"lucky-starr"}'
curl -X POST "$HOCUSPOCUS_URL/api/v1/series/lucky/locations/office/stage" \
  -H "Content-Type: application/json" \
  -d '{"workspace":"lucky-starr","horizon":0.22,"ref":{"baseY":0.72,"heightPct":0.62,"heightM":2}}'
```

```javascript
const url = `${base}/api/v1/series/lucky/locations/office/stage`
await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ workspace: 'lucky-starr', horizon: 0.22, ref: { baseY: 0.72, heightPct: 0.62, heightM: 2 } }) })
const grid = await (await fetch(`${url}/check`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ workspace: 'lucky-starr' }) })).json()   // grid.grid.url is the image to look at
```

```python
import json, urllib.request
def post(path, body):
    request = urllib.request.Request(base + path, data=json.dumps(body).encode(), method="POST")
    request.add_header("Content-Type", "application/json")
    return json.load(urllib.request.urlopen(request))
grid = post("/api/v1/series/lucky/locations/office/stage/check", {"workspace": "lucky-starr"})   # look at grid["grid"]["url"]
post("/api/v1/series/lucky/locations/office/stage",
     {"workspace": "lucky-starr", "horizon": 0.22, "ref": {"baseY": 0.72, "heightPct": 0.62, "heightM": 2}})
```

In a script shot: `{"characterId": "bigman", "x": 66, "depth": 0.3, "heightM": 1.4}`.

---

## 5. Cutout dialogue in a scene

Bind overlays to the selected pose first (`faceBinding` plus a parent
relationship). A speaking kit needs at least one of `small`, `wide`, `round`,
or a legacy overlay identified as `open`; `closed` is optional but provides a
safe resting shape.

| Action | Result |
|---|---|
| Animate from line | `planCutoutDialogue(text, start, end, fps)` → opacity keyframes |
| Detect from audio | speech units → per-word plans, then the same compiler |

Cadence in `ui/src/lib/cutoutDialogue.ts`:

- Minimum hold is `max(2/fps, 0.12s)`.
- Consonants and punctuation map to `closed`; `o/u` to `round`; `a/e` to
  `wide`; other vowels to `small`.
- First and last beats settle on `closed` so a cut does not freeze on an open
  shape.
- A very short vowel-bearing word gets one centre pulse when cadence allows it.
- Missing speaking sprites fall back to the available open/wide/small/round
  layer.

Persisted scene records use `dialogueBeats[]`:

```json
{
  "id": "beat-1",
  "text": "The square is frozen.",
  "start": 0.4,
  "end": 2.8,
  "mouthLayerIds": ["kit-luma-mouth-wide", "kit-luma-mouth-closed"],
  "audioTrackId": "speech-1",
  "confidence": "known-text"
}
```

`confidence` is `known-text`, `aligned-audio`, or `energy-fallback`. Editing
text, speaker, or timing recompiles mouth keyframes through
`rebuildCutoutDialogueLayers`. Never target the hero/base plate as a mouth
layer.

Narrative templates with mouth slots include `cutout-talking-head`
(`mouth-open` / `mouth-closed`) and `cutout-speaking-blink`. Hold/snap-only
templates (`cutout-dialogue-hold`, `cutout-reaction-snap`) do not flap a mouth.

---

## 6. Recipes

The Recipe runner (`ui/src/lib/sceneRecipe.ts`) receives approved kit inventory
tagged `APPROVED_CHARACTER_KIT id=…; role=base|pose/…|mouth/…|eyes/…`.

Rules given to the planner:

- Keep body and face pieces from the **same kit ID**.
- Spoken cutout dialogue needs a `speech` audio entry and a top-level
  `dialogueBeats` entry with `audioTrackId`, exact text, time range, and
  `mouthLayerIds`.
- Multi-shot recipes must set per-shot `audioTrackIds` and `dialogueBeatIds`.
  `[]` means silent / no mouths. Do not copy the full mix into every shot.

`compileRecipeDialogue` turns those beats into ordinary hold keyframes. The
export sidecar stores the compiled scene plus the recipe.

---

## 7. HTTP contract

These routes are scoped to a physical output folder. The query/body field is
called `workspace` for compatibility. This differs from Director pipeline
routes, which always use the server's active output folder, and from logical
Workspace collection routes.

Set a base URL for the running HocusPocus instance in the examples below:

```bash
export HOCUSPOCUS_URL=http://127.0.0.1:7860
```

### `GET /api/v1/character-kits/library?workspace=default`

Returns the normalized library, or an empty
`{ version: 1, revision: 0, activeId: "", kits: {} }` when the file is missing.

```bash
curl "$HOCUSPOCUS_URL/api/v1/character-kits/library?workspace=default"
```

### `PATCH /api/v1/character-kits/library/kits/{kit_id}`

Creates or replaces one kit while leaving its neighbours untouched. `baseRevision`
is required by the compare-and-swap contract; `makeActive` defaults to true.

```bash
curl -X PATCH "$HOCUSPOCUS_URL/api/v1/character-kits/library/kits/luma" \
  -H "Content-Type: application/json" \
  -d '{
    "workspace": "default",
    "baseRevision": 0,
    "makeActive": true,
    "kit": {
      "version": 1,
      "id": "luma",
      "name": "Luma",
      "style": "cutout",
      "base": {
        "id": "luma-base",
        "name": "Luma base",
        "source": "luma-base.png",
        "kind": "image",
        "alphaStatus": "transparent",
        "reviewState": "approved"
      },
      "poses": {},
      "mouth": {},
      "eyes": {},
      "anchors": {
        "base": {
          "mouth": { "offsetX": 0, "offsetY": -18, "scale": 0.05, "rotation": 0 }
        }
      },
      "provenance": []
    }
  }'
```

`400` means the body or kit is invalid. `409` means another client advanced
the library revision; reload before writing again.

### `DELETE /api/v1/character-kits/library/kits/{kit_id}`

Uses the same CAS contract. Body: `{ "workspace": "default", "baseRevision": 1 }`.
Returns `404` if the kit ID is missing. Source files are deliberately retained.

### `POST /api/v1/character-kits/face-rig/cleanup`

```bash
curl -X POST "$HOCUSPOCUS_URL/api/v1/character-kits/face-rig/cleanup" \
  -H "Content-Type: application/json" \
  -d '{ "workspace": "default", "source": "mouth-wide.png", "padding": 8 }'
```

The response includes `filename`, public `source`, `original`, `width`,
`height`, alpha metrics, `method: "rembg-u2net"`, `model: "u2net"`, and
`padding`. `400` / `404` indicate a missing or disallowed image.

---

### `GET /api/v1/character-kits/animations/catalog`

The animation catalog (`character_animations.json`: groups, views, the sheet contract and every animation with its poses).

### `POST /api/v1/character-kits/animations/prompt`

`{animation, pose, description?, style?, screen?}` → `{prompt, negative, screen, resolution}`. `404` for an unknown
animation, pose or style.

### `POST /api/v1/character-kits/animations/make-set`

`{workspace, kitId, set: walk-directions | walk-12 | idle-directions, model?, autoApprove?}` → `{job}`: one set job (`animset-...`, `status`, `sheets[]` with `animationId`, `status` waiting | running | completed | skipped | failed | cancelled, `jobId`, `reviewState`, `failed`, `done`, `total`). `GET .../animations/sets?workspace=&kitId=` lists them, `GET .../animations/sets/{job}?workspace=` follows one, `POST .../animations/sets/{job}/cancel` {workspace} stops it. `400` unknown set, `404` unknown character, `400 animation_limit` when the sheets would not fit on the kit.

### `POST /api/v1/character-kits/animations/sheet`

`{workspace, sources[1..12], name?, columns?, scaleBy?}` → `{filename, source, width, height, count, columns, rows, cell, feet,
figure, scaleBy, requestedScaleBy, measures, poses}`. Sources are keyed workspace or upload images; `400` for a source with nothing opaque in it.

### `POST /api/v1/series/{series}/episodes/{episode}/shots/{shot}/card`

`{workspace, card, controls?, cast?: [{slot?, characterId, animation?, poseId?}], assets?, language?, approve?}` → `{status:
"completed" | "exporting", shotId, number, card, scene, sceneUrl, bindings, controls, duration, warnings, take?: {attemptId,
assetId, approved, reused, superseded}, approvalNote?, exportIntent?}`. `shot` is the shot id or its number. Errors carry
`{code, message}`: `template_unknown`, `template_retired`, `template_bad_control` (the compiler's own), `shot_not_found` (404), `shot_not_2d`, `animation_not_approved`,
`animation_not_found`, `animation_required`, `card_not_sheet`, `slot_missing`, `bad_slot`, `bad_asset`, `unknown_pose`,
`unknown_character`, `lines_not_recorded`, `card_shorter_than_shot`, `agent_review_off` (403), `export_failed`, `tool_failed`.

## 8. Pitfalls

- Treating Face Rig as a 3D blendshape or H3 speech. It is a small set of PNG
  overlays plus opacity holds.
- Mounting before review. The compositor rejects unapproved poses and overlays.
- Saving from two browser tabs with the same revision. The second tab receives
  `409` and must reload.
- Mixing kit A's mouth with kit B's body in a hand-edited recipe. Inventory
  guidance prevents this, but a manually edited JSON can still be inconsistent.
- Naming overlays without mouth/viseme tokens or `faceBinding`. Discovery has
  a legacy label fallback; mounted kits set semantic bindings explicitly.
- Expecting Story Lab’s acting-notes field to be the TTS engine. TTS lives
  on the kit (`voice`); the story row is casting notes for this plot.
- Running cleanup on a full-body pose when you intended to clean only one
  overlay; the endpoint crops the opaque bounding box.
- Trying Face Rig from Character Creator object mode; it is rejected on purpose.
- Confusing an output-folder token in these routes with a Workspace collection
  ID. The latter is metadata and does not select files.
- Rigging realistic or graphic-novel art (small eyes, eye bags, spectacles,
  flat black shadows) with the paper mouths. The flat rig
  (`POST /api/v1/character-kits/library/kits/{id}/flat-rig`,
  `characters.rig.flat`) detects such a face and finds its mouth lower down.
  The cartoon paper mouths still clash with the art: send
  `style: {"mouthStyle": "ink"}`. The painted mouth then stays as the rest
  shape, and the open shapes are drawn in its own ink. With
  `{"mouthStyle": "warp"}` each pose talks with its own drawing: the lower lip,
  chin and beard move down and the gap is inked, one set of patches per pose
  (`anchors[pose].mouthSources`). A full figure's small face is read and
  warped enlarged, then fitted back (`faceSize` per pose). If a pose's mouth
  or eyes are found in the wrong place, send
  `hints: {"<pose id>": {"mouth": [x, y], "eyes": [x, y], "mouthWidth": w}}`,
  in % of that pose's keyed image, or place the mouth line in the Face Rig's
  **Mouth line** editor, which previews the warped states live. The kit
  provenance keeps hints for later rigs, and `null` clears a pose's hints. See
  `docs/agents/VIDEO_PRODUCTION_RUNBOOK.md`.

---

## 9. Files to read next

| Path | Why |
|---|---|
| `ui/src/lib/characterKit.ts` | Types, mounting, and Recipe inventory |
| `ui/src/lib/characterKitFaceRig.ts` | Prompts, packs, anchors, wipe, preview |
| `ui/src/lib/cutoutDialogue.ts` | Viseme planner and keyframe compiler |
| `ui/src/lib/characterKitHandoff.ts` | Creator → 3D Video session handoff |
| `ui/src/lib/sceneRecipe.ts` | `dialogueBeats` and `APPROVED_CHARACTER_KIT` |
| `app/services/character_kit_library.py` | CAS store and validation |
| `app/services/character_kit_face_cleanup.py` | rembg and crop |
| `ui/public/character-kit-presets/mouths/manifest.json` | Pack IDs and files |
| `tests/test_character_kit_library.py` | Server contract |
| `ui/tests/characterKitFaceRig.test.mjs` | Client Face Rig contract |

### Browsing larger libraries

The picture picker sends `pictures_only=true` to `GET /api/v1/character-kits/references`. Choose a workspace to filter before paging. The list uses `offset` and `limit` (200 by default). Voice-only kits remain searchable via the unfiltered API. Closing the dialog cancels a pending selection. Nested files and pictures whose URL belongs to another workspace are staged as uploads so the generator receives the correct file.
