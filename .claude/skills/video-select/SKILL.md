---
name: video-select
description: AI-assisted editing decisions in the Video Studio - choose the best moments, build highlight reels, summaries, trailers, Shorts from long videos, or reorder content by meaning, using transcripts, scene detection and contact sheets, then produce a reviewed edit plan. Use for "find the best parts", "make a 60 second short from this", "highlights", "cut it down to", "remove the boring parts", "story edit".
argument-hint: "<project> <goal, e.g. 45s Short about feature X>"
---

# AI-assisted segment selection

Claude decides; the studio executes. Base every choice on evidence you actually read.

## Gather evidence (cheap first)
1. `uv run studio analyze <p> [id]` (metadata, scenes, silence, contact sheet). Screen recordings: rerun scenes with `--threshold 5`.
2. If there is speech: `uv run studio transcribe <p> [id] --language <az|en|ru>`, then `uv run studio transcript <p> [id]` (one line per segment with timestamps; `?` = low confidence).
3. Read the contact sheet. For candidate moments, `uv run studio sheet <p> [id] --at t1,t2,...` and read it.
4. Locate phrases: `uv run studio transcript <p> [id] --find "key phrase"`; precise word timings: `--words`.

## Decide
- Write down the goal (target length, platform, audience, message) and choose segments that serve it: complete sentences (start at a word start, end after the last word + 0.15 s), strong visuals, no dead air, logical order (can differ from source order).
- Respect speech boundaries: never cut mid-word; use word timings from the transcript JSON.
- Visual-only footage (screen recordings, b-roll): cut on scene changes from `analysis/scenes/<id>.json`; speed up slow parts (typing, loading) with `speed` 1.5-3.
- Check the total duration against the target with `uv run studio plan`.

## Produce
Write `projects/<p>/edit-plans/<name>.json` with a `"note"` on every segment explaining why it is there, plus `subtitles` if speech is present. Then follow the video-edit workflow: `studio plan` -> explain the selection to the user (table: time, content, reason) -> `--preview` -> check joins visually -> `--yes` after approval.

Never claim to have watched/listened to something you did not analyze: you see frames and transcripts, not continuous video. Say so when a choice depends on audio content that has no transcript (music, sound effects).
