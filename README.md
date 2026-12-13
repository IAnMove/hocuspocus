# HocusPocus · Creation Lab

A local studio for turning an idea into a production: story, pictures, clips, comics, sound and 3D — with every intermediate result visible and editable.

HocusPocus is an experimental, **non-commercial** fork of [Blizaine/Maestro](https://github.com/Blizaine/Maestro) by [Blaine Brown](https://github.com/Blizaine) ([@blizaine](https://x.com/blizaine)). Maestro already did the hard part: a serious local generation stack on [Wan2GP](https://github.com/deepbeepmeep/Wan2GP). We keep that foundation and add the missing production layer — a world that can be planned, directed, recovered and revised without starting from zero.

The **HocusPocus** mark is a quill shaping a cube: imagination becoming a buildable world. New installations start in English. Switch to Spanish in Settings; an explicitly saved language choice is preserved.

Open **Help / Ayuda** next to Settings for the in-app tutorial, with screenshots of the layout, generation, studios and queue. Its ES/EN selector changes the UI language. Use Tab and Shift+Tab to navigate the dialog; Escape closes it and returns focus to Help.

<p align="center">
  <img src="docs/images/readme/gandalf-hero.jpg" alt="Gandalf and Tentri in a HocusPocus Video 3D scene" />
</p>

Gandalf and Tentri, from a real **Video 3D** production (world compositor, image lip-sync, MiniMax plates on the screens). Not a mockup.

The same clip inside the running studio (gallery, Wizard, Spanish UI):

![HocusPocus gallery playing the Gandalf Video 3D export](docs/images/readme/studio-gallery.jpg)

Install with [Pinokio](https://pinokio.computer) from [`https://github.com/IAnMove/hocuspocus`](https://github.com/IAnMove/hocuspocus). On every supported computer, leave all boxes empty to install the lightweight studio. Use **Add features** later for local generation.

---

## What you can do

### Generate with FLUX 3 Klein and Drama 3

Optional local **FLUX 3 Image Klein INT8** creates pictures and edits with up to
ten images, including the source. **Drama 3 INT8** generates expressive speech
or clones one reference recording, with English and Spanish language hints.
Choose **Add features → FLUX 3 / Drama 3 Support** in Pinokio, then download
the models in Settings. FLUX needs Hugging Face access on the configured account;
Drama streams experts from system RAM (64 GB system RAM recommended).
See the [generation guide](docs/generation/FLUX3_DRAMA3.md) for references,
voice settings, requirements, API and the integration's current limits.

### Edit images in batches

Clicking **Direct generation** opens the currently selected generation mode immediately; use its tabs to switch modes.

In **Direct generation → Image → Edit**, enable **Edit multiple images separately** and add images from your device or HocusPocus (use the selection checkboxes). Choose either the entire prompt, including line breaks, or **One prompt per line**. Two images and two nonempty prompt lines enqueue four independent generations, each with one output and its own retry action. The selected canvas/model settings apply to every pair. Batches are limited to 100 combinations; shared masks are not supported.

The HocusPocus file picker loads small thumbnails, with a medium preview on selection. **Enlarge** loads the original resolution only when requested.

Selected images (single inputs, batch inputs and image references) show a small preview and an **Edit** button. Drag a crop rectangle, or enter its position and size in original pixels, then choose **Save crop**. This uploads a new PNG copy and replaces only that input; the original library image is never overwritten. Copies remain in **Uploads**. Cancel leaves the input untouched; a save error lets you retry. Cropping an edit source clears its previous mask, which no longer matches the new geometry.

### Direct a film, videoclip or trailer

**Director** takes a brief (or a song) and turns it into reviewable shots, prompts and references. Manual mode lets you approve each step. Auto mode runs analyze → plan → images → clips → assemble, and **Productions** keeps the whole thread so you can resume or retake one shot.

**Example — music video.** Drop a track. Director reads BPM, sections and energy, writes shots on the downbeats, generates start frames with the same characters, then runs the video model. Open **Productions** if a chorus clip fails; regenerate that shot only.

**Example — short film.** Write “two couriers argue in a rainy alley, then one reveals a glowing cube.” Director writes a screenplay, named cast, continuity across cuts. Pick MiniMax H3 for picture + native stereo audio, or Wan / LTX / Hunyuan Video for picture-only pipelines.

**Example — trailer without a song.** In **Story Lab** create a *Tráiler cinematográfico*. You get a 6–12 beat theatrical arc (cold open → unresolved hook), then generate 15–180 seconds as text-to-video or from approved frames.

### Optional example media

The initial installation does not include example media. **Video 3D → Shot library** keeps all advanced shot types and all 57 Pixel worlds in the main catalog (716 templates). Only 45 additional looks from eight repeated example families live under **Examples and variants**. Template availability is independent of whether its optional media is installed. Choose a collection and press **Download** after checking its size. Browsing does not download media. Downloads support progress, cancellation and offline reuse in `app/cache/examples/`; saved projects keep their existing example references. You can remove this cache while HocusPocus is stopped to reclaim space. See [optional collections](docs/development/OPTIONAL_EXAMPLES.md) for details.

See [example distribution](docs/development/OPTIONAL_EXAMPLES.md) for the pinned source, integrity checks and lightweight installation options.

### Create reusable mouth collections

Open **Studios → Lips Creator**, next to **Character Creator**. The first card,
**New**, creates a collection. Existing cards preview their mouths; hovering or
focusing a card animates its images without generating a video. You can also
import the mouths of an existing character.

**Description only** starts without a character or image: describe the lips and
style, and use an installed text-to-image model such as Qwen Image 2.1.
**With a reference** lets you choose a character, upload an image, or pick one
from the library; Qwen Image Edit is available in this mode.
Choose a mouth to upload an image or generate a replacement. Compare
the candidate with the current mouth, remove its background if needed, then
accept it. Saved candidates remain available after a page reload, alongside the
approved mouth. Other mouths stay intact. **Sounds and vowels** starts with the nine
standard assignments; each can point to a different mouth, and several sounds
can share a drawing. Save the collection and explicitly apply it to a character.
Audio-driven previews and saved 2D scenes use the same assignments.

You can also select a collection directly in **Character Creator → Prepare 2D
speech → Use my Lips Creator mouths** (or in a character's Face Rig). Apply it,
place the overlay, **Apply placement to all mouths**, then **Save speech character**. The
character keeps its identity, voice and existing placement; collection anchors
transfer only when the reference is the exact same pose image. Review each
assigned mouth first. Saved assignments also drive resting poses, Series 2D
dialogue and video export; editing assignments invalidates outdated lip-sync takes.

**Create missing mouths** runs the whole remaining collection sequentially: one
image finishes and is saved before the next starts. Progress shows the current
mouth and count. Switching studio tabs keeps the sequence running. Each completed
mouth is saved as a pending candidate, preserving approved drawings. Confirmed
model failures are reported per mouth and the sequence continues; pressing the
button again retries only the missing drawings. A failed save or lost job
connection pauses the sequence and keeps completed results.

The built-in English and Spanish recordings work offline. **Try another phrase
or audio** uses local TTS and Rhubarb, or analyzes an uploaded clip up to 90
seconds. Collections are stored separately from characters in each workspace,
using revision checks to protect edits made in other tabs.

In **Speech preview**, **Deform between mouths · experimental** enables an optional
contour-mesh preview with an adjustable 40–240 ms transition. Both mouth images
warp toward the same intermediate outline; their interior colors blend. Short
phonemes shorten the transition, and interrupted transitions continue from the
currently displayed shape without changing the audio timing. **Compare two mouths
without audio** selects a pair and scrubs through the intermediate shapes.
The mode starts off and applies only inside Lips Creator: saved PNGs, linked
characters and rendered scenes keep their existing behavior. Transparent isolated
mouths work best; opaque or unreadable images fall back to direct display.
Automatic contours do not identify teeth or tongue, so inspect those transitions
for artifacts before choosing this approach for production.

To reuse a person across episodes, open their Series character in **Character
Creator → Character from photos**. [Save an appearance, voice and reference
photos, then make a 2D drawing or a 3D mesh](docs/character-kits/HOWUSEIT.md#make-a-recurring-character-from-photos).

To create the character itself, open **Studios → Character Creator** and use
**Create a character from a description** at the top. Enter its name and
appearance, generate an image, then **Save character**. The saved character is
available in Lips Creator's reference and linking selectors. **Use for 360 views**
also puts the generated image into the existing turnaround workflow.

API: `GET /api/v1/character-kits/lips-creator/library?workspace=NAME` returns
`{version, revision, activeId, kits}`. `PATCH /api/v1/character-kits/lips-creator/packs/ID`
accepts `{workspace, baseRevision, kit}`; the kit follows the Character Kit schema,
with optional `mouthMapping`, `mouthPrompts` and `mouthGenerationMode`
(`description` or `reference`). `DELETE` at the same path accepts
`{workspace, baseRevision}`. Conflicting revisions return HTTP 409. Example reads:

```javascript
const collection = await fetch('/api/v1/character-kits/lips-creator/library?workspace=default').then(r => r.json())
```

```python
collection = requests.get(f'{base_url}/api/v1/character-kits/lips-creator/library', params={'workspace': 'default'}).json()
```

```bash
curl "$HOCUSPOCUS_URL/api/v1/character-kits/lips-creator/library?workspace=default"
```

**Ask to the Wizard** can open `lips_creator` and use the `lips_creator` action
to list, create, edit, capture, approve or apply collections. `generate_lips`
generates missing mouths; an explicit `states: ["bite"]` regenerates only F/V.
It uses the same native image path as the editor, saves each candidate before
starting the next job, and never approves generated drawings automatically.
For example: “Create a collection of burgundy cartoon lips from a description
and generate its mouths”, then “Redo only the F mouth in that collection”.
If another client changes the collection, reload before saving; the header's
reload button discards unfinished edits in the open collection.

**MCP** exposes `lips.list`, `lips.create`, `lips.update`,
`lips.generation.plan`, `lips.capture`, `lips.accept`, `lips.apply`,
`lips.delete` and `lips.receipt`. These operations are also available through
`GET/POST /api/v1/character-kits/lips-creator/commands`. The POST envelope is
`{version: 1, operation, input: {workspace, ...}, intent_id}`; MCP uses the same
arguments without `operation`. Mutations require a stable `intent_id`: reuse
it for transport retries and recover its result using `lips.receipt` with
`input: {workspace, operation, intent_id}`. Edits require `base_revision` from
`lips.list`; applying a collection requires the **character** library revision.

For MCP image generation, call `lips.generation.plan` with an exact `pack_id`
and optional `states`. Select an installed model, submit each prompt through
`generation.image`, wait for its canonical terminal status, and use
`lips.capture` with the completed persistent image asset and latest revision.
Reference plans use `generation.image` version 2 with `image_refs`. A plan
does not start GPU work. Stop if a job's status is uncertain and recover its
generation receipt before submitting another job. Review transparency and
drawings, then explicitly call `lips.accept` before `lips.apply`.

```bash
curl "$HOCUSPOCUS_URL/api/v1/character-kits/lips-creator/commands" \
  -H 'Content-Type: application/json' \
  -d '{"version":1,"operation":"lips.create","intent_id":"ruby-create-1","input":{"workspace":"default","pack_id":"ruby-lips","name":"Ruby lips","description":"Burgundy cartoon lips"}}'
```

### Build a world once, reuse it everywhere

**Story Lab** is the production bible: premise, world rules, locations, cast, relationships, beats. Approve fields, then hand the canon to Comics, Director, trailers or videoclips. Export a `.storypack` when you want to move the project. **Add reference** opens a dialog with **From my computer** and **From HocusPocus** choices, so it stays accessible from long character and location cards. Closing the dialog cancels pending attachment; existing references remain.

**Example.** Approve a desert city, three characters and a logline. Open **Productions → Comic** for a 4-page chapter that does not retell the whole plot. Open **Short Film → Story** with the same canon and the same identity images. The writing model stays the one you picked on the story, not a silent global default.

Walkthrough with screenshots: [Story → Comics → Video](docs/MAESTRO_X_STORY_COMICS_VIDEO.md).

### Draw a comic, then optionally film it

**Comics** plans pages and panels, drafts a script you can rewrite, generates art per panel, letters with restraint, and exports PDF / CBZ / PNG. Translation can rewrite balloons without touching artwork.

**Example — Comic → AI film.** Approve the comic first. The film path feeds the canon and every planned scene to the LLM, strips lettering from the panels, and uses each panel as the real first frame of that shot. You spend video time, not a second comic pass.

### Generate one asset by hand

**Studio** is the manual bench: pick image, video or audio, write the prompt, add references and LoRAs, generate. Outputs land in the gallery and are reusable as references, editor clips, 3D plates or comic identities.

Image requests appear in the gallery queue as soon as you press Generate, while inputs upload and prepare in the background. Failed image cards show the reported error and offer **Retry**, retaining the original prompt, settings and source images while the tab remains open. An uncertain submission reuses its command ID to avoid duplicate work; retrying an acknowledged job creates a new attempt.

The gallery loads bounded 320/640 px previews; opening the details dialog loads the original image. Background refreshes preserve the selected file, reconcile changes from other browsers and wait for any ongoing page load. Image dimensions and colours are prepared for the requested page rather than the entire library.

| Kind | What ships in the box (among others) |
|---|---|
| Video | MiniMax H3 (picture + stereo audio), Wan 2.1 / 2.2, Hunyuan Video, LTX-2.3 |
| Image | Flux 2 Klein, Qwen Image 2.1, Qwen Image Edit |
| Audio | ACE-Step 1.5 XL (default new songs), [ACE Music V1 Flash](docs/generation/ACE_MUSIC_FLASH.md) (local service, CLI, MCP, Wizard), MiniMax Music, Kugelaudio / Qwen3 TTS / VoxCPM2, MMAudio SFX |

**Qwen Image 2.1 Viggle Turbo v0.2.1** is available in the image model selector for text-to-image and instruction editing with up to three input images (including the source). It reuses the Qwen 2.1 INT8 base files and downloads the pinned rank-256 adapter automatically on first use. Its six-step schedule and CFG 1 are fixed; start at 1024×1024. The LoRA runs without merging into the quantized base. This is a preview: complex edits can be less faithful, and 2K/RGBA/masked editing are not validated by its authors. [Model card and Qwen Research License](https://huggingface.co/Viggle/Qwen-Image-2.1-viggle-turbo).

**Qwen Image 2.1 Official Turbo INT8 · 8 Steps** (`qwen_image_21_turbo`) is the separate official October 9 checkpoint. Choose it in the image model selector for creation or editing. Its first generation downloads a pinned ~7.3 GB Comfy-Org INT8 ConvRot transformer; it shares the base Qwen3-VL encoder and RGBA VAE. Eight steps and CFG 1 are fixed, using the official sampling sigmas without additional resolution shifting. Native 2K and up to ten input images are supported. Start at 1K on a 24 GB GPU. It is the default image model of the internal pipelines (productions, Character Creator animations, game assets, new production profiles) and of the image selector once installed; an installation that has only the base keeps the base. Quality varies with the prompt; the 40-step base remains selectable and always wins when you choose it. [Official model card and license](https://huggingface.co/Qwen/Qwen-Image-2.1-Turbo).

API callers should load the model defaults before submitting a job, then poll `GET /api/v1/status/{job_id}` until completion:

```javascript
const model = 'qwen_image_21_turbo';
const defaults = await fetch(`${baseUrl}/api/v1/defaults/${model}`).then(r => r.json());
const job = await fetch(`${baseUrl}/api/v1/generate`, {
  method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({...defaults, model_type: model, image_mode: 1, prompt: 'A ceramic robot watering a fern', seed: 42, workspace: 'default'})
}).then(r => r.json());
```

```python
model = 'qwen_image_21_turbo'
defaults = requests.get(f'{base_url}/api/v1/defaults/{model}').json()
job = requests.post(f'{base_url}/api/v1/generate', json={
    **defaults, 'model_type': model, 'image_mode': 1, 'prompt': 'A ceramic robot watering a fern',
    'seed': 42, 'workspace': 'default',
}).json()
```

```bash
curl -X POST "$HOCUSPOCUS_URL/api/v1/generate" \
  -H 'Content-Type: application/json' \
  -d '{"model_type":"qwen_image_21_turbo","image_mode":1,"prompt":"A ceramic robot watering a fern","resolution":"1024x1024","num_inference_steps":8,"guidance_scale":1,"batch_size":1,"seed":42,"workspace":"default"}'
```

To reproduce the base/Turbo comparison against a freshly started backend, run `python scripts/benchmark_qwen21_turbo.py --base-url http://127.0.0.1:PORT --output-dir ../logs/qwen21-turbo-benchmark` from the activated `app` environment. It saves requests, phase timings and PNGs in the specified directory, generates into a separate benchmark workspace, and compares identical seeds/prompts for portrait, typography, objects, editing from the same source and native 2K transparency. Warmups are excluded from scored results. It preserves saved model preferences.

For native 2K on a 24 GB GPU, use **Auto** VAE tiling and keep the GPU free of other generation servers. A temporary test backend can use `python launch.py --vae-config 0` without saving that override. Reference edits run after both models' text-to-image comparisons because reference encoding can trigger the INT8 engine's slower session-wide kernel fallback. See the [local comparison notes](docs/development/QWEN21_TURBO.md).

**Example — MiniMax H3.** Prompt a wide night sea and add `Audio: surf, wind, a low cello`. Use **FL2VA** when you have an exact first/last frame from Story. Use **Ref2VA** when you pass up to 9 images, 3 videos and 3 audio clips as identity/mood references (`<Picture 1>`, `<Video 1>`, `<Audio 1>`).

### Steal a look from a real H3 style library

**Hoja de estilos / Style sheet** imports [ostris/minimax_h3_1k](https://huggingface.co/datasets/ostris/minimax_h3_1k) by [ostris](https://huggingface.co/ostris) ([@ostrisai](https://x.com/ostrisai)): 1,000 MiniMax H3 clips with full multimodal captions (look, action, soundscape, music). Each style keeps author, repo, revision and a preview. Search, apply the prompt language to a new H3 job, or keep the clip as a visual reference.

**Example.** Download the source from the Style sheet tab. Filter “claymation”. Open a style, copy its visual lead-in into Studio H3, keep your own story beats. That library is how HocusPocus learned what a strong H3 brief looks like — credit ostris when you show the results.

### Make 3D, then shoot it like a set

**3D** runs [Hunyuan3D](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) in an isolated env, installed on demand from **Settings > Installation** or Pinokio's **Add features → 3D Generation (Hunyuan3D)**: text, one image, or front/left/right/back views → GLB. Procedural rigging runs on every computer without it. **Retexture GLB** paints a new copy; the source file stays untouched. Operator guide: [Installation](docs/install/HOWUSEIT.md).

**Character Creator:** one photo → H3 360° turntable → pick front/left/back/right → Hunyuan multi-view mesh.

**3D Video** is a real compositor (not a video model pretending to be a camera): place GLBs, images, Character Kits, lights and **world SFX** (portals, circles, beams, auras, missiles — they live in the 3D world, occlude, and export with the shot). **Animate** can rig a static GLB. **Face Rig** is the 2D cutout path: mouth overlays on a reviewed pose, not a mesh.

**Example.** Photo of a courier → Character Creator mesh. Drop it in 3D Video with a street plate. Anchor a magic circle to the character, pause mid-walk, nudge the gizmo — the offset follows the live pose. Export MP4. Operator guide: [3D Video compositor](docs/3d-video-compositor/HOWUSEIT.md), [Character Kits](docs/character-kits/HOWUSEIT.md).

**Video 3D editor** (live compositor: stage, Play, world SFX, lip-sync):

![Video 3D scene studio](docs/images/readme/video3d-editor.jpg)

Gandalf speaking in that world (image lips on the mesh, not a baked video):

![Gandalf image lip-sync in Video 3D](docs/images/readme/video3d-gandalf.jpg)

**Video 2.5D** compositor (layers, plates, SFX, export):

![Video 2.5D compositor](docs/images/readme/video2d-editor.jpg)

**Image lips / Face Rig** — click the mouth on the portrait, place overlays, then play them in the stage:

| Close-up | Placement in the 3D stage | Character Creator → Face Rig |
|---|---|---|
| ![Gandalf image lips](docs/images/readme/imagelips-closeup.jpg) | ![Mouth overlay on the 3D stage](docs/images/readme/imagelips-stage.jpg) | ![Create or open CharacterKit Face Rig](docs/images/readme/face-rig.jpg) |

### Talk to the studio

The **Wizard** is an in-app director: “open the concert scene”, “prepare a 3D showcase”, “make a 5-second clip of the cube in the rain”. **MCP** exposes most of the same jobs to external agents (image, video, SFX, scenes, series, receipts). The two surfaces are not identical: Comics, Story Lab, Director, Video Editor, the style sheet and Revoice are driven from the UI, while `media.options`, `jobs.wait`, `studio.key`, `qa.*` and `clip.align` exist only over MCP. Switching the footer workspace while a Wizard scene is still loading will **not** stomp the compositor or wipe undo.

Connect through **Settings → Integrations → Hocuspocus MCP**, using the app's address plus `/api/v1/mcp` and the MCP Bearer token. This is Hocuspocus's shared tool server, including generation, assets, collections and scenes supported by the installation. The historical `/api/v1/wangp/mcp` URL remains an alias for existing clients. See the [MCP connection guide](docs/development/SCENE_EFFECTS_AND_MCP.md#enable-and-connect-mcp).

**Example.** In 3D Video, ask the Wizard to open a saved scene by name and select a layer. If you change output folder mid-load, it aborts instead of importing into the wrong world.

Wizard interprets your intended outcome using the conversation and current project. Describe what you want in your own words: it can explain, ask for essential missing context, or plan supported actions. Questions remain visible even when it also opens a lab. Once a series request has creative direction, Wizard can propose missing titles and plot details and save a first episode draft without another interview. Its receipt includes the saved series and episode premises. Opening Series Lab alone does not generate an episode's media.

In **Series Lab → Canon**, generate reference images from each character or location's description and the series style. Use **Shots → Generate all missing references** to prepare the episode's characters and environments in a batch. Approve the images with the canon, then click **Use approved references in this episode** directly in Shots. Existing series images are reused without another generation. **Setup → Allowed production methods** lets you combine AI video, 2D animation, 3D scenes and imported clips; each shot has its own method and production controls. See [Series production and references](docs/series-lab/IMPLEMENTATION.md#reference-images-and-mixed-production).

For 2D/3D animation, prepare both environments and characters. Each shot shows its environment selector and reference previews, and opens the editor once the episode has approved images for the environment and every visible character. Preparation shortcuts lead directly to the corresponding Bible cards. An establishing shot can use just its environment.

**Generate all / Regenerate all** in **Series Lab → Shots** prepares editable 2D scenes and MP4 takes. Each shot also has **Regenerate this shot**. The app removes character backgrounds, uses saved voices and synchronizes mouths to each isolated recording with the offline Rhubarb engine. English recordings also use the script; other languages use phonetic recognition. New speaking-shot preparation requires all nine mouth positions; previously rendered clips and imported four-mouth scenes remain usable. The **26 mouth styles** provide complete nine-position packs, and Character Creator shows missing slots before generation. Download individual styles or all 26 as PNG packs from Character Creator. Saving a character creates a reusable resting still with the selected mouth while retaining the mouthless animation base. Configured listeners and silent shots use that resting mouth too.

Regeneration preserves saved motion and audio and appends unapproved versions; approved takes remain available. Save the character workshop, return to Shots and click **Regenerate all** to update existing scenes. Missing setup links directly to the character. Keep the tab open during the batch. Completed shots release their temporary recovery copies after the editable scene and video are saved; unsaved editor changes and failed preparations retain their backups. Select **Add features → Offline lip sync** for the optional Rhubarb engine. **Advanced → Install or repair offline lip sync** repairs it. See [2D speech quality and mouth packs](docs/character-kits/SPEECH_QUALITY.md).

**Results** separates approved references from pending video takes and links to each incomplete item. **Generate AI draft takes** leaves its outputs awaiting review; 2D/3D and imported shots have their own production shortcuts.

You can also enable production methods directly in **Series Lab → Shots**. For an existing episode, select an enabled method and use **Apply to shots without a take** to assign it across unfinished shots; completed and active takes are preserved.

Location image prompts describe empty environments. Series Lab separates the physical setting and rendering style from character design and narrative occupants before generating. Use **Prepare environment prompt** in the location card to review the exact prompt first.

Character Creator voice design and new reference voices default to **VoxCPM2** (`voxcpm2_voicedesign` / `voxcpm2_base`; its weights download on first use): 48 kHz, 30 languages including Spanish, no `model_mode`. Drama 3 can also be saved on a kit (`drama3_base` with the recording and its transcript, or `drama3_voicedesign` with an optional direction and no recording); the default stays VoxCPM2. The nine Qwen3 presets remain available; they can speak several languages, but none is natively Spanish. Use **Generate voice sample** with a Spanish or English sentence to hear the selected voice before saving or preparing mouths. Changing the voice cancels only that audition and stops the previous sample. Engine notes: [VoxCPM2](docs/development/VOXCPM2.md).

Choose **Add your own voice: import or record** to clone from a clean 3–30 second recording (up to 20 MB). The default engine is VoxCPM2; Qwen3 Base is still a selector option. Import an audio file or record with the microphone, name the voice, enter the exact recording transcript, and choose the language for new dialogue. A VoxCPM2 clone may add a speaking style (up to 300 characters); with a style the model clones from the sample alone so the parenthesised lead is not read aloud. Audition it, then **Save everything** on the character. Saved custom voices appear in the voice selector for other characters; new or regenerated native 2D/3D dialogue uses the stored recording and transcript. Existing takes remain available. Recording requires a browser with microphone support on HTTPS or localhost; importing also works over LAN HTTP. Audio samples are stored as persistent local uploads, and character metadata stores public references rather than machine-specific paths. No new model or recording is generated merely by selecting or saving a voice.

Each **Canon → Characters** card also shows voice, 2D lip-sync and 3D lip-sync readiness. **Configure in Character Creator** opens a dedicated view for that exact character, carries over its reference image, and links the saved configuration by ID. The Series card keeps its library selector. **Save everything and return to Series Lab** saves voice, mouth images and placement together, then returns to the source character. A failed save retains the draft and keeps the editor open; a fully saved session can yield to the next character even after switching tabs. A voice can be saved without a 3D model. Save the character before opening its 2D mouth workshop or 3D face calibration. The mouth workshop has a rectangle whose width and height can be adjusted independently, a visible mouth-pack catalog with previews, explicit AI generation buttons, and a one-click prerecorded English voice sample for previewing mouth movement without generating speech. **Apply placement to all mouths** copies the current position, scale and rotation to all nine mouth shapes. **Try with their voice** previews the full isolated recording with the same phonetic analyzer as native shots, including pauses and resting-mouth closure; the separate quick text preview is approximate. Eyes and blinking are optional: keep the original drawing unless you want to add overlays. Review the cleaned base and mouth variants, then save the speech character. Dialogue shots open Character Creator directly; the advanced voice table links to the character card. AI video with native audio continues to use its generator's voice; the reusable TTS preset is used in the speech editor.

### Finish without regenerating

**Video Editor** trims, splits and reorders clips you already like (H3 MP4s, compositor exports, series handoffs). Export is a queued FFmpeg job. Guide: [Video Editor](docs/video-editor/HOWUSEIT.md).

**Studio Tools** post-process an existing image or clip (FlashVSR/Lanczos upscale, SeedVC revoice, rembg) and always write a new file. Guide: [Studio Tools](docs/tools/HOWUSEIT.md).

**Edits** (experimental): retake a section, outpaint a frame, prompt-driven replace. **Multi-clip** is for longer prompt-by-prompt sequences with overlapping continuity.

### Housekeeping that actually matters

- **Output folders** are physical save directories (client A vs B, SFW vs NSFW).
- **Workspace collections** group projects without moving files. The gallery **Workspaces** tab is the Director thread dashboard for the *active* folder — [guide](docs/workspaces/HOWUSEIT.md).
- **CivitAI LoRA browser** with one-click install, update badges, and auto-written prompting guides from CivitAI / Hugging Face cards.
- **Local LLM** (Gemma 4 / Qwen GGUF via llama.cpp) or external OpenAI / Anthropic / compatible endpoints. Unloads after idle so VRAM goes back to generation.
- **Themes:** 17 families (HocusPocus Blue, Classic, Onyx, Everforest, Gruvbox, Nord, Tokyo Night, Catppuccin, Rosé Pine, Studio, Phosphor, Amiga Workbench, Solarized, One, Ayu, Dracula, Kanagawa), each with a dark and a light variant, plus an automatic mode that follows the OS.
- **LAN:** optional share on the local network. The token gate starts **off**. Set `LOREFRAME_LAN_AUTH=1` to require the startup session token (or `LOREFRAME_LAN_TOKEN`) from other devices; the cookie lasts 30 days. MCP uses its own bearer and is not wrapped by this gate. The **core server has no LAN gate** and prints no token, so do not share it on a network you do not trust. Creating series drafts, characters and speech clips also works from plain HTTP network URLs. After updating, reload the browser; Wizard can continue an empty series draft with the same title after a failed creation attempt. Runbook: [LAN authentication](docs/development/LAN_AUTH.md).
- **NSFW** and experimental gates are opt-in.

Operator index: [docs/HOWUSEIT.md](docs/HOWUSEIT.md).

---

## A typical production

1. Create canon in **Story Lab** (or skip it and start in **Studio**).
2. Approve a character and a location. Optional: import ostris styles so H3 speaks a consistent look.
3. Generate a few clips in **Director** or one-off shots in **Studio**.
4. For exact cameras, build a **3D Video** scene from Hunyuan GLBs / kits / world SFX.
5. Assemble in **Video Editor**. Keep sources in the same **output folder**.
6. If anything dies mid-run, open **Productions** — do not start from zero.

Every step can also start from an existing image, video, audio file or GLB.

---

## Requirements

| | Minimum | Recommended |
|---|---|---|
| **OS** | Windows 10/11, Linux, or macOS on Apple Silicon (core studio only, no local AI engines) | Windows 11 or Linux with an NVIDIA GPU |
| **GPU** (local AI) | NVIDIA Turing or newer (compute capability 7.5: GTX 16xx / RTX 20xx and up), 6 GB VRAM | RTX 3090 / 4090 / 5090, 24 GB+ |
| **RAM** | 16 GB | 32 GB+ |
| **Disk** | 150 GB free | 500 GB free for a full model shelf |
| **Python** | Installed by Pinokio | — |

| Card | After models are cached |
|---|---|
| 24 GB | comfortable; short clips in a few minutes |
| 12–16 GB | auto-tune offloads; slower |
| 6–8 GB | works with heavy offload; keep clips short |

### Choose what to install

Start with **Install** and leave every box empty for the smallest installation, even on an NVIDIA machine. Then choose **Start**. Open **Studios → Comics** to compose pages with your own images. Configure external services under **Settings → Services** only when you need generation. A compatible text server can use its own base URL and key. Image, music and 3D integrations use their respective providers. Remote calls may incur charges.

| Selection | What it adds |
|---|---|
| No boxes checked | Projects, comics, media editors, Wizard and external APIs. Python, the built web interface and FFmpeg are required. No local AI model downloads. |
| Local image, video or audio | Choose any combination. The first choice adds one shared WanGP environment of about 11 GiB. Additional modes reuse it. Video includes native MiniMax H3. Audio includes the Seed-VC checkout. |
| Hunyuan3D or TRELLIS.2 | Independent image-to-3D workers, about 10 or 13 GiB respectively before weights. Either works alongside the lightweight studio. Restart after adding one. TRELLIS.2 requires an explicit weight download in Settings. |
| Offline lip sync | Rhubarb on supported x64 computers, about 0.16 GiB. |
| Other tools | The selector specifies when a tool also needs WanGP and which modes it enables. |

**Add features** is additive. Stop the studio first. Unchecked boxes leave installed features in place. **Update** preserves the current choice, even after a GPU upgrade. Existing full installations keep all three modes. **Settings → Installation** shows the main runtime and individual workers. Remove independent components there. A shared WanGP environment cannot be uninstalled one mode at a time. Model weights and generated media have separate storage controls.

Available choices depend on OS, CPU architecture, NVIDIA driver, GPU generation, reported VRAM and, on Windows, build tools. Known cards below the 6 GiB local baseline use the lightweight studio. TRELLIS.2 has stricter Linux and 24 GiB GPU requirements. The installer reports free space and checks approximate runtime sizes. Allow additional room for the web build, package caches, models and working files. Some individual models require considerably more memory than the runtime minimum.

For Windows Hunyuan3D, use **CUDA Toolkit 12.8** and a compatible x64 MSVC
toolset: VS 2022 v143 (14.3x/14.4x) or VS 2019 v142, with a Windows SDK.
Install/Update automatically discovers and activates a compatible installed
toolset, even alongside VS 18 / MSVC 14.50+; the latter alone is incompatible
with this CUDA recipe. A preflight reports missing build prerequisites before
large downloads. Both NVIDIA and Pinokio/conda CUDA library layouts work.
The Hunyuan3D 2.1 Windows build also applies its required 64-bit integer fixes
in a temporary source copy, leaving the vendor checkout unchanged.
After correcting prerequisites, retry **Add features → 3D Generation (Hunyuan3D)** without Reset.
Optional SAM/UniRig launcher entries are hidden for known unsupported hardware
or operating systems; unknown hardware detection does not hide existing Start.
Local AMD ROCm, Intel and Apple MPS engines are not available yet.

## Install

1. Install [Pinokio](https://pinokio.computer).
2. Discover → paste `https://github.com/IAnMove/hocuspocus`, or download from this repo.
3. **Install**, select any local features you want, then **Start**. Most local models fetch weights on first use.

Pinokio **Install** and **Update** share Windows/Linux recipes with separate Python environments and pinned dependencies per engine. Update also rebuilds the UI. SAM (Inpaint) and UniRig are optional menu installs; UniRig currently has a Linux recipe. See [runtime profiles and recovery](docs/development/RUNTIME_PROFILES.md). Windows WanGP pins xformers 0.0.31.post1, triton-windows 3.3.1.post19 and a prebuilt SageAttention 2.2.0 wheel for its Torch 2.7.1 / CUDA 12.8 environment; Flash Attention and torchcodec are excluded there (Linux installs a prebuilt Flash Attention 2.7.4 wheel). The per-platform locks pin exact versions, not SHA-256 hashes.

**Start** verifies and repairs the React build before loading the backend. For a missing or incomplete interface, stop Start, use **Repair Web UI**, then Start again; models are preserved. Startup logs show the app version, commit, OS and React build ID for bug reports. See [React recovery and manual commands](docs/development/REACT_INSTALLATION.md).

**Reset** removes the managed environments, vendor checkouts and UI build, including the Hunyuan model cache in `app/ckpts/model3d`, the Seed-VC checkout, SAM checkpoints and any third-party 3D runtimes under `app/services/model3d_runtimes`. Use Install/Update to retry a failed setup; Reset is destructive.

Inspect the active runtime, local modes, space and optional engines on either server. Set `HOCUSPOCUS_URL` to the URL printed by Start. The JavaScript example runs in the studio browser tab.

```sh
curl -fsS "$HOCUSPOCUS_URL/api/v1/system/install"
```

```python
import os, requests
report = requests.get(os.environ["HOCUSPOCUS_URL"] + "/api/v1/system/install", timeout=30).json()
print(report["base"], report["components"])
```

```javascript
const report = await fetch('/api/v1/system/install').then(response => response.json())
console.log(report.base, report.components)
```

---

## How it is built

HocusPocus is not a single Python script with a web wrapper. It is a small studio stack:

1. **Pinokio** clones this repo, creates isolated environments, and owns Install / Start / Update / Reset. The published line is `main`; day-to-day work lands on `development`.
2. **FastAPI** (`app/`) is the studio server: jobs, gallery, provenance, Director pipelines, 3D, comics, styles, MCP. The React UI (`ui/`) is the control surface. Both languages share the same commands.
3. **Generation** still runs on the WanGP lineage Maestro already integrated — Wan, Hunyuan Video, LTX, Flux, audio models — plus an isolated **MiniMax H3** ComfyUI runtime (picture and native stereo audio) and an isolated **Hunyuan3D** env (meshes). Optional SAM and UniRig live in their own envs so their stacks cannot fight the video venv.
4. **Director** is a multi-pass LLM planner (story → shots → per-model polish, including LoRA guides). It writes artifacts you can inspect. **Productions** serializes that state so a crash is a resume, not a myth.
5. **3D Video** renders in the browser (Three.js). World SFX are objects in that scene, not 2D overlays. Export is local composition + FFmpeg, not “ask a video model to pretend it dollied”.
6. **Style sheet** stores ostris’s H3 captions with source attribution. **Wizard** and **MCP** call the same backend tools the buttons use, so an agent cannot do a secret second pipeline.
7. **Auto-tune** profiles VRAM on first launch. Jobs report through the footer. Nothing important is only in a chat bubble.

Set `HOCUS_BASE_URL` to the URL displayed by Pinokio. Check the installed runtime before choosing a generation mode.

```sh
curl -X GET "$HOCUS_BASE_URL/api/v1/runtime-capabilities"
```

```javascript
const response = await fetch(process.env.HOCUS_BASE_URL + '/api/v1/runtime-capabilities')
console.log(await response.json())
```

```python
import os
import requests

response = requests.get(os.environ["HOCUS_BASE_URL"] + "/api/v1/runtime-capabilities", timeout=10)
response.raise_for_status()
print(response.json())
```

If you are automating: `POST /api/v1/generate` and `POST /api/v1/model3d/generate` are the same contracts the UI uses. MCP tools are listed by the running server (`tools/list`). Do not scrape internal Python.

Lineage in one line: **Wan2GP → Maestro → HocusPocus**, plus Hunyuan3D, MiniMax H3, ostris’s H3 style corpus, Pinokio, and the models credited below.

---

## Credits

We would not exist without the people who shipped the layers we stand on. Tag them if you show HocusPocus.

### Direct ancestors

| Who | What | Links |
|---|---|---|
| **Blaine Brown** | [Maestro](https://github.com/Blizaine/Maestro) — the local studio we forked | [@blizaine](https://x.com/blizaine) |
| **deepbeepmeep** | [Wan2GP / WanGP](https://github.com/deepbeepmeep/Wan2GP) — generation pipeline and non-commercial license we inherit | [@deepbeepmeep](https://x.com/deepbeepmeep) |
| **cocktailpeanut** | [Pinokio](https://pinokio.computer) and the original Wan2GP launcher | [@cocktailpeanut](https://x.com/cocktailpeanut) |

### Style corpus we imported

| Who | What | Links |
|---|---|---|
| **ostris** | [minimax_h3_1k](https://huggingface.co/datasets/ostris/minimax_h3_1k) — 1,000 H3 clips and multimodal captions that power **Style sheet**. Also [AI Toolkit](https://github.com/ostris/ai-toolkit). | [@ostrisai](https://x.com/ostrisai) · [HF](https://huggingface.co/ostris) |

The dataset card does not name a license. We keep author, repo and revision on every imported style and do not claim those prompts as ours.

### Models and runtimes (non-exhaustive)

| Who | What | Links |
|---|---|---|
| **MiniMax** | MiniMax H3 (FL2VA / Ref2VA, native stereo audio), MiniMax Music | [@MiniMax_AI](https://x.com/MiniMax_AI) · [HF](https://huggingface.co/MiniMaxAI/MiniMax-H3) |
| **Comfy-Org** | H3 ComfyUI runtime we isolate | [PR](https://github.com/Comfy-Org/ComfyUI/pull/15224) |
| **Tencent Hunyuan** | Hunyuan3D 2 / 2.1 (meshes, paint) and Hunyuan Video | [@TencentHunyuan](https://x.com/TencentHunyuan) |
| **Alibaba / Wan-Video** | Wan 2.1 / 2.2 | [Wan2.1](https://github.com/Wan-Video/Wan2.1) |
| **Lightricks** | LTX-Video 2 / 2.3 | [LTX-Video](https://github.com/Lightricks/LTX-Video) |
| **Black Forest Labs** | Flux | [@bfl_ai](https://x.com/bfl_ai) |
| **Qwen / Alibaba** | Qwen image + LLMs | [Qwen](https://github.com/QwenLM/Qwen) |
| **Google** | Gemma 4 (default local Director LLM) | [Gemma](https://ai.google.dev/gemma) |
| **Meta** | SAM (optional Inpaint) | [SAM](https://github.com/facebookresearch/sam2) |
| **llama.cpp** | Local GGUF inference | [llama.cpp](https://github.com/ggml-org/llama.cpp) |
| **CivitAI** | LoRA browser and community weights | [civitai.com](https://civitai.com) |
| **MMAudio** | Ambient audio | [MMAudio](https://github.com/hkchengrex/MMAudio) |
| **seed-vc** (Plachta) | Voice conversion, GPL-3.0, cloned at install from [maestro-seedvc](https://github.com/Blizaine/maestro-seedvc) | [seed-vc](https://github.com/Plachta/seed-vc) |

Other vendored pieces keep their own licenses, including BigVGAN (MIT), FlashVSR sparse-sage (Apache-2.0), VoxCPM2 (Apache-2.0), IndexTTS2, Rhubarb lip-sync, BS-RoFormer / audio-separator, Three.js, UniRig (optional), and Tencent’s Hunyuan checkouts. Read those `LICENSE` files before you redistribute.

If we missed a name you shipped into this tree, open an issue — we want the list complete.

---

## License

**WanGP Non-Commercial Evaluation License 1.1**, inherited through Maestro from Wan2GP. Summary: [LICENSE](LICENSE). Full text: [app/LICENSE.txt](app/LICENSE.txt).

**TL;DR:** free to use and modify for non-commercial purposes. *Outputs you generate* are yours to use commercially (with attribution). Commercial use of the *software* (including hosted APIs) needs a separate license from the WanGP licensor. Third-party models keep their own terms.

---

## Issues

Bugs and requests: [github.com/IAnMove/hocuspocus/issues](https://github.com/IAnMove/hocuspocus/issues).

### Creative and Dark Fantasy perspective templates

In **Studios → Video 3D → Shot library**, **Perspectives** adds 20 new vertical scenes with a [clip review page](docs/examples/perspective-lab/README.md). **Creative** offers vertical scenes and additional example variants ranging from neon streets and paper landscapes to orbital gardens and ceramic architecture. **Dark Fantasy** offers 60 more: ten landscape compositions, ten vertical scenes, ten PSX variants, twenty layered worlds with animated landscapes, and eight fixed-camera studies. Play and rate the new colossi, ruins, forests and oceans in the [Living Dark Fantasy gallery](docs/examples/dark-worlds/README.md). These editable 2.5D scenes use grounded image characters with gentle camera movement or a fixed viewpoint. The fixed-camera set includes six new characters and an eight-second wounded-knight study whose poses hold and jump while the environment flows. Play and rate it in the [Time Has Weight gallery](docs/examples/dark-stillness/README.md). **PSX** includes selective treatments of characters, props or backgrounds; each image layer can keep its own style. Edit depth, contact shadows, tint, camera movement, spatial effects and the floor projected from the backdrop, then render with the native compositor. See the [Creative guide](docs/examples/creative/README.md) and [Dark Fantasy guide](docs/examples/dark-fantasy/README.md) for editing and sharing.

**Video background removal** is available in **Studio → Tools → Remove background**. Choose a video to create a reusable transparent WebM with audio. The [Moving Cutouts gallery](docs/examples/moving-cutouts/README.md) adds six native compositions: a walking knight and an illustrated skater over independently moving backgrounds. Their editable templates are included in the shot library.

The [Skate Portal study](docs/examples/skate-portal/README.md) joins four editable shots into a vertical jump between the coast and a cloud road. Portal videos follow the scene clock, including backward scrubbing and export; each portal owns and releases its media independently.

The [Kingdom Road collection](docs/examples/kingdom-road/README.md) extends the skater and PSX dragon journeys across 35 animated backgrounds. It also includes a Spanish YuE2 song with a beat-aligned music film, editable scene archives and downloadable media. Video layers expose source intervals, forward/backward looping and sequence time offsets under **Continuity between shots**. Native exports reuse a bounded local video cache for faster seeks, preserve transparent characters, and share the GPU queue with generation.

The preview fits portrait scenes between black sidebars while keeping editor controls readable. **Expand video** shows just the picture fullscreen. Select covered characters, props or backgrounds in **Scene objects**, then move, rotate or scale them. For a cutout layer, enable **Animate this layer** and choose a video from the gallery or upload one; its depth and individual PSX treatment are retained in saved scenes and native exports.

If automatic background removal leaves color inside a ring, between ropes or along an edge, select the layer and enable **Image appearance → Clean transparency**. Choose the leftover background color, then increase **Tolerance** gradually and adjust **Soft edge**. The cleanup works on still images and animated cutouts, keeps existing transparency, and can be combined with PSX. It is saved with the scene and can be disabled without changing the source file. Colors shared by the object and its background need a more selective mask; keep tolerance low to protect pale details.

For a stationary viewpoint, select **Fixed camera**. Image cutouts can use **Held poses** with per-pose duration, relative height and ground placement. **Preserve transparency** supports images and videos that already have alpha, including transparent WebM; it does not segment an opaque video. These controls remain editable in saved scenes and portable templates.

The [Portal Ride study](docs/examples/skate-portal-v2/README.md) expands that experiment to three continuous world changes. Native world effects now support editable position/rotation/scale keyframes and screen-projected portal video with its own start, speed and loop controls.

The [Portal Rides gallery](docs/examples/portal-rides/README.md) adds a downhill skater and a dragon rider. **Cinematic stage → Endless road** keeps a separately moving road underneath world changes; edit speed, slope and timeline continuity. **Image appearance → Tilt** rotates a cutout around its foot anchor to match a slope. Both clips are saved native scenes with portable templates, rendered from interpolated transparent video layers at natural speed.

### Qwen Image 2.1 in Studio

Choose **Image → Create**, **Edit**, or **References**. Each keeps its own prompt,
canvas, image inputs, sampling settings, seed, LoRAs and output count; switching
back restores the draft. The selected model is shared between these flows.
Create submits no hidden editing image or mask. Edit needs a source; References needs references.
**Start over** clears these drafts. Panorama has its own generation button.

Gallery actions distinguish **Edit this image** (use the result as the new source),
**Load settings** (restore the complete saved recipe) and **Use as reference**.
Loading settings or applying a recipe restores source, mask, references, method,
sampling and LoRAs together. Missing inputs produce an error without replacing
the current draft; a late download cannot overwrite a newer edit. Stored inputs
keep their source workspace. Hidden model variants can still be restored by ID.
Once Generate is pressed, the submission retains its selected local source and
mask even if those inputs are replaced while the job is being prepared.
Edit Anything / Viggle opens an extracted frame in References and restores the
previous reference draft when the frame is applied, skipped or cancelled.

Qwen 2.1 and Qwen Edit Plus/Plus2 accept additional references inside **Edit**;
the source counts toward the model's input limit. Older Qwen image models expose
their supported inpainting methods and outpainting controls. Studio keeps the
public image mode at `1` and translates legacy masked edits to native mode `2`
at the server boundary. Qwen Layered offers an editing source and **Number of
layers**, separate from the number of queued results. Incompatible flows are
excluded from the chooser and blocked if already open after a model switch.

Start with **Auto / 1K**, **40 steps**, **CFG 1**. Every Qwen 2.1 preset uses
32-pixel aligned dimensions. Auto aspect follows the editing source; without a
source it is square. **2K** has roughly four times as many pixels and requires
more time and memory. Recommended 1K canvases:

| Format | Pixels | 2K option |
|---|---|---|
| Square | 1024×1024 | 2048×2048 |
| Landscape 16:9 | 1376×768 | 2752×1536 |
| Portrait 9:16 | 768×1376 | 1536×2752 |
| Landscape 4:3 | 1184×896 | 2400×1792 |
| Portrait 3:4 | 896×1184 | 1792×2400 |
| Wide 21:9 | 1536×672 | 2816×1216 |

Use **VAE tiling: Auto** for memory management, including on a 24 GB GPU.
Explicitly disabling tiling can still exhaust VRAM. The INT8 ConvRot text encoder
now restores embedding orientation when loading; this also applies when the
image transformer uses GGUF. No checkpoint re-download is required.

**Fit to model** exports PNG, keeps transparency and applies the same crop,
padding or stretch to the editing mask. Black mask padding preserves that area.
Replacing a source clears its previous mask and outpainting margins.

The **Activity** footer shows model, canvas, current stage, steps and a truncated
prompt. Hover over the prompt to read it in full, or click to copy it. **Generate**
keeps its action label; the separate active-job count includes running and queued
jobs. The activity panel also opens while loading or reconnecting. Incomplete
image writes are hidden until publication. Missing-model errors identify the
selected variant and required files. ETA becomes
available after measured sampling steps, excluding loading and reference encoding;
decoding and saving can add time. It is an estimate for the current sampling pass,
not a hardware-independent promise for the entire queue.

The version-2 image command API accepts the same explicit resolutions. Reuse an
`intent_id` only when retrying exactly the same request. Example request body:

```json
{"version":2,"operation":"generation.image","intent_id":"my-qwen-image-001","input":{"workspace":"default","params":{"model_type":"qwen_image_21","prompt":"A red toy house in a sunny meadow","resolution":"1024x1024","num_inference_steps":40,"guidance_scale":1,"seed":7}}}
```

Save it as `qwen-request.json`, then submit to your running app:

```bash
curl -H 'Content-Type: application/json' --data-binary @qwen-request.json "$HOCUS_BASE_URL/api/v1/generation/commands"
```

```javascript
const body = JSON.parse(await (await import('node:fs/promises')).readFile('qwen-request.json', 'utf8'));
const result = await fetch(`${process.env.HOCUS_BASE_URL}/api/v1/generation/commands`, {
  method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
});
console.log(await result.json());
```

```python
import json, os, urllib.request
body = json.load(open('qwen-request.json', encoding='utf-8'))
request = urllib.request.Request(
    os.environ['HOCUS_BASE_URL'] + '/api/v1/generation/commands',
    data=json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
with urllib.request.urlopen(request) as response:
    print(json.load(response))
```

Use the receipt to identify the admitted job; live canonical tasks are available
at `/api/v1/tasks` and `/api/v1/tasks/events`. For editing, use uploaded/catalog
references through the command reference endpoint; local browser tokens are
materialized by Studio before submission.

The abenzerps GGUF entries retain their legacy `qwen_image_21_uncensored_*`
identifiers so saved recipes keep working, but are hidden from the model selector
until they offer a verified distinction from the other Qwen 2.1 variants. Existing
downloaded weights are kept. The [publisher's current model card](https://huggingface.co/abenzerps/Qwen-Image-2.1-GGUF)
identifies the downloads as quantizations of the original base weights and says
a separate uncensored version is still in development. The former name is not
evidence of a distinct uncensoring fine-tune.

Image previews open from gallery cards and selected source/reference thumbnails.
The enlarged view shows dimensions, file details and available generation metadata,
with the full saved record under **All saved information**. Activity uses frozen
reference links from the submitted job, with cached thumbnails and the same enlarged
view. Updating the model catalog preserves the current Studio draft. A server or UI
update now offers an explicit reload instead of discarding an in-progress form.

### Optional official TRELLIS.2 3D generator

TRELLIS.2 (Microsoft 4B) creates a GLB with native PBR materials from one
reference image. It is selectable alongside Hunyuan3D; it is not installed or
selected by default. The managed recipe requires Linux x64, an NVIDIA GPU
with 24 GB VRAM (Ampere/Ada/Hopper), and at least 40 GiB free disk space.
Windows, macOS, AMD, smaller GPUs and Blackwell are not supported by this
CUDA 12.4 recipe; the rest of HocusPocus remains available.

Use **Settings > Installation** (or **Advanced > Install TRELLIS.2**), restart
HocusPocus, then enable the model and click its download button under
**Settings > Model Visibility > 3D**.
Weights include DINOv3 and RMBG-2.0: accept their Hugging Face access terms
and log in from Advanced if prompted. Choose TRELLIS.2 in image-to-3D, supply
a front image and generate. The existing GPU queue, cancellation and Library
publication apply. Generation uses the downloaded bundle offline.

See [TRELLIS.2 installation, requirements, API examples (JavaScript, Python,
curl) and validation limits](docs/development/TRELLIS2.md).
