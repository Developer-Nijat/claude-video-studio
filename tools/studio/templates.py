"""Reusable edit templates (templates/edits/*.json) and batch application.

A template is an edit plan without concrete segments:
{
  "template": "shorts-branded", "description": "...",
  "vars": {"logo": "assets/logo.png", "music": ""},          # defaults; override with --var k=v
  "name": "{{media}}_shorts",
  "segments": "full" | {"trim": {"start": 0, "end": 60}} | {"silence_cut": {"speech": false, "min": 0.5, "pad": 0.15}},
  "subtitles": {"auto": true, "language": null, "burn": true, "style": {...}},   # newest SRT of the media, if any
  ... any other plan keys (profile, reframe, color, overlays, audio, video) ...
}
Strings may contain {{var}}; built-ins: {{media}}, {{project}}, {{template}}.
A block whose "file" is empty after substitution is dropped (lets templates have optional logo/music).
"""

from __future__ import annotations

import copy
import json
import re
from pathlib import Path

from . import ops
from .analyze import load_metadata
from .project import ROOT, Media, Project, StudioError

TEMPLATES_DIR = ROOT / "templates" / "edits"
_VAR = re.compile(r"\{\{\s*([A-Za-z0-9_]+)\s*\}\}")


def list_templates() -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8-sig")) for p in sorted(TEMPLATES_DIR.glob("*.json"))]


def load(name: str) -> dict:
    path = TEMPLATES_DIR / f"{name}.json"
    if not path.exists():
        raise StudioError(f"Unknown template '{name}'. Available: " + ", ".join(t["template"] for t in list_templates()))
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _subst(obj, vars_: dict):
    if isinstance(obj, str):
        def rep(m):
            if m.group(1) not in vars_:
                raise StudioError(f"Template variable '{m.group(1)}' has no value (use --var {m.group(1)}=...)")
            return str(vars_[m.group(1)])
        full = _VAR.fullmatch(obj.strip())
        if full and full.group(1) in vars_ and not isinstance(vars_[full.group(1)], str):
            return vars_[full.group(1)]  # keep numbers/bools typed
        return _VAR.sub(rep, obj)
    if isinstance(obj, list):
        return [_subst(x, vars_) for x in obj]
    if isinstance(obj, dict):
        return {k: _subst(v, vars_) for k, v in obj.items()}
    return obj


def _prune(obj):
    """Drop dicts whose 'file' is empty (optional assets)."""
    if isinstance(obj, list):
        return [_prune(x) for x in obj if not (isinstance(x, dict) and x.get("file") == "")]
    if isinstance(obj, dict):
        return {k: _prune(v) for k, v in obj.items() if not (isinstance(v, dict) and v.get("file") == "")}
    return obj


def find_subtitles(project: Project, m: Media, language: str | None) -> Path | None:
    """Prefer corrected files, newest first."""
    d = project.dir / "subtitles"
    pat = f"{m.id}.{language}*.srt" if language else f"{m.id}.*.srt"
    files = sorted(d.glob(pat), key=lambda p: ("corrected" in p.name, p.stat().st_mtime), reverse=True)
    if files:
        return files[0]
    # no SRT yet, but a transcript exists: build one (same layout as `studio transcribe`)
    from . import subs, transcribe
    try:
        tr = transcribe.load_transcript(project, m, language)
    except StudioError:
        return None
    if not tr["segments"]:
        return None
    return subs.save(subs.cues_from_transcript(tr), project.out_path("subtitles", f"{m.id}.{tr['language']}.srt"))


def build_plan(project: Project, template: dict, m: Media, extra_vars: dict | None = None) -> tuple[dict, list[str]]:
    notes: list[str] = []
    vars_ = dict(template.get("vars") or {})
    vars_.update(extra_vars or {})
    vars_.update({"media": m.id, "project": project.name, "template": template["template"]})
    t = _prune(_subst(copy.deepcopy({k: v for k, v in template.items()
                                     if k not in ("template", "description", "vars")}), vars_))
    dur = load_metadata(project, m)["duration"]
    seg_rule = t.pop("segments", "full")
    if seg_rule == "full":
        segs = [ops.seg(m, 0, None)]
    elif isinstance(seg_rule, dict) and "trim" in seg_rule:
        tr = seg_rule["trim"]
        segs = [ops.seg(m, float(tr.get("start", 0)), min(float(tr["end"]), dur) if tr.get("end") else None)]
    elif isinstance(seg_rule, dict) and "silence_cut" in seg_rule:
        sc = seg_rule["silence_cut"]
        speech = sc.get("speech", False)
        speech = speech if isinstance(speech, bool) else str(speech).lower() in ("1", "true", "yes")
        keep, st = ops.silence_keep_ranges(project, m, noise_db=float(sc.get("noise", -30)),
                                           min_silence=float(sc.get("min", 0.5)), pad=float(sc.get("pad", 0.15)),
                                           speech=speech, language=sc.get("language") or None)
        segs = [ops.seg(m, a, b) for a, b in keep]
        notes.append(f"silence cut: keep {st['kept']:.1f}s of {st['original']:.1f}s")
    else:
        raise StudioError(f"Template segments rule not understood: {seg_rule!r}")
    sub = t.pop("subtitles", None)
    if sub and sub.get("auto"):
        path = find_subtitles(project, m, sub.get("language"))
        if path:
            t["subtitles"] = {k: v for k, v in sub.items() if k not in ("auto",)} | {
                "file": str(path.relative_to(project.dir)), "media": m.id}
            notes.append(f"subtitles: {path.name}")
        else:
            notes.append("subtitles: none found for this media (run studio transcribe first), skipped")
    elif sub:
        t["subtitles"] = sub
    plan = {"version": 1, "name": t.pop("name", f"{m.id}_{template['template']}"), **t, "segments": segs,
            "template": template["template"]}
    return plan, notes


def parse_vars(items: list[str] | None) -> dict:
    out = {}
    for it in items or []:
        if "=" not in it:
            raise StudioError(f"--var must be key=value, got {it!r}")
        k, v = it.split("=", 1)
        out[k.strip()] = v
    return out
