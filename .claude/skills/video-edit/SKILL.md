---
name: video-edit
description: Edit real footage in a Video Studio project - trim, cut out ranges, keep selected ranges, merge clips with transitions, speed up / slow down, crop, fades - via reviewed JSON edit plans and FFmpeg renders with automatic QC. Use when the user asks to cut, shorten, remove parts, combine clips, change speed, or produce an edited version of a video.
argument-hint: "<project> <what to change>"
---

# Edit footage (plan -> review -> preview -> approve -> render)

## 1. Understand the footage first
If not analyzed yet, run `/video-analyze`. Pick cut points from real evidence: scene/silence JSON in `analysis/`, contact sheets, and targeted frames (`uv run studio sheet <p> --at t1,t2,...` around a cut to find the exact frame). Never guess cut points blind.

## 2. Write the plan
Either a quick command with `--plan-only`, or hand-write `projects/<p>/edit-plans/<name>.json` (full schema in `tools/studio/plan.py` docstring and `docs/ARCHITECTURE.md`):

```json
{
  "version": 1, "name": "promo-v1", "profile": "shorts",
  "reframe": {"mode": "blur"},
  "segments": [
    {"media": "clip", "start": 1.8, "end": 22.8, "note": "why this part"},
    {"media": "clip", "start": 22.8, "end": 29.85, "speed": 2.0},
    {"media": "clip2", "start": 0, "end": "end", "transition": {"type": "fade", "duration": 0.5}}
  ],
  "video": {"fade_in": 0.3, "fade_out": 0.5},
  "audio": {"normalize": -14, "fade_out": 0.5}
}
```
Segment keys: `media`, `start`, `end` (number, "m:ss.s" or "end"), `speed` (0.1-16), `volume_db`, `mute`, `crop`, `transition` (into this segment: fade, dissolve, wipeleft, slideleft, circleopen, fadeblack, ...; `cut` = hard cut), `note` (free text).

Quick commands (all accept `--profile`, `--reframe`, `--fade`, `--normalize/--no-normalize`, `--name`, `--fps`, `--quality`, `--encoder`, `--plan-only`, `--preview`, `--yes`):
- `uv run studio trim <p> [id] --start 5 --end 1:20`
- `uv run studio cut <p> [id] --remove "0-1.8,49.17-49.46"` or `--keep "5-12,20-31"`
- `uv run studio speed <p> [id] --factor 2 --range 22.8-29.85` (whole clip if no range; 0.5 = slow motion)
- `uv run studio merge <p> id1 id2 id3 --transition fade:0.5`

## 3. Review
`uv run studio plan <p> <plan>` validates and prints the timeline table. Show it to the user with a short explanation of each cut.

## 4. Preview, check, approve
- `uv run studio render <p> <plan> --preview` (half resolution, fast, into `renders/`).
- Visually verify joins: extract frames just before/after each cut from the preview and read them.
- Ask the user to approve. Then `uv run studio render <p> <plan> --yes` -> `output/<name>.mp4`.
  `--yes` is required by `studio.config.json` (`final_render: ask`); never pass it without user approval.

## 5. Report
Quote the QC block (duration, resolution, CFR fps, codec, audio, loudness). If QC fails, investigate (`logs/commands.log`, `.qc.json`), fix and re-render; never report a failed render as done.

## Rules
- Plans are never overwritten; new versions get `_v2`. Edit a plan by writing a new file name (e.g. `promo-v2.json`).
- Outputs never overwrite either. Do not delete old renders without explicit approval.
