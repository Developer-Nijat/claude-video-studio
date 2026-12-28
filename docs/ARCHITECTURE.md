# Architecture

```
Claude Code (director)
  |  skills (.claude/skills/*)  +  CLAUDE.md rules  +  PreToolUse safety hook
  v
studio CLI  (tools/studio, run with `uv run studio`)
  project.py   projects, media registry, output-path safety, history
  ffmpeg.py    logged ffmpeg/ffprobe execution, progress reporting
  caps.py      real encoder/decoder probe, cached in .cache/caps.json
  analyze.py   metadata summary, single-pass detection (scenes, black, silence, loudness)
  frames.py    frame extraction, labeled contact sheets
  profiles.py  export profiles (profiles/*.json) + per-encoder argument mapping
  plan.py      edit plan schema, validation, review summary
  render.py    plan -> filter graph -> encode -> loudness pass -> mux -> QC
  ops.py       quick operations (trim/cut/speed/merge build plans; audio extract/normalize direct)
  qc.py        output checks (decode, duration, size, CFR fps, codec, audio, loudness)
  transcribe.py faster-whisper on CUDA (float16) with CPU int8 fallback, VAD, word timings, glossary
  subs.py      cue building from words, SRT/VTT/ASS, readability checks, styling, timeline remapping
  fx.py        color/LUT chains, vid.stab two-pass, image/blur overlays, text overlays (ASS), duck envelopes
  templates.py reusable edit templates ({{vars}}, segment rules, auto subtitles) for batch apply
  review.py    content scans classified against the plan timeline, review packages (Phase 6)
  compose.py   composition specs -> validation -> Remotion CLI (stills, preview, final, alpha) -> QC
remotion/      Remotion 4 project: one "Timeline" composition (src/Timeline.tsx) rendering a JSON spec of
               scenes (src/scenes.tsx) with @remotion/transitions; sizes relative to the frame; theme via props
  v
FFmpeg / FFprobe (+ faster-whisper, Remotion in later phases)
```

## Separation of concerns
| Stage | Artifact |
|---|---|
| Analysis | `analysis/metadata/<id>.json`, `analysis/scenes/<id>.json`, `analysis/audio/<id>.json`, contact sheets, `<id>_summary.md` |
| Decisions | Claude reads analysis + images and proposes edits |
| Plans | `edit-plans/*.json` (Phase 2): declarative, versioned, reviewed before execution |
| Execution | CLI renders plans; every command logged in `logs/commands.log` |
| QC / export | Phase 2 basic, Phase 6 full review package |

## Rendering pipeline
1. **Validate** (`plan.build`): media exists, ranges inside duration, speed 0.1-16, transitions shorter than neighbours, assets inside project or `input/`, fades fit, output name safe. All errors reported at once.
2. **Graph** (`render.build_graph`): each segment is its own input with fast accurate seek (`-ss/-t` before `-i`) so long sources are not decoded from the start. Per segment: `setpts` (speed) -> `fps` (constant frame rate, fixes VFR phone footage) -> `trim` -> optional crop -> reframe (fit/pad, crop with focus, blurred background, stretch) -> `setsar=1,format=yuv420p`. Audio: `atempo` chain (pitch kept), volume, 48 kHz stereo, padded to exact length; silent segments get `anullsrc`. Hard cuts are grouped into one `concat`; transitions use `xfade` + `acrossfade` with computed offsets. Then global fades, audio replace / music mix (`amix`, music looped), audio fades. The graph is saved to `intermediates/<name>_graph.txt`.
3. **Encode** stage 1 into a MOV intermediate (video final quality, PCM audio). MOV, not MKV: MKV's 1 ms timebase made 30 fps output VFR (found by QC, fixed).
4. **Loudness**: measure with `loudnorm`, apply linear two-pass normalization while muxing; video stream copied.
5. **QC**: `qc.check` writes `<output>.qc.json`; a failing QC makes the command exit 1.

Frame alignment: every segment is snapped to whole output frames (end moved by < half a frame), so video frame counts and audio sample lengths match exactly and no A/V drift builds up across many cuts (found while testing silence cuts, fixed). QC verifies constant frame rate from real packet timestamps.

Subtitles: cues are stored on the source timeline (what transcription produces and what Claude corrects). At render time `subs.remap` maps them through each segment (offset, speed, transition overlap), clipping cues that straddle a cut; the result is written as `<output>.srt`, burned via an ASS file (libass, sized to the output) and/or muxed as a soft track (`mov_text` in MP4/MOV, `webvtt` in WebM).

Transcription: audio is decoded by FFmpeg to 16 kHz mono in memory; faster-whisper runs with Silero VAD and word timestamps; `condition_on_previous_text=False` avoids repetition loops. Subtitle cues are built from words (split on pauses >= 0.6 s, sentence ends, 84 chars / 2 lines of 42, 6 s max, 0.8 s min).

Phase 4 graph additions:
- Per segment: `vidstabtransform` (first, on source frames; analysis pass cached in `analysis/stabilize/*.trf`) -> speed/CFR/trim/crop -> color chain (plan color merged with segment color; LUT strength via `blend`) -> reframe.
- After joins: image overlays (`-loop 1` inputs, alpha fade, `enable=between(t,..)`), blur/pixelate regions (split/crop/blur/overlay) -> subtitles ASS + text-overlay ASS (libass) -> global fades.
- Audio: music ducking is a deterministic `volume` envelope built from speech regions (transcript words, else silence analysis) remapped to the output timeline: FFmpeg's sidechain compressor was measured first and rejected (2-4 dB duck or pumping in pauses). Sound effects are delayed (`adelay`) and mixed.

Phase 5 (compositions): the studio writes the validated spec to `intermediates/<name>_props.json` and runs `npx remotion render|still src/index.ts Timeline ... --props=... --public-dir=<project dir>`, so every asset path in a spec is project-relative and nothing outside the project is readable. Opaque output: H.264 yuv420p BT.709 limited range (Remotion's default was full-range yuvj420p, fixed). Transparent output: ProRes 4444 yuva444p (alpha). Duration rule (scene durations minus transition overlaps) is implemented identically in `compose.total_seconds` and `remotion/src/shared.ts`. In edit plans, an alpha composition is a `video` overlay (setpts offset to its output start time, `overlay eof_action=pass`).

Cinematic scenes (`remotion/src/three/`): every finished frame is the average of many cheap renders with a shifted moment inside the open shutter, lens position, pixel offset and light position, which gives motion blur, depth of field, antialiasing and soft shadows in one loop. The offsets are fixed sequences, so a frame looks the same whichever browser tab draws it; `delayRender` holds a frame until all its video pictures have arrived. 2D motion blur renders only the blurred ranges in sub-frames, averages them with `tmix` and splices them into the master; `finish` is an FFmpeg pass at the end (`tools/studio/cinema.py`).

Loudness (revised in Phase 5): when the gain needed for the target would push true peaks over the ceiling, the studio applies the gain plus a peak limiter (4x oversampled) instead of loudnorm's linear mode (which silently stops short), then measures and corrects the gain up to twice. Verified on peaky app audio: -28.4 -> -14.2 LUFS, true peak -1.9 dBTP.

Concat blocks are re-clocked with `fps` before `xfade` (concat outputs a 1/1000000 timebase; xfade requires matching timebases; found when a transition followed several hard cuts).

Phase 6 (quality control):
- Every render stores its output timeline (segment -> output range, source range, speed, kind footage/composition, silent, transition) in `<output>.qc.json`; older renders are reconstructed from their saved plan.
- `qc.scan` decodes the output once: `blackdetect` + `freezedetect` (360p) and `silencedetect` + `ebur128`.
- `review.classify` maps each finding back through the timeline: plan explanations first (fades, fadeblack, motion graphics, muted segments), else a short detection on the mapped SOURCE range decides `inherited` vs `UNEXPECTED`. Boundary slivers (< 0.25 s overlap) are ignored.
- Review packages hold only images Claude can read cheaply (<= 1568 px sheets) plus REPORT.md.
- Recovery: stage-1 encode retried on the CPU encoder if a hardware encoder fails; stage-1 deleted on any failure (including Ctrl+C); final mux into `intermediates/` then atomic `os.replace` into `output/`; disk-space estimate before rendering; Remotion retried once with one browser tab; batch `--skip-existing`.

Phase 7 (optimization), all measured (see `docs/PERFORMANCE.md`):
- Single-decoder groups: consecutive hard cuts from one source with identical settings (>= 4) become one input. Video: `fps=F:start_time=0` -> `select` of frame-grid-snapped ranges (quarter-frame guards) -> `setpts=N` (the timebase is exactly 1/F; `N/F/TB` truncated 122.99999 to 122 and dropped a frame per cut). Audio: `asplit` + per-range `atrim` + concat with the same snapped ranges. 150 cuts: 10.1 GB -> 0.57 GB RAM.
- Cut-point sync: timestamps after input seeking are kept relative to the cut point (no `PTS-STARTPTS` on video; `fps start_time=0`; audio `aresample=first_pts=0`). Re-zeroing had put the picture up to one frame early at every cut since Phase 2; found by the flash/beep sync test.
- NVDEC for sources >= 1440p with CPU-decode fallback before the encoder fallback.
- Transcription: batched decoding is opt-in and guarded by a VAD speech-coverage check (union of padded word spans vs speech) with automatic sequential re-run.

Archive / repost cleanup: plan `cleanup` regions run first on raw source frames (`delogo` fill, then an optional feathered blurred patch larger than the region via split/crop/boxblur/geq-alpha/overlay); plan `look` (curves fade, vignette, temporal noise) runs on the finished frame before subtitles/text; `video` overlays accept `loop` (`-stream_loop -1 -t <rest>`); Remotion `snow` is a mathematically seamless loop (integer laps and sway periods per loop).

Output targets: final -> `output/`, `--preview` (half size, fast presets) -> `renders/`. Execution policy in `studio.config.json` gates final renders behind `--yes`.

## Safety model (three layers)
1. **Engine**: imported copies are set read-only; referenced originals are only ever read. `Project.assert_safe_output` refuses any output outside the project, inside `source/` or `input/`, or equal to a media path. `unique_path` never overwrites: it picks `_v2`, `_v3`.
2. **Hook**: `.claude/hooks/protect_sources.py` denies Write/Edit into protected folders and shell commands that combine a protected path with a destructive verb or redirect.
3. **Instructions**: `CLAUDE.md` rules (approval for destructive actions, no unverified visual claims).

## Efficiency choices
- Detection is one decode pass at 360p (scdet + blackdetect on video, silencedetect + ebur128 on audio), with CUDA decode when available and automatic CPU fallback.
- Contact sheets are capped at 1568 px (Claude's native vision size) with a grid chosen for the video's aspect ratio, so one image covers a whole video.
- Frame extraction uses input seeking (fast and frame-accurate) with 6 parallel workers and a hard frame limit.

## Why no MCP server
The CLI already gives Claude structured, deterministic operations; skills document how to use them. An MCP server would add a long-running process and another layer without new capability. Re-evaluate if a GUI or remote control is added.
