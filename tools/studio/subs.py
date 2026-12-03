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


# ---------------- animated word-by-word captions ----------------
ANIMATIONS = {"highlight", "pop", "karaoke", "reveal"}


@dataclass
class Word:
    text: str
    start: float
    end: float


def cue_words(cues: list[Cue], words: list[dict]) -> list[list[Word]]:
    """Word timings for every cue (SOURCE timeline). The cue text wins (it may be corrected): when its word
    count matches the transcript words inside the cue, their timings are used; otherwise the cue is split
    proportionally to word length between the first and last matching transcript words."""
    out = []
    for c in cues:
        toks = c.text.replace("\n", " ").split()
        inside = [w for w in words if w["start"] >= c.start - 0.25 and w["end"] <= c.end + 0.25 and w["word"].strip()]
        if toks and len(inside) == len(toks):
            out.append([Word(t, max(c.start, w["start"]), min(c.end, w["end"])) for t, w in zip(toks, inside)])
            continue
        a = inside[0]["start"] if inside else c.start
        b = inside[-1]["end"] if inside else c.end
        a, b = max(c.start, a), min(c.end, b)
        if b - a < 0.1 * max(1, len(toks)):
            a, b = c.start, c.end
        weights = [len(t) + 2 for t in toks] or [1]
        tot, t0, ws = sum(weights), a, []
        for t, wgt in zip(toks, weights):
            d = (b - a) * wgt / tot
            ws.append(Word(t, round(t0, 3), round(t0 + d, 3)))
            t0 += d
        out.append(ws)
    return out


def rechunk(cues: list[Cue], wl: list[list[Word]], per: int) -> tuple[list[Cue], list[list[Word]]]:
    """Short punchy captions: at most `per` words on screen (Shorts / Reels style)."""
    nc, nw = [], []
    for c, ws in zip(cues, wl):
        for k in range(0, len(ws), per):
            part = ws[k:k + per]
            if not part:
                continue
            last = k + per >= len(ws)
            end = c.end if last else ws[k + per].start
            nc.append(Cue(part[0].start if k else c.start, max(end, part[-1].end), " ".join(w.text for w in part)))
            nw.append(part)
    return nc, nw


def remap_words(cues: list[Cue], wl: list[list[Word]], segments, media_id: str) -> list[tuple[Cue, list[Word]]]:
    """Cues and their words on the OUTPUT timeline (words that were cut out disappear)."""
    out = []
    for c, ws in zip(cues, wl):
        rc = remap([c], segments, media_id, min_keep=0.05)
        if not rc:
            continue
        mapped = []
        for w in ws:
            r = remap([Cue(w.start, max(w.end, w.start + 0.02), w.text)], segments, media_id, min_keep=0.01)
            if r:
                mapped.append(Word(w.text, r[0].start, r[0].end))
        if mapped:
            for part in rc:  # a cue split by a cut: each part keeps the words that fall inside it
                inside = [w for w in mapped if part.start - 0.01 <= w.start < part.end]
                if inside:
                    out.append((Cue(part.start, part.end, " ".join(w.text for w in inside)), inside))
    out.sort(key=lambda x: x[0].start)
    return out


_AZ_LETTERS = re.compile("[əğışçƏĞİŞÇ]")


def guess_lang(text: str) -> str | None:
    """'az' for text with Azerbaijani letters (uppercase rules differ: i -> İ, ı -> I)."""
    return "az" if _AZ_LETTERS.search(text or "") else None


def upper(text: str, lang: str | None = None) -> str:
    """Language-aware uppercase. Python's str.upper maps i -> I, which is wrong in Azerbaijani/Turkish."""
    if (lang or guess_lang(text)) in ("az", "tr"):
        text = text.replace("i", "İ").replace("ı", "I")
    return text.upper()


def _tag_color(hex_color: str) -> str:
    h = hex_color.lstrip("#")
    return f"&H{h[4:6]}{h[2:4]}{h[0:2]}&".upper()


def write_ass_animated(items: list[tuple[Cue, list[Word]]], path: Path, width: int, height: int, style: dict) -> Path:
    """One ASS event per spoken word: the whole caption stays put, the active word is styled.
    animation: highlight (active word coloured), pop (coloured + bounce), karaoke (spoken words coloured),
    reveal (words appear as they are spoken)."""
    st = style_for(width, height, style)
    anim = st.get("animation", "highlight")
    hl = _tag_color(st.get("highlight", "#FFD43B"))
    want_upper = bool(st.get("uppercase"))
    lang = st.get("lang") or guess_lang(" ".join(c.text for c, _ in items))
    write_ass([], path, width, height, style)  # header + Default style
    f = pysubs2.load(str(path), encoding="utf-8")
    for cue, ws in items:
        texts = [upper(w.text, lang) if want_upper else w.text for w in ws]
        # fixed line breaks for the whole cue so the layout does not jump between words
        lines = wrap(" ".join(texts), st["max_line"]).split("\n")
        breaks, n = set(), 0
        for ln in lines[:-1]:
            n += len(ln.split())
            breaks.add(n)
        for k, w in enumerate(ws):
            a = cue.start if k == 0 else w.start
            b = ws[k + 1].start if k + 1 < len(ws) else cue.end
            if b - a < 0.02:
                continue
            parts = []
            for j, t in enumerate(texts):
                if j and j in breaks:
                    parts.append("\\N")
                elif j:
                    parts.append(" ")
                if j == k and anim == "pop":
                    parts.append(f"{{\\c{hl}\\fscx122\\fscy122\\t(0,140,\\fscx104\\fscy104)}}{t}{{\\r}}")
                elif j == k or (anim == "karaoke" and j < k):
                    parts.append(f"{{\\c{hl}}}{t}{{\\r}}")
                elif anim == "reveal" and j > k:
                    parts.append(f"{{\\alpha&HFF&}}{t}{{\\r}}")
                else:
                    parts.append(t)
            f.append(pysubs2.SSAEvent(start=int(round(a * 1000)), end=int(round(b * 1000)), text="".join(parts)))
    f.save(str(path), format_="ass", encoding="utf-8")
    return path


def transcript_words(project: Project, media_id: str, language: str | None = None) -> list[dict]:
    from . import transcribe
    try:
        tr = transcribe.load_transcript(project, project.media(media_id), language)
    except StudioError:
        return []
    return [w for s in tr["segments"] for w in s.get("words", [])]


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
