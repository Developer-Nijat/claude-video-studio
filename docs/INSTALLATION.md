# Installation

## 1. System tools

| Tool | Windows | macOS | Linux (Debian/Ubuntu) |
|---|---|---|---|
| FFmpeg + FFprobe | `winget install Gyan.FFmpeg` (full build) | `brew install ffmpeg` | `sudo apt install ffmpeg` |
| uv | `winget install astral-sh.uv` | `brew install uv` | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Node.js 20+ (optional) | `winget install OpenJS.NodeJS.LTS` | `brew install node` | [nodejs.org](https://nodejs.org/) or `nvm` |
| Claude Code | [claude.com/claude-code](https://claude.com/claude-code) | same | same |

FFmpeg must be on `PATH` (restart the terminal after installing). Stabilization needs `vidstab`, subtitles need `libass`, AV1 needs `libsvtav1`: the gyan.dev "full" build and Homebrew's ffmpeg include them; `ffmpeg -filters | grep vidstab` tells you. `uv run studio doctor` reports anything missing.

## 2. Python engine

```bash
uv sync                  # creates .venv/ with Python 3.13 and all dependencies
uv run studio doctor     # tools, GPU, encoder probe (cached; --refresh to re-probe)
```

| Dependency | Why |
|---|---|
| Pillow | Contact sheets and labels |
| faster-whisper | Local transcription (CTranslate2 backend, Silero VAD) |
| nvidia-cublas-cu12 / nvidia-cudnn-cu12 | GPU Whisper on Windows and Linux (pip wheels; no system CUDA toolkit needed). cuBLAS is pinned `<12.9` because 12.9 has no Windows wheel. Not installed on macOS |
| pysubs2 | SRT / VTT / ASS |
| PySceneDetect + OpenCV | Alternative scene detectors (`--engine content / adaptive`) |
| yt-dlp | `studio fetch` (update: `uv lock --upgrade-package yt-dlp && uv sync`) |

Whisper models download on first use into the Hugging Face cache (`~/.cache/huggingface/hub`): `large-v3-turbo` (default, ~1.5 GB) and optionally `large-v3` (~2.9 GB, `--model large-v3`). Without an NVIDIA GPU, transcription runs on the CPU (int8), several times slower.

The venv is about 2 GB with the CUDA wheels. To remove everything the studio installed, delete `.venv/`, `.cache/`, `remotion/node_modules/` and `tools/web-recorder/node_modules/`.

## 3. Motion graphics (optional)

```bash
cd remotion
npm install              # Remotion, React, TypeScript; Remotion downloads Chrome Headless Shell on first render
npx tsc --noEmit         # type check
```

About 800 MB. Remotion license: free for individuals and companies of up to 3 people; larger companies need a [company license](https://www.remotion.dev/license).

## 4. Web app recordings (optional)

```bash
cd tools/web-recorder
npm install
npx playwright install chromium
```

See [`tools/web-recorder/README.md`](../tools/web-recorder/README.md).

## 5. Claude Code integration

Open Claude Code in the studio folder. It reads `CLAUDE.md` (the editing rules) and the skills in `.claude/skills/`.

`.claude/settings.json` enables a source-protection hook (`.claude/hooks/protect_sources.py`, unit-tested by `tests/test_hook.py`) that denies writes, moves and deletes in `input/` and `projects/*/source/`. The engine enforces the same rules itself (read-only source copies, outputs only inside the project, no overwrites); the hook is a second layer that also covers ad-hoc shell commands. The hook runs with `python`; make sure a Python 3 is on `PATH` (on macOS/Linux, `python3` may need an alias, or change the command to `uv run python`).

Optional, so `uv run studio` runs without permission prompts, add to `.claude/settings.local.json`:

```json
{ "permissions": { "allow": ["Bash(uv run studio:*)", "PowerShell(uv run studio:*)"] } }
```

## 6. GPU encoders

`studio doctor` probes NVENC (NVIDIA), QSV (Intel) and the CPU encoders with a real test encode and picks the fastest that works; CPU (libx264 / libx265 / libsvtav1) always works. NVENC needs a recent NVIDIA driver (551.76+). AV1 NVENC needs an RTX 40-series or newer. After driver or FFmpeg updates run `uv run studio doctor --refresh`.

## 7. Check

```bash
uv run python -m unittest discover -s tests
```
