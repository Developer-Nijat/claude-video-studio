"""Viewer-side checks: legibility (reading time, text size, contrast), platform safe zones, rhythm.

legibility_composition(spec) / legibility_plan(plan)  static checks, no rendering
safe_zones_plan(plan, platform)                         text overlays / subtitles under platform UI (9:16)
safezone_sheet(video, out, platform)                    frames with the platform UI zones drawn on top
zone_activity(video, platform)                          how much detail (text, UI) sits inside the zones
rhythm(durations | video)                               shot-length statistics, long static shots, beat hits
"""

from __future__ import annotations

import re
import statistics
import subprocess
from pathlib import Path

import numpy as np

from . import ffmpeg

WPS_MAX = 3.3   # words per second a viewer can read (about 200 wpm)
CPS_MAX = 17.0  # characters per second (subtitle guideline)

# Platform UI on 9:16 video, as fractions of the frame (x0, y0, x1, y1). Approximate, from each app's
# current layout: top bar, caption / account block at the bottom, action buttons on the right.
ZONES = {
    "tiktok": [("top bar", 0, 0, 1, 0.10), ("caption", 0, 0.80, 1, 1), ("buttons", 0.86, 0.32, 1, 0.86)],
    "reels": [("top bar", 0, 0, 1, 0.09), ("caption", 0, 0.82, 1, 1), ("buttons", 0.87, 0.48, 1, 0.88)],
    "shorts": [("top bar", 0, 0, 1, 0.08), ("caption", 0, 0.80, 1, 1), ("buttons", 0.85, 0.42, 1, 0.88)],
}


def zones(platform: str) -> list[tuple[str, float, float, float, float]]:
    if platform == "all":
        out = []
        for p in ZONES:
            out += [(f"{p} {n}", *box) for n, *box in ZONES[p]]
        return out
    if platform not in ZONES:
        raise ValueError(f"platform must be one of {', '.join(ZONES)}, all")
    return [(f"{platform} {n}", *box) for n, *box in ZONES[platform]]


# ---------------- contrast ----------------
def _lum(hex_color: str) -> float:
    h = hex_color.lstrip("#")[:6]
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a: str, b: str) -> float:
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def _words(text: str) -> int:
    return len(re.findall(r"\w+", text or "", re.UNICODE))


# ---------------- legibility ----------------
_TEXT_FIELDS = ("eyebrow", "title", "subtitle", "text", "caption", "note", "tagline", "cta", "verdict", "body", "lead")


def scene_texts(sc: dict) -> list[str]:
    out = [str(sc[k]) for k in _TEXT_FIELDS if isinstance(sc.get(k), str)]
    for k in ("items", "chips", "bullets"):
        for it in sc.get(k) or []:
            if isinstance(it, str):
                out.append(it)
            elif isinstance(it, dict):
                out += [str(it[f]) for f in ("title", "text", "label") if isinstance(it.get(f), str)]
    for k in ("lines", "bubbles", "stages", "bars", "data", "callouts"):
        for it in sc.get(k) or []:
            if isinstance(it, dict):
                out += [str(it[f]) for f in ("text", "label", "name", "status") if isinstance(it.get(f), str)]
    return [t for t in out if t.strip()]


def legibility_composition(spec: dict) -> list[str]:
    notes = []
    th = spec.get("theme") or {}
    bg = [c for c in (th.get("background"), th.get("background2")) if c]
    for name, col, need in (("text", th.get("text"), 4.5), ("muted", th.get("muted"), 3.0), ("accent", th.get("accent"), 3.0)):
        for b in bg:
            if col and b and re.match(r"^#[0-9A-Fa-f]{6}", col) and re.match(r"^#[0-9A-Fa-f]{6}", b):
                r = contrast(col, b)
                if r < need:
                    notes.append(f"theme: {name} {col} on {b} has contrast {r:.1f}:1 (needs {need}:1)")
    for i, sc in enumerate(spec.get("scenes") or [], 1):
        texts = scene_texts(sc)
        if not texts:
            continue
        dur = float(sc.get("duration", 0))
        tr = sc.get("transition") or {}
        dur -= float(tr.get("duration", 0.5)) / 2 if tr and tr.get("type", "fade") != "none" else 0
        delay = float(sc.get("titleAt", 0.4))  # text usually animates in
        avail = max(0.3, dur - delay)
        words = sum(_words(t) for t in texts)
        if words / avail > WPS_MAX:
            notes.append(f"scene {i} ({sc.get('type')}): {words} words in {avail:.1f}s of reading time "
                         f"({words / avail:.1f} words/s, keep under {WPS_MAX}); lengthen to {words / WPS_MAX + delay:.1f}s "
                         f"or cut text")
        for k in ("titleSize", "captionSize"):
            if sc.get(k) is not None and float(sc[k]) < 3.0:
                notes.append(f"scene {i}: {k} {sc[k]} units is small on a phone (keep >= 3)")
    return notes


def legibility_plan(plan) -> list[str]:
    notes = []
    portrait = plan.height > plan.width
    for k, o in enumerate(plan.overlays, 1):
        if o["type"] != "text":
            continue
        a = float(o.get("start") or 0)
        b = float(o["end"]) if o.get("end") is not None else plan.duration
        words = _words(str(o.get("text", "")))
        if words and words / max(0.3, b - a) > WPS_MAX:
            notes.append(f"text overlay {k}: {words} words for {b - a:.1f}s ({words / (b - a):.1f} words/s)")
        size = float(o.get("size", 0.05))
        if size < (0.032 if portrait else 0.035):
            notes.append(f"text overlay {k}: size {size} ({size * plan.height:.0f}px) is small on a phone")
        if o.get("box") and o.get("color") and o.get("box_color"):
            r = contrast(o.get("color", "#FFFFFF"), o.get("box_color", "#000000"))
            if r < 4.5:
                notes.append(f"text overlay {k}: text on its box has contrast {r:.1f}:1 (needs 4.5:1)")
    if plan.subtitles:
        st = plan.subtitles.get("style") or {}
        if st.get("size") and float(st["size"]) < (0.03 if portrait else 0.035):
            notes.append(f"subtitles: size {st['size']} is small on a phone")
        if st.get("color") and st.get("box") and st.get("box_color"):
            r = contrast(st["color"], st["box_color"])
            if r < 4.5:
                notes.append(f"subtitles: text on box contrast {r:.1f}:1")
    return notes


# ---------------- safe zones ----------------
def _boxes_overlap(a, b) -> float:
    x0, y0 = max(a[0], b[0]), max(a[1], b[1])
    x1, y1 = min(a[2], b[2]), min(a[3], b[3])
    return max(0.0, x1 - x0) * max(0.0, y1 - y0)


def text_box(o: dict, W: int, H: int) -> tuple[float, float, float, float]:
    """Approximate box of a text overlay (fractions of the frame) from its position, size and text."""
    pos = o.get("position", "top")
    size = float(o.get("size", 0.05))
    margin = float(o.get("margin", 0.05))
    lines = str(o.get("text", "")).split("\n")
    max_line = int(o.get("max_line", 40 if W >= H else 24))
    n_lines = sum(max(1, -(-len(ln) // max_line)) for ln in lines)
    longest = min(max((len(ln) for ln in lines), default=1), max_line)
    w = min(1 - 2 * margin, longest * size * 0.55 * H / W)
    h = n_lines * size * 1.25
    x0 = margin if "left" in pos else (1 - margin - w if "right" in pos else (1 - w) / 2)
    y0 = margin if pos.startswith("top") else (1 - margin - h if pos.startswith("bottom") else (1 - h) / 2)
    return x0, y0, x0 + w, y0 + h


def safe_zones_plan(plan, platform: str = "all") -> list[str]:
    if plan.height <= plan.width:
        return []  # the zones are for vertical feeds
    notes = []
    zs = zones(platform)
    for k, o in enumerate(plan.overlays, 1):
        if o["type"] not in ("text", "image"):
            continue
        if o["type"] == "image":
            wf = float(o.get("width", 0.14))
            hf = wf * plan.width / plan.height  # square-ish logo estimate
            pos, m = o.get("position", "top-right"), float(o.get("margin", 0.03))
            x0 = m if "left" in pos else (1 - m - wf if "right" in pos else (1 - wf) / 2)
            y0 = m if pos.startswith("top") else (1 - m - hf if pos.startswith("bottom") else (1 - hf) / 2)
            box = (x0, y0, x0 + wf, y0 + hf)
        else:
            box = text_box(o, plan.width, plan.height)
        area = (box[2] - box[0]) * (box[3] - box[1]) or 1e-9
        hits = [n for n, *z in zs if _boxes_overlap(box, z) / area > 0.15]
        if hits:
            notes.append(f"{o['type']} overlay {k} ('{str(o.get('text') or o.get('file'))[:30]}') sits under the "
                         f"{', '.join(sorted(set(hits)))} UI")
    if plan.subtitles and plan.subtitles.get("burn", True):
        st = plan.subtitles.get("style") or {}
        pos = st.get("position", "bottom")
        margin = float(st["margin"]) if st.get("margin") is not None else 0.2  # subs.py portrait default
        if pos == "bottom":
            cap_top = min(y0 for n, x0, y0, x1, y1 in zs if "caption" in n)
            if 1 - margin > cap_top + 0.005:
                notes.append(f"subtitles: bottom margin {margin} puts them under the caption UI (from "
                             f"{cap_top:.2f} of the height down); use margin >= {1 - cap_top:.2f} or position middle")
        elif pos == "top" and margin < 0.11:
            notes.append(f"subtitles: top margin {margin} is under the top bar UI")
    return notes


def _gray(video: Path, t: float, w: int = 270) -> np.ndarray | None:
    p = subprocess.run([ffmpeg.which("ffmpeg"), "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(video),
                        "-frames:v", "1", "-vf", f"scale={w}:-2,format=gray", "-f", "rawvideo", "-"], capture_output=True)
    if p.returncode or not p.stdout:
        return None
    return np.frombuffer(p.stdout, np.uint8).reshape(-1, w)


def zone_activity(video: Path, duration: float, platform: str = "all", samples: int = 12) -> list[dict]:
    """Share of frames with dense edges (text, UI) inside each zone. High values = something to check."""
    zs = zones(platform)
    hits = {z[0]: 0 for z in zs}
    n = 0
    for k in range(samples):
        g = _gray(video, duration * (k + 0.5) / samples)
        if g is None:
            continue
        n += 1
        gy = np.abs(np.diff(g.astype(np.int16), axis=0))[:, :-1]
        gx = np.abs(np.diff(g.astype(np.int16), axis=1))[:-1, :]
        edges = (gx + gy) > 60
        H, W = edges.shape
        for name, x0, y0, x1, y1 in zs:
            reg = edges[int(y0 * H):max(int(y0 * H) + 1, int(y1 * H)), int(x0 * W):max(int(x0 * W) + 1, int(x1 * W))]
            if reg.size and reg.mean() > 0.06:
                hits[name] += 1
    return [{"zone": z, "frames": c, "share": round(c / max(1, n), 2)} for z, c in hits.items()]


def safezone_sheet(video: Path, duration: float, out: Path, platform: str = "all", count: int = 6) -> Path:
    """Frames with the platform UI zones shaded in red (top bar, caption block, buttons)."""
    from PIL import Image, ImageDraw
    zs = zones(platform)
    tiles = []
    for k in range(count):
        t = duration * (k + 0.5) / count
        p = subprocess.run([ffmpeg.which("ffmpeg"), "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i",
                            str(video), "-frames:v", "1", "-vf", "scale=300:-2", "-f", "image2pipe", "-vcodec", "png", "-"],
                           capture_output=True)
        if p.returncode or not p.stdout:
            continue
        import io
        im = Image.open(io.BytesIO(p.stdout)).convert("RGBA")
        ov = Image.new("RGBA", im.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        W, H = im.size
        for name, x0, y0, x1, y1 in zs:
            d.rectangle([x0 * W, y0 * H, x1 * W - 1, y1 * H - 1], fill=(255, 40, 40, 38), outline=(255, 60, 60, 200))
        tiles.append(Image.alpha_composite(im, ov).convert("RGB"))
    if not tiles:
        raise ValueError("no frames")
    W, H = tiles[0].size
    sheet = Image.new("RGB", (W * len(tiles) + 8 * (len(tiles) - 1), H), (20, 20, 20))
    for i, t in enumerate(tiles):
        sheet.paste(t, (i * (W + 8), 0))
    sheet.save(out, quality=88)
    return out


# ---------------- rhythm ----------------
def shot_cuts(video: Path, threshold: float = 10.0) -> tuple[list[float], float]:
    p = ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", str(video), "-an", "-vf",
                    f"scale=320:-2,scdet=threshold={threshold}", "-f", "null", "-"], check=False)
    cuts = [float(x) for x in re.findall(r"lavfi\.scd\.time:\s*([\d.]+)", p.stderr)]
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", p.stderr)
    dur = int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3]) if m else (cuts[-1] if cuts else 0.0)
    return cuts, dur


def motion(video: Path, a: float, b: float, fps: float = 3) -> float:
    """Mean absolute frame difference (0-255) inside [a, b]: low = static picture."""
    p = subprocess.run([ffmpeg.which("ffmpeg"), "-hide_banner", "-loglevel", "error", "-ss", f"{a:.3f}", "-t",
                        f"{max(0.2, b - a):.3f}", "-i", str(video), "-an", "-vf", f"fps={fps},scale=64:64,format=gray",
                        "-f", "rawvideo", "-"], capture_output=True)
    raw = np.frombuffer(p.stdout, np.uint8)
    n = raw.size // (64 * 64)
    if n < 2:
        return 0.0
    frames = raw[: n * 64 * 64].reshape(n, -1).astype(np.int16)
    return float(np.abs(np.diff(frames, axis=0)).mean())


def rhythm(durations: list[float], *, starts: list[float] | None = None, beats: list[float] | None = None,
           video: Path | None = None) -> dict:
    if not durations:
        return {"shots": 0}
    starts = starts or list(np.cumsum([0.0] + durations[:-1]))
    total = sum(durations)
    med = statistics.median(durations)
    long_limit = max(6.0, 2.5 * med) if len(durations) >= 3 else 6.0
    long = []
    for s, d in zip(starts, durations):
        if d > long_limit:
            mo = motion(video, s, s + d) if video else None
            if mo is None or mo < 2.0:
                long.append({"start": round(s, 2), "duration": round(d, 2),
                             "motion": None if mo is None else round(mo, 2)})
    res = {"shots": len(durations), "total": round(total, 2), "mean": round(total / len(durations), 2),
           "median": round(med, 2), "shortest": round(min(durations), 2), "longest": round(max(durations), 2),
           "cuts_per_minute": round((len(durations) - 1) / total * 60, 1) if total else 0,
           "long_static": long}
    # pacing curve: cuts per 10 s window
    cuts = starts[1:]
    win = [sum(1 for c in cuts if k * 10 <= c < (k + 1) * 10) for k in range(int(total // 10) + 1)]
    res["cuts_per_10s"] = win
    if beats:
        arr = np.asarray(beats)
        on = sum(1 for c in cuts if arr.size and np.min(np.abs(arr - c)) <= 0.06)
        res["cuts_on_beat"] = f"{on}/{len(cuts)}"
    return res


def describe_rhythm(r: dict) -> str:
    if not r.get("shots"):
        return "no shots"
    L = [f"{r['shots']} shots over {r['total']:.1f}s: mean {r['mean']}s, median {r['median']}s, "
         f"{r['shortest']}-{r['longest']}s, {r['cuts_per_minute']} cuts/min"]
    if r.get("cuts_on_beat"):
        L.append(f"cuts on the beat (+-60 ms): {r['cuts_on_beat']}")
    L.append("cuts per 10 s: " + " ".join(str(x) for x in r["cuts_per_10s"]))
    for s in r["long_static"]:
        L.append(f"long {'static ' if s['motion'] is not None else ''}shot at {s['start']}s: {s['duration']}s"
                 + (f" (motion {s['motion']})" if s["motion"] is not None else "") + " -> trim, speed up or add movement")
    return "\n".join(L)
