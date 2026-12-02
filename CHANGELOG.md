# Changelog

## Unreleased

- **Motion graphics**: playground scenes for playful consumer-app promos (`pgHook` mini chat opener, `pgClip` tilted floating screens with sticker captions, `pgWall` several screens at once, `pgScore` animated score ring, `pgEnd` store end card) and a `bubble` transition.

## 1.0.0 - first public release

- **Foundation**: projects with read-only source copies, FFprobe metadata, scene / silence / black / loudness detection, frame extraction, labeled contact sheets, encoder probe (`studio doctor`), source-protection hook for Claude Code.
- **Editing**: JSON edit plans with validation and timeline view; trim, cut, keep, merge with xfade transitions, speed, crop, reframe (fit / crop / blurred background), fades; export profiles (YouTube, 4K, Shorts, square, ProRes, WebM, source); automatic QC; approval gate for final renders; auto-versioned outputs.
- **Speech**: faster-whisper transcription with GPU float16 or CPU int8, compact transcript view, glossary, corrected-subtitle workflow, styled burn-in and soft tracks, subtitles remapped through cuts, silence cutting by level or by speech, AI-assisted segment selection.
- **Advanced editing**: music mixing with speech-region ducking, sound effects, logos, text, blur / pixelate regions, color correction, 3D LUTs, denoise, sharpen, vid.stab stabilization with adaptive zoom, logo / text cleanup, film look, edit templates and batch processing.
- **Motion graphics**: Remotion compositions (titles, kinetic text, lower thirds, bullets, charts, slideshows, device / browser frames for app promos, briefing scenes, snow loop), `--still` previews, transparent ProRes 4444 overlays. Briefing scenes take their HUD label, stripe colours and pulse line from the theme (`label`, `stripe`, `trace`). The README demo is itself a studio composition (`docs/media/demo.composition.json`).
- **Web app footage**: `tools/web-recorder` (Playwright + Chrome screencast, fake cursor, 30 fps MP4).
- **Quality control**: black / freeze / dead-air scans classified as expected, inherited or unexpected against the plan; review packages with frames at every cut, findings and subtitle checks; GPU encoder failure falls back to CPU; failed renders leave no files; disk-space guard; `studio clean`.
- **Performance**: single-decoder groups for many-cut renders (150 cuts: 10.1 GB -> 0.57 GB RAM, 31 % faster), NVDEC for >= 1440p sources, frame-exact A/V sync at every cut.
