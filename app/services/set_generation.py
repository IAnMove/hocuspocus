"""Shared local-image batch admission for props and room skins."""
from __future__ import annotations

import hashlib
import time
import uuid
from types import SimpleNamespace

from services.game_tools import GameToolError, _job_id, _wait_job, _require_files, _split_clocks
from services.generation_output_name import validate_output_name
from services.set_molds import defaults
from services.studio_image_spec import freeze_studio_image_spec


def require_result(reply):
    if reply.get('_is_error') or reply.get('status') == 'failed':
        raise ValueError(str(reply.get('error') or 'tool failed'))
    return reply.get('result', reply)


def image_model(call, config: dict | None = None) -> str:
    config = defaults() if config is None else config
    options = require_result(call('media.options', {'version': 1, 'input': {}}))
    installed = {row['id'] for row in options.get('local', {}).get('image', [])}
    order = config['imageModelOrder'] if config['imageModel'] == 'fastest_installed_qwen21_turbo' else [config['imageModel']]
    for model in order:
        if model in installed:
            return model
    raise ValueError('Install a Qwen Image 2.1 model before generating sets or props')


def _admit(call, workspace: str, params: dict, tag: str) -> str:
    reply = call('generation.image', {'version': 2, 'intent_id': tag, 'input': {'workspace': workspace, 'output_name': tag, 'params': params}})
    return _job_id(reply)


def _wait(call, workspace: str, params: dict, tag: str, job: str) -> tuple[str, str, dict]:
    """The finished job. Intent ids are deterministic, so after a restart the journal answers with the id of a job
    that died with the old process: that request is admitted once more under a fresh intent (a nonce, so a later
    restart cannot replay the retry either) and a second loss is ``job_lost``."""
    ctx = SimpleNamespace(call=call, cancelled=lambda: False)
    try:
        return tag, job, _wait_job(ctx, job, tag)
    except GameToolError as error:
        if error.code != 'not_found':
            raise
    retry = f'{tag}-r{uuid.uuid4().hex[:6]}'
    job = _admit(call, workspace, params, retry)
    try:
        return retry, job, _wait_job(ctx, job, retry)
    except GameToolError as error:
        if error.code != 'not_found':
            raise
        raise GameToolError('job_lost', f'{tag}: the image job was lost twice; run it again') from error


def _picture_params(request: dict, model: str, config: dict, seed: int) -> dict:
    if not isinstance(request, dict):
        raise ValueError('Each picture request must be an object')
    params = {
        **config['imageParams'][model],
        'model_type': model,
        'seed': request.get('seed', seed),
        'prompt': request.get('prompt'),
        'resolution': request.get('resolution'),
        'batch_size': request.get('candidates', 1),
        # Unsupported negatives must not become subjects in the positive prompt.
        'negative_prompt': request.get('negative', '') if config['imageNegativePrompt'][model] else '',
    }
    if bool(request.get('guide')) != bool(request.get('mask')):
        raise ValueError('Image guide and mask must be provided together')
    if request.get('refs'):
        params.update(image_refs=request['refs'], video_prompt_type='I')
    if request.get('guide'):
        selector = 'VAGI' if request.get('refs') else 'VAG'
        params.update(image_guide=request['guide'], image_mask=request['mask'], video_prompt_type=selector, model_mode=0)
    return params


def _plan_batch(workspace: str, requests: list[dict], intent: str, model: str, config: dict,
                labels: tuple[str, ...] | None = None) -> list[tuple[str, dict]]:
    """Check all native v2 shapes before enqueuing the first job. Runtime capacity is checked on admission."""
    if labels is not None and (len(labels) != len(requests) or not all(isinstance(s, str) and s.strip() for s in labels)
                               or len(set(labels)) != len(labels)):
        raise ValueError("A named batch needs a different label for each picture")
    planned = []
    for index, request in enumerate(requests):
        # Named parts keep the same journal identity when a batch is shortened.
        key = f"{labels[index]}-0" if labels is not None else str(index)
        tag = validate_output_name(f"{intent}-{key}")
        seed = int(hashlib.sha256(key.encode()).hexdigest()[:7], 16) if labels is not None else index + 1
        params = _picture_params(request, model, config, seed)
        frozen = freeze_studio_image_spec({
            'operation': 'generation.image', 'version': 2, 'intent_id': tag,
            'input': {'workspace': workspace, 'params': params},
        })
        planned.append((tag, frozen['original']['input']['params']))
    return planned


class PictureBatchError(GameToolError):
    """Known terminal failure, with successful job files indexed by the original batch order."""

    def __init__(self, failures: dict[int, GameToolError], completed: dict[int, list[str]]):
        first = next(iter(failures.values()))
        super().__init__(first.code, str(first))
        self.failures = failures
        self.completed = completed


def generate_batch(call, workspace: str, requests: list[dict], intent: str, *,
                   labels: tuple[str, ...] | None = None, config: dict | None = None) -> list[dict]:
    """Admit all pictures before waiting, allowing the shared queue to batch them."""
    if not requests:
        return []
    config = defaults() if config is None else config
    model = image_model(call, config)
    planned = _plan_batch(workspace, requests, intent, model, config, labels)
    admitted = []
    for tag, params in planned:
        started = time.monotonic()
        admitted.append((tag, _admit(call, workspace, params, tag), started, params))
    output, completed = [], {}
    failures = {}
    for index, (tag, job, started, params) in enumerate(admitted):
        # A transport error leaves admission uncertain. Keep its original intent.
        _, job, result = _wait(call, workspace, params, tag, job)
        try:
            completed[index] = _require_files(result)
        except GameToolError as error:
            failures[index] = error
            continue
        output.append({
            'files': completed[index],
            'provenance': {**params, 'model': model, 'job_id': job,
                           'seconds': round(time.monotonic() - started, 3), **_split_clocks(result)},
        })
    if failures:
        raise PictureBatchError(failures, completed) from next(iter(failures.values()))
    return output
