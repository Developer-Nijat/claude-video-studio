# Changelog

## Unreleased

- **Motion graphics**: "Dialer" AI call-centre scenes on a dark control-room backdrop (`dlHook` voice waveform opener with a call timer, `dlScreen` flat full-page web app recording in a monitor frame with ticked points, `dlAiCall` one AI call and its result card filling fact by fact, `dlOutcomes` AI results branching to board stages, `dlFlow` pipelines with rule labels on the arrows, `dlStats` counters, `dlTypes` campaign types, `dlFunnel` call bars with an aside stat, `dlEnd` logo lockup that fades to the bare backdrop for seamless loops).
- **Motion graphics**: "EMS route" scenes for back-office product promos (`emOpen` headline over a route that draws itself, `emScreen` flat full-page web app recording with ledger notes that get ticked, `emSplit` gross -> deductions -> net picture, `emSteps` request status steps with a travelling token, `emWord` ledger-line beat, `emEnd` product mark and maker logo that fades to bare paper for seamless loops). Every scene can carry the same `rail` (stops, `at`, `from`): a route line along the bottom whose marker travels from stop to stop.
- **Motion graphics**: OmniCloud contact-centre scenes for SaaS product promos (`ocHook` channel icons converging into one inbox, `ocScreen` web app recording in a tilted window with ringing `pulse` rings and `autoCam`, `ocWord` one-line beat, `ocEnd` logo and event card that fades to the bare backdrop for seamless loops).
- **Motion graphics**: OmniCloud explainer diagrams (`ocFlow` channels -> hub -> AI / operator with moving messages, `oc360` customer card fed by its data sources, `ocLifecycle` ticket status steps with an SLA ring, `ocHandoff` AI hand-off rule firing) and a `web` channel icon.
- **Sound effects**: `ring`, a synthesized phone ring (two trilled 440+480 Hz bursts) for incoming-call moments.
- **Motion graphics**: "Sprint Pulse" editorial scenes for brand-led B2B promos (`spOpen` headline with a hand-drawn loop around a phrase, `spTimeline`, `spStats` counters, `spSite` website footage in a browser window, `spVoice` live waveform with a typed dialogue, `spEvent` event card with a drawn numeral, `spTalk` agenda slot, `spEnd` logo end card with a turning seal), a `sweep` transition, and `theme.fontFiles` to load web fonts from the project before rendering.
- **Music**: `tools/music/ambient.py` synthesizes soft background tracks with numpy (presets `calm`, `glass`, `drift`; `--hit` places a resolving chord at the end card). No samples, no licences.
- **Motion graphics**: playground scenes for playful consumer-app promos (`pgHook` mini chat opener, `pgClip` tilted floating screens with sticker captions, `pgWall` several screens at once, `pgScore` animated score ring, `pgEnd` store end card) and a `bubble` transition.
- **Beat sync**: `studio beats` (tempo, beats, downbeats, energy, drops); plans snap cuts with `beat_sync`, compositions snap scene changes with `beatSync` and can pulse on the beat.
- **Voiceover**: `studio voiceover` aligns a narration to its script and fits a composition to it (scene durations follow the voice, music ducks under it); `studio tts` makes a draft guide track.
- **Animated captions**: word-by-word `highlight`, `pop`, `karaoke` and `reveal` subtitles from Whisper word timings, re-chunked to N words per cue, Azerbaijani-aware uppercase.
- **Smart reframe**: `reframe.mode = "smart"` follows faces (YuNet, downloaded once and hash-checked) or motion with a smoothed, dead-zoned crop path.
- **Auto zoom**: the web recorder logs clicks, scrolls and `mark()` focus events; segment `autozoom` and composition `autoCam` zoom onto them.
- **Brand kit**: `brand.json` per project (colours, fonts, logo, caption style) used by plans and compositions; `studio brand --compare` warns when two projects look alike.
- **Voice cleanup**: `studio voice-clean` and `audio.voice` presets (light, podcast, strong).
- **Sound effects**: built-in synthesized library and automatic placement on cuts and transitions (`auto_sfx`, composition `sfx`).
- **Thumbnails**: `studio thumbnail` ranks frames and renders designed covers in 16:9, 9:16, 1:1 and 4:5.
- **Language versions**: keyed compositions with a strings file; `compose --lang all`, `studio i18n`.
- **App recording**: `studio record-app` for Android devices / emulators (demo status bar, rotation lock, chunked past the 180 s limit, variable frame rate converted to constant 30 fps with static stretches kept) and iOS simulators.
- **Viewer checks**: `studio lint` (reading speed, text size, contrast, platform UI zones), `studio safezone`, `studio rhythm`; review packages add a rhythm section and, for vertical videos, a safe-zone sheet.

## 1.0.0 - first public release

- **Foundation**: projects with read-only source copies, FFprobe metadata, scene / silence / black / loudness detection, frame extraction, labeled contact sheets, encoder probe (`studio doctor`), source-protection hook for Claude Code.
- **Editing**: JSON edit plans with validation and timeline view; trim, cut, keep, merge with xfade transitions, speed, crop, reframe (fit / crop / blurred background), fades; export profiles (YouTube, 4K, Shorts, square, ProRes, WebM, source); automatic QC; approval gate for final renders; auto-versioned outputs.
- **Speech**: faster-whisper transcription with GPU float16 or CPU int8, compact transcript view, glossary, corrected-subtitle workflow, styled burn-in and soft tracks, subtitles remapped through cuts, silence cutting by level or by speech, AI-assisted segment selection.
- **Advanced editing**: music mixing with speech-region ducking, sound effects, logos, text, blur / pixelate regions, color correction, 3D LUTs, denoise, sharpen, vid.stab stabilization with adaptive zoom, logo / text cleanup, film look, edit templates and batch processing.
- **Motion graphics**: Remotion compositions (titles, kinetic text, lower thirds, bullets, charts, slideshows, device / browser frames for app promos, briefing scenes, snow loop), `--still` previews, transparent ProRes 4444 overlays. Briefing scenes take their HUD label, stripe colours and pulse line from the theme (`label`, `stripe`, `trace`). The README demo is itself a studio composition (`docs/media/demo.composition.json`).
- **Web app footage**: `tools/web-recorder` (Playwright + Chrome screencast, fake cursor, 30 fps MP4).
- **Quality control**: black / freeze / dead-air scans classified as expected, inherited or unexpected against the plan; review packages with frames at every cut, findings and subtitle checks; GPU encoder failure falls back to CPU; failed renders leave no files; disk-space guard; `studio clean`.
- **Performance**: single-decoder groups for many-cut renders (150 cuts: 10.1 GB -> 0.57 GB RAM, 31 % faster), NVDEC for >= 1440p sources, frame-exact A/V sync at every cut.
