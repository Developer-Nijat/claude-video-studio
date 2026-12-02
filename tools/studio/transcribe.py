"""Local speech transcription with faster-whisper (CTranslate2), CUDA with CPU fallback.

Outputs (per media, per language):
  analysis/transcripts/<id>.<lang>.json   segments + words with timestamps, model info
  subtitles/<id>.<lang>.srt / .vtt         readable cues built from word timings
A project glossary (subtitles/glossary.json: {"wrong": "right"} + optional "_prompt_terms": [...])
is applied to the text and its terms are fed to Whisper as an initial prompt.
"""

from __future__ import annotations

import glob
import json
import os
import re
import site
import sys
import time
from pathlib import Path

from . import ffmpeg
from .analyze import load_metadata
from .project import Media, Project, StudioError

DEFAULT_MODEL = "large-v3-turbo"
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")  # Windows without Developer Mode: harmless
_dll_done = False


def _register_cuda_dlls() -> None:
    """pip NVIDIA wheels put DLLs in site-packages/nvidia/*/bin; Windows needs them registered."""
    global _dll_done
    if _dll_done or os.name != "nt":
        return
    for sp in site.getsitepackages():
        for d in glob.glob(os.path.join(sp, "nvidia", "*", "bin")):
            os.add_dll_directory(d)
            os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
    _dll_done = True


def gpu_available() -> bool:
    _register_cuda_dlls()
    try:
        import ctranslate2
        return ctranslate2.get_cuda_device_count() > 0
    except Exception:
        return False


def load_audio(path: Path, start: float | None = None, end: float | None = None):
    import numpy as np
    rng = (["-ss", f"{start:.3f}"] if start else []) + (["-to", f"{end:.3f}"] if end else [])
    cmd = [ffmpeg.which("ffmpeg"), "-hide_banner", "-loglevel", "error", "-nostdin", *rng, "-i", str(path),
           "-vn", "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"]
    import subprocess
    p = subprocess.run(cmd, capture_output=True)
    if p.returncode != 0:
        raise StudioError(f"Audio decode failed: {p.stderr.decode(errors='replace')[-300:]}")
    return np.frombuffer(p.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def load_glossary(project: Project) -> dict:
    path = project.dir / "subtitles" / "glossary.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        raise StudioError(f"{path} is not valid JSON: {e}") from None


def apply_glossary(text: str, glossary: dict) -> str:
    for wrong, right in glossary.items():
        if wrong.startswith("_"):
            continue
        text = re.sub(rf"(?<!\w){re.escape(wrong)}(?!\w)", right, text, flags=re.IGNORECASE)
    return text


# Batched decoding: 5x faster in our benchmark (156 s of speech: 8.5 s -> 1.6 s) but it silently dropped
# ~40% of the words on the same speech after AAC encoding. So it is opt-in only, and its result is accepted
# only when recognised words cover most of the speech found by VAD; otherwise we re-run sequentially.
BATCH_MIN_COVERAGE = 0.85


def speech_coverage(audio, segments: list[dict], offset: float) -> float:
    """Fraction of VAD-detected speech time that is covered by recognised words (+-0.3 s)."""
    from faster_whisper.vad import VadOptions, get_speech_timestamps
    speech = get_speech_timestamps(audio, VadOptions(min_silence_duration_ms=500))
    spans = [(c["start"] / 16000, c["end"] / 16000) for c in speech]
    total = sum(b - a for a, b in spans)
    if total <= 0:
        return 1.0
    from .ops import merge_ranges
    # union first: padded neighbouring words overlap and must not be counted twice
    words = merge_ranges([(w["start"] - offset - 0.3, w["end"] - offset + 0.3)
                          for s in segments for w in s.get("words", [])], 0.0)
    covered = 0.0
    for a, b in spans:
        for wa, wb in words:
            if wb > a and wa < b:
                covered += min(b, wb) - max(a, wa)
    return min(1.0, covered / total)


def resegment(segments: list[dict], max_words: int = 30, pause: float = 0.8) -> list[dict]:
    """Batched decoding returns ~30 s chunks; split them back into sentence-sized segments using word timings."""
    out: list[dict] = []
    for s in segments:
        words = s.get("words") or []
        if len(words) <= max_words and s["end"] - s["start"] <= 12:
            out.append(s)
            continue
        cur: list[dict] = []
        for i, w in enumerate(words):
            cur.append(w)
            nxt = words[i + 1] if i + 1 < len(words) else None
            end_sent = w["word"].strip().endswith((".", "!", "?", "…"))
            if nxt is None or end_sent or len(cur) >= max_words or nxt["start"] - w["end"] >= pause:
                out.append({"start": cur[0]["start"], "end": cur[-1]["end"], "text": "".join(x["word"] for x in cur).strip(),
                            "avg_logprob": s["avg_logprob"], "no_speech_prob": s["no_speech_prob"], "words": cur})
                cur = []
    for i, s in enumerate(out, 1):
        s["id"] = i
        ps = [w["p"] for w in s.get("words", [])]
        s["mean_word_p"] = round(sum(ps) / len(ps), 3) if ps else None
    return out


def transcribe(project: Project, m: Media, *, language: str | None = None, model: str = DEFAULT_MODEL,
               device: str = "auto", compute_type: str | None = None, beam_size: int = 5, vad: bool = True,
               prompt: str | None = None, start: float | None = None, end: float | None = None,
               batched: bool | None = None) -> dict:
    meta = load_metadata(project, m)
    if not meta["audio"]:
        raise StudioError(f"'{m.id}' has no audio stream")
    _register_cuda_dlls()
    from faster_whisper import WhisperModel

    if device == "auto":
        device = "cuda" if gpu_available() else "cpu"
    compute_type = compute_type or ("float16" if device == "cuda" else "int8")
    glossary = load_glossary(project)
    terms = glossary.get("_prompt_terms") or [v for k, v in glossary.items() if not k.startswith("_")]
    if terms and not prompt:
        prompt = ", ".join(dict.fromkeys(terms))

    t0 = time.time()
    print(f"  loading model {model} on {device} ({compute_type})...", file=sys.stderr, flush=True)
    try:
        wm = WhisperModel(model, device=device, compute_type=compute_type)
    except Exception as e:  # CUDA/DLL/VRAM problems -> CPU fallback
        if device == "cpu":
            raise StudioError(f"Could not load Whisper model: {e}") from None
        print(f"  GPU load failed ({e}); falling back to CPU int8", file=sys.stderr, flush=True)
        device, compute_type = "cpu", "int8"
        wm = WhisperModel(model, device=device, compute_type=compute_type)
    audio = load_audio(m.path, start, end)
    dur = len(audio) / 16000
    offset = start or 0.0
    batched = bool(batched)
    coverage_note = None
    if batched:
        from faster_whisper import BatchedInferencePipeline
        b_iter, b_info = BatchedInferencePipeline(wm).transcribe(
            audio, language=language, task="transcribe", beam_size=beam_size, word_timestamps=True,
            initial_prompt=prompt, batch_size=8)
        b_list = list(b_iter)
        b_segs = [{"words": [{"start": w.start + offset, "end": w.end + offset} for w in (s.words or [])]}
                  for s in b_list]
        cov = speech_coverage(audio, b_segs, offset)
        if cov < BATCH_MIN_COVERAGE:
            coverage_note = (f"batched decoding covered only {cov:.0%} of the detected speech; "
                             f"re-ran sequential decoding")
            print(f"  WARNING: {coverage_note}", file=sys.stderr, flush=True)
            batched = False
        else:
            seg_iter, info = b_list, b_info
    if not batched:
        seg_iter, info = wm.transcribe(
            audio, language=language, task="transcribe", beam_size=beam_size, word_timestamps=True,
            vad_filter=vad, vad_parameters={"min_silence_duration_ms": 500}, initial_prompt=prompt,
            condition_on_previous_text=False)
    print(f"  language: {info.language} (p={info.language_probability:.2f}), audio {dur:.1f}s",
          file=sys.stderr, flush=True)
    segments, last = [], -10
    for s in seg_iter:
        words = [{"start": round(w.start + offset, 3), "end": round(w.end + offset, 3),
                  "word": apply_glossary(w.word, glossary), "p": round(w.probability, 3)} for w in (s.words or [])]
        segments.append({"id": len(segments) + 1, "start": round(s.start + offset, 3), "end": round(s.end + offset, 3),
                         "text": apply_glossary(s.text.strip(), glossary), "avg_logprob": round(s.avg_logprob, 3),
                         "no_speech_prob": round(s.no_speech_prob, 3), "words": words})
        pct = int(s.end / max(dur, 0.01) * 100)
        if pct >= last + 10:
            last = pct - pct % 10
            print(f"  transcribing: {min(pct, 100)}%", file=sys.stderr, flush=True)
    segments = resegment(segments)
    elapsed = round(time.time() - t0, 1)
    lang = language or info.language
    low = [s["id"] for s in segments
           if s["avg_logprob"] < -1.0 or (s.get("mean_word_p") is not None and s["mean_word_p"] < 0.5)]
    result = {"media": m.id, "language": lang, "detected_language": info.language,
              "language_probability": round(info.language_probability, 3), "model": model, "device": device,
              "compute_type": compute_type, "vad": vad, "batched": batched, "batch_note": coverage_note,
              "prompt": prompt, "range": [start, end],
              "audio_duration": round(dur, 3), "elapsed_s": elapsed, "realtime_factor": round(dur / max(elapsed, 0.01), 1),
              "low_confidence_segments": low, "segments": segments}
    out = project.dir / "analysis" / "transcripts" / f"{m.id}.{lang}.json"
    if out.exists():
        out = project.out_path("analysis/transcripts", out.name)
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    result["path"] = str(out)
    project.record("transcribe", media=m.id, language=lang, model=model, device=device, output=out.name)
    return result


def find_transcript(project: Project, m: Media, language: str | None = None) -> Path:
    d = project.dir / "analysis" / "transcripts"
    pattern = f"{m.id}.{language}*.json" if language else f"{m.id}.*.json"
    files = sorted(d.glob(pattern), key=lambda p: p.stat().st_mtime)
    if not files:
        raise StudioError(f"No transcript for '{m.id}'. Run: studio transcribe {project.name} {m.id}")
    return files[-1]


def load_transcript(project: Project, m: Media, language: str | None = None) -> dict:
    return json.loads(find_transcript(project, m, language).read_text(encoding="utf-8-sig"))


def compact(tr: dict, max_lines: int | None = None) -> str:
    """Token-cheap transcript view for Claude: one line per segment, low-confidence marked with '?'."""
    from .timeutil import fmt_short
    lines = []
    for s in tr["segments"]:
        mark = "?" if s["avg_logprob"] < -1.0 or (s.get("mean_word_p") or 1) < 0.5 else " "
        lines.append(f"[{fmt_short(s['start'])}-{fmt_short(s['end'])}]{mark} {s['text']}")
    if max_lines and len(lines) > max_lines:
        lines = lines[:max_lines] + [f"... {len(lines) - max_lines} more segments"]
    return "\n".join(lines)
