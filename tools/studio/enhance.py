"""Smooth slow motion, higher frame rates (RIFE) and upscaling (Real-ESRGAN) on this computer's GPU:
`studio enhance`. Both are the authors' own Vulkan programs, downloaded once from their GitHub releases.

In-between frames and enlarged detail are estimates, not recorded facts: fine for looks, not for evidence, faces of
real people in close-up, or documents. The original is never changed; the result is a new file.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

from . import ffmpeg, models
from .models import Item
from .project import Project, StudioError

TOOLS = {
    "rife": (Item("https://github.com/nihui/rife-ncnn-vulkan/releases/download/20221029/rife-ncnn-vulkan-20221029-windows.zip",
                  "d8e4d772d26cd8006ef0ad0bc82eb191b53c68677d1ae2f42506d74cbbbea606", 432, "MIT"),
             ("rife-ncnn-vulkan.exe", "vcomp140.dll", "LICENSE", "rife-v4.6/"), 1),
    "realesrgan": (Item("https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip",
                        "abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d", 45, "BSD-3-Clause"),
                   ("realesrgan-ncnn-vulkan.exe", "vcomp140.dll", "models/"), 0),
}
MAX_FRAMES = 3000  # frames written as PNG files at once
MAX_SIDE = 4096


def _program(name: str) -> tuple[Path, Path]:
    """(program, folder with its models)"""
    exe = f"{name}-ncnn-vulkan"
    if os.name == "nt":
        item, keep, strip = TOOLS[name]
        folder = models.tool(name, item, keep, strip)
        return folder / f"{exe}.exe", folder
    found = shutil.which(exe)  # other systems: the user installs the release for their system
    if not found:
        raise StudioError(f"{exe} not found on PATH. Download it for your system: {TOOLS[name][0].url.rsplit('/', 3)[0]}")
    return Path(found), Path(found).resolve().parent


def _call(cmd: list, project: Project, what: str) -> None:
    with project.log.open("a", encoding="utf-8") as f:
        f.write(f"[enhance] {subprocess.list2cmdline([str(c) for c in cmd])}\n")
    print(f"  {what}...", file=sys.stderr, flush=True)
    p = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        raise StudioError(f"{Path(str(cmd[0])).name} failed ({p.returncode}):\n" + "\n".join(p.stderr.strip().splitlines()[-6:]))


def _free_mb(path: Path) -> float:
    return shutil.disk_usage(path).free / 1e6


def run(project: Project, media, *, slow: int | None = None, fps: int | None = None, upscale: int | None = None,
        start: float = 0.0, end: float | None = None, photo: bool = False, strength: float = 0.5, name: str | None = None) -> Path:
    if not 0 <= strength <= 1:
        raise StudioError("enhance: --strength must be from 0 to 1")
    info = ffmpeg.probe(media.path)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    rate = Fraction(v["avg_frame_rate"])
    turned = any(abs(int(d.get("rotation", 0))) % 180 == 90 for d in v.get("side_data_list", []))
    width, height = (v["height"], v["width"]) if turned else (v["width"], v["height"])  # FFmpeg turns phone clips upright
    length = float(info["format"]["duration"])
    end = min(length, end if end is not None else length)
    if end <= start:
        raise StudioError("enhance: --end must be after --start")
    count = round((end - start) * float(rate))
    if count > MAX_FRAMES:
        raise StudioError(f"enhance: {count} frames are too many at once (at most {MAX_FRAMES}); choose a part with --start / --end")
    if fps and fps <= rate:
        raise StudioError(f"enhance: the clip already has {float(rate):g} fps")
    if upscale and max(v["width"], v["height"]) * upscale > MAX_SIDE * 1.01:
        raise StudioError(f"enhance: {v['width']}x{v['height']} x{upscale} is larger than {MAX_SIDE} px")
    times = slow or (fps / float(rate) if fps else 1)
    need = v["width"] * v["height"] * 1.6e-6 * count * (1 + (times if not upscale else upscale**2))
    if _free_mb(project.dir) < need * 1.3 + 1000:
        raise StudioError(f"enhance: needs about {need / 1000:.1f} GB of free disk space for a while")

    kind = f"slow{slow}x" if slow else f"{fps}fps" if fps else f"{upscale}x"
    work = project.out_dir("intermediates", f"enhance_{media.id}")
    try:
        before, after = work / "in", work / "out"
        before.mkdir()
        after.mkdir()
        ffmpeg.run(["ffmpeg", "-v", "error", "-ss", f"{start:.4f}", "-i", str(media.path), "-t", f"{end - start:.4f}", "-r",
                    f"{rate}", "-pix_fmt", "rgb24", "-compression_level", "1", str(before / "%08d.png")], log=project.log)
        have = len(list(before.iterdir()))
        if upscale:
            exe, home = _program("realesrgan")
            # the video model is steady from frame to frame; the photo model invents more texture
            args = ["-n", "realesrgan-x4plus", "-s", "4"] if photo else ["-n", "realesr-animevideov3", "-s", str(upscale)]
            _call([exe, "-i", before, "-o", after, "-m", home / "models", *args], project, f"upscaling {have} frames")
            out_rate = rate
        else:
            exe, home = _program("rife")
            wanted = round(have * times)
            _call([exe, "-i", before, "-o", after, "-m", home / "rife-v4.6", "-n", str(wanted)], project,
                  f"computing {wanted} frames from {have}")
            out_rate = rate if slow else Fraction(fps)
        made = len(list(after.glob("*.png")))
        if not made:
            raise StudioError("enhance: the program wrote no frames (is a Vulkan GPU driver installed?)")
        look, extra = "[0:v]", []
        if upscale:  # the model alone paints over skin and hair; half of the plain enlargement keeps them real
            w, h = width * upscale, height * upscale
            extra = ["-framerate", f"{out_rate}", "-i", str(before / "%08d.png")]
            look = (f"[0:v]scale={w}:{h}:flags=lanczos,format=gbrp[ai];[1:v]scale={w}:{h}:flags=lanczos,format=gbrp[own];"
                    f"[ai][own]blend=all_mode=normal:all_opacity={strength:.3f},")
        sound = [] if slow else ["-ss", f"{start:.4f}", "-t", f"{end - start:.4f}", "-i", str(media.path)]
        out = project.out_path("intermediates/enhanced", f"{name or f'{media.id}_{kind}'}.mp4")
        ffmpeg.run(["ffmpeg", "-v", "error", "-n", "-framerate", f"{out_rate}", "-i", str(after / "%08d.png"), *extra, *sound,
                    "-filter_complex", f"{look}scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,format=yuv420p[v]",
                    "-map", "[v]", *([] if slow else ["-map", f"{2 if upscale else 1}:a?", "-c:a", "aac", "-b:a", "256k"]),
                    "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-colorspace", "bt709", "-color_primaries", "bt709",
                    "-color_trc", "bt709", "-movflags", "+faststart", str(out)], log=project.log)
    finally:
        shutil.rmtree(work, ignore_errors=True)  # our own frame files
    project.record("enhance", media=media.id, output=str(out.relative_to(project.dir)), kind=kind, start=start, end=end)
    return out
