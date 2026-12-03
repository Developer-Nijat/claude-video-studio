---
name: video-subtitles
description: Transcribe speech locally with Whisper (Azerbaijani, English, Russian and ~95 other languages) and create, correct, style, burn in or embed subtitles (SRT, VTT, ASS) in the Video Studio. Use for "transcribe", "subtitles", "captions", "altyazı", "субтитры", "what does he say", fixing subtitle errors, or captioned Shorts.
argument-hint: "<project> [media] [language az|en|ru]"
---

# Transcription and subtitles

## 1. Transcribe
`uv run studio transcribe <p> [id] --language az` (omit `--language` to auto-detect; pass it for Azerbaijani, since short clips can be mis-detected as Turkish).
- Default model `large-v3-turbo` on an NVIDIA GPU (float16), CPU int8 fallback. `--model large-v3` (downloaded on first use) is ~2x slower, more accurate on difficult audio (Azerbaijani with music/accents). Compare both when confidence is low and show the user the differences.
- Singing over music is far less reliable than speech: always flag lyrics as unverified and ask the user.
- Vertical video: add `--max-line 28 --max-chars 56` for shorter caption lines.
- Writes `analysis/transcripts/<id>.<lang>.json` (segments + word timings), `subtitles/<id>.<lang>.srt` and `.vtt`.
- "No speech detected" means voice activity detection found none (music-only audio). `--no-vad` forces decoding.

## 2. Review and correct (Claude's job)
1. `uv run studio subs <p> <id>.<lang>.srt` lists cues compactly with readability issues (reading speed, line length, overlaps).
2. Low-confidence segments are listed after transcription and marked `?` in `uv run studio transcript <p> [id]`.
3. Fix spelling, names and Azerbaijani letters (ə, ğ, ı, ö, ş, ç, ü; Whisper sometimes writes Turkish forms like "ve" for "və"). Write the corrected file as a NEW name, e.g. `subtitles/<id>.az.corrected.srt`; never overwrite the original. Keep cue timings unless clearly wrong.
4. Recurring names/terms: add them to `projects/<p>/subtitles/glossary.json` (`{"wrong spelling": "Right Spelling", "_prompt_terms": ["Bələdçisi", "Şəki"]}`). The glossary is applied to future transcripts and its terms bias Whisper's spelling.
5. Different layout from the same transcript: `uv run studio subs <p> --build --media <id> --max-line 28 --max-chars 56 --suffix vertical`.

## 3. Put subtitles on video
- Whole clip: `uv run studio subtitle <p> [id] --subs subtitles/<file>.srt [--embed --sub-lang aze] [--no-burn] [--profile shorts] [--box] [--size 0.045] [--position bottom|middle|top] [--margin 0.2] [--font "Segoe UI Semibold"] [--color #FFFFFF] [--bold]`
- In any edit plan, add `"subtitles": {"file": "...srt", "media": "<id>", "burn": true, "embed": false, "language": "aze", "style": {...}}`. Cue times are on the SOURCE timeline; the renderer remaps them through cuts, speed changes and transitions automatically, and writes the remapped `.srt` next to the output.
- Burned subtitles are scaled to the output size (portrait defaults: 3.4% of height, 20% bottom margin, 28-char lines).
- Animated word-by-word captions (Shorts / Reels): `--animate pop|highlight|karaoke|reveal [--highlight #FFD400] [--words 3] [--upper]`, or style keys `animation`, `highlight`, `words_per_cue`, `uppercase`. Needs the Whisper transcript (word timings) of the media; uppercase follows Azerbaijani rules (i -> İ).
- Vertical: keep them out of the platform UI (`uv run studio lint <p> <plan>` checks margins; bottom margin >= 0.2 or position middle).

## 4. Verify
Preview, then extract frames where cues are visible (`ffmpeg`-free way: import the preview with `studio import <p> renders/x_preview.mp4 --reference` and `studio frames ... --at`) and read them to check text, glyphs and position. QC checks the subtitle track when embedding.

ISO 639-2 track codes: Azerbaijani `aze`, English `eng`, Russian `rus`, Turkish `tur`.
