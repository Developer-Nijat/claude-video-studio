"""Cinematic rendering: 3D scene checks, true motion blur and the finishing pass of compositions.

"motionBlur": true | {"samples": 8, "shutter": 180, "scope": "transitions" | "all"}
    Frames are rendered `samples` times and the sub-frames inside the open shutter are averaged (180 degrees =
    half of the frame time, the film look). By default only transitions and scenes with "motionBlur": true are
    done this way, because 3D scenes blur by themselves and still scenes gain nothing; "all" covers the whole
    composition and takes about `samples` times longer.
"finish": true | {"bloom": 0.25, "grain": 0.2, "vignette": 0.15}
    Light glow around bright areas, film grain and darker corners, applied to the finished picture.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from . import ffmpeg
from .project import Project, StudioError, unique_path

REQUIRED = {"cnDevice": ["file"], "cnLayers": ["file", "layers"], "cnLogo": ["file"], "cnTitle": ["title"]}
FILE_KEYS = {"cnDevice": ["file"], "cnLayers": ["file"], "cnLogo": ["file"]}
STAGE = {"cnDevice", "cnLayers", "cnLogo", "phDepth"}  # scenes drawn with WebGL
TRANSITIONS = {"expand", "shrink", "whip", "zoomblur", "turn"}
BACKDROPS = {"aurora", "silk", "mesh", "beams"}
CHOICES = {
    "side": {"left", "right", "center"}, "device": {"laptop", "phone", "tablet", "monitor"},
    "finish": {"graphite", "silver", "gold", "white"}, "enter": {"pullout"}, "exit": {"dive"},
    "move": {"reveal", "orbit", "push", "hero", "top", "drift"}, "material": {"gloss", "metal"},
}
BLUR_DEFAULTS = {"samples": 8, "shutter": 180, "scope": "transitions"}
FINISH_DEFAULTS = {"bloom": 0.25, "grain": 0.2, "vignette": 0.15}
MAX_LAYERS = 14


def is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


_num = is_num


def one_of(v, allowed) -> bool:
    return isinstance(v, str) and v in allowed


def _rect(v) -> bool:
    return (isinstance(v, list) and len(v) == 4 and all(_num(x) for x in v) and v[2] > 0 and v[3] > 0
            and v[0] >= 0 and v[1] >= 0 and v[0] + v[2] <= 1.0001 and v[1] + v[3] <= 1.0001)


def load_layers(project: Project, sc: dict) -> None:
    """"layers": "assets/ui/home.layers.json" (written by tools/web-recorder/layers.cjs) -> the page and its cards."""
    ref = sc.get("layers")
    if not isinstance(ref, str):
        return
    path = (project.dir / ref).resolve()
    if not path.is_relative_to(project.dir.resolve()) or not path.is_file():
        raise StudioError(f"layers file not found in the project: {ref}")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        sc["layers"] = [{"rect": x["rect"]} for x in data["layers"]]
        sc.setdefault("file", (path.parent / data["file"]).resolve().relative_to(project.dir.resolve()).as_posix())
    except (ValueError, KeyError, TypeError):
        raise StudioError(f"{ref} is not a layers file written by tools/web-recorder/layers.cjs") from None


def check(sc: dict, t: str, where: str, errs: list[str], resolve) -> None:
    """Checks a cn* scene in place; `resolve(ref)` turns a project path into its public path or reports it."""
    for key, allowed in CHOICES.items():
        if sc.get(key) is not None and not one_of(sc[key], allowed):
            errs.append(f"{where}: {key} must be one of {', '.join(sorted(allowed))}")
    for key in ("title", "subtitle", "eyebrow", "name", "tagline", "url"):
        if sc.get(key) is not None and not isinstance(sc[key], str):
            errs.append(f"{where}: '{key}' must be text")
    em = sc.get("emphasis")
    if em is not None and not (isinstance(em, list) and all(isinstance(x, str) for x in em)):
        errs.append(f"{where}: 'emphasis' must be a list of words")
    if sc.get("dof") is not None and not (_num(sc["dof"]) and 0 <= sc["dof"] <= 1):
        errs.append(f"{where}: dof must be a number from 0 to 1")
    if sc.get("samples") is not None and not (isinstance(sc["samples"], int) and 1 <= sc["samples"] <= 256):
        errs.append(f"{where}: samples must be a whole number from 1 to 256")
    if t == "cnLogo" and isinstance(sc.get("file"), str) and not sc["file"].lower().endswith(".svg"):
        errs.append(f"{where}: the logo must be an SVG file (its outlines become the solid)")
    if t == "cnDevice":
        for key in ("enterDuration", "exitDuration"):
            if sc.get(key) is not None and not (_num(sc[key]) and sc[key] >= 0.3):
                errs.append(f"{where}: {key} must be at least 0.3 seconds")
                return
        busy = sum(float(sc.get(f"{k}Duration") or d) for k, d in (("enter", 1.3), ("exit", 1.1)) if sc.get(k))
        if _num(sc.get("duration")) and busy >= sc["duration"]:
            errs.append(f"{where}: enter and exit need {busy:g}s, the scene lasts {sc['duration']:g}s")
        second = sc.get("second")
        if second is not None:
            if not (isinstance(second, dict) and isinstance(second.get("file"), str) and second["file"]):
                errs.append(f"{where}: 'second' needs a file")
            else:
                if second.get("device") is not None and not one_of(second["device"], CHOICES["device"]):
                    errs.append(f"{where}: second device must be one of {', '.join(sorted(CHOICES['device']))}")
                sc["second"] = {**second, "file": resolve(second["file"]) or second["file"]}
        keys = sc.get("cam")
        if keys is not None and not (isinstance(keys, list) and all(
                isinstance(k, dict) and _num(k.get("t")) and all(_num(v) for v in k.values()) for k in keys)):
            errs.append(f"{where}: 'cam' must be a list of {{t, az, el, dist, x, y}} numbers")
    if t == "cnLayers":
        layers = sc.get("layers")
        if not (isinstance(layers, list) and all(isinstance(x, dict) and _rect(x.get("rect")) for x in layers)):
            errs.append(f"{where}: every layer needs 'rect': [x, y, w, h] inside the page (0..1)")
        elif len(layers) > MAX_LAYERS:
            errs.append(f"{where}: at most {MAX_LAYERS} layers")
        else:
            sc["layers"] = [{**x, "file": resolve(x["file"]) or x["file"]} if x.get("file") else x for x in layers]


def check_transition(tr: dict, where: str, errs: list[str]) -> None:
    if tr.get("type") in ("expand", "shrink") and not _rect(tr.get("rect")):
        errs.append(f"{where}: {tr['type']} needs 'rect': [x, y, w, h] of the card (0..1 of the frame)")


def _options(value, defaults: dict, name: str, limits: dict, errs: list[str]) -> dict | None:
    if not value:
        return None
    if value is True:
        return dict(defaults)
    if not isinstance(value, dict) or set(value) - set(defaults):
        errs.append(f"{name}: true or an object with {', '.join(defaults)}")
        return None
    out = {**defaults, **value} if name == "motionBlur" else {**dict.fromkeys(defaults, 0), **value}
    for k, (low, high) in limits.items():
        if not (_num(out[k]) and low <= out[k] <= high):
            errs.append(f"{name}: {k} must be a number from {low} to {high}")
            return None
    return out


def check_spec(spec: dict, errs: list[str]) -> None:
    spec["motionBlur"] = _options(spec.get("motionBlur"), BLUR_DEFAULTS, "motionBlur",
                                  {"samples": (2, 32), "shutter": (45, 360)}, errs)
    if spec["motionBlur"] and spec["motionBlur"]["scope"] not in ("transitions", "all"):
        errs.append("motionBlur: scope must be transitions or all")
    if spec["motionBlur"]:
        spec["motionBlur"]["samples"] = int(spec["motionBlur"]["samples"])
        if spec.get("transparent"):
            errs.append("motionBlur: not available for transparent compositions")
    spec["finish"] = _options(spec.get("finish"), FINISH_DEFAULTS, "finish",
                              {k: (0, 1) for k in FINISH_DEFAULTS}, errs)
    if spec["finish"] and spec.get("transparent"):
        errs.append("finish: not available for transparent compositions")
    b = (spec.get("theme") or {}).get("backdrop")
    if isinstance(b, str):
        b = spec["theme"]["backdrop"] = {"name": b}
    if b is not None and not (isinstance(b, dict) and one_of(b.get("name"), BACKDROPS)
                              and all(_num(b.get(k, 1)) for k in ("speed", "power"))):
        errs.append(f"theme.backdrop: name must be one of {', '.join(sorted(BACKDROPS))}")


def needs_gpu(spec: dict) -> bool:
    return bool((spec.get("theme") or {}).get("backdrop")) or any(s.get("type") in STAGE for s in spec["scenes"])


def averaged(blur: dict) -> int:
    return max(1, round(blur["samples"] * blur["shutter"] / 360))


def blur_ranges(spec: dict, frames) -> list[tuple[int, int]]:
    """[first, last + 1) output frames that need sub-frames, merged and in order."""
    fps, total, spans = spec["fps"], 0, []
    for i, sc in enumerate(spec["scenes"]):
        tr = sc.get("transition")
        over = frames(tr.get("duration", 0.5), fps) if i and tr and tr.get("type", "fade") != "none" else 0
        start = total - over
        if over:
            spans.append((start, total))
        total = start + frames(sc["duration"], fps)
        if sc.get("motionBlur"):
            spans.append((start, total))
    if spec["motionBlur"]["scope"] == "all":
        return [(0, total)]
    merged: list[tuple[int, int]] = []
    for a, b in sorted(spans):
        if merged and a <= merged[-1][1] + 3:  # a gap of a few frames is not worth another render
            merged[-1] = (merged[-1][0], max(b, merged[-1][1]))
        else:
            merged.append((a, b))
    return merged


def subframe_spec(spec: dict, frames) -> dict:
    """The same composition at `samples` times the frame rate. Durations are first rounded to whole output
    frames (`frames(seconds, fps)`), so both versions have exactly the same length and cuts."""
    fps, blur = spec["fps"], spec["motionBlur"]
    scenes = []
    for sc in spec["scenes"]:
        sc = {**sc, "duration": frames(sc["duration"], fps) / fps}
        tr = sc.get("transition")
        if tr and tr.get("type", "fade") != "none":
            sc["transition"] = {**tr, "duration": frames(tr.get("duration", 0.5), fps) / fps}
        scenes.append(sc)
    return {**spec, "scenes": scenes, "fps": fps * blur["samples"],
            "motion": {"subframes": blur["samples"], "averaged": averaged(blur), "quality": 1}}


def filters(finish: dict | None, height: int, *, still: bool = False) -> str:
    """FFmpeg graph [0:v] -> [v] of the finishing look; sizes follow the frame height."""
    steps = ["format=gbrp10le"]
    f = finish or {}
    if f.get("bloom"):
        sigma = height / 60
        # only the bright part glows; blurred at quarter size, which looks the same and is far cheaper
        steps.append("split[base][lit];[lit]scale=iw/4:ih/4:flags=area,"
                     "curves=all='0/0 0.55/0 0.85/0.45 1/1',"
                     f"gblur=sigma={sigma / 4:.2f}:steps=3,scale=iw*4:ih*4:flags=bicubic,format=gbrp10le[glow];"
                     f"[glow][base]scale2ref=w=iw:h=ih[glow2][base2];[base2][glow2]blend=all_mode=screen:all_opacity={0.75 * f['bloom']:.3f}")
    if f.get("vignette"):
        steps.append(f"vignette=angle={0.15 + 0.45 * f['vignette']:.3f}")
    steps.append("scale=out_color_matrix=bt709:out_range=tv,format=yuv420p10le" if not still else "format=rgb24")
    if f.get("grain"):
        steps.append(f"noise=alls={max(1, round(26 * f['grain']))}:allf=t")
    return "[0:v]" + ",".join(steps) + ("[v]" if still else ",format=yuv420p[v]")


def finish_video(project: Project, src: Path, out: Path, spec: dict, *, crf: int, scale: float = 1.0,
                 blurred: list[tuple[int, int, Path]] = (), total: int = 0) -> None:
    """Applies the finishing look. `blurred`: (first, last + 1, file) ranges rendered in sub-frames; they are
    averaged down to output frames and replace the same frames of `src`. Sound always comes from `src`."""
    fps = spec["fps"]
    graph = filters(spec["finish"], int(spec["height"] * scale))
    inputs = ["-i", str(src)]
    if blurred:
        n, m = spec["motionBlur"]["samples"], averaged(spec["motionBlur"])
        parts, chains, at = [], [], 0

        def add(args: list[str], chain: str) -> None:
            inputs.extend(args)
            label = f"p{len(parts)}"
            parts.append(f"[{label}]")
            chains.append(f"[{len(parts)}:v]{chain},setpts=N/({fps:g}*TB)[{label}]")

        def plain(first: int, last: int) -> None:
            if last > first:  # half a frame early: the seek then lands exactly on `first`
                add(["-ss", f"{max(0, first - 0.5) / fps:.6f}", "-i", str(src)],
                    f"trim=end_frame={last - first},format=yuv444p10le,settb=1/90000")

        for first, last, path in blurred:
            plain(at, first)
            # 10 bit first: the average of 8-bit pictures has more than 8 bits of precision
            add(["-i", str(path)], f"format=yuv444p10le,tmix=frames={m},select='eq(mod(n\\,{n})\\,{m - 1})',"
                                   f"trim=end_frame={last - first},settb=1/90000")
            at = last
        plain(at, total)
        joined = ";".join(chains) + f";{''.join(parts)}concat=n={len(parts)}:v=1:a=0[mb];"
        graph = joined + graph.replace("[0:v]", "[mb]", 1)
    args = ["ffmpeg", "-hide_banner", "-n", *inputs, "-filter_complex", graph, "-map", "[v]", "-map", "0:a?",
            "-r", f"{fps:g}", "-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-pix_fmt", "yuv420p",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
            "-c:a", "copy", "-movflags", "+faststart", str(out)]
    ffmpeg.run(args, log=project.log)


def finish_still(project: Project, png: Path, spec: dict) -> None:
    """The same look on a review still (replaces the raw picture that was just rendered)."""
    raw = unique_path(png.with_name(png.stem + "_raw.png"))  # one may be left from an interrupted run
    png.rename(raw)
    try:
        ffmpeg.run(["ffmpeg", "-hide_banner", "-n", "-i", str(raw), "-filter_complex", filters(spec["finish"], spec["height"], still=True),
                    "-map", "[v]", "-frames:v", "1", str(png)], log=project.log)
    except ffmpeg.FFmpegError:
        raw.replace(png)
        raise
    raw.unlink()
