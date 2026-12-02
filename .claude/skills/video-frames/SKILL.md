---
name: video-frames
description: Extract still frames, thumbnails candidates or contact sheets from a video in a Video Studio project - at exact timestamps, at intervals, per scene, or evenly spaced. Use when the user asks for frames, stills, screenshots, thumbnail options or a contact sheet.
argument-hint: "<project> [media-id] [timestamps | every N | scenes]"
---

# Frames and contact sheets

## Commands
- Exact timestamps (seconds, `m:ss.s` or `hh:mm:ss.mmm`):
  `uv run studio frames <project> [id] --at 5,1:02.5,00:03:10.000`
- Every N seconds: `uv run studio frames <project> [id] --every 10`
- One per scene (scene midpoints, runs detection if needed): `uv run studio frames <project> [id] --scenes`
- N evenly spaced: `uv run studio frames <project> [id] --count 12`
- Options: `--width 1280` (default: full source size), `--format png` (lossless, for thumbnails), `--max 300` safety limit.
- Contact sheet with the same selectors: `uv run studio sheet <project> [id] --scenes` / `--count 24` / `--every 30` / `--at ...`, optional `--cols N`.

Outputs go to `projects/<p>/analysis/frames/<id>_<label>/` with a `frames.json` index (timestamp per file), and sheets to `analysis/contact-sheets/` with a `.json` sidecar mapping tile number to timestamp.

## Thumbnail selection workflow
1. `uv run studio sheet <p> <id> --count 24` and read it.
2. Pick 3-5 promising tiles; map tile numbers to timestamps via the sidecar JSON.
3. Extract them full size as PNG: `uv run studio frames <p> <id> --at t1,t2,t3 --format png`, read them, recommend the best with reasons (sharpness, expression, composition, no motion blur).

## Rules
- Keep frame counts small; contact sheets first, single frames second.
- Only describe images you actually opened.
