---
name: video-audio
description: Audio work on videos in the Video Studio - extract the soundtrack, normalize loudness (EBU R128, two-pass) without re-encoding video, replace the audio, mix background music under it, mute, per-segment volume and audio fades. Use for "too quiet", "extract audio", "add music", "replace sound", "remove sound", "normalize".
argument-hint: "<project> [media] <audio task>"
---

# Audio

| Task | Command |
|---|---|
| Measure loudness | `uv run studio detect <p> [id] --only loudness` |
| Normalize (video copied untouched) | `uv run studio normalize <p> [id] --lufs -14 [--tp -1.5]` |
| Extract | `uv run studio audio-extract <p> [id] --format wav|flac|mp3|m4a|opus [--start --end]` |
| Replace soundtrack | `uv run studio audio-replace <p> [id] --audio assets/voice.wav [--audio-start 2.5]` |
| Add music under original | `uv run studio audio-replace <p> [id] --audio assets/music.mp3 --mix -18` |
| Mute | plan `"audio": {"mute": true}` |

Plan keys (`audio` block): `normalize` (LUFS), `fade_in`, `fade_out`, `mute`, `replace {file, start, volume_db}`, `music {file, volume_db, start, loop, duck}`, `sfx [{file, at, volume_db}]`. Per segment: `volume_db`, `mute`.

### Ducking (music under speech)
`"music": {"file": "assets/bg.mp3", "volume_db": -14, "duck": true}` or `"duck": {"amount_db": -12, "attack": 0.25, "release": 0.6, "gap": 0.8}`.
Speech regions come from the media's transcript word timings (run `studio transcribe` first for best results) or, without a transcript, from silence analysis; they are mapped through cuts/speed onto the output timeline and the music gets a smooth gain envelope (verified: -12 dB under speech, full level in pauses). Pauses shorter than `gap` stay ducked to avoid pumping.

### Sound effects
`"sfx": [{"file": "assets/whoosh.wav", "at": 3.2, "volume_db": -6}]`: `at` is on the output timeline (align with a cut or overlay start).
Built-in effects (`uv run studio sfx <p>` lists and copies them): `"auto_sfx": {"transitions": "whoosh", "cuts": "tick", "volume_db": -12}` places one on every join, peaking on the cut. They are synthesized: tell the user to listen.

### Voice cleanup
`uv run studio voice-clean <p> [id] --preset light|podcast|strong` or plan `"audio": {"voice": "podcast"}` (rumble high-pass, adaptive noise reduction, pause expander, EQ, de-esser, compressor; loudness normalization still runs after). Use `light` on clean recordings; `strong` can sound processed.

### Narration and beats
- `"voiceover": {"file": "assets/vo.wav", "at": 0.5, "volume_db": 0}` mixes a narration; music ducks under it when `duck` is on.
- `uv run studio beats <p> assets/music.mp3` gives tempo and beats; a plan `"beat_sync": {"grid": "downbeat", "max_shift": 0.25}` moves cuts onto them.
- `uv run studio tts <p> --script vo.txt` is only a DRAFT guide track (no Azerbaijani voice): the real narration should be recorded.

Targets: YouTube / Shorts / Instagram -14 LUFS; podcasts -16; broadcast -23. True peak ceiling -1.5 dBTP.

Notes
- Audio files must be inside the project (put them in `projects/<p>/assets/`) or in `input/`.
- Music loops automatically to cover the video and is trimmed to its length; without ducking, -18 to -22 dB keeps speech intelligible; with ducking, -12 to -16 dB base level works.
- Normalization is two-pass loudnorm (measure, then linear gain); QC verifies the result within 1 LU.
- Speed changes keep pitch (atempo).
