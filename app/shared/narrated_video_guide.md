# A narrated 3D video, start to finish

Do the eight steps in order. The examples are the exact arguments of each call and make a 2-shot video: copy them, then
change the words, the objects and the cameras. Use one workspace for everything. `intent_id` is a new text of your own for
each new request; repeat it only to retry the same request.

**Rule: the voice comes first.** The recordings decide how long each shot is. Never guess a duration.

## 1. Write one idea per shot

One or two sentences per shot, 4 to 8 seconds each. For each shot write down: the line, the place, what moves. Something
must move in every shot (the camera counts). Do not use the same place with the same camera in two shots in a row.

## 2. Record the lines

One job per line. If the graphics card is busy or full, add `"speech_device": "cpu"` to `params`: slower, same voice. The first line invents the voice from a description:

<!-- call: generation.speech -->
```json
{"version": 2, "intent_id": "vo01-a", "output_name": "vo01", "input": {"workspace": "demo", "params": {
  "model_type": "voxcpm2_voicedesign", "prompt": "Every window has gone dark.",
  "alt_prompt": "woman of forty, calm and warm voice, clear diction", "seed": 7, "resolution": "1x1"}}}
```

Every other line copies that voice, so the whole video has one speaker. `alt_prompt` is now the exact text of the first line:

<!-- call: generation.speech -->
```json
{"version": 2, "intent_id": "vo02-a", "output_name": "vo02", "input": {"workspace": "demo", "params": {
  "model_type": "voxcpm2_base", "prompt": "Every window except one.", "audio_prompt_type": "A",
  "audio_guide": "/api/v1/file/vo01.wav?workspace=demo", "alt_prompt": "Every window has gone dark.", "seed": 7, "resolution": "1x1"}}}
```

(`resolution` means nothing for a voice, but the tool asks for it.)
Wait for each with `jobs.wait` (the `job_id` of the reply). Its result has the real file name. Where these examples say `vo01.wav`, `vo02.wav`, `street.mp4`, write the real names.
Check each with `qa.speech` `{workspace, file, text}`; if it warns about the words, record the line again with another `seed`.

## 3. Get the durations

<!-- call: montages.narration.plan -->
```json
{"version": 1, "input": {"workspace": "demo", "lines": [
  {"id": "vo01", "shot": "street", "file": "vo01.wav", "text": "Every window has gone dark."},
  {"id": "vo02", "shot": "room", "file": "vo02.wav", "text": "Every window except one."}
]}}
```

A shot lasts as long as its lines need. For a longer one, or a silent one, add
`"shots": [{"id": "street", "min_duration": 6}, {"id": "room"}]` with every shot in order.

Keep the reply. `shots[].duration` is the exact length of each scene (steps 4 and 7) and `audioCues` goes unchanged into step 7.

## 4. Build each shot

Start from an empty stage, with the duration from step 3:

<!-- call: world3d.scene.instantiate -->
```json
{"version": 1, "intent_id": "street-new", "input": {"workspace": "demo", "template_id": "blank", "width": 1920, "height": 1080, "duration": 4.5}}
```

`SCENE_ID` below is the reply's `result.scene.sceneId`, and `base_revision` its `result.scene.revision`; every patch returns the next one.
Add the objects and the camera in one patch. Distances are metres: x right, y up, z toward the camera.

<!-- call: world3d.scene.patch -->
```json
{"version": 1, "intent_id": "street-1", "input": {"workspace": "demo", "scene_id": "SCENE_ID", "base_revision": 1,
  "bindings": [
    {"object_id": "tower", "add": true, "furniture": {"kind": "building", "floors": 4, "lit": [[2, 2]]}, "position": [0, 0, -4]},
    {"object_id": "home", "add": true, "furniture": {"kind": "house", "lit": 0}, "position": [-6.5, 0, -4]},
    {"object_id": "lamp", "add": true, "furniture": {"kind": "streetlamp"}, "position": [2.6, 0, 1]},
    {"object_id": "tree", "add": true, "furniture": {"kind": "tree"}, "position": [-3.4, 0, 0.5]}
  ],
  "light": "night", "sky": "#1b2a5c", "ground": "#2a3354",
  "camera": {"fov": 40, "framing": {"space": "world",
    "from": [1, 1.7, 14], "to": [1, 4, 9], "lookFrom": [-1, 4.5, -4], "lookTo": [0.5, 7.5, -4]}}
}}
```

- `furniture` makes ready objects at real size: `chair stool bench sofa table desk bed nightstand building house room streetlamp tree tv`.
  Patch the same object again with one number changed to edit it.
- **Windows:** `lit` is a share from 0 to 1, or exact windows `[column, floor]` counted from 0: column 0 is on the left, floor 0 is
  the street. An error says how many the building has.
- **One thing on another:** same `x` and `z` as the piece below, and `y` = the height of that piece. A `table` and a `desk` are 0.75
  high: a tv on a desk at `[0, 0, -4]` goes at `[0, 0.75, -4]`. The warning `piece_floating` means it missed.
- **Your own GLB:** add `"fit": "native"` to keep its real size. Without it every model is drawn 1.7 m tall.
- **A person:** make one with `model3d.blob.make`, then add it with `source_url`. To sit: `"rest": {"pose": "sit", "on": "sofa"}`.
- **Light and sky:** `light` is a name (`noon golden overcast dusk night moonlight candle`...). It does not change the sky or the
  floor: set `sky` and `ground` to match.
- **A room:** add `{"object_id": "walls", "add": true, "furniture": {"kind": "room", "width": 6, "depth": 5, "color": "#cdb99a"}, "position": [0, 0, -2]}`.
  It is three walls, 2.7 m high, open toward the camera, with `position` at the middle of its floor. Here the floor goes from z -4.5 to
  0.5: put the furniture inside, against the walls, and the camera at the open side, lower than the walls. `lit: 0` makes the window dark.
- **A moving camera:** copy the `camera` above. `from`/`to` are where it is at the start and at the end,
  `lookFrom`/`lookTo` the point it looks at. Same metres as the objects. To fill the picture, stand about 1.5 times the height
  of the subject away from it.

## 5. Look before you render

<!-- call: world3d.scene.preview -->
```json
{"version": 1, "input": {"workspace": "demo", "scene_id": "SCENE_ID", "still": true, "times": [0, 4]}}
```

Look at the first and the last moment: is the subject big, complete and lit? Fix every warning of the patch reply that you did not intend.

## 6. Export each shot

<!-- call: world3d.scene.publish -->
```json
{"version": 1, "intent_id": "street-publish-1", "input": {"workspace": "demo", "scene_id": "SCENE_ID", "name": "street"}}
```

Put the `result.scene.document` of that reply, complete and unchanged, where the example has `{}`. `draft` is fast; use `final` at the end.

<!-- call: scenes.world3d.export -->
```json
{"version": 1, "intent_id": "street-render-1", "input": {"workspace": "demo", "document": {}, "quality": "draft", "output_name": "street"}}
```

<!-- call: scenes.world3d.export.receipt -->
```json
{"version": 1, "input": {"workspace": "demo", "intent_id": "street-render-1"}}
```

Export one shot at a time. Ask for the receipt again until `receipt.status` is `completed`. Then read three fields of `receipt`:

| Field | Meaning | Do this |
|---|---|---|
| `qa` | black, frozen or wrong-length picture | fix the scene and export again |
| `geometry` | a person hidden, out of frame, floating | move the camera or the object |
| `render.reduced` | antialiasing was lowered to finish | nothing, unless edges look rough |

**`completed` does not mean the picture is right.** Read these fields every time.

## 7. Put it together

<!-- call: montages.save -->
```json
{"version": 1, "input": {"workspace": "demo", "montage": {
  "version": 1, "name": "The last window", "width": 1920, "height": 1080, "fps": 30, "duck": 0.5,
  "clips": [{"id": "street", "name": "street", "source": "street.mp4"}, {"id": "room", "name": "room", "source": "room.mp4"}],
  "audioCues": [{"id": "vo01", "name": "vo01", "source": "vo01.wav", "start": 0.3, "volume": 1}]
}}}
```

The reply's `result.file` is the montage file name for step 8. Use the whole `audioCues` list of step 3. Music is optional: `"soundtrack": {"source": "music.wav", "volume": 0.3}`.
Leave `transition` out: a crossfade shortens the video and moves every line after it.

## 8. Review, fix, export

<!-- call: montages.review -->
```json
{"version": 1, "input": {"workspace": "demo", "file": "The-last-window.montage.json"}}
```

For each finding: fix that scene, export it, save the montage again (`file` and `expected_revision`), review again.
When the findings are gone, or are what you want: `montages.export` with the same `input`, then `montages.export.status` with the `result.job_id` it returned
until `job.status` is `completed`, and read `job.qa`.
Tell the user the file name, and any finding you left on purpose.
