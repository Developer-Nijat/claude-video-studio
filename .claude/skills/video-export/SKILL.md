---
name: video-export
description: Export or convert videos in the Video Studio with profiles (YouTube 1080p, YouTube 4K, Shorts/TikTok/Reels 9:16, square 1:1, ProRes master, WebM, source) - including aspect ratio reframing (fit/pad, crop, blurred background), resolution, fps, codec and quality overrides, and output QC. Use for "make it vertical", "export for YouTube/Instagram/TikTok", "convert to ...", "compress", or "check this file".
argument-hint: "<project> [media] <target platform or format>"
---

# Export, reframe, convert

## Profiles
`uv run studio profiles` lists them (files in `profiles/*.json`, editable):

| Profile | Size | Notes |
|---|---|---|
| youtube | 1920x1080 | H.264, source fps, -14 LUFS, fit |
| youtube-4k | 3840x2160 | HEVC (use `--vcodec h264` for max compatibility) |
| shorts | 1080x1920 | 30 fps, blur reframe, -14 LUFS |
| square | 1080x1080 | 30 fps, blur reframe |
| source | source size | H.264 quality 18, no loudness change |
| prores | source size | ProRes 422 HQ + PCM .mov editing master |
| webm | source size | VP9 + Opus |

## Commands
- Reframe: `uv run studio reframe <p> [id] --profile shorts --reframe blur|fit|crop|stretch`
  - `crop` fills the frame (cuts edges); steer it with a plan `"reframe": {"mode": "crop", "focus_x": 0.3}` (0 = left, 1 = right).
  - `--crop 576x1024x0x136` crops the source first (W x H x X x Y).
  - For UI / screen recordings prefer `blur` or `fit` (cropping cuts interface elements).
  - `--reframe smart` (plan `"reframe": {"mode": "smart", "subject": "auto|face|motion"}`) moves the crop to follow faces or motion; check `joins.jpg` / frames that the subject stays in frame.
  - Vertical deliverables: `uv run studio safezone <p> <render>` and READ the sheet.
- Convert / compress: `uv run studio convert <p> [id] --profile youtube [--quality 23] [--vcodec hevc]`
  Lower quality number = better/larger (CRF-like). HEVC halves size at the same quality.
- Custom: any profile plus `--width --height --fps --quality --vcodec --encoder cpu|gpu|<name>`.
- Encoder: `auto` uses NVENC when the probe passes (fast), `--encoder cpu` uses x264/x265 (slower, best compression).
- QC any file: `uv run studio qc <p> output/x.mp4 --width 1080 --height 1920 --fps 30 --lufs -14 --audio`

Always `--preview` first for long renders, check frames, then final with `--yes` after the user approves.
