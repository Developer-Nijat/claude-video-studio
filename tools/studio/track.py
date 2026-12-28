"""Follows a flat thing in the picture (a sign, a screen, a car door): `studio track`.

The result, analysis/track/<name>.json, holds its place, size and turn in every frame. Scene `ftTrack` hangs
labels on it. Corner points inside the box are followed with optical flow, and a robust fit ignores the ones
that go astray.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np

from . import ffmpeg
from .project import Project, StudioError

WIDTH = 800
MAX_SECONDS = 30
MIN_POINTS = 8
FLOW = {"winSize": (21, 21), "maxLevel": 4, "criteria": (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01)}


def _frames(path: Path, start: float, end: float, rate: str) -> np.ndarray:
    v = next(s for s in ffmpeg.probe(path)["streams"] if s["codec_type"] == "video")
    turned = any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in v.get("side_data_list", []))
    w, h = (v["height"], v["width"]) if turned else (v["width"], v["height"])
    tw, th = min(WIDTH, w) // 2 * 2, round(h * min(WIDTH, w) / w / 2) * 2
    raw = subprocess.run([ffmpeg.which("ffmpeg"), "-v", "error", "-ss", f"{start:.4f}", "-i", str(path), "-t",
                          f"{end - start:.4f}", "-r", rate, "-vf", f"scale={tw}:{th}:flags=area,format=gray", "-f",
                          "rawvideo", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, th, tw)


def _corners(gray: np.ndarray, quad: np.ndarray) -> np.ndarray:
    mask = np.zeros_like(gray)
    cv2.fillConvexPoly(mask, np.round(quad).astype(np.int32), 255)
    p = cv2.goodFeaturesToTrack(gray, 160, 0.008, 5, mask=mask, blockSize=5)
    return p if p is not None else np.empty((0, 1, 2), np.float32)


def _apply(m: np.ndarray, pts: np.ndarray) -> np.ndarray:
    return pts @ m[:, :2].T + m[:, 2]


def _follow(frames: np.ndarray, order: list[int], box: np.ndarray) -> dict[int, np.ndarray]:
    """2x3 matrices from the first frame of `order` to each following one; stops where the target is lost."""
    first = np.eye(2, 3)
    result = {order[0]: first}
    anchor, anchor_pts = first, _corners(frames[order[0]], box)
    if len(anchor_pts) < MIN_POINTS:
        raise StudioError("track: too little detail inside the box; choose a larger or more textured part")
    now = anchor_pts.copy()
    for a, b in zip(order, order[1:]):
        nxt, ok, _ = cv2.calcOpticalFlowPyrLK(frames[a], frames[b], now, None, **FLOW)
        back, ok2, _ = cv2.calcOpticalFlowPyrLK(frames[b], frames[a], nxt, None, **FLOW)
        good = (ok.ravel() == 1) & (ok2.ravel() == 1) & (np.abs(back - now).reshape(-1, 2).max(axis=1) < 0.8)
        if good.sum() < MIN_POINTS:
            break
        anchor_pts, now = anchor_pts[good], nxt[good]
        m, inliers = cv2.estimateAffinePartial2D(anchor_pts, now, method=cv2.RANSAC, ransacReprojThreshold=1.6)
        if m is None or inliers.sum() < MIN_POINTS:
            break
        keep = inliers.ravel() == 1
        anchor_pts, now = anchor_pts[keep], now[keep]
        whole = np.vstack([m, [0, 0, 1]]) @ np.vstack([anchor, [0, 0, 1]])
        result[b] = whole[:2]
        if keep.sum() < 24:  # running low: start again from fresh points on the part where the target is now
            fresh = _corners(frames[b], _apply(result[b], box))
            if len(fresh) >= MIN_POINTS:
                anchor, anchor_pts, now = result[b], fresh, fresh.copy()
    return result


def _smooth(v: np.ndarray) -> np.ndarray:
    k = np.array([1, 4, 6, 4, 1], float) / 16  # takes out sub-pixel jitter, keeps real movement
    return np.convolve(np.pad(v, 2, mode="edge"), k, mode="valid") if len(v) > 4 else v


def track(project: Project, media, *, at: float, box: list[float], start: float | None = None,
          end: float | None = None, name: str | None = None) -> tuple[Path, dict]:
    if not (len(box) == 4 and all(0 <= v <= 1 for v in box) and box[2] > 0 and box[3] > 0 and box[0] + box[2] <= 1.0001 and box[1] + box[3] <= 1.0001):
        raise StudioError("track: --box is x,y,w,h as fractions of the picture (0..1)")
    info = ffmpeg.probe(media.path)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    num, den = map(int, v["avg_frame_rate"].split("/"))
    fps, length = num / den, float(info["format"]["duration"])
    start = max(0.0, at - 5 if start is None else start)
    end = min(length, at + 5 if end is None else end)
    if not start <= at <= end or end - start > MAX_SECONDS:
        raise StudioError(f"track: --at must lie between --start and --end, at most {MAX_SECONDS} s apart")
    frames = _frames(media.path, start, end, f"{num}/{den}")
    if not len(frames):
        raise StudioError("track: no frames in this range")
    h, w = frames.shape[1:]
    x, y, bw, bh = box[0] * w, box[1] * h, box[2] * w, box[3] * h
    quad = np.array([[x, y], [x + bw, y], [x + bw, y + bh], [x, y + bh]], np.float32)
    ref = min(len(frames) - 1, round((at - start) * fps))
    found = {**_follow(frames, list(range(ref, len(frames))), quad), **_follow(frames, list(range(ref, -1, -1)), quad)}
    idx = np.array(sorted(found))
    centre = np.array([[x + bw / 2, y + bh / 2]])
    mats = [found[i] for i in idx]
    c = np.array([_apply(m, centre)[0] for m in mats])
    cols = [_smooth(c[:, 0] / w), _smooth(c[:, 1] / h), _smooth(np.array([np.hypot(m[0, 0], m[1, 0]) for m in mats])),
            _smooth(np.degrees(np.unwrap([np.arctan2(m[1, 0], m[0, 0]) for m in mats])))]
    data = {"media": media.id, "box": box, "at": at, "start": round(start + idx[0] / fps, 4), "end": round(start + idx[-1] / fps, 4),
            "aspect": round(w / h, 5), "lost": bool(idx[0] > 0 or idx[-1] < len(frames) - 1),
            "keys": [[round(start + i / fps, 4), *(round(float(col[k]), 5) for col in cols)] for k, i in enumerate(idx)]}
    out = project.out_path("analysis/track", f"{name or media.id + '_track'}.json")
    out.write_text(json.dumps(data), encoding="utf-8")
    project.record("track", media=media.id, output=str(out.relative_to(project.dir)))
    return out, data
