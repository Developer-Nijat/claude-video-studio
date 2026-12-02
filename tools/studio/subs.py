"""Subtitles: cue building from word timings, SRT/VTT/ASS I/O, styling, timeline remapping."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

import pysubs2

from .project import Project, StudioError

_END_PUNCT = re.compile(r"[.!?…]$")
_SOFT_PUNCT = re.compile(r"[,;:]$")


@dataclass
class Cue:
    start: float
    end: float
    text: str


def wrap(text: str, max_line: int) -> str:
    """Balanced wrap into at most 2 lines."""
    text = " ".join(text.split())
    if len(text) <= max_line:
        return text
    words = text.split(" ")
    best, best_cost = text, 10**9
    for i in range(1, len(words)):
        a, b = " ".join(words[:i]), " ".join(words[i:])
        cost = abs(len(a) - len(b)) + (1000 if max(len(a), len(b)) > max_line else 0)
        if cost < best_cost:
            best, best_cost = f"{a}\n{b}", cost
    return best


def cues_from_words(words: list[dict], *, max_chars: int = 84, max_line: int = 42, max_dur: float = 6.0,
                    min_dur: float = 0.8, gap_split: float = 0.6) -> list[Cue]:
    """Group words into cues: split on sentence ends, long pauses, length and duration limits."""
    cues: list[Cue] = []
    cur: list[dict] = []

    def flush():
        if cur:
            text = "".join(w["word"] for w in cur).strip()
            if text:
                cues.append(Cue(cur[0]["start"], cur[-1]["end"], wrap(text, max_line)))
            cur.clear()

    for w in words:
        if cur:
            text_len = len("".join(x["word"] for x in cur + [w]).strip())
            gap = w["start"] - cur[-1]["end"]
            if (gap >= gap_split or text_len > max_chars or w["end"] - cur[0]["start"] > max_dur
                    or (_END_PUNCT.search(cur[-1]["word"].strip()) and text_len > max_chars * 0.4)
                    or (_SOFT_PUNCT.search(cur[-1]["word"].strip()) and text_len > max_chars * 0.7)):
                flush()
        cur.append(w)
    flush()
    for i, c in enumerate(cues):  # extend short cues into available gap
        if c.end - c.start < min_dur:
            nxt = cues[i + 1].start if i + 1 < len(cues) else c.start + min_dur
            c.end = min(c.start + min_dur, max(c.end, nxt - 0.05))
    return cues


def cues_from_transcript(tr: dict, **kw) -> list[Cue]:
    words = [w for s in tr["segments"] for w in s.get("words", [])]
    if words:
        return cues_from_words(words, **kw)
    return [Cue(s["start"], s["end"], wrap(s["text"], kw.get("max_line", 42))) for s in tr["segments"]]


def to_ssa(cues: list[Cue]) -> pysubs2.SSAFile:
    f = pysubs2.SSAFile()
    for c in cues:
        f.append(pysubs2.SSAEvent(start=int(round(c.start * 1000)), end=int(round(c.end * 1000)),
                                  text=c.text.replace("\n", "\\N")))
    return f


def load_cues(path: Path) -> list[Cue]:
    try:
        f = pysubs2.load(str(path), encoding="utf-8")
    except Exception as e:
        raise StudioError(f"Cannot read subtitles {path}: {e}") from None
    return [Cue(e.start / 1000, e.end / 1000, e.plaintext) for e in f if not e.is_comment and e.plaintext.strip()]


def save(cues: list[Cue], path: Path) -> Path:
    fmt = {".srt": "srt", ".vtt": "vtt", ".ass": "ass"}[path.suffix.lower()]
    to_ssa(cues).save(str(path), format_=fmt, encoding="utf-8")
    return path


def check(cues: list[Cue], max_cps: float = 20.0, max_line: int = 42) -> list[str]:
    """Readability problems: overlaps, too fast to read, too long lines, too short/long cues."""
    issues = []
    for i, c in enumerate(cues, 1):
        d = c.end - c.start
        chars = len(c.text.replace("\n", ""))
        if d <= 0:
            issues.append(f"#{i}: non-positive duration")
            continue
        if chars / d > max_cps:
            issues.append(f"#{i}: reading speed {chars / d:.0f} chars/s (> {max_cps:g})")
        if any(len(line) > max_line for line in c.text.split("\n")):
            issues.append(f"#{i}: line longer than {max_line} chars")
        if c.text.count("\n") > 1:
            issues.append(f"#{i}: more than 2 lines")
        if d > 7:
            issues.append(f"#{i}: on screen {d:.1f}s (> 7s)")
        if i < len(cues) and cues[i].start < c.end - 0.001:
            issues.append(f"#{i}: overlaps next cue")
    return issues


# ---------------- timeline remapping for edit plans ----------------
def remap(cues: list[Cue], segments, media_id: str, min_keep: float = 0.25) -> list[Cue]:
    """Map cues from a source media timeline to the edited output timeline.

    `segments`: plan Segments (media, start, end, speed, transition). Cues are clipped to kept ranges;
    a cue spanning a cut appears in each kept part long enough to read.
    """
    out: list[Cue] = []
    t = 0.0
    for i, s in enumerate(segments):
        if i and s.transition:
            t -= s.transition["duration"]
        if s.media == media_id:
            for c in cues:
                a, b = max(c.start, s.start), min(c.end, s.end)
                if b - a >= min_keep:
                    out.append(Cue(round(t + (a - s.start) / s.speed, 3), round(t + (b - s.start) / s.speed, 3), c.text))
        t += s.out_duration
    out.sort(key=lambda c: c.start)
    for i in range(len(out) - 1):  # avoid overlaps created by transitions
        if out[i].end > out[i + 1].start:
            out[i].end = max(out[i].start + 0.1, out[i + 1].start - 0.02)
    return out


# ---------------- styling (burn-in) ----------------
DEFAULT_STYLE = {
    "font": "Segoe UI Semibold", "size": None, "color": "#FFFFFF", "outline_color": "#000000", "outline": None,
    "shadow": 0, "box": False, "box_color": "#000000", "box_alpha": 0.55, "bold": False, "position": "bottom",
    "margin": None, "max_line": None,
}


def _ass_color(hex_color: str, alpha: float = 0.0) -> pysubs2.Color:
    h = hex_color.lstrip("#")
    if len(h) != 6:
        raise StudioError(f"Color must be #RRGGBB, got {hex_color}")
    return pysubs2.Color(int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(round(alpha * 255)))


def style_for(width: int, height: int, user: dict | None = None) -> dict:
    st = dict(DEFAULT_STYLE)
    st.update({k: v for k, v in (user or {}).items() if v is not None})
    portrait = height > width
    if st["size"] is None:
        st["size"] = 0.034 if portrait else 0.05  # fraction of frame height
    if st["margin"] is None:
        st["margin"] = 0.2 if portrait else 0.07
    if st["outline"] is None:
        st["outline"] = 0.0035
    if st["max_line"] is None:
        st["max_line"] = 28 if portrait else 42
    return st


def write_ass(cues: list[Cue], path: Path, width: int, height: int, style: dict) -> Path:
    st = style_for(width, height, style)
    f = to_ssa([Cue(c.start, c.end, wrap(c.text.replace("\n", " "), st["max_line"])) for c in cues])
    f.info["PlayResX"], f.info["PlayResY"] = str(width), str(height)
    f.info["WrapStyle"] = "2"  # we wrap ourselves
    align = {"bottom": 2, "middle": 5, "top": 8}[st["position"]]
    s = pysubs2.SSAStyle(
        fontname=st["font"], fontsize=round(st["size"] * height), bold=bool(st["bold"]),
        primarycolor=_ass_color(st["color"]), outlinecolor=_ass_color(st["outline_color"]),
        backcolor=_ass_color(st["box_color"], 1 - float(st["box_alpha"])),
        outline=round(st["outline"] * height, 1) if not st["box"] else round(0.012 * height, 1),
        shadow=st["shadow"], alignment=align, marginv=round(st["margin"] * height),
        marginl=round(0.06 * width), marginr=round(0.06 * width),
        borderstyle=3 if st["box"] else 1)
    if st["box"]:  # opaque box: outline colour is the box colour in libass
        s.outlinecolor = _ass_color(st["box_color"], 1 - float(st["box_alpha"]))
    f.styles["Default"] = s
    f.save(str(path), format_="ass", encoding="utf-8")
    return path


def fonts_dir() -> str | None:
    """System font folder for libass (`fontsdir=`), or None to rely on fontconfig (macOS/Linux)."""
    import os
    import sys
    if sys.platform == "win32":
        return os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts")
    for d in ("/System/Library/Fonts", "/Library/Fonts", "/usr/share/fonts"):
        if os.path.isdir(d):
            return d
    return None


def subtitles_filter(ass: Path) -> str:
    """FFmpeg `subtitles=` filter for an ASS file, with the system font folder when there is one."""
    f = f"subtitles=filename='{ffmpeg_path(ass)}'"
    d = fonts_dir()
    return f + (f":fontsdir='{ffmpeg_path(Path(d))}'" if d else "")


def ffmpeg_path(path: Path) -> str:
    """Escape a Windows path for use inside an FFmpeg filter argument."""
    return str(path).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")


def resolve(project: Project, ref: str) -> Path:
    p = Path(ref)
    cand = (p if p.is_absolute() else project.dir / p).resolve()
    if not cand.is_file():
        cand2 = (project.dir / "subtitles" / ref).resolve()
        if not cand2.is_file():
            raise StudioError(f"Subtitle file not found: {ref}")
        cand = cand2
    return cand
