# Claude Video Studio

![Claude Video Studio demo](docs/media/demo.gif)

**A local-first video editing studio you drive by talking to [Claude Code](https://claude.com/claude-code).**
Claude acts as director and editor; a deterministic CLI (`studio`) does the real work with FFmpeg, Whisper and Remotion. Your footage never leaves your machine, originals are never touched, and every edit is a reviewable JSON plan.

> No generative AI video. It edits real footage: cuts, subtitles, audio, color, overlays, motion graphics and QC.

[Azərbaycan dilində README](README.az.md)

## What it can do

| Area | Examples |
|---|---|
| Analysis | Metadata, scene cuts, silence, black frames, loudness, one labeled contact sheet per clip (token-cheap review for Claude) |
| Editing | Trim, cut, keep ranges, merge with transitions, speed ramps, crop, fades, reframing 16:9 <-> 9:16 (fit / crop / blurred background / smart crop that follows faces or motion), cuts snapped to the music beat |
| Speech | Local Whisper transcription (~100 languages, tuned for Azerbaijani, English, Russian), subtitle correction, glossary, burn-in or soft tracks, silence cutting by speech, word-by-word animated captions (highlight, pop, karaoke, reveal) |
| AI selection | Highlights, Shorts from long videos, story edits from transcript + scenes + frames |
| Audio | EBU R128 loudness normalization, music mixing with speech ducking, voice cleanup presets, beat detection, built-in sound effects placed on every cut, voiceover aligned to its script, replace / mute |
| Look | Color correction, 3D LUTs, denoise, sharpen, vid.stab stabilization, film look, logo / text cleanup |
| Overlays | Logos, watermarks, text, blur / pixelate regions |
| Motion graphics | Remotion titles, kinetic text, lower thirds, charts, slideshows, app promo scenes with phone / browser frames, auto zoom onto recorded clicks, language versions (az / en / ru) from one composition, per-project brand kit, designed thumbnails |
| App footage | Scripted Playwright recordings of web apps with a fake cursor, optionally frame-exact 60 fps and 4K (`tools/web-recorder`); Android device / emulator recordings with a clean status bar and tap log (`studio record-app`), iOS simulator on macOS |
| Cinematic scenes | 3D laptops, phones, tablets and monitors playing your recordings, interfaces that come apart in layers, 3D logos, real motion blur and depth of field, living backdrops, camera dives into the screen |
| Stories and data | Explainers with characters, ranking races, line charts and maps straight from Excel, typed code and terminal scenes, photos turned into camera moves |
| Local AI for footage | Background removal without a green screen, text behind people, labels that follow things, smooth slow motion, upscaling; all on your computer |
| Film music | Synthesized score whose tempo, tension and impacts follow the scenes (`studio music`) |
| Web banners | Looping website banners from an HTML page: sharp 2x text, language versions, poster image, before / after sheet (`tools/web-banner`) |
| Export | YouTube 1080p / 4K, Shorts / Reels / TikTok, square, ProRes, WebM; GPU encoders auto-detected (NVENC, QSV) with CPU fallback |
| QC | Technical checks, black / freeze / dead-air scans classified against the plan, review package with frames at every cut; viewer checks: reading speed, text size, contrast, TikTok / Reels / Shorts safe zones, pacing (rhythm) |
| Batch | Reusable edit templates applied to whole folders |

## How it works

```
you ──> Claude Code (skills in .claude/skills) ──> uv run studio <command> ──> FFmpeg / Whisper / Remotion
                                                        │
                                        projects/<name>/  (read-only source copies, plans, renders, logs)
```

Every edit follows **plan -> review -> preview -> approve -> render**. Final renders need explicit approval, outputs are auto-versioned (`_v2`, `_v3`), never overwritten, and a safety hook stops Claude from writing to your source media.

## Requirements

| Tool | Version | Notes |
|---|---|---|
| [Claude Code](https://claude.com/claude-code) | latest | The editor you talk to |
| [FFmpeg](https://ffmpeg.org/download.html) + FFprobe | recent "full" build (libass, vid.stab, libsvtav1, libx264) | Must be on `PATH` |
| [uv](https://docs.astral.sh/uv/) | 0.11+ | Installs Python 3.13 and all Python deps into `.venv/` |
| [Node.js](https://nodejs.org/) | 20+ | Only for motion graphics (Remotion) and web recordings |
| Android SDK platform-tools (`adb`) | optional | Only for Android app recordings |
| NVIDIA GPU | optional | Faster Whisper and NVENC exports; everything works on CPU |

Windows, macOS and Linux are supported. Development and the measurements in `docs/PERFORMANCE.md` were done on Windows 11 with an RTX 3060.

## Install

```bash
git clone https://github.com/Developer-Nijat/claude-video-studio.git
cd claude-video-studio
uv sync                          # Python 3.13 + deps into .venv/
uv run studio doctor             # checks FFmpeg, encoders, GPU
cd remotion && npm install && cd ..             # optional: motion graphics
cd tools/web-recorder && npm install && cd ../.. # optional: web app recordings
```

The first transcription downloads the Whisper model (~1.5 GB) into the Hugging Face cache. Details: [`docs/INSTALLATION.md`](docs/INSTALLATION.md).

## Quick start

Put a clip in `input/videos/`, open Claude Code in this folder and ask in plain words:

```
> analyze input/videos/trip.mp4
> cut out the first 3 seconds and the shaky part around 1:10, make it a 9:16 Short with subtitles
> add a 4 second intro title "Weekend in the mountains"
```

Or drive the CLI yourself:

```bash
uv run studio new trip -d "Weekend trip vlog"
uv run studio import trip "input/videos/trip.mp4"
uv run studio analyze trip
uv run studio cut trip --remove "0-2.5,1:10-1:14" --profile shorts --plan-only   # write + review a plan
uv run studio render trip trip_cut --preview                                    # fast check
uv run studio render trip trip_cut --yes                                        # final render into output/
```

`uv run studio --help` lists every command; `uv run studio status` gives an overview of your projects.

## Skills

Claude picks these automatically from your request, or you call them as slash commands:
`/video-analyze`, `/video-edit`, `/video-export`, `/video-audio`, `/video-subtitles`, `/silence-cut`, `/video-select`, `/video-overlay`, `/video-look`, `/video-batch`, `/motion-graphics`, `/video-qc`, `/video-frames`, `/studio-project`. See [`docs/SKILLS.md`](docs/SKILLS.md).

## Documentation

- [`docs/INSTALLATION.md`](docs/INSTALLATION.md) dependencies and setup per OS
- [`docs/WORKFLOWS.md`](docs/WORKFLOWS.md) end-to-end recipes
- [`docs/COMMANDS.md`](docs/COMMANDS.md) CLI reference
- [`docs/SKILLS.md`](docs/SKILLS.md) Claude Code skills
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) design and safety model
- [`docs/TOOLS.md`](docs/TOOLS.md) external tools and why
- [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md) measured speeds
- [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md)
- [`CHANGELOG.md`](CHANGELOG.md)

## Tests

```bash
uv run python -m unittest discover -s tests
```

Tests generate synthetic media with FFmpeg. Speech tests use Windows text-to-speech and are skipped on other systems.

## Licenses

This project is released under the [MIT License](LICENSE).

Third-party tools keep their own licenses. In particular, **[Remotion](https://www.remotion.dev/license) is free for individuals and companies of up to 3 people**; larger companies need a Remotion company license to use the motion-graphics part. FFmpeg builds may be GPL. Only download (`studio fetch`) and edit footage you have the rights to.

## Contributing

Issues and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md).
