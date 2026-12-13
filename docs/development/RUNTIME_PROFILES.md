# Platform recipes and isolated AI runtimes

One HocusPocus repository selects installation recipes through
[`profiles.json`](../../app/runtime/profiles.json). Install and Update execute
the same builder; updating code loads the new setup script after the Git pull.
External source repositories remain pinned in
[`vendors.json`](../../app/runtime/vendors.json), also exposed through
`vendor_revisions.js` for Pinokio. A platform override can select
different repositories, Python versions, wheels and dependencies without forking
the entire application.

The install receipt stores fingerprint scheme 2. That hash is the canonical
JSON of `recipe(engine, platform)` plus the engine's own constraint, lock and
helper files. It does not include the whole `profiles.json` or
`runtime_install.js`, so a Windows-only recipe edit does not invalidate a Linux
install. When the steps inside `runtime_install.js` change for one engine,
increment `installStepsVersion` on that engine. If only the Windows steps
changed, increment `windows.installStepsVersion` instead. A receipt written by
the previous scheme is accepted once when `runtime_verify.py --inspect` passes,
then rewritten with the new fingerprint. A scheme-2 receipt whose fingerprint
no longer matches still needs Install or Update.

## Available recipes

All local AI recipes require **x64 and NVIDIA**. Selection checks OS,
architecture, the NVIDIA driver and the GPU compute capability
(`nvidia-smi --query-gpu=compute_cap`); an unknown driver or capability is
explicitly unverified.
An unsupported optional engine is reported and skipped. This is installation
compatibility, not a promise that every model fits in the available VRAM.

Every machine installs one main runtime in `app/env`. The hardware probe
uses `include_core=True` to inspect both main recipes, even on NVIDIA.
`services/install_selection.py` combines hardware inventory, existing receipts
and requested additions. `runtime_setup.js` runs only the selected recipe.
It records the choice in `app/.runtime/selection.json` after verification.
The file contains the schema version, main runtime and enabled media modes.
Each independently removable worker has its own receipt. Update discovers
installed workers by their environment paths so a removal stays effective.

New installs default to core. Legacy full installs retain image, video and audio.
An empty selection leaves the existing profile unchanged. Only an explicit
request for a WanGP mode or a dependent tool promotes core. If existing WanGP
hardware becomes incompatible, setup stops before changing the main environment.
The application boots `core_runtime` when only the core marker is present.
Hunyuan3D and TRELLIS.2 work as isolated workers after restart. Model downloads
are separate from the shared environment.

| Engine | Linux / Windows | Environment | Python / Torch / CUDA |
|---|---|---|---|
| Core/remote, default | Both, plus Apple Silicon; Linux ARM | `app/env` (venv) | 3.10 / none / none |
| HocusPocus / WanGP, including native H3 | Both | `app/env` (venv) | 3.10 / 2.7.0 Linux, 2.7.1 Windows / 12.8 |
| Hunyuan3D, optional | Both | `app/services/hunyuan3d/env` (conda) | 3.10 / 2.7.0 / 12.8 |
| H3 **Legacy**, ComfyUI, optional | Both | `app/services/minimax_h3/env` (conda) | 3.11 / 2.10.0 / 13.0 |
| SAM, optional | Both | `app/services/sam/env` (conda) | 3.12 / 2.7.0 / 12.8 |
| UniRig, optional | Linux | `app/services/rigging/env` (conda) | 3.11 / 2.7.0 / 12.8 |

Procedural rigging is CPU-only (NumPy + pygltflib) and runs with the main
`app/env` interpreter on every machine, core included; the Hunyuan3D env is
only a fallback for installs not yet updated. Only the Hunyuan3D installer
checks the Windows compiler.

## Optional components

The Pinokio selector and the in-app installer use
[`install_catalog.json`](../../app/runtime/install_catalog.json). A component with
`requiresWanGP` needs the full server and the listed modes. An empty array
requires only the full server. Omit the field for independent workers with
a core adapter. `scripts/runtime_probe.py --plan` rechecks additions and
counts shared dependencies once. The UI displays only compatible choices.
`scripts/check_runtime_profiles.cjs` and `tests/test_modular_install.py`
exercise these paths without downloading models.

## Installation tab

Operator workflow, reclaimable space, HTTP examples and pitfalls:
[Settings > Installation](../install/HOWUSEIT.md).

Settings > Installation (`ui/src/components/Installation`) lists the same components with their
state, measured or estimated size and the free disk space, and installs, updates or removes each
one. The server side is `services/install_manager.py` behind `GET /api/v1/system/install`,
`POST .../{id}/install`, `POST .../{id}/uninstall` and `GET .../{id}/output`, mounted by
`create_system_capabilities_router`, so the core runtime serves it too.

- **Install runs the component's own Pinokio script** (`pterm start <id>_install.js --ref
  pinokio://127.0.0.1:42000/api/<folder>`), so the menu and the tab can never drift. `pterm` runs
  detached with its output in `app/.runtime/install-jobs/<id>.log`. It streams the script's
  terminal, always exits 0, and Pinokio stops the script if the client dies, so success is decided
  by re-reading what is installed, never by the exit code. Stopping or restarting HocusPocus
  during an install can interrupt it.
- **Without Pinokio** (no `pterm`, or a checkout outside `<pinokio>/api/`) the tab shows state and
  can remove, but Install is disabled. `HOCUS_PINOKIO_REF` and `HOCUS_PINOKIO_PORT` override the
  address.
- **One change at a time**, persisted in `app/.runtime/install-jobs/<id>.json`; a job whose client
  has vanished after a server restart is closed from the installed state.
- **Uninstall** deletes what `install_catalog.json` lists plus `app/.runtime/<engine>.managed`, on a
  thread, and refuses a link (a shared environment) or an engine that is running.
- Installing is not offered to MCP or the Wizard yet: it downloads gigabytes, so a person starts
  it from the tab.

Each entry also lists the folders Uninstall may delete. They must be generated folders
inside `app/services` (a test rejects tracked files and any path outside it), the
engine's environment is always one of them, and downloaded model files are never
included: they belong to the Storage Manager.

H3 Legacy keeps `defaultInstall: true` in `profiles.json` even though Install no longer
adds it. That field is part of the install fingerprint, so changing it would mark every
existing install stale and reinstall about 6 GB. The catalog carries the policy instead
(`install_catalog.optional_engines()`), and `defaultInstall` only distinguishes the base
from everything else for code that predates the catalog.

CUDA 13 requires driver 580 or newer. CUDA 12 recipes use NVIDIA's minor
compatibility floor; newer drivers are recommended, especially for JIT kernels.
Every CUDA recipe also needs compute capability **7.5 (Turing) or newer**: the
cu128 wheels (Torch, xformers, SageAttention, Flash Attention) and CUDA 13 ship
no kernels for Pascal or older, so a GTX 10xx would download gigabytes and fail
on the first kernel. Preflight reads `compute_cap` from `nvidia-smi` (the
weakest GPU counts), reports "GPU older than Turing" and installs core instead;
an nvidia-smi too old to know the field leaves the capability unverified. The
floor is `runtime_profiles.COMPUTE_CAPABILITY_MINIMUM`, outside `profiles.json`,
so it does not change install fingerprints.
Hunyuan and UniRig still need a compatible CUDA compiler; Hunyuan on Windows
needs Visual Studio Build Tools. The installer actually imports Torch and runs
a small CUDA calculation before accepting each environment. It does not execute
models as part of this check. Windows WanGP also runs one xFormers attention
call when the recipe lists `xformers.ops`. The pinned xFormers build treats
FlashAttention-3 as usable on every GPU of compute capability 9.0 or newer, but
that kernel is Hopper-only. On Blackwell (compute capability 10.0 and 12.0,
including the RTX 5090) the launch aborts the process, so the probe runs only
through compute capability 9.0. A newer GPU still imports `xformers.ops` and
still runs the plain CUDA calculation. WanGP uses SageAttention or SDPA there.
`scripts/runtime_verify.py` is part of every engine's install fingerprint, so
the next Update reinstalls the main studio, and any optional engine whose
environment is already present, once.

UniRig pins Blender's Python module to `bpy==4.2.22`, within the 4.2 LTS
API. The 4.2 Linux wheels name CPython 3.11 but their embedded `WHEEL` metadata
declares CPython 3.9; `uv pip check` rejects that mismatch. For the pinned
4.2.22 wheel only, installation first imports the actual Blender binary in
Python 3.11 and checks its version, then corrects that tag and its RECORD hash.
Other mismatches remain errors. Installation keeps `uv pip check` and imports `bpy`, Flash Attention,
Torch Scatter/Cluster and SpConv before writing a successful runtime receipt.

decord 0.6.0 (WanGP and SAM on Linux) has the same kind of upstream mistake: its
`manylinux2010_x86_64` wheel is named `py3-none` but its `WHEEL` file says `cp36-cp36m`,
so `uv pip check` stops a fresh install with "built for a different platform". Before
the check, `scripts/runtime_wheel_tags.py` corrects that one known tag (and its RECORD
hash) on Linux x86_64, only after `decord` imports. Windows (`py3-none-any`) and macOS
are untouched, and any other version, tag or failure is left for uv to report. The
script is deliberately not part of the install fingerprint: only a new install needs
it, so existing installs must not look out of date. A new known tag is one `KNOWN_TAGS`
entry.

### Windows native toolchain

The Hunyuan recipe uses CUDA Toolkit 12.8 and x64 MSVC 14.2x/14.3x/14.4x.
`scripts/windows_toolchain.py` discovers side-by-side Visual Studio installations
with Microsoft's `vswhere`, selects a compatible toolset instead of VS 18's
MSVC 14.50+, and activates its Windows SDK environment. Missing toolsets or a
different CUDA toolkit stop Windows preflight with recovery instructions.
Install VS 2022 Build Tools with v143 or VS 2019 with v142 and a Windows SDK
if no compatible toolset exists. Existing VS installations are not removed.

Windows native package builds and the 2.1 mesh painter use that same environment.
CUDA libraries are found in either the NVIDIA `lib/x64` layout or Pinokio/conda's
`lib` layout. No machine-specific paths are committed, and Linux build commands
are unchanged. Retry Install after correcting prerequisites; Reset is unnecessary.
The pinned 2.1 rasterizer also needs explicit `int64_t` tensor dimensions on
MSVC (C2398), and `int64_t` pointers instead of Linux's 64-bit `long` (LNK2001
on Windows, where `long` is 32-bit). Its Windows wheel is built from a temporary
source copy containing those fixes. The vendor checkout remains untouched; an unexpected upstream
source layout fails instead of silently applying a partial patch.

The launcher hides optional SAM/UniRig install entries on known incompatible
OS/architecture/GPU combinations using the existing recipe catalog. Unknown
hardware inventory keeps the options visible. This menu filtering does not
change the studio's internal feature navigation or add macOS/MPS support.

## Preventing dependency contamination

- Each engine uses its own Python executable; Windows conda uses `env/python.exe`,
  whereas the main venv uses `env/Scripts/python.exe`.
- ABI constraints cover Torch, NumPy and engine-specific packages. Full resolved
  dependency lists live in `app/runtime/locks`. Package installation always
  supplies the selected interpreter, both constraint files and explicit indexes.
- Inherited Python paths, user packages and pip/uv destination/configuration
  overrides cannot redirect the package helper into a different environment.
  Worker processes also discard parent environment library paths and put the
  selected engine's `lib`/`lib64` ahead of any remaining `LD_LIBRARY_PATH`.
  Credentials, CUDA visibility and system toolchains retain their existing
  handling. Pinokio's conda base, identified by `CONDA_PYTHON_EXE`, supplies
  machine tools such as nvcc/FFmpeg and stays on `PATH` after the engine;
  its libraries remain reachable after matching libraries in the engine's
  `lib`/`lib64`. This does not override every wheel's private RUNPATH directory;
  loader failures in those packages still require a targeted runtime check.
- TorchCodec 0.5 matches the main Torch 2.7 on Linux. Windows uses the existing
  video-reader fallbacks because that TorchCodec version has no Windows wheel.
  SAM uses NumPy 1.26.4, matching its pinned upstream requirements.
- Native extensions use explicit versions and the same constraints. A full lock
  is not a security sandbox or a guarantee of bit-identical compiled binaries.

## Installation, update and recovery

Use **Install** for a fresh checkout, then **Start**. On an existing checkout,
stop its HocusPocus application before **Update**. Update refuses a dirty tree
and only accepts a fast-forward; it then uses the same installation recipes.
Optional SAM/UniRig environments are refreshed only if previously installed.
Assets, projects and output files are not migrated or deleted by this process.

Setup writes a management intent before modifying an environment. Success is
recorded only after dependency checks, imports and a real CUDA calculation.
The receipt contains the recipe fingerprint and the complete installed package
set. A later package change invalidates it. Missing source files or a different
vendor HEAD also trigger repair. Setup restores missing tracked dependency files
without overwriting existing edits or untracked files; staged custom deletions
require manual reconciliation. Once migration has started, old
installation markers cannot make an incomplete environment available to workers
or Start. Run Install/Update again to repair it; a failure is not a success.

Shell failures are made visible to Pinokio even when a command exits without an
error message. Child scripts explicitly return success; parents check this
receipt because Pinokio can otherwise continue after an aborted child.

**Reset is destructive:** it removes managed environments, vendor checkouts and
the UI build, including the existing Hunyuan model cache under `app/ckpts/model3d`,
the Seed-VC checkout (`app/postprocessing/seedvc`), SAM checkpoints
(`app/services/sam/checkpoints`), manually installed 3D runtimes
(`app/services/model3d_runtimes`) and the UI build lock (`ui/.hocus-ui-build.lock`).
It is not necessary for routine updates or retries.

Read `/api/v1/runtime-capabilities` on the running app for the selected recipes
and installed status. `python scripts/runtime_probe.py` provides a local report
without installing packages or downloading weights. The report is generated
under ignored `app/.runtime/`, never committed.

## Maintaining recipes and validation

To update a dependency, change its recipe/requirements, then explicitly resolve
each affected platform, for example:

```sh
python scripts/lock_runtime_dependencies.py --engine wangp --platform linux
python scripts/lock_runtime_dependencies.py --engine wangp --platform win32
```

This uses uv and Node, accesses package indexes and the pinned ComfyUI
requirements when needed, and writes lock/constraint files. It does not install
AI environments. Review the diff, run the contract tests, and validate a real
installation on the target OS before publishing. Resolution is not equivalent
to building CUDA extensions or generating media.

The automated checks exercise platform selection, malformed receipts, altered
packages, inherited dependency paths, explicit install destinations, and real
host-shell failure propagation. Windows CI runs those lightweight checks in
addition to the existing Windows media tests. The initial local checks also ran
Pinokio itself through successful preflight, successful child completion, and a
silent failed child whose parent must not publish completion.

Remaining work: full Windows/Linux installation and model smoke on the final
branch; local AMD ROCm/Intel/MPS/CPU recipes (core covers those machines today);
transactional environment replacement with automatic rollback. Current Update
repairs in place and stops on failure; it does not promise rollback to the
previous stack. The optional-component UI is Settings > Installation
([operator guide](../install/HOWUSEIT.md)).

References: [Python venv](https://docs.python.org/3/library/venv.html),
[NVIDIA CUDA release notes](https://docs.nvidia.com/cuda/cuda-toolkit-release-notes/index.html),
[TorchCodec compatibility](https://github.com/meta-pytorch/torchcodec),
[pinned SAM requirements](https://github.com/facebookresearch/sam3/blob/8f0b7f4d4e7eda2ed606ebde6702c93359ad01da/pyproject.toml).
## Windows startup verification

The Windows WanGP recipe uses xFormers 0.0.31.post1, which fixes the native
extension packaging in 0.0.31. It removes the external Flash Attention package:
2.8.2 conflicts with xFormers and the evaluated 2.7.4 Windows wheels lack RTX
3070 kernels. xFormers, PyTorch SDPA and SageAttention remain available.
Installation checks the Diffusers transformer import used by Quanto and runs
a small xFormers CUDA attention calculation before writing a success receipt.
Package metadata alone does not catch import or GPU-kernel failures. Linux
attention pins are unchanged.
