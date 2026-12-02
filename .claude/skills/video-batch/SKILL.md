---
name: video-batch
description: Batch processing and reusable edit templates in the Video Studio - apply the same look/branding/export to many clips (all Shorts with logo and subtitles, YouTube masters, square posts, tightened talking heads), import many files at once, create or edit templates. Use for "do the same for all videos", "batch", "every clip", "template", "process this folder".
argument-hint: "<project> <template> [media ids | --all]"
---

# Templates and batch

## Import many files
`uv run studio import <p> "input/videos/*.mp4"` (wildcards are expanded by the studio, also in PowerShell).

## Templates
`uv run studio templates` lists `templates/edits/*.json`:
| Template | Does |
|---|---|
| shorts-branded | 9:16 blur reframe, optional logo (`--var logo=assets/logo.png`), subtitles burned if the media has any, optional ducked music (`--var music=assets/bg.mp3`, `music_db`), -14 LUFS |
| youtube-clean | 1080p fit, light denoise + sharpen, soft subtitle track if available, optional small logo, fades |
| talking-head-tight | removes pauses by speech (needs `studio transcribe` first; `--var language=az`, `min_pause`), burned boxed subtitles |
| social-square | 1:1 blur reframe, boxed subtitles, optional logo |

Apply: `uv run studio apply <p> <template> [id1 id2 ... | --all] [--var k=v ...] [--preview | --yes]`
- Each media gets its own saved plan (`edit-plans/<id>_<suffix>.json`) and render; failures do not stop the batch. A report is written to `logs/batch_<template>_<time>.json` and the command exits 1 if anything failed.
- Subtitles: templates pick the newest `subtitles/<id>.<lang>*.srt` (a `corrected` file wins), or build one from the transcript.

## Writing a new template
Copy a file in `templates/edits/`, change `"template"` (= file name) and the plan keys. Fields:
- `"vars"`: defaults; use `{{name}}` anywhere in strings. Built-ins: `{{media}}`, `{{project}}`, `{{template}}`.
- `"segments"`: `"full"`, `{"trim": {"start": 0, "end": 60}}`, or `{"silence_cut": {"speech": true, "language": "az", "min": 0.45, "pad": 0.12}}`.
- `"subtitles": {"auto": true, "language": null, "burn": true, "embed": false, "style": {...}}`.
- Any block whose `"file"` is empty after substitution is dropped (optional logo/music).
Validate by applying to one clip with `--plan-only`, then `--preview`.

## Approval
Batch final renders also need `--yes`. Show the user the plan summary of the first item (and the count) before running a batch with `--yes`; preview batches are fine without asking.
