---
name: silence-cut
description: Remove pauses, dead air and long silences from talking-head videos, tutorials, interviews or voice recordings in the Video Studio (jump-cut editing), by audio level or by actual speech from the transcript, keeping subtitles in sync. Use for "remove silences", "cut the pauses", "tighten", "make it snappier", "jump cuts".
argument-hint: "<project> [media]"
---

# Silence / pause removal

Two modes:
| Mode | Command | Use when |
|---|---|---|
| Audio level | `uv run studio silence-cut <p> [id] --noise -30 --min 0.5 --pad 0.15` | Clean voice recordings; any sound (music, effects) counts as content |
| Speech | `uv run studio silence-cut <p> [id] --speech [--language az] --min 0.4 --pad 0.12` | Background music/noise present; keeps only spoken parts (needs `studio transcribe` first) |

- `--min`: only pauses longer than this are removed (0.3 = aggressive jump cuts, 0.8 = gentle).
- `--pad`: breathing room kept before/after speech (0.1-0.2 s sounds natural; below 0.08 clips consonants).
- `--noise`: raise to -28/-25 for noisy rooms, lower to -40 for very quiet recordings. Check first: `uv run studio detect <p> [id] --only silence --noise -30 --silence-min 0.5`.
- Subtitles stay in sync: add `--subs subtitles/<id>.<lang>.srt` (plus `--embed`, `--box` etc.).
- Combine with any render option: `--profile shorts`, `--fade 0.3`, `--normalize -14`.

## Workflow
1. Run with `--plan-only` and report "keep X s of Y s, N segments".
2. `--preview` render; spot-check 2-3 joins by extracting frames around them; listen-critical issues (clipped words) show up as cues starting before the segment: check the remapped `.srt`.
3. Final with `--yes` after the user approves.

Notes: segments are snapped to whole frames, so audio and video never drift across hundreds of cuts. Speech mode also removes music-only intros/outros: mention this to the user.
