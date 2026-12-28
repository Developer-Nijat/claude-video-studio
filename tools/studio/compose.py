"""Motion-graphics compositions rendered with Remotion (remotion/ folder).

Spec file: projects/<p>/compositions/<name>.json
{
  "name": "intro",
  "format": "16:9" | "9:16" | "1:1" | "4k",      # or explicit "width"/"height"
  "fps": 30,
  "transparent": false,                         # true -> ProRes 4444 .mov with alpha (lower thirds, stings)
  "theme": {"accent": "#E8B53A", "background": "#0B1F1D", "background2": "#123D38", "text": "#FFFFFF",
            "muted": "#B9CBC7", "font": "Segoe UI", "headingFont": "Segoe UI Semibold"},
  "music": {"file": "assets/music.mp3", "volume": 0.5, "fadeIn": 0.5, "fadeOut": 1.5},
  "scenes": [ {"type": "title", "title": "...", "subtitle": "...", "duration": 3}, ... ]
}
Scene types and fields: see remotion/src/types.ts and the motion-graphics skill.
All files are paths inside the project folder (the Remotion public dir during rendering).
"""

from __future__ import annotations

import json
import os
import shutil
import stat
import subprocess
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import calltrack, cinema, ffmpeg, footage, story
from .analyze import summarize
from .project import ROOT, Project, StudioError, is_within
from .timeutil import fmt_ts

REMOTION_DIR = ROOT / "remotion"
STILL_WORKERS = 3  # browsers at once; each needs up to ~1 GB with a video on screen
FORMATS = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080), "4k": (3840, 2160), "4:5": (1080, 1350)}
REQUIRED = {
    "title": ["title"], "kinetic": ["text"], "text": ["text"], "lowerThird": ["name"], "logo": ["file"],
    "slideshow": ["images"], "image": ["file"], "chart": ["data"], "bullets": ["items"], "outro": [],
    "video": ["file"], "snow": [], "device": ["file"], "statement": ["title"], "endcard": ["name"],
    # briefing scenes (remotion/src/components/Briefing.tsx)
    "terminal": ["lines", "title"], "pulse": ["name"], "chapter": ["index", "title"], "stats": ["items"],
    "pane": ["file", "title"], "principles": ["title", "items"], "roadmap": ["title", "stages"], "contact": ["name"],
    # playground scenes (remotion/src/components/Playground.tsx)
    "pgHook": ["title"], "pgClip": ["file"], "pgWall": ["items", "title"], "pgScore": ["score", "title", "bars"], "pgEnd": ["name"],
    "thumb": ["file", "title"],
    # "Sprint Pulse" editorial brand promo (remotion/src/components/Pulse.tsx)
    "spOpen": ["lines"], "spTimeline": ["title", "items"], "spStats": ["items"], "spSite": ["file", "title"],
    "spVoice": ["title"], "spEvent": ["name"], "spTalk": ["time", "title", "speaker"], "spEnd": ["logo"],
    # contact-centre promo (remotion/src/components/Omni.tsx)
    "ocHook": ["title"], "ocScreen": ["file", "title"], "ocWord": ["text"], "ocEnd": ["logo", "name"],
    "ocFlow": ["title", "ai", "operator"], "oc360": ["title", "name", "nodes"], "ocLifecycle": ["title", "steps"],
    "ocHandoff": ["title", "message", "rules", "operator"],  # cover image (remotion/src/components/Thumbnail.tsx), see `studio thumbnail`
    # "Route" HR-platform promo (remotion/src/components/Route.tsx)
    "emOpen": ["lines"], "emScreen": ["file", "title"], "emSplit": ["title", "from", "parts", "tray", "to"],
    "emSteps": ["title", "source", "items", "steps"], "emWord": ["words"], "emEnd": ["name"],
    # control room scenes for call-centre / operations promos (remotion/src/components/ControlRoom.tsx, ControlRoomDiagrams.tsx)
    "crHook": ["title"], "crScreen": ["file", "title"], "crAiCall": ["title", "customer", "facts"],
    "crOutcomes": ["title", "source", "items"], "crFlow": ["title", "stages"], "crStats": ["title", "items"],
    "crTypes": ["title", "items"], "crFunnel": ["title", "items"], "crEnd": ["name"],
    # narrated control room demo (remotion/src/components/ControlRoomDemo.tsx)
    "crProgressive": ["title", "operators"], "crBroadcast": ["title", "message", "count"],
    "crStatusLimits": ["title", "statuses", "limit", "approval"],
    # call track scenes: a call as a multitrack timeline (remotion/src/components/CallTrack*.tsx), any aspect ratio
    **calltrack.REQUIRED,
    # step-by-step app tutorials (remotion/src/components/Guide.tsx)
    "gdCover": ["title"], "gdChapter": ["index", "title"], "gdFeature": ["file", "title"], "gdStep": ["file", "title"], "gdStore": ["title", "name", "installLabel"], "gdEnd": ["name"],
    # calm technical desktop-tool promos with screenshots (remotion/src/components/Lens.tsx)
    "lnHook": [], "lnLogo": ["title"], "lnShot": ["file"], "lnLines": ["lines"], "lnEnd": [], "lnCover": ["file", "target", "name", "title"],
    # football fan promos with club crests (remotion/src/components/Terrace.tsx)
    # cinematic documentary / profile films (remotion/src/components/Documentary.tsx)
    "dcHook": ["lines"], "dcYear": ["year", "lines"], "dcGraph": ["nodes"], "dcMorph": ["from", "to"],
    "dcScreen": ["file", "title"], "dcLines": ["lines"], "dcQuote": ["text"], "dcEnd": ["name", "role", "platforms", "tagline", "url"],
    # loud toy-box promos for arcade games (remotion/src/components/Rally.tsx)
    "ryClip": ["file"], "ryDesk": ["file", "note"], "ryCard": ["file", "aspect", "caption"], "ryTables": ["title", "items"],
    "ryTv": ["file", "phones", "caption"], "ryEnd": ["name", "spin", "backdrop", "chips", "cta"],
    "azHook": ["title", "logos"], "azPulse": ["items"], "azBoard": ["title", "rows", "votes"], "azEnd": ["logo", "name", "question", "url"], "azCover": ["logo", "name", "title", "url", "logos"], "azBrowse": ["file", "url"], "azFinish": ["logo", "name", "title", "url", "button", "logos"],  # cover image (remotion/src/components/Thumbnail.tsx), see `studio thumbnail`
    **cinema.REQUIRED, **story.REQUIRED, **footage.REQUIRED,
}
FILE_KEYS = {"logo": ["file"], "image": ["file"], "video": ["file"], "outro": ["logo"], "device": ["file"], "endcard": ["icon"], "pane": ["file"], "pgClip": ["file"], "pgEnd": ["icon"], "thumb": ["file", "logo"], "spSite": ["file"], "spEnd": ["logo"], "gdCover": ["icon"], "gdFeature": ["file"], "gdStep": ["file"], "gdStore": ["icon"], "gdEnd": ["icon"], "lnShot": ["file"], "lnCover": ["file"], "azEnd": ["logo"], "azCover": ["logo"], "azBrowse": ["file"], "azFinish": ["logo"], "dcScreen": ["file"], "ryClip": ["file"], "ryDesk": ["file"], "ryCard": ["file"], "ryTv": ["file"], "ryEnd": ["backdrop"], "ocScreen": ["file"], "ocEnd": ["logo", "partnerLogo"], "ocFlow": ["logo"], "emScreen": ["file"], "emEnd": ["logo"], "crScreen": ["file"], "crEnd": ["logo", "partnerLogo"], **calltrack.FILE_KEYS, **cinema.FILE_KEYS, **footage.FILE_KEYS, "dtMap": ["geo"]}
TRANSITIONS = {"fade", "slide", "wipe", "bubble", "sweep", "iris", "focus", "lightsweep", "none", *cinema.TRANSITIONS}


OC_CHANNELS = {"phone", "whatsapp", "instagram", "facebook", "telegram", "tiktok", "email", "web"}
OC_ICONS = {"bot", "headset", "user", "ticket", "star", "megaphone", "plug", "chat", "phone", "clock", "mood", "text",
            "hash", "check"}
OC_SHAPES = {"ocHook", "ocScreen", "ocFlow", "oc360", "ocLifecycle", "ocHandoff"}


def _check_oc_shape(sc: dict, t: str, where: str, errs: list[str]) -> None:
    """Nested keys of the contact-centre scenes (remotion/src/components/Omni*.tsx) that a render would crash on."""
    chans = sc.get("channels") or ([sc["channel"]] if sc.get("channel") else [])
    if not isinstance(chans, list) or any(c not in OC_CHANNELS for c in chans):
        errs.append(f"{where}: channels must be from {', '.join(sorted(OC_CHANNELS))}")

    def items(key: str) -> list:
        v = sc.get(key)
        if v is None:
            return []
        if not isinstance(v, list) or not all(isinstance(x, dict) and x.get("label") for x in v):
            errs.append(f"{where}: '{key}' must be a list of objects with a 'label'")
            return []
        return v

    for key in ("ai", "operator"):
        if key in sc and not (isinstance(sc[key], dict) and sc[key].get("label")):
            errs.append(f"{where}: '{key}' must be an object with a 'label'")
    for key in ("nodes", "rules"):
        for x in items(key):
            if x.get("icon") and x["icon"] not in OC_ICONS:
                errs.append(f"{where}: unknown icon {x['icon']!r}. Icons: {', '.join(sorted(OC_ICONS))}")
    if t == "ocLifecycle":
        steps = sc.get("steps")
        if not isinstance(steps, list) or len(steps) < 2 or not all(isinstance(x, str) and x for x in steps):
            errs.append(f"{where}: 'steps' must list at least 2 step names")


EM_SHAPES = {"emOpen", "emScreen", "emSplit", "emSteps", "emWord", "emEnd"}
# list key -> most entries the layout has room for
EM_STRING_LISTS = {"emOpen": {"lines": 3}, "emScreen": {"notes": 5}, "emSplit": {"parts": 8},
                   "emSteps": {"items": 8, "steps": 5, "results": 6}, "emWord": {"words": 6}}
EM_TEXT_KEYS = ("title", "index", "subtitle", "brand", "brandSub", "note", "from", "to", "tray", "source", "token",
                "resultsTitle", "name", "tagline", "url")


def _is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _check_em_shape(sc: dict, t: str, where: str, errs: list[str]) -> None:
    """Nested keys of the "Route" scenes (remotion/src/components/Route.tsx) that a render would crash on."""
    for key, most in EM_STRING_LISTS.get(t, {}).items():
        v = sc.get(key)
        if v is None:
            continue
        if not (isinstance(v, list) and all(isinstance(x, str) and x for x in v)):
            errs.append(f"{where}: '{key}' must be a list of non-empty strings")
        elif len(v) > most:
            errs.append(f"{where}: '{key}' has room for at most {most} entries")
    for key in EM_TEXT_KEYS:
        if sc.get(key) is not None and not isinstance(sc[key], str):
            errs.append(f"{where}: '{key}' must be text")
    if t == "emScreen":
        if "aspect" in sc and not (_is_num(sc["aspect"]) and 1.2 <= sc["aspect"] <= 2.2):
            errs.append(f"{where}: aspect (recording width / height) must be a number from 1.2 to 2.2")
        parts = sc.get("parts")
        if parts is not None and not (isinstance(parts, list) and parts and all(
                isinstance(p, dict) and _is_num(p.get("duration")) and p["duration"] > 0
                and _is_num(p.get("start", 0)) and p.get("start", 0) >= 0
                and _is_num(p.get("rate", 1)) and p.get("rate", 1) > 0 for p in parts)):
            errs.append(f"{where}: 'parts' must be a list of {{start >= 0, duration > 0, rate > 0}}")
    if t == "emSteps" and isinstance(sc.get("steps"), list) and len(sc["steps"]) < 2:
        errs.append(f"{where}: 'steps' must list at least 2 step names")
    if sc.get("side") not in (None, "left", "right"):
        errs.append(f"{where}: side must be left or right")
    rail = sc.get("rail")
    if rail is None:
        return
    stops = rail.get("stops") if isinstance(rail, dict) else None
    if not (isinstance(stops, list) and stops and all(isinstance(x, str) and x for x in stops)):
        errs.append(f"{where}: rail needs 'stops', a list of stop names")
        return
    at = rail.get("at", -1)
    if not (isinstance(at, int) and not isinstance(at, bool) and -1 <= at < len(stops)):
        errs.append(f"{where}: rail 'at' must be a stop index from -1 (no marker) to {len(stops) - 1}")
        return
    if "from" in rail:
        low = -1 if at == -1 else 0   # a marker that is on the route cannot start off it
        v = rail["from"]
        if not (isinstance(v, int) and not isinstance(v, bool) and low <= v < len(stops)):
            errs.append(f"{where}: rail 'from' must be a stop index from {low} to {len(stops) - 1}")


CR_SHAPES = {"crHook", "crScreen", "crAiCall", "crOutcomes", "crFlow", "crStats", "crTypes", "crFunnel", "crEnd",
             "crProgressive", "crBroadcast", "crStatusLimits"}
CR_TONES = {"good", "warn", "bad", "info", "muted"}
CR_ICONS = {"ai", "phone", "progressive", "auto", "sms", "users", "upload", "chart", "route", "check", "clock", "mic"}
# list key -> (fewest, most) entries the layout has room for
CR_LISTS = {"crAiCall": {"facts": (1, 6)}, "crOutcomes": {"items": (2, 6)}, "crFlow": {"stages": (2, 4)},
            "crStats": {"items": (1, 6)}, "crTypes": {"items": (1, 6)}, "crFunnel": {"items": (2, 5)},
            "crProgressive": {"operators": (1, 6)}, "crStatusLimits": {"statuses": (2, 10)}}
CR_PROGRESSIVE_LABELS = {"dialing", "noAnswer", "busy", "answered", "free", "talking"}
CR_TEXT_KEYS = ("title", "eyebrow", "subtitle", "brand", "label", "note", "customer", "sub", "summary", "stage",
                "source", "sourceSub", "token", "name", "tagline", "message", "countLabel", "tag", "counter", "operator")


def _check_cr_shape(sc: dict, t: str, where: str, errs: list[str]) -> None:
    """Nested keys of the control room scenes (remotion/src/components/ControlRoom*.tsx) that a render would crash on."""
    for key in ("emphasis", "points"):
        v = sc.get(key)
        if v is not None and not (isinstance(v, list) and all(isinstance(x, str) and x for x in v)):
            errs.append(f"{where}: '{key}' must be a list of non-empty strings")
    if isinstance(sc.get("points"), list) and len(sc["points"]) > 4:
        errs.append(f"{where}: 'points' has room for at most 4 lines")
    for key in CR_TEXT_KEYS:
        if sc.get(key) is not None and not isinstance(sc[key], str):
            errs.append(f"{where}: '{key}' must be text")
    if sc.get("seconds") is not None and not (_is_num(sc["seconds"]) and sc["seconds"] >= 0):
        errs.append(f"{where}: 'seconds' must be a number >= 0")
    aside = sc.get("aside")
    if aside is not None and not (isinstance(aside, dict) and all(isinstance(aside.get(k), str) and aside[k] for k in ("value", "label"))):
        errs.append(f"{where}: 'aside' must be an object with text 'value' and 'label'")
    for key, (low, most) in CR_LISTS.get(t, {}).items():
        v = sc.get(key)
        if not (isinstance(v, list) and all(isinstance(x, dict) and isinstance(x.get("label"), str) and x["label"] for x in v)):
            errs.append(f"{where}: '{key}' must be a list of objects with a 'label'")
            continue
        if not low <= len(v) <= most:
            errs.append(f"{where}: '{key}' needs {low} to {most} entries")
        for x in v:
            if x.get("tone") is not None and x["tone"] not in CR_TONES:
                errs.append(f"{where}: tone must be one of {', '.join(sorted(CR_TONES))}")
            if t == "crAiCall" and not (isinstance(x.get("value"), str) and x["value"]):
                errs.append(f"{where}: every fact needs a 'value' (text)")
            if t == "crStats" and not _is_num(x.get("value")):
                errs.append(f"{where}: every item needs a numeric 'value'")
            if t == "crStats" and x.get("decimals") is not None and x["decimals"] not in range(0, 5):
                errs.append(f"{where}: 'decimals' must be a whole number from 0 to 4")
            for k in ("sub", "prefix", "suffix", "value" if t in ("crOutcomes", "crFlow") else "display"):
                if x.get(k) is not None and not isinstance(x[k], str):
                    errs.append(f"{where}: '{k}' must be text")
            if t == "crFunnel" and not (_is_num(x.get("value")) and x["value"] >= 0):
                errs.append(f"{where}: every bar needs a 'value' >= 0")
            if t == "crTypes" and x.get("icon") not in CR_ICONS:
                errs.append(f"{where}: icon must be one of {', '.join(sorted(CR_ICONS))}")
    if t == "crFlow" and isinstance(sc.get("links"), list) and isinstance(sc.get("stages"), list):
        if len(sc["links"]) != len(sc["stages"]) - 1 or not all(isinstance(x, dict) and x.get("label") for x in sc["links"]):
            errs.append(f"{where}: 'links' needs one object with a 'label' per arrow (stages - 1)")
    chapter = sc.get("chapter")
    if chapter is not None:
        if not (isinstance(chapter, dict) and all(isinstance(chapter.get(k), str) and chapter[k] for k in ("index", "title"))):
            errs.append(f"{where}: 'chapter' must be an object with text 'index' and 'title'")
        elif (chapter.get("sub") is not None and not isinstance(chapter["sub"], str)) or not isinstance(chapter.get("ai", False), bool):
            errs.append(f"{where}: chapter 'sub' must be text and 'ai' true or false")
    _check_cr_demo(sc, t, where, errs)
    if t == "crScreen":
        if sc.get("layout") not in (None, "default", "wide"):
            errs.append(f"{where}: layout must be default or wide")
        if sc.get("side") not in (None, "left", "right"):
            errs.append(f"{where}: side must be left or right")
        if "aspect" in sc and not (_is_num(sc["aspect"]) and 1.2 <= sc["aspect"] <= 2.2):
            errs.append(f"{where}: aspect (recording width / height) must be a number from 1.2 to 2.2")


def _check_cr_demo(sc: dict, t: str, where: str, errs: list[str]) -> None:
    """Keys of the narrated-demo simulations (remotion/src/components/ControlRoomDemo.tsx)."""
    if t == "crProgressive":
        lines = sc.get("lines")
        if lines is not None and not (isinstance(lines, int) and not isinstance(lines, bool) and 4 <= lines <= 16):
            errs.append(f"{where}: 'lines' must be a whole number from 4 to 16")
        labels = sc.get("labels")
        if labels is not None and not (isinstance(labels, dict) and set(labels) <= CR_PROGRESSIVE_LABELS
                                       and all(isinstance(v, str) and v for v in labels.values())):
            errs.append(f"{where}: 'labels' takes text for {', '.join(sorted(CR_PROGRESSIVE_LABELS))}")
    if t == "crBroadcast" and not (_is_num(sc.get("count")) and sc["count"] >= 0):
        errs.append(f"{where}: 'count' must be a number >= 0")
    if t == "crStatusLimits":
        for x in sc.get("statuses") if isinstance(sc.get("statuses"), list) else []:
            if isinstance(x, dict) and x.get("minutes") is not None and not (_is_num(x["minutes"]) and x["minutes"] > 0):
                errs.append(f"{where}: status 'minutes' must be a number > 0")
        lim = sc.get("limit")
        if not (isinstance(lim, dict) and isinstance(lim.get("label"), str) and lim["label"] and _is_num(lim.get("minutes")) and 0 < lim["minutes"] <= 600
                and all(lim.get(k) is None or isinstance(lim[k], str) for k in ("ready", "toast"))):
            errs.append(f"{where}: 'limit' needs a text 'label' and 'minutes' from 1 to 600")
        ap = sc.get("approval")
        if not (isinstance(ap, dict) and all(isinstance(ap.get(k), str) and ap[k] for k in ("label", "by"))
                and (ap.get("approved") is None or isinstance(ap["approved"], str))):
            errs.append(f"{where}: 'approval' needs text 'label' and 'by'")


def frames(seconds: float, fps: float) -> int:
    # Round half up like JS Math.round in remotion/src/shared.ts (Python's round() is banker's:
    # 0.35 s at 30 fps would be 10 frames here but 11 in Remotion).
    return max(1, int(seconds * fps + 0.5))


def total_seconds(spec: dict) -> float:
    fps = spec["fps"]
    total = 0
    for i, s in enumerate(spec["scenes"]):
        total += frames(s["duration"], fps)
        t = s.get("transition")
        if i and t and t.get("type", "fade") != "none":
            total -= frames(t.get("duration", 0.5), fps)
    return max(1, total) / fps


def _project_file(project: Project, ref: str, where: str, errs: list[str]) -> str | None:
    p = (project.dir / ref).resolve()
    if not is_within(p, project.dir):
        errs.append(f"{where}: '{ref}' must be inside the project folder (put assets in projects/{project.name}/assets/)")
        return None
    if not p.is_file():
        errs.append(f"{where}: file not found: {ref}")
        return None
    return p.relative_to(project.dir).as_posix()


def validate(project: Project, spec: dict) -> dict:
    errs: list[str] = []
    s = dict(spec)
    fmt = s.get("format", "16:9")
    if "width" not in s or "height" not in s:
        if fmt not in FORMATS:
            errs.append(f"format must be one of {', '.join(FORMATS)} (or give width/height)")
        else:
            s["width"], s["height"] = FORMATS[fmt]
    s["width"], s["height"] = int(s.get("width", 1920)) // 2 * 2, int(s.get("height", 1080)) // 2 * 2
    s["fps"] = float(s.get("fps", 30))
    s["theme"] = dict(s.get("theme") or {})
    if s.get("brand", True):
        from . import brand
        b = brand.load(project)
        if b:  # the spec's own theme keys win over the project brand kit
            s["theme"] = {**brand.theme(b), **s["theme"]}
            s["_brand_note"] = f"theme from brand.json ({b.get('name') or project.name})"
    scenes = s.get("scenes") or []
    if not scenes:
        errs.append("no scenes")
    out_scenes = []
    for i, sc in enumerate(scenes, 1):
        sc = dict(sc)
        t = sc.get("type")
        where = f"scene {i} ({t})"
        if t not in REQUIRED:
            errs.append(f"scene {i}: unknown type {t!r}. Types: {', '.join(REQUIRED)}")
            continue
        try:
            if t in story.REQUIRED:
                story.load_data(project, sc)
            if t == "cnLayers":
                cinema.load_layers(project, sc)
        except StudioError as e:
            errs.append(f"{where}: {e}")
            continue
        if sc.get("energy") is not None and not (cinema.is_num(sc["energy"]) and 0 <= sc["energy"] <= 1):
            errs.append(f"{where}: energy (for `studio music`) must be a number from 0 to 1")
        for k in REQUIRED[t]:
            if not sc.get(k):
                errs.append(f"{where}: missing '{k}'")
        if t in OC_SHAPES:
            _check_oc_shape(sc, t, where, errs)
        if t in EM_SHAPES:
            _check_em_shape(sc, t, where, errs)
            if s["width"] < s["height"] * 1.6:
                errs.append(f"{where}: the em* scenes are laid out for a landscape frame (16:9 or wider)")
        if t in CR_SHAPES:
            _check_cr_shape(sc, t, where, errs)
            if s["width"] < s["height"] * 1.6:
                errs.append(f"{where}: the cr* scenes are laid out for a landscape frame (16:9 or wider)")
        resolve = lambda ref: _project_file(project, ref, where, errs)  # noqa: E731, B023 (used within this turn)
        try:
            if t in story.REQUIRED:
                story.check(project, sc, t, where, errs)
            if t in footage.REQUIRED:
                footage.check(project, sc, t, where, errs, resolve)
            if t in cinema.REQUIRED:
                cinema.check(sc, t, where, errs, resolve)
        except (TypeError, ValueError, KeyError, AttributeError, IndexError) as e:
            # specs are written by hand: a list where a word belongs must not end in a traceback
            errs.append(f"{where}: a field has the wrong form ({type(e).__name__}: {e})")
            continue
        if t in calltrack.REQUIRED:
            calltrack.check(sc, t, where, errs, s["width"], s["height"])
        try:
            if float(sc.get("duration", 0)) <= 0:
                raise ValueError
            sc["duration"] = float(sc["duration"])
        except (TypeError, ValueError):
            errs.append(f"{where}: duration (seconds) must be > 0")
            continue
        for k in FILE_KEYS.get(t, []):
            if sc.get(k):
                sc[k] = _project_file(project, sc[k], where, errs) or sc[k]
        if sc.get("autoCam") and t in ("device", "pane", "ocScreen", "azBrowse"):
            _auto_cam(project, sc, where, errs)
        if t == "pgWall":
            items = []
            for it in sc.get("items") or []:
                it = dict(it)
                it["file"] = _project_file(project, it.get("file", ""), where, errs) or it.get("file")
                items.append(it)
            sc["items"] = items
        if t == "ryTables":
            sc["items"] = [{**it, "file": _project_file(project, it.get("file", ""), where, errs) or it.get("file")}
                           for it in sc.get("items") or []]
        if t == "ryTv":
            sc["phones"] = [_project_file(project, f, where, errs) or f for f in sc.get("phones") or []]
        if t == "dcHook" and sc.get("flash"):
            sc["flash"] = [_project_file(project, f, where, errs) or f for f in sc["flash"]]
        if t == "slideshow":
            sc["images"] = [_project_file(project, f, where, errs) or f for f in sc.get("images", [])]
        if t == "chart":
            try:
                sc["data"] = [{"label": str(d["label"]), "value": float(d["value"])} for d in sc["data"]]
            except (KeyError, TypeError, ValueError):
                errs.append(f"{where}: data must be a list of {{label, value}}")
        tr = sc.get("transition")
        if tr:
            if tr.get("type", "fade") not in TRANSITIONS:
                errs.append(f"{where}: transition type must be one of {', '.join(sorted(TRANSITIONS))}")
            cinema.check_transition(tr, where, errs)
            d = float(tr.get("duration", 0.5))
            prev = out_scenes[-1]["duration"] if out_scenes else 0
            if i > 1 and tr.get("type", "fade") != "none" and not 0 < d < min(prev, sc["duration"]):
                errs.append(f"{where}: transition must be shorter than both neighbouring scenes")
        out_scenes.append(sc)
    s["scenes"] = out_scenes
    cinema.check_spec(s, errs)
    if not s.get("lang"):  # language-aware uppercase in the browser (Azerbaijani i -> İ)
        from .subs import guess_lang
        lang = guess_lang(json.dumps(out_scenes, ensure_ascii=False))
        if lang:
            s["lang"] = lang
    if s.get("music"):
        mu = dict(s["music"])
        mu["file"] = _project_file(project, mu.get("file", ""), "music", errs) or mu.get("file")
        s["music"] = mu
    if s.get("voiceover"):
        vo = dict(s["voiceover"])
        vo["file"] = _project_file(project, vo.get("file", ""), "voiceover", errs) or vo.get("file")
        s["voiceover"] = vo
    if s.get("beatSync") and not errs:
        _beat_sync(project, s, errs)
    if isinstance(s.get("sfx"), dict) and not errs:  # after beatSync: joins are final
        from . import sfx
        joins, t = [], 0.0
        for i, sc in enumerate(s["scenes"]):
            tr = sc.get("transition") or {}
            d = float(tr.get("duration", 0.5)) if i and tr and tr.get("type", "fade") != "none" else 0.0
            if i:
                joins.append({"time": t - d / 2, "kind": "transition" if d else "cut"})
            t += sc["duration"] - d
        try:
            s["sfxTracks"] = [{"file": e["file"], "at": e["at"], "volume": e["volume"]}
                              for e in sfx.place(project, joins, s["sfx"], "volume", 0.5)]
        except StudioError as e:
            errs.append(f"sfx: {e}")
    if errs:
        raise StudioError("Composition validation failed:\n  - " + "\n  - ".join(errs))
    footage.make_maps(project, s)
    return s


def _auto_cam(project: Project, sc: dict, where: str, errs: list[str]) -> None:
    """"autoCam": true | "path/x.events.json" | {"events": ..., "zoom": 1.6, ...}: camera keys from the
    web-recorder interaction log (clicks, marked elements), mapped onto the scene's start/rate/parts."""
    from . import autozoom
    ac = sc.pop("autoCam")
    opts = ac if isinstance(ac, dict) else ({"events": ac} if isinstance(ac, str) else {})
    try:
        if opts.get("events"):
            evp = (project.dir / opts["events"]).resolve()
            if not evp.is_file():
                raise StudioError(f"events file not found: {opts['events']}")
        else:
            evp = autozoom.find_events(project, project.dir / sc["file"])
        ev = autozoom.load_events(evp)
        keys = autozoom.camera(ev["events"], duration=ev.get("duration"), **{k: opts.get(k) for k in autozoom.DEFAULTS})
        sc["cam"] = autozoom.to_scene(keys, float(sc.get("start", 0)), float(sc.get("rate", 1)), sc.get("parts"))
    except StudioError as e:
        errs.append(f"{where}: autoCam: {e}")


def _beat_sync(project: Project, s: dict, errs: list[str]) -> None:
    """"beatSync": {"file": (default music.file), "grid": "beat|half|downbeat|bar2", "maxShift": 0.25,
    "pulse": 0..1}. Scene boundaries (transition midpoints) move onto the grid; beats go to Remotion."""
    from . import beats
    bs = s["beatSync"] if isinstance(s["beatSync"], dict) else {}
    ref = bs.get("file") or (s.get("music") or {}).get("file")
    if not ref:
        errs.append("beatSync: needs a file or a music track")
        return
    rel = _project_file(project, ref, "beatSync", errs)
    if not rel:
        return
    try:
        info = beats.analyze(project, project.dir / rel)
        g = beats.grid(info, bs.get("grid", "beat"))
    except StudioError as e:
        errs.append(f"beatSync: {e}")
        return
    scenes = s["scenes"]
    overlaps = [0.0] + [float((sc.get("transition") or {}).get("duration", 0.5))
                        if (sc.get("transition") or {}).get("type", "fade") != "none" and sc.get("transition") else 0.0
                        for sc in scenes[1:]]
    durs, n = beats.snap_durations([sc["duration"] for sc in scenes], g, float(bs.get("maxShift", 0.25)), overlaps)
    for sc, d in zip(scenes, durs):
        sc["duration"] = round(d, 4)
    s["beats"] = info["beats"]
    if bs.get("pulse"):
        s["beatPulse"] = max(0.0, min(1.0, float(bs["pulse"])))
    s["_beat_note"] = (f"beatSync: {n}/{len(scenes) - 1} scene changes on the {bs.get('grid', 'beat')} grid "
                       f"({info['bpm']:.1f} BPM)")


def load(project: Project, ref: str) -> tuple[Path, dict]:
    for c in (Path(ref), project.dir / "compositions" / ref, project.dir / "compositions" / f"{ref}.json"):
        if c.is_file():
            try:
                return c.resolve(), json.loads(c.read_text(encoding="utf-8-sig"))
            except json.JSONDecodeError as e:
                raise StudioError(f"{c} is not valid JSON: {e}") from None
    raise StudioError(f"Composition '{ref}' not found in {project.dir / 'compositions'}")


def summary(spec: dict) -> str:
    L = [f"Composition '{spec.get('name')}' {spec['width']}x{spec['height']} @ {spec['fps']:g} fps"
         f"{' (transparent)' if spec.get('transparent') else ''}, total {fmt_ts(total_seconds(spec))}"]
    t = 0.0
    for i, sc in enumerate(spec["scenes"], 1):
        tr = sc.get("transition")
        if i > 1 and tr and tr.get("type", "fade") != "none":
            t -= float(tr.get("duration", 0.5))
        label = sc.get("caption") or sc.get("title") or sc.get("text") or sc.get("name") or sc.get("file") or sc.get("cta") or ""
        join = f" <- {tr.get('type', 'fade')} {tr.get('duration', 0.5)}s" if tr and i > 1 else ""
        L.append(f"  {i:>2}. {fmt_ts(t)}  {sc['type']:<10} {sc['duration']:>5.1f}s  {str(label)[:50]}{join}")
        t += sc["duration"]
    if spec.get("music"):
        L.append(f"  music: {spec['music']['file']}")
    if spec.get("voiceover"):
        vo = spec["voiceover"]
        L.append(f"  voiceover: {vo['file']} from {vo.get('delay', 0):g}s, music ducked to {vo.get('duck', 0.3):g}x "
                 f"in {len(vo.get('regions') or [])} spoken block(s)")
    if spec.get("sfxTracks"):
        L.append(f"  sound effects: {len(spec['sfxTracks'])} (" + ", ".join(
            sorted({Path(x['file']).stem for x in spec['sfxTracks']})) + ")")
    if spec.get("motionBlur"):
        mb = spec["motionBlur"]
        L.append(f"  motion blur: {mb['samples']} sub-frames, {mb['shutter']:g} degree shutter, {mb['scope']} (final and --hq renders)")
    if spec.get("finish"):
        L.append("  finish: " + ", ".join(f"{k} {v:g}" for k, v in spec["finish"].items() if v))
    if spec.get("_brand_note"):
        L.append(f"  {spec['_brand_note']}")
    if spec.get("_beat_note"):
        L.append(f"  {spec['_beat_note']}")
    return "\n".join(L)


def _npx() -> str:
    exe = shutil.which("npx.cmd") or shutil.which("npx")
    if not exe:
        raise StudioError("npx not found; Node.js is required for compositions")
    if not (REMOTION_DIR / "node_modules" / "remotion").exists():
        raise StudioError(f"Remotion is not installed: run `npm install` in {REMOTION_DIR}")
    return exe


def _run(args: list[str], project: Project, label: str) -> None:
    cmd = [_npx(), "remotion", *args]
    with project.log.open("a", encoding="utf-8") as f:
        f.write(f"[remotion] {subprocess.list2cmdline(cmd)}\n")
    print(f"  {label}...", file=sys.stderr, flush=True)
    p = subprocess.run(cmd, cwd=REMOTION_DIR, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0 and not any(x.startswith("--concurrency") for x in args):
        # headless Chrome crashes / timeouts are usually transient or memory related: retry once, one tab
        print("  Remotion failed; retrying once with --concurrency=1", file=sys.stderr, flush=True)
        retry = [*cmd, "--concurrency=1"]
        with project.log.open("a", encoding="utf-8") as f:
            f.write(f"[remotion retry] {subprocess.list2cmdline(retry)}\n")
        p = subprocess.run(retry, cwd=REMOTION_DIR, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        tail = "\n".join((p.stderr or p.stdout).strip().splitlines()[-15:])
        raise StudioError(f"Remotion failed ({p.returncode}):\n{tail}")


def _gl_args(spec: dict) -> list[str]:
    # real GPU drawing for 3D scenes and shader backdrops (Chrome falls back to the CPU when there is none)
    return ["--gl=angle"] if cinema.needs_gpu(spec) else []


def _props_file(project: Project, spec: dict) -> Path:
    path = project.out_path("intermediates", f"{spec.get('name', 'comp')}_props.json")
    path.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
    return path


def _bundle(project: Project) -> Path:
    """One browser bundle for several stills. It holds a copy of the project files, so making it once instead
    of once per still saves most of the time. Lives in the ignored .cache folder; the caller deletes it."""
    out = ROOT / ".cache" / "remotion-stills" / uuid.uuid4().hex[:12]
    try:
        _run(["bundle", "src/index.ts", f"--public-dir={project.dir}", f"--out-dir={out}", "--log=error"], project, "bundling")
    except BaseException:
        if out.exists():
            shutil.rmtree(out, onexc=_writable)
        raise
    return out


def _writable(func, path, _exc) -> None:
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError as e:
        print(f"  could not remove the temporary {path}: {e}", file=sys.stderr)


def stills(project: Project, spec: dict, times: list[float]) -> list[Path]:
    props = _props_file(project, spec)
    last = frames(total_seconds(spec), spec["fps"]) - 1
    jobs = []
    for t in dict.fromkeys(times):  # the same moment twice would write one file from two threads
        out = project.out_path("renders/compositions", f"{spec.get('name', 'comp')}_still_{t:g}s.png")
        jobs.append((t, min(frames(t, spec["fps"]), last), out))

    def shoot(job: tuple[float, int, Path], entry: str, extra: list[str]) -> None:
        t, f, out = job
        _run(["still", entry, "Timeline", str(out), f"--props={props}", *extra, f"--frame={f}", "--log=error",
              *_gl_args(spec)], project, f"still at {t:g}s")
        if spec.get("finish"):
            cinema.finish_still(project, out, spec)

    if len(jobs) == 1:
        shoot(jobs[0], "src/index.ts", [f"--public-dir={project.dir}"])
        return [jobs[0][2]]
    bundle = _bundle(project)
    try:
        with ThreadPoolExecutor(max_workers=STILL_WORKERS) as pool:
            list(pool.map(lambda j: shoot(j, str(bundle), []), jobs))
    finally:
        shutil.rmtree(bundle, onexc=_writable)  # our own copy; read-only like the sources it was made from
    return [j[2] for j in jobs]


def render(project: Project, spec: dict, *, preview: bool = False, hq: bool = False) -> dict:
    """Final render into output/, or with `preview` a quick half-size one into renders/. `hq` with `preview`:
    the full-quality picture (motion blur, all samples) but still in renders/, to judge the look."""
    name = spec.get("name", "comp")
    transparent = bool(spec.get("transparent"))
    ext = "mov" if transparent else "mp4"
    sub = "renders/compositions" if preview else "output/compositions"
    out = project.out_path(sub, f"{name}{'_hq' if preview and hq else '_preview' if preview else ''}.{ext}")
    in_renders, preview = preview, preview and not hq
    ranges = cinema.blur_ranges(spec, frames) if spec.get("motionBlur") and not preview else []
    finished = bool(ranges or spec.get("finish"))
    whole = bool(ranges) and spec["motionBlur"]["scope"] == "all"
    master = out
    if finished:  # Remotion writes a near-lossless master, FFmpeg makes the delivery file from it
        master = project.out_path("intermediates", f"{name}_master.mp4")
    shown = spec
    if preview and cinema.needs_gpu(spec):
        shown = {**spec, "motion": {"subframes": 1, "averaged": 1, "quality": 0.35}}
    if transparent:
        args = ["--codec=prores", "--prores-profile=4444", "--pixel-format=yuva444p10le", "--image-format=png"]
    else:
        quality = "9" if finished and not preview else "17" if not preview else "24"
        args = ["--codec=h264", f"--crf={quality}", "--pixel-format=yuv420p", "--color-space=bt709"]
        if not preview:
            args += ["--jpeg-quality=95"]  # Remotion's default (80) leaves artifacts around fine text
    args += _gl_args(spec)
    if preview:
        args += ["--scale=0.5"]
    if os.environ.get("STUDIO_RENDER_CONCURRENCY"):  # fewer browser tabs: slower, but needs less memory
        args += [f"--concurrency={int(os.environ['STUDIO_RENDER_CONCURRENCY'])}"]

    length = fmt_ts(total_seconds(spec))
    bundle = _bundle(project) if ranges else None  # several renders of the same files
    entry = [str(bundle)] if bundle else ["src/index.ts"]
    files = [] if bundle else [f"--public-dir={project.dir}"]
    temporary: list[Path] = [master] if finished else []
    try:
        _run(["render", *entry, "Timeline", str(master), f"--props={_props_file(project, shown)}", *files, "--log=error",
              *args], project, f"rendering {name} ({length})")
        blurred = []
        if ranges:
            n = spec["motionBlur"]["samples"]
            props = _props_file(project, {**cinema.subframe_spec(spec, frames), "name": f"{name}_blur"})
            for i, (first, last) in enumerate(ranges, 1):
                part = project.out_path("intermediates", f"{name}_blur{i}.mp4")
                temporary.append(part)
                _run(["render", *entry, "Timeline", str(part), f"--props={props}", "--log=error", "--muted",
                      f"--frames={first * n}-{last * n - 1}", *args], project,
                     f"motion blur {i}/{len(ranges)}: {last - first} frames{' (whole film)' if whole else ''}")
                blurred.append((first, last, part))
        if finished:
            print("  finishing...", file=sys.stderr, flush=True)
            cinema.finish_video(project, master, out, spec, crf=24 if preview else 18, scale=0.5 if preview else 1.0,
                                blurred=blurred, total=frames(total_seconds(spec), spec["fps"]))
    finally:
        if bundle:
            shutil.rmtree(bundle, onexc=_writable)
        for f in temporary:  # our own intermediate renders
            f.unlink(missing_ok=True)
    meta = summarize(ffmpeg.probe(out), out)
    exp_w, exp_h = (spec["width"] // 2, spec["height"] // 2) if preview else (spec["width"], spec["height"])
    v = meta["video"] or {}
    checks = {
        "exists": out.exists() and out.stat().st_size > 0,
        "duration": abs(meta["duration"] - total_seconds(spec)) <= max(0.1, 2 / spec["fps"]),
        "resolution": (v.get("width"), v.get("height")) == (exp_w, exp_h),
        "alpha": (not transparent) or (v.get("pix_fmt") or "").startswith(("yuva", "rgba", "argb", "bgra", "gbrap")),
    }
    report = {"output": str(out), "metadata": meta, "checks": checks, "pass": all(checks.values())}
    out.with_name(out.name + ".qc.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    project.record("compose", composition=name, output=str(out.relative_to(project.dir)), preview=in_renders,
                   qc="pass" if report["pass"] else "FAIL")
    return report
