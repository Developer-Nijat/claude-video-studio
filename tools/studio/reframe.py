"""Smart reframe: a crop window that follows the subject (faces, else motion) when changing aspect ratio.

Plan: "reframe": {"mode": "smart", "subject": "auto|face|motion", "smooth": 0.8, "deadzone": 0.05,
                  "sample_fps": 5}
For every segment the source range is sampled at `sample_fps` (small grey frames). Each sample gives a
subject centre: the largest face (OpenCV Haar cascade), or, with no face, the centre of motion energy, or
the previous centre. The centre path is held inside a dead zone (the camera does not chase small moves),
smoothed (Gaussian, `smooth` seconds), simplified to keyframes and written as a piecewise-linear FFmpeg
crop expression (t = seconds into the segment). Analyses are cached in analysis/reframe/.
"""

from __future__ import annotations

import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

from . import ffmpeg
from .project import Project

AW = 320  # analysis width


def _frames(path: Path, start: float, end: float, fps: float) -> tuple[np.ndarray, int, int]:
    probe = ffmpeg.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height:stream_side_data=rotation", "-of", "json", str(path)])
    st = json.loads(probe.stdout)["streams"][0]
    w, h = int(st["width"]), int(st["height"])
    rot = next((abs(int(sd.get("rotation", 0))) for sd in st.get("side_data_list", []) if "rotation" in sd), 0)
    if rot in (90, 270):
        w, h = h, w
    ah = max(2, int(round(AW * h / w / 2)) * 2)
    cmd = [ffmpeg.which("ffmpeg"), "-hide_banner", "-nostdin", "-loglevel", "error", "-ss", f"{start:.3f}",
           "-t", f"{end - start:.3f}", "-i", str(path), "-an", "-vf", f"fps={fps},scale={AW}:{ah},format=gray",
           "-f", "rawvideo", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (AW * ah)
    return np.frombuffer(raw[:n * AW * ah], np.uint8).reshape(n, ah, AW), AW, ah


YUNET_URL = "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
YUNET_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"


def face_model() -> Path | None:
    """YuNet face detector (OpenCV Zoo, MIT, 230 KB), downloaded once into .cache/models/ and hash-checked.
    Returns None when it cannot be fetched: smart reframe then follows motion only."""
    import hashlib as _h
    import sys
    import urllib.request
    from .project import ROOT
    path = ROOT / ".cache" / "models" / "face_detection_yunet_2023mar.onnx"
    if path.exists() and _h.sha256(path.read_bytes()).hexdigest() == YUNET_SHA256:
        return path
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        print("  downloading the YuNet face model (230 KB, OpenCV Zoo)...", file=sys.stderr, flush=True)
        data = urllib.request.urlopen(YUNET_URL, timeout=30).read()
        if _h.sha256(data).hexdigest() != YUNET_SHA256:
            raise ValueError("checksum mismatch")
        path.write_bytes(data)
        return path
    except (OSError, ValueError) as e:
        print(f"  face model unavailable ({e}); following motion only", file=sys.stderr, flush=True)
        return None


def _detector(w: int, h: int):
    import os
    os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")  # silence the DNN backend notice
    import cv2
    model = face_model()
    if model is None or not hasattr(cv2, "FaceDetectorYN"):
        return None
    return cv2.FaceDetectorYN.create(str(model), "", (w, h), 0.7, 0.3, 50)


def _faces(gray: np.ndarray, det) -> list[tuple[float, float, float]]:
    if det is None:
        return []
    h, w = gray.shape
    _, found = det.detect(np.ascontiguousarray(np.repeat(gray[:, :, None], 3, axis=2)))
    if found is None:
        return []
    return [((x + fw / 2) / w, (y + fh * 0.45) / h, fw * fh / (w * h)) for x, y, fw, fh, *_ in found]


def analyze(project: Project, path: Path, start: float, end: float, *, fps: float = 5, subject: str = "auto") -> dict:
    key = hashlib.sha1(json.dumps([str(path), round(start, 3), round(end, 3), fps, subject]).encode()).hexdigest()[:12]
    d = project.dir / "analysis" / "reframe"
    d.mkdir(parents=True, exist_ok=True)
    cache = d / f"{path.stem}_{key}.track.json"
    if cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    frames, w, h = _frames(path, start, end, fps)
    cascade = _detector(w, h) if subject in ("auto", "face") else None
    samples = []
    prev = None
    cx, cy = 0.5, 0.45
    for i, f in enumerate(frames):
        kind, conf = "hold", 0.0
        faces = _faces(f, cascade) if subject in ("auto", "face") else []
        if faces:
            fx, fy, area = max(faces, key=lambda q: q[2])
            cx, cy, kind, conf = fx, fy, "face", min(1.0, area * 20)
        elif subject in ("auto", "motion") and prev is not None:
            diff = np.abs(f.astype(np.int16) - prev.astype(np.int16)).astype(np.float32)
            diff[diff < 12] = 0
            tot = diff.sum()
            if tot > w * h * 0.6:  # enough movement to trust
                ys, xs = np.mgrid[0:h, 0:w]
                mx, my = float((diff * xs).sum() / tot / w), float((diff * ys).sum() / tot / h)
                cx, cy, kind, conf = 0.6 * cx + 0.4 * mx, 0.6 * cy + 0.4 * my, "motion", 0.4
        samples.append({"t": round(i / fps, 3), "x": round(cx, 4), "y": round(cy, 4), "kind": kind,
                        "conf": round(conf, 2)})
        prev = f
    res = {"file": path.name, "start": start, "end": end, "fps": fps, "subject": subject, "samples": samples,
           "faces": sum(s["kind"] == "face" for s in samples)}
    cache.write_text(json.dumps(res), encoding="utf-8")
    return res


def _deadzone(vals: np.ndarray, dz: float) -> np.ndarray:
    out = vals.copy()
    cur = vals[0]
    for i, v in enumerate(vals):
        if abs(v - cur) > dz:
            cur = v - np.sign(v - cur) * dz * 0.5  # move toward the subject, keep it inside the zone
        out[i] = cur
    return out


def _gauss(vals: np.ndarray, sigma: float) -> np.ndarray:
    if sigma <= 0 or len(vals) < 3:
        return vals
    r = int(3 * sigma) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    padded = np.pad(vals, r, mode="edge")
    return np.convolve(padded, k, mode="valid")


def _rdp(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(pts) < 3:
        return pts
    (t0, v0), (t1, v1) = pts[0], pts[-1]
    best, idx = -1.0, 0
    for i in range(1, len(pts) - 1):
        t, v = pts[i]
        lin = v0 + (v1 - v0) * (t - t0) / (t1 - t0) if t1 > t0 else v0
        if abs(v - lin) > best:
            best, idx = abs(v - lin), i
    if best <= eps:
        return [pts[0], pts[-1]]
    return _rdp(pts[:idx + 1], eps)[:-1] + _rdp(pts[idx:], eps)


def path(track: dict, *, smooth: float = 0.8, deadzone: float = 0.05, speed: float = 1.0,
         max_keys: int = 80) -> dict:
    """Keyframes {"x": [(t, cx)], "y": [(t, cy)]} in segment OUTPUT seconds, centres as frame fractions."""
    s = track["samples"]
    if not s:
        return {"x": [(0.0, 0.5)], "y": [(0.0, 0.45)]}
    t = np.array([q["t"] for q in s]) / speed
    out = {}
    for axis in ("x", "y"):
        v = np.array([q[axis] for q in s], dtype=float)
        v = _gauss(_deadzone(v, deadzone), smooth * track["fps"])
        pts = [(float(a), float(b)) for a, b in zip(t, v)]
        eps = 0.004
        keys = _rdp(pts, eps)
        while len(keys) > max_keys:
            eps *= 1.6
            keys = _rdp(pts, eps)
        out[axis] = [(round(a, 3), round(b, 4)) for a, b in keys]
    return out


def expr(keys: list[tuple[float, float]]) -> str:
    """Piecewise-linear function of t as a flat FFmpeg expression (commas escaped for filter graphs)."""
    if len(keys) == 1:
        return f"{keys[0][1]:.4f}"
    terms = [f"lt(t\\,{keys[0][0]:.3f})*{keys[0][1]:.4f}"]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t1 <= t0:
            continue
        slope = (v1 - v0) / (t1 - t0)
        terms.append(f"gte(t\\,{t0:.3f})*lt(t\\,{t1:.3f})*({v0:.4f}+{slope:.5f}*(t-{t0:.3f}))")
    terms.append(f"gte(t\\,{keys[-1][0]:.3f})*{keys[-1][1]:.4f}")
    return "+".join(terms)


def crop_filter(keys: dict, W: int, H: int) -> str:
    """Crop window with the output aspect, centred on the path, kept inside the frame, then scaled."""
    cw = f"trunc(min(iw\\,ih*{W}/{H})/2)*2"
    ch = f"trunc(min(ih\\,iw*{H}/{W})/2)*2"
    x = f"clip(({expr(keys['x'])})*iw-ow/2\\,0\\,iw-ow)"
    y = f"clip(({expr(keys['y'])})*ih-oh/2\\,0\\,ih-oh)"
    return f"crop=w={cw}:h={ch}:x='{x}':y='{y}',scale={W}:{H}:flags=lanczos"
