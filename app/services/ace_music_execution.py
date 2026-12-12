"""Run one Flash song under the Studio generation lease, including recovery."""

import os
import time

from services import ace_music_flash as flash
from services.generation_output_name import validate_output_name
from services.job_lifecycle import finish_job, is_cancel_requested, mark_producing, record_job_outputs, update_job


def run_flash_job(st, *, engine, publish):
    job, params = st.job, dict(st.raw_params)
    payload = flash.song_request(params)
    params["seed"] = payload["seed"]
    name = params.get("output_filename") or f"{flash.MODEL_ID}_{st.job_id}.wav"
    os.makedirs(job["out_dir"], exist_ok=True)
    path = engine.get_available_filename(job["out_dir"], validate_output_name(name), force_extension=".wav")
    if is_cancel_requested(job) or not mark_producing(job):
        return False

    def progress(value):
        update_job(job, message="Generating with ACE Music V1 Flash", progress=value, phase="Generating")

    progress(1)
    session_id = flash.generate(payload, path, lambda: is_cancel_requested(job), progress)
    if not session_id or is_cancel_requested(job):
        return False
    record_job_outputs(job, [os.path.basename(path)])
    publish(job, path, {
        "params": params, "generation_mode": "audio", "ace_music_session_id": session_id,
        "job_id": st.job_id, "task_id": job.get("task_id"),
        "root_task_id": job.get("root_task_id") or job.get("task_id"),
        "output_filename": os.path.basename(path), "created_at": time.time(),
        "generation_time": round(time.time() - st.start_time, 2),
    })
    if not st.finalize:
        return update_job(job, progress=99, phase="Finalizing", message="Finalizing...")
    return finish_job(job, "completed", progress=100, step=0, total_steps=0, phase="", message="Done")
