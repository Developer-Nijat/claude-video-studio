"""Brand kit: one file per project with its colours, fonts, logo, caption style and tone.

projects/<p>/brand.json
{
  "name": "Acme Chat",
  "colors": {"background": "#1B1035", "background2": "#3A1D5C", "accent": "#FF8A3D", "accent2": "#FFD166",
             "text": "#FFFFFF", "muted": "#C9B8E8"},
  "fonts": {"body": "Segoe UI", "heading": "Segoe UI Black"},
  "logo": "assets/logo.png",
  "captions": {"font": "Segoe UI Black", "highlight": "#FFD166", "animation": "pop", "uppercase": true},
  "tone": "playful, warm, short sentences",
  "audience": "messaging app users 18-35",
  "motion": "snappy"
}
Compositions take their theme from it (the spec's own "theme" keys win; "brand": false opts out).
Edit plans take subtitle style defaults and the logo ("file": "brand:logo") from it.
`studio brand <p> --compare` measures how close the palette is to every other project's, so promos
keep their own identity.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from .project import PROJECTS_DIR, Project, StudioError

FILE = "brand.json"
TEMPLATE = {
    "name": "", "colors": {"background": "#101820", "background2": "#1E2C3A", "accent": "#F2AA4C", "accent2": "",
                           "text": "#FFFFFF", "muted": "#AAB4BE"},
    "fonts": {"body": "Segoe UI", "heading": "Segoe UI Semibold"}, "logo": "",
    "captions": {"font": "", "highlight": "", "animation": "", "uppercase": False},
    "tone": "", "audience": "", "motion": "",
}


def load(project: Project) -> dict | None:
    p = project.dir / FILE
    if not p.is_file():
        return None
    try:
        data = json.loads(p.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        raise StudioError(f"{p} is not valid JSON: {e}") from None
    for k, v in (data.get("colors") or {}).items():
        if v and not (isinstance(v, str) and v.startswith("#") and len(v) == 7):
            raise StudioError(f"brand.json colors.{k} must be #RRGGBB, got {v!r}")
    return data


def theme(b: dict) -> dict:
    """Remotion theme keys from a brand kit (empty values skipped)."""
    c, f = b.get("colors") or {}, b.get("fonts") or {}
    t = {k: c[k] for k in ("background", "background2", "accent", "accent2", "text", "muted") if c.get(k)}
    if f.get("body"):
        t["font"] = f["body"]
    if f.get("heading"):
        t["headingFont"] = f["heading"]
    return t


def caption_style(b: dict) -> dict:
    cap = {k: v for k, v in (b.get("captions") or {}).items() if v not in (None, "", False)}
    if "font" not in cap and (b.get("fonts") or {}).get("heading"):
        cap["font"] = b["fonts"]["heading"]
    return cap


def init(project: Project) -> Path:
    p = project.dir / FILE
    if p.exists():
        raise StudioError(f"{p} already exists (edit it, or delete it yourself to start over)")
    data = json.loads(json.dumps(TEMPLATE))
    data["name"] = project.name
    # start from the newest composition theme of this project, if any
    comps = sorted((project.dir / "compositions").glob("*.json"), key=lambda x: x.stat().st_mtime)
    for c in reversed(comps):
        try:
            th = json.loads(c.read_text(encoding="utf-8-sig")).get("theme") or {}
        except json.JSONDecodeError:
            continue
        if th:
            for k in data["colors"]:
                if th.get(k):
                    data["colors"][k] = th[k]
            if th.get("font"):
                data["fonts"]["body"] = th["font"]
            if th.get("headingFont"):
                data["fonts"]["heading"] = th["headingFont"]
            break
    p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return p


# ---------------- palette distance ----------------
def _lab(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.lstrip("#")
    rgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    x = (0.4124 * lin[0] + 0.3576 * lin[1] + 0.1805 * lin[2]) / 0.95047
    y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
    z = (0.0193 * lin[0] + 0.1192 * lin[1] + 0.9505 * lin[2]) / 1.08883
    f = [t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116 for t in (x, y, z)]
    return 116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])


def delta_e(a: str, b: str) -> float:
    return math.dist(_lab(a), _lab(b))


def palette_of(project_dir: Path) -> dict | None:
    """A project's look: brand.json, else the theme of its newest composition."""
    bf = project_dir / FILE
    if bf.is_file():
        try:
            b = json.loads(bf.read_text(encoding="utf-8-sig"))
            return {"source": FILE, **theme(b)}
        except json.JSONDecodeError:
            return None
    comps = sorted((project_dir / "compositions").glob("*.json"), key=lambda x: x.stat().st_mtime)
    for c in reversed(comps):
        try:
            th = json.loads(c.read_text(encoding="utf-8-sig")).get("theme") or {}
        except json.JSONDecodeError:
            continue
        if th.get("accent") and th.get("background"):
            return {"source": f"compositions/{c.name}", **th}
    return None


def compare(project: Project) -> list[dict]:
    mine = palette_of(project.dir)
    if not mine:
        raise StudioError("No brand.json or composition theme in this project yet")
    out = []
    for d in sorted(PROJECTS_DIR.iterdir()):
        if not d.is_dir() or d.resolve() == project.dir.resolve():
            continue
        other = palette_of(d)
        if not other:
            continue
        de_bg = delta_e(mine["background"], other["background"])
        de_ac = delta_e(mine["accent"], other["accent"])
        same_font = bool(mine.get("headingFont") and mine.get("headingFont") == other.get("headingFont"))
        score = min(de_bg, 60) * 0.4 + min(de_ac, 60) * 0.6
        out.append({"project": d.name, "source": other["source"], "background_de": round(de_bg, 1),
                    "accent_de": round(de_ac, 1), "same_heading_font": same_font, "distinct": round(score, 1),
                    "too_close": score < 18 or (score < 26 and same_font)})
    return sorted(out, key=lambda r: r["distinct"])
