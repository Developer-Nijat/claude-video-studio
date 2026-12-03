"""Automatic camera for screen recordings: zoom onto clicks and marked elements, pan between them.

Events come from tools/web-recorder (<name>.events.json next to the recording): click {t, x, y},
focus {t, x, y, w, h, dur} (from mark(page, selector)), scroll. Positions are fractions of the frame,
times are recording seconds.

`camera()` turns them into eased keyframes {t, zoom, x, y} (x/y = focus point, 0..1), the format the
Remotion device / pane / pgClip scenes use for "cam". Edit plans use the same keys through a zoompan
filter (segment "autozoom"); compositions through "autoCam" on a scene.
"""

from __future__ import annotations

import json
from pathlib import Path

from .project import Project, StudioError

DEFAULTS = {"zoom": 1.6, "lead": 0.5, "ease": 0.6, "hold": 1.2, "gap": 2.5, "max_zoom": 2.4}


def find_events(project: Project, media_path: Path) -> Path:
    stem = media_path.stem
    for cand in (media_path.with_suffix(".events.json"),
                 project.dir / "intermediates" / "recordings" / f"{stem}.events.json",
                 project.dir / "assets" / f"{stem}.events.json"):
        if cand.is_file():
            return cand
    raise StudioError(f"No events file for {media_path.name} (expected intermediates/recordings/{stem}.events.json "
                      f"from tools/web-recorder)")


def load_events(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        raise StudioError(f"{path.name} is not valid JSON: {e}") from None
    if not isinstance(data.get("events"), list):
        raise StudioError(f"{path.name}: no 'events' list")
    return data


def _clamp_focus(v: float, z: float) -> float:
    half = 0.5 / z
    return min(1 - half, max(half, v))


def camera(events: list[dict], *, duration: float | None = None, **opts) -> list[dict]:
    """Keyframes in recording seconds. Clicks closer than `gap` seconds share one zoomed shot (the camera
    pans from one to the next); a focus event zooms to fit the element (at most max_zoom)."""
    o = {**DEFAULTS, **{k: v for k, v in opts.items() if v is not None}}
    pts = []
    for e in sorted(events, key=lambda e: e["t"]):
        if e.get("type") == "click":
            pts.append({"t": e["t"], "x": e["x"], "y": e["y"], "z": o["zoom"], "hold": o["hold"]})
        elif e.get("type") == "focus":
            size = max(float(e.get("w") or 0.2), float(e.get("h") or 0.2), 0.05)
            z = max(1.15, min(o["max_zoom"], 0.75 / size))
            pts.append({"t": e["t"], "x": e["x"], "y": e["y"], "z": z, "hold": max(o["hold"], float(e.get("dur") or 0))})
    if not pts:
        return [{"t": 0.0, "zoom": 1.0, "x": 0.5, "y": 0.5}]
    shots: list[list[dict]] = []
    for p in pts:
        prev = shots[-1][-1] if shots else None
        if prev and p["t"] - (prev["t"] + max(0.0, prev["hold"] - o["hold"])) <= o["gap"]:
            shots[-1].append(p)
        else:
            shots.append([p])
    keys = [{"t": 0.0, "zoom": 1.0, "x": 0.5, "y": 0.5}]
    for shot in shots:
        first, last = shot[0], shot[-1]
        t_in = max(keys[-1]["t"] + 0.05, first["t"] - o["lead"] - o["ease"])
        keys.append({"t": round(t_in, 3), "zoom": 1.0, "x": 0.5, "y": 0.5})
        for k, p in enumerate(shot):
            z = p["z"]
            arrive = max(keys[-1]["t"] + 0.15, p["t"] - o["lead"])
            keys.append({"t": round(arrive, 3), "zoom": round(z, 3), "x": round(_clamp_focus(p["x"], z), 4),
                         "y": round(_clamp_focus(p["y"], z), 4)})
            nxt = shot[k + 1] if k + 1 < len(shot) else None
            stay = p["t"] + (0.2 if nxt else p["hold"])
            if nxt is None or nxt["t"] - o["lead"] > stay + 0.15:
                keys.append({**keys[-1], "t": round(max(keys[-1]["t"] + 0.05, stay), 3)})
        out_t = keys[-1]["t"] + o["ease"]
        if duration is not None and out_t > duration:
            continue  # the recording ends zoomed in
        keys.append({"t": round(out_t, 3), "zoom": 1.0, "x": 0.5, "y": 0.5})
    return keys


def to_scene(keys: list[dict], start: float = 0.0, rate: float = 1.0, parts: list[dict] | None = None) -> list[dict]:
    """Recording-time keys -> scene-time keys for a scene playing `parts` (or start/rate) of the recording."""
    parts = parts or [{"start": start, "duration": 1e9, "rate": rate}]
    out, offset = [], 0.0
    for part in parts:
        r = float(part.get("rate") or rate or 1)
        a = float(part.get("start", 0))
        span = float(part.get("duration", 1e9))
        b = min(a + span * r, max(k["t"] for k in keys) + 1e-3)
        inner = [k for k in keys if a < k["t"] < b]
        for t_rec in (a, *[k["t"] for k in inner], b):  # the part's first and last frame keep their framing
            k = value_at(keys, t_rec)
            out.append({**k, "t": round(offset + (t_rec - a) / r, 3)})
        offset += span
    return out or [{"t": 0.0, "zoom": 1.0, "x": 0.5, "y": 0.5}]


def value_at(keys: list[dict], t: float) -> dict:
    """Camera at time t (smoothstep between keys, like the renderers)."""
    if t <= keys[0]["t"]:
        return {**keys[0], "t": t}
    for a, b in zip(keys, keys[1:]):
        if t <= b["t"]:
            u = (t - a["t"]) / max(1e-6, b["t"] - a["t"])
            e = u * u * (3 - 2 * u)
            return {"t": t, **{q: round(a[q] + (b[q] - a[q]) * e, 4) for q in ("zoom", "x", "y")}}
    return {**keys[-1], "t": t}


def _eased(keys: list[tuple[float, float]], var: str) -> str:
    """Smoothstep-eased piecewise function of `var` (flat sum, commas escaped for filter graphs)."""
    if len(keys) == 1:
        return f"{keys[0][1]:.4f}"
    terms = [f"lt({var}\\,{keys[0][0]:.3f})*{keys[0][1]:.4f}"]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t1 <= t0:
            continue
        u = f"(({var}-{t0:.3f})/{t1 - t0:.3f})"
        terms.append(f"gte({var}\\,{t0:.3f})*lt({var}\\,{t1:.3f})*({v0:.4f}+{v1 - v0:.4f}*{u}*{u}*(3-2*{u}))")
    terms.append(f"gte({var}\\,{keys[-1][0]:.3f})*{keys[-1][1]:.4f}")
    return "+".join(terms)


def zoompan_filter(keys: list[dict], w: int, h: int, fps: str, smooth: bool = True) -> str:
    """Zoom/pan on the segment's own timeline (keys in segment seconds). The frame is upscaled 2x first so
    zoompan's whole-pixel positions do not jitter on slow moves; output keeps the source size."""
    w, h = w // 2 * 2, h // 2 * 2
    z = _eased([(k["t"], k["zoom"]) for k in keys], "it")
    x = _eased([(k["t"], k["x"]) for k in keys], "it")
    y = _eased([(k["t"], k["y"]) for k in keys], "it")
    pre = f"scale={w * 2}:{h * 2}:flags=lanczos," if smooth else ""
    return (f"{pre}zoompan=z='max(1\\,{z})':x='clip(({x})*iw-iw/zoom/2\\,0\\,iw-iw/zoom)':"
            f"y='clip(({y})*ih-ih/zoom/2\\,0\\,ih-ih/zoom)':d=1:s={w}x{h}:fps={fps}")
