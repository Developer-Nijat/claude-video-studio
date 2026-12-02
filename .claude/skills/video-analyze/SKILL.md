---
name: video-analyze
description: First-look analysis of real footage in the Video Studio - create/import into a project, extract metadata, scene cuts, silence, black segments, loudness and a labeled contact sheet, then review it visually and summarize. Use when the user wants to understand, review or "look at" a video, or before planning any edit.
argument-hint: "<video path or project> [project name]"
---

# Analyze footage

Goal: understand a video with minimal tokens, using real evidence.

## Steps
1. Resolve the target:
   - If given a file path and no project: pick a short project name from the file name (letters, digits, `-`), run `uv run studio new <name>`, then `uv run studio import <name> "<path>"`.
     Use `--reference` for very large files (>5 GB) or when the user does not want a copy; the original is never modified either way.
   - If given a project: `uv run studio info <project>` to list media ids.
2. Run `uv run studio analyze <project> [media-id]`. It prints a compact summary and writes `analysis/<id>_summary.md`.
3. Read the contact sheet image path printed at the end (Read tool). Describe what you actually see per tile number and timestamp.
4. Only if details matter (faces, text on screen, product shots), extract a few targeted frames:
   `uv run studio frames <project> <id> --at 12.5,47,1:03.2 --width 960` and read them.
5. Report to the user: technical facts (resolution, fps, duration, audio, loudness), structure (scenes, silences, black), visual content observed, and editing opportunities (dead air to cut, best shots, issues like black frames, low loudness, VFR, rotation).

## Tuning
- Screen recordings / app demos (same background on every screen): the default FFmpeg detector misses UI transitions. Use `uv run studio analyze <p> --engine content` (PySceneDetect, no tuning needed; on a 60 s app recording it matched 13/15 hand-verified cuts and found one FFmpeg missed) or `--threshold 5` with the default engine. `--engine adaptive` splits finer (every UI change).
- Too many/few scene cuts: `uv run studio detect <project> <id> --only scenes --threshold 6` (more cuts) or `--threshold 20` (fewer).
- Speech silence for jump cuts: `--noise -30 --silence-min 0.4`.
- Long video overview: `uv run studio sheet <project> <id> --count 24` or `--scenes`.

## Rules
- Never claim visual inspection without reading the image files.
- Do not write into `source/` or `input/`.
