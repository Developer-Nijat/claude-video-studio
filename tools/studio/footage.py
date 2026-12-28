"""Checks of the scenes that sit on real pictures and footage (remotion/src/components/Footage.tsx). Missing depth
maps are made here; track files are read into the scene."""

from __future__ import annotations

import json

from .cinema import is_num as _num, one_of
from .project import Project, StudioError

REQUIRED = {"phDepth": ["file"], "ftBehind": ["file", "cutout"], "ftTrack": ["file", "labels"]}
FILE_KEYS = {"phDepth": ["file", "depth"], "ftBehind": ["file", "cutout"], "ftTrack": ["file"]}
MOVES = {"push", "pull", "left", "right", "rise", "orbit"}
PICTURES = (".jpg", ".jpeg", ".png", ".webp")


def check(project: Project, sc: dict, t: str, where: str, errs: list[str], resolve) -> None:
    for key in ("strength", "dof", "dim", "y"):
        if sc.get(key) is not None and not (_num(sc[key]) and 0 <= sc[key] <= 1):
            errs.append(f"{where}: {key} must be a number from 0 to 1")
    if t == "phDepth":
        if not one_of(sc.get("move", "push"), MOVES):
            errs.append(f"{where}: move must be one of {', '.join(sorted(MOVES))}")
        f = sc.get("focus")
        if f is not None and not (isinstance(f, list) and len(f) == 2 and all(_num(v) and 0 <= v <= 1 for v in f)):
            errs.append(f"{where}: focus is [x, y] of the subject (0..1 of the photo)")
        if not str(sc.get("file", "")).lower().endswith(PICTURES):
            errs.append(f"{where}: file must be a picture ({', '.join(PICTURES)})")
    if t == "ftBehind":
        bg = sc.get("background")
        if isinstance(bg, str) and bg != "theme" and not bg.startswith("#"):
            sc["background"] = resolve(bg) or bg
        if not str(sc.get("cutout", "")).lower().endswith((".mov", ".webm")):
            errs.append(f"{where}: cutout must be the .mov written by `studio matte`")
    if t == "ftTrack":
        labels = sc.get("labels")
        if not (isinstance(labels, list) and all(isinstance(x, dict) and x.get("text") and x.get("track") and isinstance(x["text"], str)
                                                 and isinstance(x["track"], str) for x in labels)):
            errs.append(f"{where}: every label needs 'text' and 'track' (a file from `studio track`)")
            return
        out = []
        for x in labels:
            if not one_of(x.get("style", "pin"), ("pin", "flat")):
                errs.append(f"{where}: label style must be pin or flat")
            rel = resolve(x["track"])
            if rel:
                try:
                    data = json.loads((project.dir / rel).read_text(encoding="utf-8"))
                    out.append({**x, "track": rel, "keys": data["keys"], "aspect": data["aspect"]})
                except (ValueError, KeyError, TypeError):
                    errs.append(f"{where}: {rel} was not written by `studio track`")
        sc["labels"] = out


def make_maps(project: Project, spec: dict) -> None:
    """After a clean validation: the slow part, only for photos that have no depth map yet."""
    for sc in spec["scenes"]:
        if sc["type"] == "phDepth":
            from . import depth
            try:
                sc["map"], sc["plate"] = depth.ensure(project, sc["file"], sc.pop("depth", None))
            except OSError as e:
                raise StudioError(f"depth map of {sc['file']}: {e}") from None
