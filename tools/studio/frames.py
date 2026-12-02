"""Frame extraction and labeled contact sheets (optimized for AI review)."""

from __future__ import annotations

import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from . import ffmpeg
from .analyze import load_metadata, load_scenes
from .project import Media, Project, StudioError
from .timeutil import fmt_file, fmt_short, fmt_ts

SHEET_MAX = 1568  # longest edge; matches what Claude vision uses without downscaling


def even_times(duration: float, count: int) -> list[float]:
    """`count` timestamps at the centers of equal slices (avoids first/last frame)."""
    count = max(1, count)
    return [round(duration * (i + 0.5) / count, 3) for i in range(count)]


def every_times(duration: float, step: float) -> list[float]:
    if step <= 0:
        raise StudioError("--every must be > 0")
    n = int(duration // step) + 1
    return [round(i * step, 3) for i in range(n) if i * step < duration]


def scene_times(project: Project, m: Media) -> list[float]:
    return [round(s["start"] + s["duration"] / 2, 3) for s in load_scenes(project, m)]


def _clamp(times: list[float], duration: float, fps: float | None) -> list[float]:
    last = max(0.0, duration - 2.0 / (fps or 25))
    return [min(max(0.0, t), last) for t in times]


def _grab(src: Path, t: float, dst: Path, width: int | None, log: Path | None) -> Path | None:
    # dst is always a studio-generated frame path; a leftover file must never be mistaken for this frame
    dst.unlink(missing_ok=True)
    vf = ["-vf", f"scale={width}:-2"] if width else []
    ffmpeg.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-ss", f"{t:.3f}", "-i", str(src),
                "-frames:v", "1", *vf, "-q:v", "2", str(dst)], log=log, check=False)
    return dst if dst.exists() and dst.stat().st_size > 0 else None


def extract(project: Project, m: Media, times: list[float], *, label: str, width: int | None = None,
            fmt: str = "jpg", max_frames: int = 300) -> list[tuple[float, Path]]:
    meta = load_metadata(project, m)
    if not meta["video"]:
        raise StudioError(f"'{m.id}' has no video stream")
    if len(times) > max_frames:
        raise StudioError(f"{len(times)} frames requested; limit is {max_frames}. Use a larger --every or --max.")
    times = _clamp(times, meta["duration"], meta["video"]["fps"])
    out_dir = project.out_dir("analysis/frames", f"{m.id}_{label}")
    jobs = [(t, out_dir / f"{m.id}_{i + 1:03d}_{fmt_file(t)}.{fmt}") for i, t in enumerate(times)]
    with ThreadPoolExecutor(max_workers=6) as ex:
        results = list(ex.map(lambda j: (j[0], _grab(m.path, j[0], j[1], width, project.log)), jobs))
    got = [(t, p) for t, p in results if p]
    index = [{"index": i + 1, "time": t, "timestamp": fmt_ts(t), "file": p.name} for i, (t, p) in enumerate(got)]
    (out_dir / "frames.json").write_text(json.dumps({"media": m.id, "frames": index}, indent=2), encoding="utf-8")
    if not got:
        raise StudioError("No frames could be extracted")
    return got


def _font(size: int) -> ImageFont.ImageFont:
    names = ("segoeuib.ttf", "arialbd.ttf", "Arial Bold.ttf", "Helvetica.ttc", "NotoSans-Bold.ttf", "DejaVuSans-Bold.ttf")
    bases = ("C:/Windows/Fonts/", "/System/Library/Fonts/", "/System/Library/Fonts/Supplemental/", "/Library/Fonts/",
             "/usr/share/fonts/truetype/dejavu/", "/usr/share/fonts/TTF/", "")
    for name in names:
        for base in bases:
            try:
                return ImageFont.truetype(base + name, size)
            except OSError:
                continue
    return ImageFont.load_default()


_GAP, _HEADER = 6, 44


def grid(n: int, aspect: float, cols: int | None = None) -> tuple[int, int, int, int]:
    """(cols, rows, tile_w, tile_h) for n tiles of the given aspect, sheet <= SHEET_MAX on its long edge."""
    if cols is None:  # grid closest to a 4:3 sheet, penalizing empty cells
        def cost(c: int) -> float:
            r = math.ceil(n / c)
            return abs(math.log((c * aspect) / r / (4 / 3))) + (c * r - n) / n
        cols = min(range(1, min(n, 8) + 1), key=cost)
    rows = math.ceil(n / cols)
    tile_w = (SHEET_MAX - _GAP * (cols + 1)) // cols
    tile_h = int(tile_w / aspect)
    max_h = SHEET_MAX - _HEADER - _GAP * (rows + 1)
    if tile_h * rows > max_h:
        tile_h = max_h // rows
        tile_w = int(tile_h * aspect)
    return cols, rows, tile_w, tile_h


def layout(items: list[tuple[str, Path]], aspect: float, head: str, out: Path, cols: int | None = None) -> Path:
    """Compose labeled images into one sheet (used for contact sheets and review packages)."""
    n = len(items)
    cols, rows, tile_w, tile_h = grid(n, aspect, cols)
    W = cols * tile_w + _GAP * (cols + 1)
    H = _HEADER + rows * tile_h + _GAP * (rows + 1)
    sheet = Image.new("RGB", (W, H), (18, 18, 18))
    d = ImageDraw.Draw(sheet)
    f_head, f_lab = _font(18), _font(max(12, min(20, tile_w // 16)))
    d.text((_GAP + 4, 12), head, fill=(235, 235, 235), font=f_head)
    for i, (lab, p) in enumerate(items):
        r, c = divmod(i, cols)
        x, y = _GAP + c * (tile_w + _GAP), _HEADER + _GAP + r * (tile_h + _GAP)
        with Image.open(p) as im:
            im = im.convert("RGB")
            im.thumbnail((tile_w, tile_h))
            sheet.paste(im, (x + (tile_w - im.width) // 2, y + (tile_h - im.height) // 2))
        bb = d.textbbox((0, 0), lab, font=f_lab)
        lw, lh = bb[2] - bb[0], bb[3] - bb[1]
        d.rectangle([x, y + tile_h - lh - 10, x + min(lw + 12, tile_w), y + tile_h], fill=(0, 0, 0))
        d.text((x + 6, y + tile_h - lh - 7 - bb[1]), lab, fill=(255, 220, 0), font=f_lab)
    sheet.save(out, quality=85)
    return out


def grab_file(src: Path, t: float, dst: Path, width: int | None = None) -> Path | None:
    """One frame from any video file (not only project media)."""
    return _grab(src, t, dst, width, None)


def contact_sheet(project: Project, m: Media, times: list[float], *, label: str, cols: int | None = None,
                  title: str | None = None) -> Path:
    meta = load_metadata(project, m)
    v = meta["video"]
    if not v:
        raise StudioError(f"'{m.id}' has no video stream")
    n = len(times)
    if n == 0:
        raise StudioError("No timestamps for contact sheet")
    aspect = v["display_width"] / v["display_height"]
    cols, rows, tile_w, tile_h = grid(n, aspect, cols)
    frames = extract(project, m, times, label=f"sheet_{label}", width=max(2, tile_w // 2 * 2))
    head = title or (f"{meta['file']}  |  {fmt_ts(meta['duration'])}  |  {v['display_width']}x{v['display_height']}"
                     f"  {v['fps']}fps  |  {len(frames)} frames ({label})")
    out = project.out_path("analysis/contact-sheets", f"{m.id}_{label}.jpg")
    layout([(f"#{i + 1}  {fmt_short(t)}", p) for i, (t, p) in enumerate(frames)], aspect, head, out, cols)
    sidecar = out.with_suffix(".json")
    sidecar.write_text(json.dumps({"media": m.id, "sheet": out.name, "cols": cols, "rows": rows,
                                   "frames": [{"index": i + 1, "time": t, "timestamp": fmt_ts(t)}
                                              for i, (t, _) in enumerate(frames)]}, indent=2), encoding="utf-8")
    return out


def times_for(project: Project, m: Media, *, mode: str, count: int = 16, every: float | None = None,
              at: list[float] | None = None) -> tuple[list[float], str]:
    dur = load_metadata(project, m)["duration"]
    if at:
        return at, "custom"
    if every:
        return every_times(dur, every), f"every{every:g}s"
    if mode == "scenes":
        ts = scene_times(project, m)
        if len(ts) > count:  # keep it reviewable: sample scenes evenly
            step = len(ts) / count
            ts = [ts[int(i * step)] for i in range(count)]
        return ts, "scenes"
    return even_times(dur, count), f"even{count}"
