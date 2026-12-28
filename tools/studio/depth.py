"""Depth maps of photos (Depth Anything V2 Small, local) for the `phDepth` scene: a still picture becomes a shot
with a moving camera, because near and far parts move differently."""

from __future__ import annotations

import hashlib
from pathlib import Path

import cv2
import numpy as np

from . import models
from .project import Project, StudioError

MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)
SIDE = 518  # the model's native size; both sides must be multiples of 14


def read_image(path: Path) -> np.ndarray:
    data = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)  # fromfile: non-ASCII Windows paths
    if data is None:
        raise StudioError(f"cannot read picture: {path.name}")
    return data


def write_image(path: Path, image: np.ndarray) -> None:
    ok, data = cv2.imencode(path.suffix, image)
    if not ok:
        raise StudioError(f"cannot write {path.name}")
    path.parent.mkdir(parents=True, exist_ok=True)
    data.tofile(path)


def estimate(image: np.ndarray) -> np.ndarray:
    """Nearness 0 (far) .. 1 (near), the size of the picture."""
    h, w = image.shape[:2]
    k = SIDE / min(h, w)
    size = (max(14, round(w * k / 14) * 14), max(14, round(h * k / 14) * 14))
    x = cv2.resize(image, size, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
    x = ((x[:, :, ::-1].astype(np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)[None]
    net = models.session("depth")
    d = net.run(None, {net.get_inputs()[0].name: x.astype(np.float32)})[0].squeeze().astype(np.float32)
    lo, hi = np.percentile(d, [0.5, 99.5])
    d = np.clip((d - lo) / max(1e-6, hi - lo), 0, 1)
    d = cv2.resize(d, (w, h), interpolation=cv2.INTER_CUBIC)
    return np.clip(d, 0, 1)


def _disc(r: float) -> np.ndarray:
    n = max(3, round(r) * 2 + 1)
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def _with_insides(ring: np.ndarray, d: np.ndarray, far: np.ndarray) -> np.ndarray:
    """The near side of an outline is a ring when the subject is large; adds the subject's inside to it. A region
    belongs to the inside when it is much nearer than the background that the touching ring hides."""
    _, label, stats, _ = cv2.connectedComponentsWithStats((ring == 0).astype(np.uint8), connectivity=4)
    touching = cv2.dilate(label.astype(np.float32), np.ones((3, 3), np.uint8)).astype(np.int32) * ring
    out = ring.copy()
    for i in range(1, len(stats)):
        edge = touching == i
        if edge.any() and np.median(d[edge]) - np.median(far[edge]) > 0.09 and np.median(d[label == i]) - np.median(far[edge]) > 0.09:
            out[label == i] = 1
    return out


def split(image: np.ndarray, d: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Prepares the picture for a moving camera. -> (map, plate)

    map: B depth of the plate, G how solid the photo is, R depth of the photo. Where near and far meet, the photo
    is opened (G = 0) instead of being stretched like rubber; through the gap one sees the plate: the same
    picture with the near things' outlines filled in from the background around them."""
    unit = min(d.shape) / 1000
    d = cv2.medianBlur((d * 255).astype(np.uint8), 5).astype(np.float32) / 255
    # near things reach a little over their outline, so the cut falls on background pixels, not on a face
    d = cv2.dilate(d, _disc(2.5 * unit))
    low, high = cv2.erode(d, _disc(2.5 * unit)), cv2.dilate(d, _disc(2.5 * unit))
    cut = ((high - low) > 0.07).astype(np.float32)
    # crumbs that the cut leaves around twigs and hair would float on their own: open them too
    _, label, stats, _ = cv2.connectedComponentsWithStats((cut == 0).astype(np.uint8), connectivity=4)
    small_parts = stats[:, cv2.CC_STAT_AREA] < 500 * unit * unit
    small_parts[0] = False
    cut[small_parts[label]] = 1
    solid = 1 - np.clip(cv2.GaussianBlur(cut, (0, 0), 1.1 * unit) * 1.35, 0, 1)

    # everything clearly nearer than its wider surroundings is taken out before filling, so that the fill comes
    # from the background and not from the subject's own colours
    far = cv2.erode(d, _disc(80 * unit))
    hidden = _with_insides(((d - far) > 0.09).astype(np.uint8), d, far)
    hidden = cv2.dilate(hidden, _disc(6 * unit))
    k = min(1.0, 640 / max(image.shape[:2]))
    small = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    hole = cv2.resize(hidden, small.shape[1::-1], interpolation=cv2.INTER_NEAREST)
    filled = cv2.resize(cv2.inpaint(small, hole, 5, cv2.INPAINT_TELEA), image.shape[1::-1], interpolation=cv2.INTER_CUBIC)
    soft = cv2.GaussianBlur(hidden.astype(np.float32), (0, 0), 1.5 * unit)[..., None]
    plate = (image * (1 - soft) + filled * soft).astype(np.uint8)
    back = cv2.GaussianBlur(cv2.erode(d, _disc(36 * unit)), (0, 0), 6 * unit)
    channels = [np.minimum(back, d), solid, d]
    return (np.dstack(channels) * 255 + 0.5).astype(np.uint8), plate


def ensure(project: Project, ref: str, given: str | None = None) -> tuple[str, str]:
    """(map, plate) of a picture as project paths; made on first use, reused while the picture is unchanged.
    `given`: the user's own depth map (white = near) instead of the model's estimate."""
    src = project.dir / ref
    key = hashlib.sha256(src.read_bytes() + ((project.dir / given).read_bytes() if given else b"") + b"4").hexdigest()[:10]
    out = project.dir / "analysis" / "depth" / f"{src.stem}_{key}.png"
    plate = out.with_name(f"{out.stem}_plate.jpg")
    if not (out.is_file() and plate.is_file()):
        image = read_image(src)
        k = min(1.0, 2400 / max(image.shape[:2]))
        image = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else image
        if given:
            d = cv2.cvtColor(cv2.resize(read_image(project.dir / given), image.shape[1::-1]), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
        else:
            d = estimate(image)
        maps, back = split(image, d)
        write_image(plate, back)
        write_image(out, maps)
    return out.relative_to(project.dir).as_posix(), plate.relative_to(project.dir).as_posix()
