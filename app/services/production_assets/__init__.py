"""Planning and reuse of the pictures, sets, meshes and rigs used by production scenes."""


class ModelError(ValueError):
    """Invalid input or an unsuccessful stage while preparing a scene asset."""


def _check_counter(value, path: str) -> None:
    if type(value) is not int or value < 0:
        raise ModelError(f"saved {path} must be a non-negative attempt count")


def saved_records(state: dict, group: str, entries: dict) -> dict:
    """Check journal counters before admitting siblings. Guessing a new attempt could duplicate a paid job."""
    attempts = "model_picture_attempts" if group == "models" else "set_attempts"
    records = state.get(group)
    counts = state.get(attempts, {})
    if records is not None and not isinstance(records, dict):
        raise ModelError(f"saved {group} must map names to records")
    if not isinstance(counts, dict):
        raise ModelError(f"saved {attempts} must map names to attempt counts")
    records = dict(records or {})
    for name in entries:
        _check_counter(counts.get(name, 0), f"{attempts}.{name}")
        record = records.get(name)
        if record is None:
            continue
        if not isinstance(record, dict):
            raise ModelError(f"saved {group}.{name} must be a record")
        if group == "models":
            for key in ("mesh_attempt", "rig_attempt"):
                _check_counter(record.get(key, 0), f"models.{name}.{key}")
    return records
