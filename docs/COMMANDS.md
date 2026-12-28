# CLI commands

Run from the studio folder: `uv run studio <command>`. `<media>` is optional when a project has one file.
Timestamps accept `62.5`, `62.5s`, `1:02.5`, `00:01:02.500`.

| Command | Purpose | Key options |
|---|---|---|
| `doctor` | Tool check, real encoder/decoder probe, selected encoders, disk space | `--refresh` |
| `new <name>` | Create project folders + `project.json` | `-d "description"` |
| `list` | List projects | |
| `info <project>` | Media, durations, recent history | `--history N` |
| `import <project> <files...>` | Copy media into `source/` (read-only) and probe it | `--reference` (no copy), `--id` |
| `probe <project> [media]` | FFprobe metadata summary, saved to `analysis/metadata/` | `--json` |
| `detect <project> [media]` | Scene cuts, black, silence, loudness in one pass | `--only scenes,black,silence,loudness`, `--threshold 10`, `--min-scene 0.5`, `--noise -35`, `--silence-min 0.5` |
| `frames <project> [media]` | Extract frames | `--at`, `--every`, `--scenes`, `--count 12`, `--width`, `--format jpg/png`, `--max 300` |
| `sheet <project> [media]` | Labeled contact sheet (<= 1568 px) + JSON sidecar | same selectors as `frames` (default `--count 16`), `--cols` |
| `analyze <project> [media]` | Full first look: probe + detect + contact sheet + `analysis/<id>_summary.md` | `--count 16`, `--threshold`, `--noise` |

## Editing and export

Plan-generating commands save a plan to `edit-plans/`, print the review table, then render (final renders need `--yes`, see Execution policy).

| Command | Purpose | Key options |
|---|---|---|
| `profiles` | List export profiles | |
| `plan <project> <plan>` | Validate a plan, print the timeline table (renders nothing) | `--graph` (show FFmpeg filter graph), overrides |
| `render <project> <plan>` | Render a plan; QC runs automatically, report in `<output>.qc.json` | `--preview`, `--yes`, overrides |
| `trim <project> [media]` | Keep one range | `--start`, `--end` |
| `cut <project> [media]` | Remove ranges / keep only ranges | `--remove "0-1.8,49.17-49.46"` or `--keep "5-12,20-31"` |
| `speed <project> [media]` | Speed up / slow down all or one range | `--factor 2`, `--range 22.8-29.85` |
| `reframe <project> [media]` | Aspect conversion via profile | `--profile shorts` (default), `--reframe fit/crop/blur/stretch`, `--crop WxH[xXxY]` |
| `convert <project> [media]` | Re-encode with a profile | `--profile youtube` (default) |
| `merge <project> id1 id2 ...` | Join clips | `--transition fade:0.5` (or wipeleft, dissolve, slideleft, circleopen, fadeblack...) |
| `audio-replace <project> [media]` | Replace soundtrack, or mix music with `--mix DB` | `--audio assets/x.mp3`, `--audio-start` |
| `audio-extract <project> [media]` | Extract audio to `output/` | `--format wav/flac/mp3/m4a/opus`, `--start`, `--end` |
| `normalize <project> [media]` | Two-pass EBU R128, video stream copied | `--lufs -14`, `--tp -1.5` |
| `qc <project> <file>` | Quality-check any file | `--width --height --fps --lufs --audio` |

Common render options: `--profile`, `--reframe`, `--fade S`, `--normalize LUFS`, `--no-normalize`, `--name`, `--fps`, `--quality` (CRF-like, lower = better), `--vcodec h264/hevc/av1/vp9/prores`, `--width`, `--height`, `--encoder auto/gpu/cpu/<ffmpeg name>`, `--preview` (half resolution into `renders/`), `--plan-only`, `--yes`, `--graph`, `--keep-intermediate`.

## Transcription, subtitles, silence

| Command | Purpose | Key options |
|---|---|---|
| `transcribe <project> [media]` | Local Whisper -> `analysis/transcripts/<id>.<lang>.json`, `subtitles/<id>.<lang>.srt/.vtt` | `--language az/en/ru` (default auto), `--model large-v3-turbo`, `--device auto/cuda/cpu`, `--compute-type`, `--no-vad`, `--prompt`, `--start/--end`, `--max-line 42`, `--max-chars 84` |
| `transcript <project> [media]` | Compact transcript (`?` = low confidence) | `--find "phrase"`, `--words`, `--language` |
| `subs <project> [file]` | List cues + readability check (chars/s, line length, overlaps) | `--build --media id` rebuilds cues from the transcript with `--max-line/--max-chars/--suffix` |
| `subtitle <project> [media]` | Burn and/or embed subtitles (plan-based) | `--subs file.srt`, `--no-burn`, `--embed`, `--sub-lang aze`, `--font`, `--size`, `--box`, `--bold`, `--position`, `--margin`, `--color`, all render options |
| `silence-cut <project> [media]` | Remove pauses (plan-based) | `--noise -30`, `--min 0.5`, `--pad 0.15`, `--speech` (use transcript), subtitle options, render options |

Plans accept a `subtitles` block (see `docs/ARCHITECTURE.md`); cue times are on the source timeline and are remapped through cuts, speed and transitions. The remapped `.srt` is written next to every output.

## Advanced editing, templates, batch

| Command | Purpose | Key options |
|---|---|---|
| `templates` | List edit templates (`templates/edits/*.json`) with their variables | |
| `apply <project> <template> [ids...]` | Build a plan from a template per media and render it; continues past failures; report in `logs/batch_*.json` | `--all`, `--var key=value` (repeatable), `--preview`, `--yes`, `--plan-only`, overrides |
| `import <project> "input/videos/*.mp4"` | Wildcards are expanded by the studio (works in PowerShell) | |

Effects are plan blocks rather than commands (see `docs/ARCHITECTURE.md` and the skills): `overlays` (image/logo/watermark, text, blur/pixelate), `color` (plan or per segment: brightness, contrast, saturation, gamma, temperature, LUT + strength, denoise, sharpen), segment `stabilize`, `audio.music.duck`, `audio.sfx`.

## Motion graphics

| Command | Purpose | Key options |
|---|---|---|
| `compose <project> <name>` | Render `compositions/<name>.json` with Remotion; QC (duration, size, alpha) | `--still 1,4.5` (PNG frames for review), `--preview` (half size, `renders/compositions/`), `--hq` (full quality with motion blur and all 3D samples, same folder, no approval), `--yes` (final, `output/compositions/`), `--plan-only`, `--import [--id x]` (register final as media) |

Transparent compositions (`"transparent": true`) render as ProRes 4444 `.mov` with alpha and are placed over footage with a plan overlay `{"type": "video", "file": "output/compositions/x.mov", "start": 12.5}`. Interactive editing of the components: `npm run studio` in `remotion/` opens Remotion Studio in the browser.

## Footage tools with local AI

Models and tools are downloaded once from their official releases, checked against a pinned SHA-256 and kept in `.cache/ai/`. No footage leaves the computer.

| Command | Purpose | Key options |
|---|---|---|
| `matte <project> [media]` | Cut the person out without a green screen -> `intermediates/cutouts/*.mov` (alpha), for `ftBehind` scenes and overlays | `--start`, `--end`, `--fine` (better edges, many times slower), `--only x,y,w,h` (one part of the picture), `--name` |
| `track <project> [media]` | Follow a thing through a clip -> `analysis/track/*.json`, for `ftTrack` scenes | `--at` and `--box x,y,w,h` (required, 0..1), `--start`, `--end`, `--name` |
| `enhance <project> [media]` | Slow motion, higher frame rate or enlargement -> `intermediates/enhanced/*.mp4` (needs a Vulkan GPU) | one of `--slow 2/4/8`, `--fps 50/60`, `--upscale 2/3/4`; `--photo`, `--strength 0.5`, `--start`, `--end`, `--name` |
| `music <project> [composition]` | Synthesized film score that follows the scenes -> `assets/music/*.m4a` | `--style cinematic/tech/uplift/playful/tension`, `--plan-only`, `--hits`, `--bpm`, `--seed`, `--duration` + `--cuts` (without a composition), `--name` |

Composition keys `motionBlur`, `finish`, `theme.backdrop`, `data` and the `cn*`, `ex*`, `dt*`, `cd*`, `ph*`, `ft*` scenes: `.claude/skills/motion-graphics/cinematic.md`.

## Quality control and maintenance

| Command | Purpose | Key options |
|---|---|---|
| `review <project> <file>` | Content scan (black, frozen picture, dead air, loudness), findings classified as expected / inherited / UNEXPECTED against the plan, review package in `renders/review/<name>/` (REPORT.md, sheet, joins, findings, subtitles, waveform) | `--freeze-min 2`, `--silence-min 1.5` |
| `clean <project>` | List (dry run) or delete regenerable files; never `source/` or `output/` | `--intermediates`, `--previews`, `--reviews`, `--all`, `--yes` |
| `apply ... --skip-existing` | Resume a batch: skip items whose final output exists and passed QC | |

Final renders build a review package automatically; `--no-review` skips it, `--review` adds one to previews. Render recovery is automatic: GPU encoder failure falls back to the CPU encoder (reported as `NOTE:`), outputs are written atomically, disk space is checked first.

## Overview

| Command | Purpose | Key options |
|---|---|---|
| `status [project]` | Projects, footage duration, outputs with QC and review verdicts, plans not rendered yet, disk use per folder | `--limit 10` |
| `detect / analyze ... --engine content|adaptive` | PySceneDetect scene detection (`--engine-threshold` on `detect`: content default 27, adaptive 3.0; lower = more cuts). `content` is the best untuned choice for screen recordings | |
| `fetch <project> <url>` | Download with yt-dlp (H.264/AAC MP4 preferred) and import as a read-only source copy; URL, title, uploader, licence stored in `project.json` | `--id`, `--max-height 1080` (0 = best), `--audio-only`, `--playlist` |
| `transcribe ... --model large-v3` | Larger Whisper model: ~2x slower, more accurate on difficult audio (accents, music) | |
| `transcribe ... --batched` | Faster batched decoding for long clean recordings; verified against VAD speech coverage and re-run sequentially if words are missing | |

## Rhythm, voice, framing, branding, viewer checks

| Command | Purpose | Key options |
|---|---|---|
| `beats <project> <audio>` | Tempo, beats, downbeats, energy, drops (cached in `analysis/audio/`) | `--grid beat/half/downbeat/bar2`, `--every 4` (cut points), `--refresh` |
| `voiceover <project> <media> --script x.txt` | Align a narration to its script blocks (Whisper + fuzzy match) -> `analysis/voiceover/<id>.align.json` | `--language az`, `--fit <composition>` (new `<name>_vo.json`: scene durations follow the narration, music ducks under it), `--lead`, `--pre`, `--tail`, `--duck` |
| `tts <project> --script x.txt` | DRAFT guide narration with an offline system voice (no Azerbaijani voice on Windows) | `--voice`, `--rate`, `--name`, `--list` |
| `autozoom <project> <events>` | Camera keys (zoom onto clicks / marked elements) from a recorder `events.json` | `--zoom 1.6`, `--hold`, `--gap`, `--lead` |
| `record-app [project]` | Record an Android device / emulator (demo status bar, rotation lock, constant 30 fps, `events.json` of taps) or an iOS simulator | `--list`, `--script scenario.py`, `--seconds`, `--package`, `--locale az`, `--serial`, `--size`, `--no-demo`, `--ios` |
| `brand <project>` | Show the brand kit (`brand.json`: colours, fonts, logo, caption style) | `--init`, `--compare` (palette distance to every other project) |
| `voice-clean <project> [media]` | Speech cleanup: rumble cut, noise reduction, pause expander, EQ, de-esser, compressor (plan-based) | `--preset light/podcast/strong`, `--highpass`, `--denoise`, `--deess`, `--compress`, render options |
| `sfx [project]` | Built-in synthesized effects (whoosh, swoosh, pop, click, ding, riser, impact, tick, ring); copies them into `assets/sfx/` | |
| `thumbnail <project> [media]` | Best-frame candidates (sharpness, exposure, colour, faces) and a designed cover | `--count`, `--pick`, `--at`, `--title`, `--subtitle`, `--emphasis`, `--badge`, `--logo brand`, `--layout`, `--format 16:9/9:16/1:1/4:5`, `--name` |
| `i18n <project> <composition>` | Language versions: `--extract az` writes a keyed spec + strings file; without it, checks missing keys and long translations | `compose ... --lang en` / `--lang all` renders `<name>-<lang>` |
| `lint <project> <plan or composition>` | Before rendering: reading speed (words/s), text size, WCAG contrast, overlays and subtitles under platform UI | `--platform tiktok/reels/shorts/all` |
| `safezone <project> <video>` | Frames with the TikTok / Reels / Shorts UI zones drawn on, plus detail found inside them | `--platform`, `--count 6` |
| `rhythm <project> <plan, composition or video>` | Shot lengths, cuts per minute, cuts per 10 s, long static shots, cuts on the beat | `--music file`, `--music-start`, `--threshold` |

Plan blocks: `"beat_sync": {"file", "grid", "max_shift"}` snaps cuts to the music; `"reframe": {"mode": "smart", "subject": "auto/face/motion"}` follows the subject when going vertical; segment `"autozoom": true` (or `{"events": ...}`) zooms onto recorded clicks; `audio.voiceover`, `audio.voice` (cleanup preset), `audio.auto_sfx: {"transitions": "whoosh", "cuts": "tick"}`; subtitle style `"animation": "highlight/pop/karaoke/reveal"`, `"words_per_cue"`, `"uppercase"` (Azerbaijani-aware). Compositions: `"beatSync"`, `"sfx"`, `"voiceover"`, `"i18n"`, scene `"autoCam"` (device / pane), and the `thumb` scene. A project `brand.json` supplies theme, caption style, text font and `"brand:logo"` unless a plan sets `"brand": false`. Vertical review packages add `safezones.jpg`, and every REPORT.md has a Rhythm section.

## Execution policy
`studio.config.json` -> `execution_policy.final_render`: `ask` (default) means final renders into `output/` are refused unless `--yes` is passed; Claude passes it only after you approve the plan. Set to `auto` to skip. Previews and analysis always run.

Exit code 0 on success, 1 with `ERROR: ...` on a handled failure (including QC failure and missing approval).

## Tests
`uv run python -m unittest discover -s tests -v` (uses a temporary projects folder; generates its own synthetic test clip).
