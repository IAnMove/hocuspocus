extends SceneTree
## Sample the local character project with its own pose player and material baker.
## The bridge never edits a Godot resource or saves a scene in the project.

const Capture := preload("res://visor/exportar_glb.gd")
const MAX_BYTES := 48 * 1024 * 1024
const GESTURES := {"wave": "saludar", "point": "senalar", "nod": "asentir",
		"shake": "negar", "shrug": "encogerse", "cheer": "celebrar", "dance": "bailar"}

func _initialize() -> void:
	_start.call_deferred()

func _start() -> void:
	var folder := OS.get_cmdline_user_args()[0].replace("\\", "/")
	var request = JSON.parse_string(FileAccess.get_file_as_string(folder.path_join("request.json")))
	if request.has("catalog"):
		_report(folder, {"styles": PjReceta.PINTORES, "moods": PjCaras.MOODS, "gestures": GESTURES.keys()})
		return
	var recipe := PjReceta.sanear(request.recipe)
	recipe.sprite = "no"
	var actor = PjPintores.crear(recipe)
	root.add_child(actor)
	actor.poner_cara(request.mood)
	var output := FileAccess.open(folder.path_join("frames.bin"), FileAccess.WRITE)
	var summary := _write(actor, output, request.action)
	summary["style"] = recipe.pintor
	output.close()
	actor.free()
	_report(folder, summary)

func _report(folder: String, summary: Dictionary) -> void:
	var report := FileAccess.open(folder.path_join("report.json"), FileAccess.WRITE)
	report.store_string(JSON.stringify(summary))
	report.close()
	quit()

func _capture(actor: Node3D):
	var frame := Capture.new()
	frame._recorrer(actor, actor, Transform3D(Basis.from_scale(actor.scale), Vector3.ZERO))
	return frame

func _stride(actor: Node3D, key: String, fallback: float) -> float:
	var script = actor.get_script()
	while script:
		var constants = script.get_script_constant_map()
		if constants.has(key):
			return float(constants[key])
		script = script.get_base_script()
	return fallback

func _cycle(actor: Node3D, action: String) -> Array:
	match action:
		"idle":
			return [15, 2.5, 0.0]
		"walk":
			return [12, 1.0, _stride(actor, "WALK_STRIDE", 1.5)]
		"run":
			return [6, 0.5, _stride(actor, "RUN_STRIDE", 2.3) * 2.0]
	if GESTURES.has(action):
		var details := PjAcciones.datos(GESTURES[action])
		var tail := 0.25 if details.modo == "una" else 0.0
		var count := clampi(ceili((details.duracion + tail) * 12.0), 4, 24)
		return [count, float(count) / 12.0, 0.0]
	return [0, 0.0, 0.0]

func _write(actor, output: FileAccess, action: String) -> Dictionary:
	var base = _capture(actor)
	var count: int = base._vertices.size()
	var indices: int = base._indices.size()
	var cycle := _cycle(actor, action)
	var frames: int = cycle[0]
	if count < 3 or indices < 3 or count * (40 + 24 * frames) + indices * 4 > MAX_BYTES:
		return {"error": "budget"}
	output.store_buffer(base._vertices.to_byte_array())
	output.store_buffer(base._normales.to_byte_array())
	output.store_buffer(base._colores.to_byte_array())
	output.store_buffer(base._indices.to_byte_array())
	if frames > 0 and not _poses(actor, base, output, cycle, GESTURES.get(action, "")):
		return {"error": "topology"}
	return {"vertices": count, "indices": indices, "frames": frames, "duration": cycle[1], "speed": cycle[2]}

func _gesture(actor, name: String, time: float) -> void:
	# Use only Skell's pose. Its game effects, hand replacements and icons may change topology mid-clip.
	var details := PjAcciones.datos(name)
	var pose := PjAcciones.para_cuerpo(name, time, actor.joints, actor.hip_y)
	if details.modo == "una" and time >= details.duracion:
		pose = {}
	if details.cuerpo == "arriba":
		actor.pose_encima = pose
	else:
		actor.pose_override = pose

func _poses(actor, base, output: FileAccess, cycle: Array, gesture: String) -> bool:
	var delta: float = cycle[1] / cycle[0]
	# Give the native gait one cycle to settle before the loop starts.
	if cycle[2] > 0:
		for i in cycle[0]:
			actor.animar(delta, cycle[2], false)
	for i in cycle[0]:
		if not gesture.is_empty():
			_gesture(actor, gesture, i * delta)
		actor.animar(delta, cycle[2], false)
		var frame = _capture(actor)
		if frame._indices != base._indices or frame._vertices.size() != base._vertices.size():
			return false
		output.store_buffer(frame._vertices.to_byte_array())
		output.store_buffer(frame._normales.to_byte_array())
	return true
