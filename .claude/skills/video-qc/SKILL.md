---
name: video-qc
description: Quality control and final review of rendered videos in the Video Studio - technical checks (decode, duration, resolution, constant frame rate, codec, audio, subtitles, loudness), content scans for black, frozen picture and dead air classified against the edit plan, and a visual review package (contact sheet, frames at every cut, findings, subtitles, waveform). Also render failure recovery and disk cleanup. Use for "check this video", "is it ready", "QC", "review the render", "something looks wrong", "render failed", "free up space".
argument-hint: "<project> <output file>"
---

# Quality control and review

Every render runs technical QC automatically (`<output>.qc.json`). Final renders also build a review package automatically (`--no-review` to skip, `--review` to add one to a preview).

## Review an output
`uv run studio review <p> output/<name>.mp4` -> `renders/review/<name>/`:
- `REPORT.md`: verdict, technical checks, findings, timeline. Read it first.
- `sheet.jpg` (16 frames), `joins.jpg` (frame before/after each cut), `findings.jpg` (inside each black/freeze), `subtitles.jpg` (burned cues), `waveform.png`, and for vertical videos `safezones.jpg` (TikTok / Reels / Shorts UI drawn in red: titles, faces and CTA must stay outside).
- REPORT.md "Rhythm" section: shot lengths, cuts per minute, long static shots (advisory; mention them to the user).

Before rendering: `uv run studio lint <p> <plan or composition>` (reading speed, text size, contrast, platform zones). Pacing of any plan, composition or video: `uv run studio rhythm <p> <ref> [--music assets/x.mp3]`.

Verdict: **PASS** = technical QC ok and no unexpected findings; **CHECK** = unexpected findings to look at; **FAIL** = technical QC failed.
Finding levels:
- `expected`: explained by the plan (fade in/out, fade-through-black, motion-graphics segment, muted/no-audio segment).
- `inherited`: the source already has it at the mapped time (e.g. a static app screen, silence in the original).
- `UNEXPECTED`: neither. Open the findings image, find the cause (wrong cut point, overlay covering the frame, missing audio), fix the plan, re-render.

## What Claude must do before calling a video done
1. Quote the QC block and the review verdict.
2. READ `joins.jpg` and `sheet.jpg` (and `findings.jpg` / `subtitles.jpg` when present). Check: labels match content, no black/garbled frames at cuts, overlays/subtitles legible and placed correctly, nothing important cropped.
3. Explain any `inherited` findings to the user if they matter (e.g. a frozen screen in a screen recording is normal).
4. Never claim visual inspection without having read these images.

Thresholds: black >= 0.3 s, frozen picture >= 2 s (`--freeze-min`), silence >= 1.5 s at -50 dB (`--silence-min`).

## Recovery (automatic)
- GPU encoder failure (driver, VRAM, session limit) -> the render is retried on the CPU encoder; noted in the report (`NOTE:` line, `notes` in `.qc.json`).
- Failed or interrupted renders leave no partial output and no stage-1 file; outputs appear only when complete (atomic rename).
- Disk space is checked before rendering.
- Remotion failures are retried once with `--concurrency=1`.
- Batches: fix the cause, then `uv run studio apply ... --skip-existing` to render only what is missing.
- Debugging: `logs/commands.log` (every FFmpeg/Remotion command), `intermediates/<plan>_graph.txt` (filter graph), `--keep-intermediate`.

## Free disk space
`uv run studio clean <p> [--intermediates] [--previews] [--reviews] [--all]` lists what would be deleted (dry run). Deleting needs `--yes` and the user's explicit approval. `source/` and `output/` are never touched.
