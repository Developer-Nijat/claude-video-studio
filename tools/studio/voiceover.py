"""Voiceover: align a recorded narration to its script, fit composition scenes to it, draft TTS guide tracks.

Workflow
  1. The user records the narration (their own voice; Azerbaijani TTS is not good enough for finals) and
     imports it: `studio import <p> vo.wav --id vo`.
  2. `studio voiceover <p> vo --script scripts/vo.txt --language az` transcribes it (Whisper, cached) and
     aligns every script block (paragraph, or line when there are no blank lines) to the spoken words.
     Result: analysis/voiceover/<id>.align.json with the start/end of each block and how much of it was found.
  3. `--fit <composition>` writes a NEW composition (<name>_vo.json) whose scene changes follow the narration
     (block i starts scene i; scenes after the last block keep their length) and which plays the voiceover,
     with the music ducked while the narrator speaks.

`studio tts` makes a DRAFT guide track from a script with the system's offline voices (Windows SAPI,
macOS `say`, or espeak-ng) to time a cut before the real recording exists. Never ship it as the final voice.
"""

from __future__ import annotations

import difflib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

from . import ffmpeg
from .project import Media, Project, StudioError, is_within

_TOKEN = re.compile(r"[\w'’-]+", re.UNICODE)


def tokens(text: str) -> list[str]:
    return [t.lower().strip("'’-") for t in _TOKEN.findall(text) if t.strip("'’-")]


def read_script(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")
    lines = [ln for ln in text.split("\n") if not ln.lstrip().startswith("#")]
    text = "\n".join(lines).strip()
    if not text:
        raise StudioError(f"Script {path.name} is empty")
    blocks = [b.strip() for b in re.split(r"\n\s*\n", text)] if re.search(r"\n\s*\n", text) else text.split("\n")
    return [" ".join(b.split()) for b in blocks if b.strip()]


def align_words(blocks: list[str], words: list[dict]) -> list[dict]:
    """Map script blocks onto transcript words (each {"word", "start", "end"}). Unmatched blocks are
    interpolated between their neighbours and flagged with a low coverage."""
    script: list[tuple[int, str]] = [(bi, tok) for bi, b in enumerate(blocks) for tok in tokens(b)]
    spoken = [tokens(w["word"])[0] if tokens(w["word"]) else "" for w in words]
    sm = difflib.SequenceMatcher(None, [t for _, t in script], spoken, autojunk=False)
    match: dict[int, int] = {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            match[a + k] = b + k
    # fuzzy pass: unmatched script tokens whose neighbours matched (Whisper spelling differences)
    for i, (_, tok) in enumerate(script):
        if i in match:
            continue
        prev = match.get(i - 1)
        nxt = match.get(i + 1)
        cand = prev + 1 if prev is not None else (nxt - 1 if nxt is not None else None)
        if cand is not None and 0 <= cand < len(spoken) and cand not in match.values():
            if difflib.SequenceMatcher(None, tok, spoken[cand]).ratio() >= 0.6:
                match[i] = cand
    out = []
    for bi, text in enumerate(blocks):
        idx = [i for i, (b, _) in enumerate(script) if b == bi]
        hit = [match[i] for i in idx if i in match]
        if hit:
            out.append({"index": bi + 1, "text": text, "start": round(words[min(hit)]["start"], 3),
                        "end": round(words[max(hit)]["end"], 3), "coverage": round(len(hit) / max(1, len(idx)), 2)})
        else:
            out.append({"index": bi + 1, "text": text, "start": None, "end": None, "coverage": 0.0})
    # interpolate missing blocks
    for k, b in enumerate(out):
        if b["start"] is None:
            prev_end = next((x["end"] for x in reversed(out[:k]) if x["end"] is not None), 0.0)
            nxt_start = next((x["start"] for x in out[k + 1:] if x["start"] is not None), prev_end + 2.0)
            b["start"], b["end"] = round(prev_end + 0.05, 3), round(max(prev_end + 0.1, nxt_start - 0.05), 3)
    return out


def align(project: Project, m: Media, script: Path, *, language: str | None = None, model: str | None = None) -> dict:
    from . import transcribe
    try:
        tr = transcribe.load_transcript(project, m, language)
    except StudioError:
        kw = {"model": model} if model else {}
        tr = transcribe.transcribe(project, m, language=language, **kw)
    words = [w for s in tr["segments"] for w in s.get("words", [])]
    if not words:
        raise StudioError(f"No words in the transcript of '{m.id}': is it speech?")
    blocks = align_words(read_script(script), words)
    res = {"media": m.id, "file": m.file, "script": str(script), "language": tr.get("language"),
           "duration": tr.get("audio_duration"), "blocks": blocks}
    d = project.dir / "analysis" / "voiceover"
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{m.id}.align.json").write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
    project.record("voiceover-align", media=m.id, blocks=len(blocks))
    return res


def fit_composition(project: Project, spec: dict, al: dict, media_path: Path, *, lead: float = 0.4,
                    pre: float = 0.15, tail: float = 0.8, duck: float = 0.3) -> dict:
    """New spec whose scene boundaries follow the narration blocks."""
    if not is_within(media_path, project.dir):
        raise StudioError("The voiceover must be inside the project for compositions (import it without --reference)")
    blocks = al["blocks"]
    scenes = [dict(sc) for sc in spec["scenes"]]
    if len(blocks) > len(scenes):
        raise StudioError(f"{len(blocks)} script blocks but only {len(scenes)} scenes: merge blocks or add scenes")
    delay = lead - blocks[0]["start"]  # composition time = file time + delay
    trim = max(0.0, -delay)
    delay = max(0.0, delay)
    shift = delay - trim

    def ov(i: int) -> float:
        t = scenes[i].get("transition") or {}
        return float(t.get("duration", 0.5)) if i and t and t.get("type", "fade") != "none" else 0.0

    bounds = [0.0] + [max(0.3, b["start"] + shift - pre) for b in blocks[1:]]
    last_end = blocks[-1]["end"] + shift + tail
    if len(blocks) == len(scenes):
        bounds.append(last_end)
    else:  # scenes after the narration (end card...) keep their length
        bounds.append(max(last_end, bounds[-1] + 0.6))
    for i in range(len(blocks)):
        start = bounds[i] - ov(i) / 2
        end = bounds[i + 1] + (ov(i + 1) / 2 if i + 1 < len(scenes) else 0)
        scenes[i]["duration"] = round(max(0.4, end - start), 3)
    if len(blocks) < len(scenes):
        scenes[len(blocks)]["duration"] = round(scenes[len(blocks)]["duration"] + ov(len(blocks)) / 2, 3)
    regions = [[round(b["start"] + shift, 3), round(b["end"] + shift, 3)] for b in blocks]
    out = {**spec, "scenes": scenes}  # spec = the raw composition file, not the validated copy
    out["voiceover"] = {"file": media_path.relative_to(project.dir).as_posix(), "delay": round(delay, 3),
                        "trim": round(trim, 3), "volume": 1.0, "duck": duck, "regions": regions}
    return out


# ---------------- draft TTS ----------------
def tts_voices() -> list[str]:
    if sys.platform == "win32":
        ps = ("Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer)"
              ".GetInstalledVoices() | % { $_.VoiceInfo.Name + ' | ' + $_.VoiceInfo.Culture }")
        p = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True)
        return [ln.strip() for ln in p.stdout.splitlines() if ln.strip()]
    if shutil.which("say"):
        p = subprocess.run(["say", "-v", "?"], capture_output=True, text=True)
        return [ln.split("  ")[0] for ln in p.stdout.splitlines() if ln.strip()]
    if shutil.which("espeak-ng"):
        p = subprocess.run(["espeak-ng", "--voices"], capture_output=True, text=True)
        return [ln.split()[3] for ln in p.stdout.splitlines()[1:] if len(ln.split()) > 3]
    return []


def tts(project: Project, text: str, out: Path, *, voice: str | None = None, rate: int = 0) -> Path:
    """Draft narration with an offline system voice -> WAV (48 kHz mono) in the project."""
    tmp = out.with_name(out.stem + "_tts_raw.wav")
    txt = out.with_name(out.stem + "_tts_input.txt")
    txt.write_text(text, encoding="utf-8")
    if sys.platform == "win32":
        sel = f"$s.SelectVoice('{voice}');" if voice else ""
        ps = ("Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;"
              f"{sel} $s.Rate = {int(rate)}; $s.SetOutputToWaveFile('{tmp}');"
              f"$s.Speak([IO.File]::ReadAllText('{txt}', [Text.Encoding]::UTF8)); $s.Dispose()")
        cmd = ["powershell", "-NoProfile", "-Command", ps]
    elif shutil.which("say"):
        cmd = ["say", *(["-v", voice] if voice else []), "-o", str(tmp), "--data-format=LEI16@48000", "-f", str(txt)]
    elif shutil.which("espeak-ng"):
        cmd = ["espeak-ng", *(["-v", voice] if voice else []), "-w", str(tmp), "-f", str(txt)]
    else:
        raise StudioError("No offline TTS found (Windows SAPI, macOS say or espeak-ng)")
    p = subprocess.run(cmd, capture_output=True, text=True)
    txt.unlink(missing_ok=True)
    if p.returncode != 0 or not tmp.exists():
        raise StudioError(f"TTS failed: {(p.stderr or p.stdout)[-300:]}")
    ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-i", str(tmp), "-ar", "48000", "-ac", "1",
                str(out)], log=project.log)
    tmp.unlink(missing_ok=True)
    project.record("tts-draft", output=str(out.relative_to(project.dir)), voice=voice or "default")
    return out
