# Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `h264_nvenc ... Driver does not support the required nvenc API version` | NVIDIA driver older than 551.76. Update the driver, then `uv run studio doctor --refresh`. Until then QSV/libx264 are used automatically. |
| `'ffmpeg' not found on PATH` | Install FFmpeg (see `docs/INSTALLATION.md`), make sure its `bin` folder is on `PATH` and restart the terminal. |
| `Project 'x' not found` | `uv run studio list`; names are case-sensitive folder names under `projects/`. |
| `Project has several media files; specify one of: ...` | Pass the media id as the second argument. |
| Too many / too few scenes | `uv run studio detect <p> <id> --only scenes --threshold 6` (more) or `20` (fewer). Fades and slow dissolves score low; lower the threshold. |
| Silence not detected in noisy audio | Raise the floor: `--noise -28`. |
| Outputs named `_v2`, `_v3` | By design: the Studio never overwrites files. Delete old renders yourself if you want. |
| Cannot delete a file in `source/` | Imported copies are read-only by design. Delete the whole project folder manually if you really want it gone. |
| Testing the hook from PowerShell gives wrong results | PowerShell 5.1 mangles JSON piped to native programs. Use `uv run python -m unittest tests.test_hook`. |
| `Final render needs approval` | Policy `final_render: ask` in `studio.config.json`. Review the plan, then add `--yes`, or use `--preview`. |
| `Plan validation failed` | All problems are listed at once (ranges beyond duration, bad transition length, unknown media/profile, assets outside the project). Fix the plan JSON and run `studio plan` again. |
| `Render finished but QC failed` | Open `<output>.qc.json`; failed checks are marked. The FFmpeg commands are in `logs/commands.log`, the filter graph in `intermediates/<name>_graph.txt`. Re-render with `--keep-intermediate` to inspect stage 1. |
| Output frame rate wrong / VFR | Profiles force constant fps (`fps` filter). For `source`-type profiles fps is the source fps snapped to a standard rate; override with `--fps 30`. |
| Audio drifts after a speed change | Should not happen (atempo + exact padding). If it does, report the plan; check `--graph` output. |
| Need maximum compression quality | `--encoder cpu` (x264/x265 medium preset) instead of NVENC. |
| `No speech detected` | VAD found no speech (music/UI audio). If speech is very quiet: `--no-vad`. |
| Azerbaijani detected as Turkish | Always pass `--language az` for Azerbaijani. |
| Wrong spelling of names | Add them to `projects/<p>/subtitles/glossary.json`; re-transcribe or fix the SRT. |
| `GPU load failed ... falling back to CPU` | Another app is using VRAM, or CUDA DLLs failed to load. Close GPU-heavy apps; try `--compute-type int8_float16` (less VRAM). CPU works but is several times slower. |
| `nvidia-cublas-cu12 ... doesn't have a wheel for the current platform` | cuBLAS 12.9+ has no Windows wheel; keep the `<12.9` pin in `pyproject.toml`. |
| Subtitles missing after cuts | Cues are remapped from the source timeline; cues fully inside removed ranges are dropped by design. Check the `.srt` written next to the output. |
| Subtitle glyphs wrong | Burn-in uses the system font folder (Windows `Fonts`, macOS `/System/Library/Fonts`, Linux fontconfig); pick a font with Azerbaijani/Cyrillic coverage (Segoe UI, Arial, Noto Sans). |
| Black borders after stabilization | Use `"zoom": "auto"` (default) or raise a fixed zoom. Very strong shake needs more zoom. |
| Stabilization barely helps | vid.stab needs texture to track; flat walls, sky and repeating patterns track poorly. Raise `smoothing` for a steadier path. |
| Music not ducked | Ducking needs speech regions: transcribe the media, or check silence detection finds the speech (`studio detect --only silence`). Muted/no-audio media gives no regions. |
| Music pumps between words | Increase `duck.gap` (default 0.8 s) so short pauses stay ducked. |
| Overlay in the wrong place | Positions/sizes are fractions of the OUTPUT frame; times are OUTPUT timeline. Check a preview frame. |
| `Template variable 'x' has no value` | Pass `--var x=...` or add a default in the template's `vars`. |
| Batch exits with code 1 | Some items failed; see `logs/batch_<template>_<time>.json` for each error. |
| `Remotion is not installed` | Run `npm install` in `remotion/`. |
| `Remotion failed` | The last lines of Remotion's output are shown. Check the spec with `studio compose ... --plan-only`; type-check components with `npx tsc --noEmit` in `remotion/`. |
| Composition asset not found / must be inside the project | Remotion can only read files inside the project folder; copy logos/images/music to `projects/<p>/assets/`. |
| Text overflows in a composition | Shorten the text, split into `\n` rows, or use `text` with a smaller `size`; always check `--still` frames. |
| `... is not valid JSON` | Fix the syntax; a UTF-8 BOM is fine. |
| `timestamps: ... duplicate frame timestamps` | Present in many phone and messenger files. Stream-copying operations (`normalize`) keep them; any edit plan / `convert` produces a clean constant-frame-rate file. |
| Loudness below target on spiky audio | Handled automatically (gain + limiter + correction). If QC still fails, the audio may be mostly silence or clicks; check `studio detect --only loudness`. |
| Review verdict CHECK | Open `renders/review/<name>/REPORT.md`; each UNEXPECTED finding has a time range and reason; `findings.jpg` shows a frame inside it. |
| Frozen-picture findings in screen recordings | Static app screens are real freezes; they are classified `inherited` when the source is static too. Raise `--freeze-min` to report only long ones. |
| `NOTE: h264_nvenc failed ... re-rendered with libx264` | The GPU encoder failed at runtime (driver/VRAM); the CPU result is fine but slower. Run `studio doctor --refresh` if it keeps happening. |
| `Not enough disk space` | `studio clean <p> --all` (dry run first) or free space on the drive. |
| A batch stopped halfway | Fix the cause from the batch report, then rerun the same `apply` command with `--skip-existing`. |
| `WARNING: batched decoding covered only N% ...` | Expected safety behaviour: batched Whisper missed speech, the clip was re-transcribed sequentially (slower, complete). |
| Song lyrics transcribed badly | Whisper is trained on speech; vocals over music are much less reliable. Check low-confidence words (`studio transcript --words`), correct by hand, or try `--model large-v3`. |
| `NOTE: GPU decoding failed ... decoded on the CPU` | NVDEC could not decode that source; the render completed with CPU decoding. |
| Safety hook blocks a command that only reads a source file | The hook is deliberately conservative: a shell command mentioning `source/` or `input/` together with any write verb (Out-File, >, Set-Content...) is denied. Split the command, or write helper scripts with the file tool. |
| Scene detection misses UI changes in app recordings | `--engine content` (PySceneDetect) or `--threshold 5`. |
| `studio fetch` fails with `Download failed` | Sites change often: update yt-dlp (`uv lock --upgrade-package yt-dlp`, then `uv sync`). Private/age-restricted videos need cookies, which the studio does not handle. |
| Analysis is slow on 4K HEVC | Detection uses CUDA decode when the probe passes; check `studio doctor`. Large files are decoded once for all detectors. |
