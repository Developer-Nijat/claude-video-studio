"""Cuts people out of ordinary footage (no green screen): `studio matte`.

Writes a ProRes 4444 clip with transparency into intermediates/cutouts/. Scene `ftBehind` puts it back over the
original with a headline in between, or over a new background.
"fast": MODNet, people only. "fine": BiRefNet, any main subject and finer edges, many times slower.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

from . import ffmpeg, models
from .project import Project, StudioError

MAX_SECONDS = 60


class Matter:
    def __init__(self, quality: str):
        self.fine = quality == "fine"
        self.net = models.session(f"matte-{quality}")
        self.name = self.net.get_inputs()[0].name
        self.last: np.ndarray | None = None
        self.last_small: np.ndarray | None = None

    def raw(self, frame: np.ndarray) -> np.ndarray:
        h, w = frame.shape[:2]
        if self.fine:
            size = (1024, 1024)
        else:
            k = 512 / min(h, w)
            size = (round(w * k / 32) * 32, round(h * k / 32) * 32)
        x = cv2.resize(frame, size, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        x = (x - (0.485, 0.456, 0.406)) / (0.229, 0.224, 0.225) if self.fine else (x - 0.5) / 0.5
        a = self.net.run(None, {self.name: x.transpose(2, 0, 1)[None].astype(np.float32)})[0].squeeze()
        return 1 / (1 + np.exp(-a)) if self.fine and (a.min() < 0 or a.max() > 1) else np.clip(a, 0, 1)

    def __call__(self, frame: np.ndarray) -> np.ndarray:
        """RGB frame -> alpha 0..1. Calm parts keep part of the previous alpha, so edges do not shimmer."""
        a = self.raw(frame).astype(np.float32)
        small = cv2.GaussianBlur(cv2.resize(frame, a.shape[::-1], interpolation=cv2.INTER_AREA), (0, 0), 1.5).astype(np.float32)
        if self.last is not None:
            moved = np.abs(small - self.last_small).max(axis=2)
            keep = 0.6 * np.clip(1 - moved / 14, 0, 1)
            a = a * (1 - keep) + self.last * keep
        self.last, self.last_small = a, small
        return refine(frame, a)


def refine(frame: np.ndarray, a: np.ndarray) -> np.ndarray:
    """Upscales the alpha along the real edges of the picture (guided filter)."""
    h, w = frame.shape[:2]
    k = min(1.0, 960 / max(h, w))
    guide = cv2.resize(cv2.cvtColor(frame, cv2.COLOR_RGB2GRAY), None, fx=k, fy=k, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    p = cv2.resize(a, guide.shape[::-1], interpolation=cv2.INTER_LINEAR)
    r, eps = (max(5, round(min(guide.shape) * 0.008)) | 1,) * 2, 1e-4
    mean = lambda m: cv2.blur(m, r)  # noqa: E731
    mi, mp = mean(guide), mean(p)
    ka = (mean(guide * p) - mi * mp) / (mean(guide * guide) - mi * mi + eps)
    kb = mean(mp - ka * mi)
    ka = mean(ka)
    full = cv2.cvtColor(frame, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    out = cv2.resize(ka, (w, h)) * full + cv2.resize(kb, (w, h))
    base = cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)
    out = np.where((base > 0.985) | (base < 0.015), base, out)  # the filter only decides along the outline
    return np.clip((out - 0.04) / 0.92, 0, 1)


def clean_colour(frame: np.ndarray, a: np.ndarray) -> np.ndarray:
    """Replaces the old background colour in half-transparent edge pixels with the subject's own colour."""
    solid = (a > 0.95).astype(np.float32)
    k = 0.25
    small = cv2.resize(frame.astype(np.float32) * solid[..., None], None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    weight = cv2.resize(solid, small.shape[1::-1], interpolation=cv2.INTER_AREA)
    s = max(2.0, min(small.shape[:2]) * 0.012)
    near = cv2.GaussianBlur(small, (0, 0), s) / np.maximum(cv2.GaussianBlur(weight, (0, 0), s), 1e-3)[..., None]
    near = cv2.resize(near, frame.shape[1::-1], interpolation=cv2.INTER_LINEAR)
    share = ((1 - a) * (a > 0.01) * 0.85)[..., None]
    return np.clip(frame * (1 - share) + near * share, 0, 255).astype(np.uint8)


def _area(w: int, h: int, only: list[float] | None) -> np.ndarray:
    """1 inside the wanted part of the picture, soft at its border."""
    if only is None:
        return np.ones((h, w), np.float32)
    if not (len(only) == 4 and all(0 <= v <= 1 for v in only) and only[2] > 0 and only[3] > 0):
        raise StudioError("matte: --only is x,y,w,h as fractions of the picture (0..1)")
    x, y, bw, bh = only
    x0, y0, x1, y1 = round(x * w), round(y * h), round(min(1, x + bw) * w), round(min(1, y + bh) * h)
    m = np.zeros((h, w), np.float32)
    m[y0:y1, x0:x1] = 1
    pad = cv2.copyMakeBorder(m, 40, 40, 40, 40, cv2.BORDER_REPLICATE)  # no fading at the edge of the frame
    return cv2.GaussianBlur(pad, (0, 0), max(1.0, w * 0.004))[40:-40, 40:-40]


def cut_out(project: Project, media, *, start: float = 0, end: float | None = None, quality: str = "fast",
            only: list[float] | None = None, name: str | None = None) -> Path:
    src = media.path if isinstance(media.path, Path) else Path(media.path)
    info = next(s for s in ffmpeg.probe(src)["streams"] if s["codec_type"] == "video")
    num, den = map(int, info["avg_frame_rate"].split("/"))
    fps = num / den
    length = float(info.get("duration") or ffmpeg.probe(src)["format"]["duration"])
    end = min(length, end if end is not None else length)
    if end <= start:
        raise StudioError("matte: end must be after start")
    if end - start > MAX_SECONDS:
        raise StudioError(f"matte: at most {MAX_SECONDS} s at a time; choose the part with --start / --end")
    turned = any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in info.get("side_data_list", []))
    w, h = (info["height"], info["width"]) if turned else (info["width"], info["height"])
    out = project.out_path("intermediates/cutouts", f"{name or media.id + '_cutout'}.mov")
    matter = Matter(quality)
    read = [ffmpeg.which("ffmpeg"), "-v", "error", "-ss", f"{start:.4f}", "-i", str(src), "-t", f"{end - start:.4f}",
            "-r", f"{num}/{den}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    write = [ffmpeg.which("ffmpeg"), "-v", "error", "-n", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}",
             "-r", f"{num}/{den}", "-i", "-", "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le",
             "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709", str(out)]
    area = _area(w, h, only)
    total, n = max(1, round((end - start) * fps)), 0
    done = False
    try:
        with subprocess.Popen(read, stdout=subprocess.PIPE) as reader, subprocess.Popen(write, stdin=subprocess.PIPE) as writer:
            while len(buf := reader.stdout.read(w * h * 3)) == w * h * 3:
                frame = np.frombuffer(buf, np.uint8).reshape(h, w, 3)
                a = matter(frame) * area
                writer.stdin.write(np.dstack([clean_colour(frame, a), (a * 255 + 0.5).astype(np.uint8)]).tobytes())
                n += 1
                if n % max(1, total // 10) == 0:
                    print(f"  matte: {min(100, 100 * n // total)}%", file=sys.stderr, flush=True)
            writer.stdin.close()
        done = bool(n) and not reader.returncode and not writer.returncode
    except OSError as e:
        raise StudioError(f"matte: FFmpeg stopped while the clip was written ({e})") from None
    finally:
        if not done:
            out.unlink(missing_ok=True)  # a shortened cut-out looks valid and would be used by mistake
    if not done:
        raise StudioError("matte: FFmpeg failed while reading or writing the clip")
    project.record("matte", media=media.id, output=str(out.relative_to(project.dir)), start=start, end=end, quality=quality)
    return out
