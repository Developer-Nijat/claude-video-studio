"""Thumbnails: pick the best frames of a video, then design a cover image on one of them.

`candidates()` samples the video (scene midpoints when there are enough scenes, else evenly), scores every
frame (sharpness, exposure, colourfulness, a face when the YuNet model is available, no black / fade
frames) and keeps the best ones spread over the video: analysis/thumbnails/<id>_cand_NN.jpg plus a labelled
sheet. `render()` writes a one-scene composition with the Remotion "thumb" scene (title, accent words,
badge, logo; theme from brand.json) and renders it as a still into output/thumbnails/.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np

from . import analyze, ffmpeg
from .project import Media, Project, StudioError

SIZES = {"16:9": (1280, 720), "9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350)}


def _rgb(path: Path, t: float, w: int = 320) -> np.ndarray | None:
    p = subprocess.run([ffmpeg.which("ffmpeg"), "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(path),
                        "-frames:v", "1", "-vf", f"scale={w}:-2,format=rgb24", "-f", "rawvideo", "-"], capture_output=True)
    if p.returncode or not p.stdout:
        return None
    n = len(p.stdout) // (w * 3)
    return np.frombuffer(p.stdout[:n * w * 3], np.uint8).reshape(n, w, 3)


def score(img: np.ndarray, det=None) -> dict:
    g = img.astype(np.float32).mean(axis=2)
    lap = g[1:-1, 1:-1] * 4 - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]
    sharp = float(lap.var())
    mean = float(g.mean())
    expo = 1 - min(1.0, abs(mean - 120) / 110)
    r, gg, b = (img[..., k].astype(np.float32) for k in range(3))
    rg, yb = r - gg, 0.5 * (r + gg) - b
    colour = float(np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2))
    faces = 0
    if det is not None:
        from .reframe import _faces
        try:
            det.setInputSize((img.shape[1], img.shape[0]))
            faces = len(_faces(g.astype(np.uint8), det))
        except Exception:  # noqa: BLE001 - a face is only a bonus
            faces = 0
    s = (min(sharp, 1500) / 1500) * 0.4 + expo * 0.3 + min(colour, 90) / 90 * 0.3 + (0.25 if faces else 0)
    if mean < 18 or mean > 245:
        s *= 0.1  # black / white frames (fades)
    return {"score": round(s, 4), "sharpness": round(sharp, 1), "brightness": round(mean, 1),
            "colour": round(colour, 1), "faces": faces}


def candidates(project: Project, m: Media, *, count: int = 6, samples: int = 36) -> list[dict]:
    meta = analyze.load_metadata(project, m)
    if not meta["video"]:
        raise StudioError(f"'{m.id}' has no video")
    dur = meta["duration"]
    scenes = analyze.load_scenes(project, m)
    if len(scenes) >= 6:
        times = [round((s["start"] + s["end"]) / 2, 3) for s in scenes][:samples]
    else:
        times = [round(dur * (k + 0.5) / samples, 3) for k in range(samples)]
    det = None
    try:
        from .reframe import _detector
        det = _detector(320, 180)
    except Exception:  # noqa: BLE001
        det = None
    scored = []
    for t in times:
        img = _rgb(m.path, t)
        if img is not None:
            scored.append({"t": t, **score(img, det)})
    if not scored:
        raise StudioError("Could not read any frame")
    gap = dur / (count * 2.5)
    picks: list[dict] = []
    for c in sorted(scored, key=lambda x: -x["score"]):
        if all(abs(c["t"] - p["t"]) >= gap for p in picks):
            picks.append(c)
        if len(picks) == count:
            break
    picks.sort(key=lambda x: x["t"])
    d = project.dir / "analysis" / "thumbnails"
    d.mkdir(parents=True, exist_ok=True)
    for k, c in enumerate(picks, 1):
        out = d / f"{m.id}_cand_{k:02d}.jpg"
        ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-ss", f"{c['t']:.3f}",
                    "-i", str(m.path), "-frames:v", "1", "-q:v", "2", str(out)], log=project.log)  # own analysis file
        c["file"] = str(out.relative_to(project.dir).as_posix())
        c["index"] = k
    sheet = d / f"{m.id}_candidates.jpg"
    tiles = [str(project.dir / c["file"]) for c in picks]
    # sheet: candidates left to right, top to bottom, in the order of their numbers
    if len(tiles) == 1:
        ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", tiles[0],
                    "-vf", "scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:-1:-1", str(sheet)])
    else:
        cols = 3 if len(tiles) > 4 else len(tiles)
        rows = (len(tiles) + cols - 1) // cols
        inputs = [x for f in tiles for x in ("-i", f)]
        fit = ";".join(f"[{i}:v]scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:-1:-1,"
                       f"setsar=1[t{i}]" for i in range(len(tiles)))
        ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y", *inputs, "-filter_complex",
                    fit + ";" + "".join(f"[t{i}]" for i in range(len(tiles))) +
                    f"xstack=inputs={len(tiles)}:grid={cols}x{rows}:fill=black", "-q:v", "3", str(sheet)])
    (d / f"{m.id}_candidates.json").write_text(json.dumps(picks, indent=2), encoding="utf-8")
    return picks


def render(project: Project, image: str, title: str, *, name: str, fmt: str = "16:9", **opts) -> Path:
    from . import compose
    w, h = SIZES[fmt]
    from .subs import guess_lang
    scene = {"type": "thumb", "file": image, "title": title, "duration": 1,
             **{k: v for k, v in opts.items() if v not in (None, "", [])}}
    scene.setdefault("lang", guess_lang(f"{title} {opts.get('subtitle') or ''}"))
    spec = compose.validate(project, {"name": name, "width": w, "height": h, "fps": 30, "scenes": [scene]})
    out = compose.stills(project, spec, [0])[0]
    final = project.out_path("output/thumbnails", f"{name}.png")
    out.replace(final)
    project.record("thumbnail", output=str(final.relative_to(project.dir)), image=image)
    return final
