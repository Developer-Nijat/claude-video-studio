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
import shutil
import subprocess
import sys
from pathlib import Path

from . import ffmpeg
from .analyze import summarize
from .project import ROOT, Project, StudioError, is_within
from .timeutil import fmt_ts

REMOTION_DIR = ROOT / "remotion"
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
}
FILE_KEYS = {"logo": ["file"], "image": ["file"], "video": ["file"], "outro": ["logo"], "device": ["file"], "endcard": ["icon"], "pane": ["file"], "pgClip": ["file"], "pgEnd": ["icon"]}
TRANSITIONS = {"fade", "slide", "wipe", "bubble", "none"}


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
        for k in REQUIRED[t]:
            if not sc.get(k):
                errs.append(f"{where}: missing '{k}'")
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
        if t == "pgWall":
            items = []
            for it in sc.get("items") or []:
                it = dict(it)
                it["file"] = _project_file(project, it.get("file", ""), where, errs) or it.get("file")
                items.append(it)
            sc["items"] = items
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
            d = float(tr.get("duration", 0.5))
            prev = out_scenes[-1]["duration"] if out_scenes else 0
            if i > 1 and tr.get("type", "fade") != "none" and not 0 < d < min(prev, sc["duration"]):
                errs.append(f"{where}: transition must be shorter than both neighbouring scenes")
        out_scenes.append(sc)
    s["scenes"] = out_scenes
    if s.get("music"):
        mu = dict(s["music"])
        mu["file"] = _project_file(project, mu.get("file", ""), "music", errs) or mu.get("file")
        s["music"] = mu
    if errs:
        raise StudioError("Composition validation failed:\n  - " + "\n  - ".join(errs))
    return s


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


def _props_file(project: Project, spec: dict) -> Path:
    path = project.out_path("intermediates", f"{spec.get('name', 'comp')}_props.json")
    path.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
    return path


def stills(project: Project, spec: dict, times: list[float]) -> list[Path]:
    props = _props_file(project, spec)
    outs = []
    for t in times:
        f = min(frames(t, spec["fps"]), frames(total_seconds(spec), spec["fps"]) - 1)
        out = project.out_path("renders/compositions", f"{spec.get('name', 'comp')}_still_{t:g}s.png")
        _run(["still", "src/index.ts", "Timeline", str(out), f"--props={props}", f"--public-dir={project.dir}",
              f"--frame={f}", "--log=error"], project, f"still at {t:g}s")
        outs.append(out)
    return outs


def render(project: Project, spec: dict, *, preview: bool = False) -> dict:
    name = spec.get("name", "comp")
    transparent = bool(spec.get("transparent"))
    ext = "mov" if transparent else "mp4"
    sub = "renders/compositions" if preview else "output/compositions"
    out = project.out_path(sub, f"{name}{'_preview' if preview else ''}.{ext}")
    props = _props_file(project, spec)
    args = ["render", "src/index.ts", "Timeline", str(out), f"--props={props}", f"--public-dir={project.dir}",
            "--log=error"]
    if transparent:
        args += ["--codec=prores", "--prores-profile=4444", "--pixel-format=yuva444p10le", "--image-format=png"]
    else:
        args += ["--codec=h264", "--crf=17" if not preview else "--crf=24", "--pixel-format=yuv420p",
                 "--color-space=bt709"]
    if preview:
        args += ["--scale=0.5"]
    _run(args, project, f"rendering {name} ({fmt_ts(total_seconds(spec))})")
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
    project.record("compose", composition=name, output=str(out.relative_to(project.dir)), preview=preview,
                   qc="pass" if report["pass"] else "FAIL")
    return report
