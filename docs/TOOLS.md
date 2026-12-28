# External tools

| Tool | Used for | Notes |
|---|---|---|
| FFmpeg / FFprobe | All decoding, encoding, filters, detection, frame grabs | Full build recommended: libass, vidstab, zimg, rubberband, loudnorm, libsvtav1, NVENC/QSV |
| uv | Python venv + dependency management | `uv sync`, `uv run` |
| Python 3.13 (uv-managed) | Studio engine | 3.14 avoided for ML wheel compatibility |
| Pillow | Contact sheet composition | |
| faster-whisper | Transcription | `large-v3-turbo` default; `large-v3` slower but more confident on difficult audio (songs, accents) |
| PySceneDetect | Scene detection engines `content` / `adaptive` | On screen recordings, `content` with defaults matched most hand-tuned FFmpeg cuts and caught a loading-screen cut FFmpeg missed |
| Node.js + Remotion | Motion graphics | `remotion/` |
| three.js | 3D devices, layers, logos and photos with depth | MIT; drawn offline, frame by frame |
| openpyxl | Excel files as data for `dt*` scenes | MIT |
| OpenCV, onnxruntime | Tracking, matting, depth | CPU is enough |
| Depth Anything V2 Small | Depth of photos (`phDepth`) | Apache-2.0, 99 MB; the larger versions are non-commercial and not used |
| MODNet / BiRefNet lite | `studio matte` / `--fine` | Apache-2.0, 26 MB / MIT, 224 MB |
| RIFE ncnn-vulkan | `studio enhance --slow`, `--fps` | MIT; Vulkan GPU |
| Real-ESRGAN ncnn-vulkan | `studio enhance --upscale` | BSD-3; Vulkan GPU |
| Natural Earth | Built-in map (`templates/maps/`) | Public domain; place names corrected by hand |
| Playwright | Web app recordings, web banners | `tools/web-recorder/`, `tools/web-banner/` (shares the same install) |
| yt-dlp | `studio fetch` | Use it for your own published videos or footage you have rights to; downloading other people's content can break platform terms and copyright |
| Git | Version control of code/docs/config | Media and projects are ignored |

## Encoders (probed, see `uv run studio doctor`)

| Encoder | Role |
|---|---|
| libx264 / libx265 / libsvtav1 | Always available; best compression (`--encoder cpu`) |
| h264_nvenc / hevc_nvenc | Fast GPU exports and previews, auto-selected when the probe passes |
| av1_nvenc | RTX 40-series and newer only; otherwise libsvtav1 is used |
| h264_qsv / hevc_qsv | Intel Quick Sync, fast previews |
| NVDEC | Used automatically for >= 1440p sources |

## Evaluated, not included

| Tool | Verdict |
|---|---|
| HyperFrames (HTML/CSS/GSAP -> video) | Overlaps with Remotion; worth adding only for GSAP/Lottie/HTML-first animation |
| ImageMagick, MKVToolNix | FFmpeg + Pillow cover the need |
| WhisperX | PyTorch + pyannote weight not justified; faster-whisper word timestamps suffice |
| MCP servers | CLI + skills give the same capability with fewer moving parts (see ARCHITECTURE.md) |
