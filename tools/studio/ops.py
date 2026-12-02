"""Quick operations. Most build an edit plan (saved to edit-plans/) and render it, so every
result is reproducible. Audio extract and normalize are direct stream operations."""

from __future__ import annotations

from . import ffmpeg
from .analyze import load_metadata
from .project import Media, Project, StudioError, slug
from .render import fit_loudness, measure_loudness
from .timeutil import parse_time


def parse_ranges(text: str) -> list[tuple[float, float]]:
    """'0-1.8, 0:47.4-0:47.8' -> [(0, 1.8), (47.4, 47.8)]"""
    out = []
    for part in filter(None, (p.strip() for p in text.split(","))):
        if "-" not in part:
            raise StudioError(f"Range {part!r} must look like start-end")
        a, b = part.split("-", 1)
        a, b = parse_time(a), parse_time(b)
        if b <= a:
            raise StudioError(f"Range {part!r}: end must be after start")
        out.append((a, b))
    return sorted(out)


def keep_from_removals(duration: float, remove: list[tuple[float, float]], min_len: float = 0.04) -> list[tuple[float, float]]:
    keep, t = [], 0.0
    for a, b in remove:
        if a - t >= min_len:
            keep.append((t, min(a, duration)))
        t = max(t, b)
    if duration - t >= min_len:
        keep.append((t, duration))
    if not keep:
        raise StudioError("Nothing left after removing those ranges")
    return keep


def base_plan(name: str, profile: str, segments: list[dict], *, reframe: str | None = None, fade: float | None = None,
              normalize: float | None | bool = None, crop: dict | None = None) -> dict:
    plan: dict = {"version": 1, "name": name, "profile": profile, "segments": segments}
    if reframe:
        plan["reframe"] = {"mode": reframe}
    if crop:
        plan["crop"] = crop
    if fade:
        plan["video"] = {"fade_in": fade, "fade_out": fade}
        plan["audio"] = {"fade_in": min(fade, 0.5), "fade_out": fade}
    if normalize is False:
        plan.setdefault("audio", {})["normalize"] = None
    elif isinstance(normalize, (int, float)) and normalize is not True:
        plan.setdefault("audio", {})["normalize"] = float(normalize)
    return plan


def seg(m: Media, a: float, b: float | None, **kw) -> dict:
    d = {"media": m.id, "start": round(a, 3), "end": None if b is None else round(b, 3)}
    d.update({k: v for k, v in kw.items() if v is not None})
    return d


def trim_segments(m: Media, start: float, end: float | None) -> list[dict]:
    return [seg(m, start, end)]


def cut_segments(project: Project, m: Media, remove: str) -> list[dict]:
    dur = load_metadata(project, m)["duration"]
    return [seg(m, a, b) for a, b in keep_from_removals(dur, parse_ranges(remove))]


def keep_segments(m: Media, keep: str) -> list[dict]:
    return [seg(m, a, b) for a, b in parse_ranges(keep)]


def speed_segments(project: Project, m: Media, factor: float, rng: str | None) -> list[dict]:
    dur = load_metadata(project, m)["duration"]
    if not rng:
        return [seg(m, 0, None, speed=factor)]
    ranges = parse_ranges(rng)
    if len(ranges) != 1:
        raise StudioError("--range takes exactly one start-end range")
    a, b = ranges[0]
    out = []
    if a > 0.04:
        out.append(seg(m, 0, a))
    out.append(seg(m, a, min(b, dur), speed=factor))
    if dur - b > 0.04:
        out.append(seg(m, b, None))
    return out


def merge_segments(project: Project, ids: list[str], transition: str | None) -> list[dict]:
    segs = []
    tr = None
    if transition and transition != "cut":
        kind, _, d = transition.partition(":")
        tr = {"type": kind, "duration": float(d or 0.5)}
    for i, ref in enumerate(ids):
        m = project.media(ref)
        s = seg(m, 0, None)
        if i and tr:
            s["transition"] = tr
        segs.append(s)
    return segs


def merge_ranges(ranges: list[tuple[float, float]], max_gap: float) -> list[tuple[float, float]]:
    out: list[list[float]] = []
    for a, b in sorted(ranges):
        if out and a - out[-1][1] <= max_gap:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return [(a, b) for a, b in out]


def silence_keep_ranges(project: Project, m: Media, *, noise_db: float = -30, min_silence: float = 0.5,
                        pad: float = 0.15, speech: bool = False, language: str | None = None,
                        min_keep: float = 0.3) -> tuple[list[tuple[float, float]], dict]:
    """Ranges to keep after removing pauses longer than `min_silence` (keeping `pad` seconds around speech).

    speech=False: uses FFmpeg silencedetect (any sound counts as non-silence: music, noise).
    speech=True:  uses transcript word timings (only speech counts; cuts music-only parts too).
    """
    from . import analyze
    dur = load_metadata(project, m)["duration"]
    if speech:
        from .transcribe import load_transcript
        tr = load_transcript(project, m, language)
        words = [(w["start"], w["end"]) for s in tr["segments"] for w in s.get("words", [])]
        if not words:
            raise StudioError("Transcript has no words; cannot cut by speech")
        spans = merge_ranges(words, min_silence)
        keep = [(max(0.0, a - pad), min(dur, b + pad)) for a, b in spans]
        source = f"transcript ({tr.get('model')}, {tr.get('language')})"
    else:
        det = analyze.detect(project, m, want=("silence",), noise_db=noise_db, silence_min=min_silence)
        removes = []
        for s in det.get("silence", []):
            a = s["start"] + (pad if s["start"] > 0.01 else 0)
            b = s["end"] - (pad if s["end"] < dur - 0.01 else 0)
            if b - a > 0.05:
                removes.append((a, b))
        keep = keep_from_removals(dur, removes) if removes else [(0.0, dur)]
        source = f"silencedetect noise={noise_db}dB min={min_silence}s"
    keep = [r for r in merge_ranges(keep, 0.0) if r[1] - r[0] >= min_keep]
    if not keep:
        raise StudioError("Everything would be removed; adjust --noise / --min")
    kept = sum(b - a for a, b in keep)
    stats = {"source": source, "original": round(dur, 3), "kept": round(kept, 3), "removed": round(dur - kept, 3),
             "segments": len(keep)}
    return keep, stats


# ---------------- direct operations ----------------
AUDIO_FORMATS = {
    "wav": ["-c:a", "pcm_s16le"], "flac": ["-c:a", "flac"], "mp3": ["-c:a", "libmp3lame", "-q:a", "2"],
    "m4a": ["-c:a", "aac", "-b:a", "192k"], "opus": ["-c:a", "libopus", "-b:a", "128k"],
}


def audio_extract(project: Project, m: Media, fmt: str = "wav", start: float | None = None,
                  end: float | None = None) -> str:
    meta = load_metadata(project, m)
    if not meta["audio"]:
        raise StudioError(f"'{m.id}' has no audio stream")
    if fmt not in AUDIO_FORMATS:
        raise StudioError(f"Format must be one of {', '.join(AUDIO_FORMATS)}")
    out = project.out_path("output", f"{m.id}_audio.{fmt}")
    rng = []
    if start:
        rng += ["-ss", f"{start:.3f}"]
    if end:
        rng += ["-to", f"{end:.3f}"]
    ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", *rng, "-i", str(m.path), "-vn",
                "-map", "0:a:0", *AUDIO_FORMATS[fmt], str(out)], log=project.log)
    project.record("audio-extract", media=m.id, output=str(out.relative_to(project.dir)))
    return str(out)


def normalize(project: Project, m: Media, target: float = -14.0, tp: float = -1.5) -> tuple[str, dict]:
    """Two-pass EBU R128 loudness normalization; video stream is copied untouched."""
    meta = load_metadata(project, m)
    if not meta["audio"]:
        raise StudioError(f"'{m.id}' has no audio stream")
    measured = measure_loudness(m.path, project.log)
    ext = m.path.suffix.lower() if m.path.suffix.lower() in (".mp4", ".mov", ".mkv", ".m4a") else ".mp4"
    out = project.out_path("output", f"{slug(m.id)}_norm{ext}")

    def mux(af: list[str], dst) -> None:  # -y only ever touches our own temp file in intermediates/
        ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", str(m.path),
                    "-map", "0:v:0?", "-map", "0:a:0", "-c:v", "copy", *af,
                    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(dst)], log=project.log)

    fit_loudness(mux, measured, target, project.out_path("intermediates", f"{slug(m.id)}_norm_tmp{ext}"), out, tp)
    project.record("normalize", media=m.id, target=target, output=str(out.relative_to(project.dir)))
    return str(out), measured
