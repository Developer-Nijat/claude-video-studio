"""Review packages for rendered outputs (Phase 6).

`build(project, output)` scans the file (black / frozen picture / dead air / loudness), classifies every finding
against the edit plan that produced it, and writes renders/review/<output-stem>/:
  REPORT.md        verdict, technical QC, classified findings, timeline, audio, what to look at
  report.json      the same, machine readable
  sheet.jpg        16 frames across the output (output timestamps)
  joins.jpg        a frame just before and just after each cut/transition (first 8 joins)
  findings.jpg     a frame inside each black/frozen finding (first 8)
  subtitles.jpg    frames at subtitle cue midpoints (burned subtitles), if any
  waveform.png     audio waveform

Classification of a finding:
  expected   explained by the plan (fade in/out, fade-through-black transition, motion-graphics segment,
             muted / no-audio segment)
  inherited  the source media already has the same condition at the mapped time
  UNEXPECTED neither: look at it
"""

from __future__ import annotations

import json
from pathlib import Path

from . import ffmpeg, frames, qc
from .analyze import summarize
from .project import Project, StudioError, is_within
from .timeutil import fmt_short, fmt_ts


# ---------------- timeline (stored with every render) ----------------
def timeline_of(project: Project, plan) -> dict:
    segs, t = [], 0.0
    for i, s in enumerate(plan.segments):
        if i and s.transition:
            t -= s.transition["duration"]
        kind = "footage"
        for sub in ("output/compositions", "renders/compositions"):
            if is_within(s.path, project.dir / sub):
                kind = "composition"
        segs.append({"index": i + 1, "media": s.media, "path": str(s.path), "kind": kind,
                     "out_start": round(t, 3), "out_end": round(t + s.out_duration, 3),
                     "src_start": s.start, "src_end": s.end, "speed": s.speed,
                     "silent": bool(s.mute or not s.has_audio or plan.audio.get("mute")),
                     "transition_in": s.transition})
        t += s.out_duration
    return {"duration": round(plan.duration, 3), "segments": segs,
            "fade_in": float(plan.video.get("fade_in") or 0), "fade_out": float(plan.video.get("fade_out") or 0),
            "audio_replaced": bool(plan.audio.get("replace")), "music": bool(plan.audio.get("music"))}


def joins(tl: dict) -> list[dict]:
    out = []
    for s in tl["segments"][1:]:
        tr = s["transition_in"]
        out.append({"time": s["out_start"] + (tr["duration"] / 2 if tr else 0), "segment": s["index"],
                    "kind": f"{tr['type']} {tr['duration']}s" if tr else "cut"})
    return out


# ---------------- classification ----------------
def _overlap(a: float, b: float, c: float, d: float) -> float:
    return max(0.0, min(b, d) - max(a, c))


def _source_has(kind: str, path: Path, a: float, b: float) -> bool:
    """Does the source show the same condition over (most of) [a, b]? Runs a short detection on that range."""
    if b - a < 0.1:
        return False
    d = b - a
    if kind == "black":
        flt = ["-an", "-vf", "scale=-2:'min(360,ih)',blackdetect=d=0.1:pix_th=0.10"]
    elif kind == "freeze":
        flt = ["-an", "-vf", f"scale=-2:'min(360,ih)',freezedetect=n=0.003:d={max(0.3, d * 0.5):.2f}"]
    else:
        flt = ["-vn", "-af", "silencedetect=noise=-50dB:d=0.3"]
    p = ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-ss", f"{max(0, a):.3f}", "-t", f"{d:.3f}", "-i", str(path),
                    *flt, "-f", "null", "-"], check=False)
    if kind == "black":
        covered = sum(float(e) - float(s) for s, e in qc._BLACK.findall(p.stderr))
    else:
        rx_s, rx_e = (qc._FREEZE_S, qc._FREEZE_E) if kind == "freeze" else (qc._SIL_S, qc._SIL_E)
        covered = sum(e - s for s, e in qc._pairs([float(x) for x in rx_s.findall(p.stderr)],
                                                    [float(x) for x in rx_e.findall(p.stderr)], d))
    return covered >= 0.6 * d


def classify(kind: str, a: float, b: float, tl: dict | None) -> tuple[str, str]:
    if not tl:
        return "UNEXPECTED", "no plan context (file not rendered by the studio)"
    total = tl["duration"]
    if kind == "black":
        if tl["fade_in"] and a <= 0.05 and b <= tl["fade_in"] + 0.15:
            return "expected", "video fade-in"
        if tl["fade_out"] and a >= total - tl["fade_out"] - 0.15:
            return "expected", "video fade-out"
        for s in tl["segments"]:
            tr = s["transition_in"]
            if tr and tr["type"] == "fadeblack" and _overlap(a, b, s["out_start"], s["out_start"] + tr["duration"]) > 0:
                return "expected", f"fade-through-black into segment {s['index']}"
    # ignore slivers at segment boundaries (transitions, detector edges): judge only real overlaps
    segs = [s for s in tl["segments"] if _overlap(a, b, s["out_start"], s["out_end"]) >= min(0.25, (b - a) * 0.5)]
    if not segs:
        return "UNEXPECTED", "outside every segment"
    reasons = []
    for s in segs:
        if kind in ("freeze", "black") and s["kind"] == "composition":
            reasons.append(("expected", f"motion-graphics segment {s['index']}"))
            continue
        if kind == "silence" and (s["silent"] or s["kind"] == "composition") and not tl["music"]:
            reasons.append(("expected", f"segment {s['index']} has no audio / is muted"))
            continue
        if kind == "silence" and tl["audio_replaced"]:
            reasons.append(("inherited", "replacement audio is silent here"))
            continue
        oa, ob = max(a, s["out_start"]), min(b, s["out_end"])
        sa = s["src_start"] + (oa - s["out_start"]) * s["speed"]
        sb = s["src_start"] + (ob - s["out_start"]) * s["speed"]
        if _source_has(kind, Path(s["path"]), sa, sb):
            reasons.append(("inherited", f"source '{s['media']}' has it at {fmt_short(sa)}-{fmt_short(sb)}"))
        else:
            reasons.append(("UNEXPECTED", f"source '{s['media']}' {fmt_short(sa)}-{fmt_short(sb)} does not"))
    for level in ("UNEXPECTED", "inherited", "expected"):
        hits = [r for lv, r in reasons if lv == level]
        if hits:
            return level, "; ".join(hits)
    return "UNEXPECTED", ""


# ---------------- package ----------------
def _sheet(src: Path, items: list[tuple[str, float]], aspect: float, head: str, out: Path, tmp: Path, width: int) -> Path | None:
    imgs = []
    for k, (label, t) in enumerate(items):
        # unique name per sheet and frame: a stale file from another sheet must never be reused
        dst = tmp / f"{out.stem}_{k:03d}.jpg"
        dst.unlink(missing_ok=True)
        p = frames.grab_file(src, max(0.0, t), dst, width)
        if p:
            imgs.append((label, p))
    return frames.layout(imgs, aspect, head, out) if imgs else None


def _checks_list(checks) -> list[dict] | None:
    """qc.check() stores a list of {check, ok, detail}; compose stores {name: bool}. Accept both."""
    if isinstance(checks, dict):
        return [{"check": k, "ok": bool(v), "detail": "ok" if v else "failed"} for k, v in checks.items()]
    return checks


def build(project: Project, output: Path, *, scan_kwargs: dict | None = None) -> dict:
    output = output.resolve()
    if not output.is_file():
        raise StudioError(f"Not a file: {output}")
    qc_file = output.with_name(output.name + ".qc.json")
    qc_rep = json.loads(qc_file.read_text(encoding="utf-8-sig")) if qc_file.exists() else None
    tl = (qc_rep or {}).get("timeline")
    if not tl and qc_rep and qc_rep.get("plan"):  # rendered before timelines were stored: rebuild from the plan
        try:
            from . import plan as plan_mod
            _, data = plan_mod.load_file(project, qc_rep["plan"])
            tl = timeline_of(project, plan_mod.build(project, data))
        except StudioError:
            tl = None
    meta = summarize(ffmpeg.probe(output), output)
    sc = qc.scan(output, log=project.log, **(scan_kwargs or {}))
    findings = []
    for kind in ("black", "freeze", "silence"):
        for a, b in sc[kind]:
            level, why = classify(kind, a, b, tl)
            findings.append({"kind": kind, "start": a, "end": b, "duration": round(b - a, 3), "level": level,
                             "reason": why})
    rel = output.relative_to(project.dir) if is_within(output, project.dir) else Path(output.name)
    d = project.out_dir("renders/review", rel.with_suffix("").as_posix().replace("/", "_"))
    tmp = d / "_frames"
    tmp.mkdir()
    v = meta["video"]
    files = {}
    if v:
        aspect = v["display_width"] / v["display_height"]
        dur = meta["duration"]
        w = 480 if aspect >= 1 else 300
        files["sheet"] = _sheet(output, [(f"{fmt_short(t)}", t) for t in frames.even_times(dur, 16)], aspect,
                                f"{output.name}  |  {fmt_ts(dur)}  |  {v['width']}x{v['height']}", d / "sheet.jpg", tmp, w)
        if tl:
            jn = joins(tl)[:8]
            if jn:
                items = []
                for j in jn:
                    items += [(f"{j['kind']} #{j['segment']} before {fmt_short(j['time'] - 0.15)}", j["time"] - 0.15),
                              (f"after {fmt_short(j['time'] + 0.15)}", j["time"] + 0.15)]
                files["joins"] = _sheet(output, items, aspect, f"Joins (frame before / after each)", d / "joins.jpg",
                                        tmp, w)
        vis = [f for f in findings if f["kind"] in ("black", "freeze")]
        vis.sort(key=lambda f: f["level"] != "UNEXPECTED")
        if vis:
            files["findings"] = _sheet(output, [(f"{f['level']} {f['kind']} {fmt_short(f['start'])}",
                                                 (f["start"] + f["end"]) / 2) for f in vis[:8]], aspect,
                                       "Findings (frame inside each)", d / "findings.jpg", tmp, w)
        side = (qc_rep or {}).get("subtitles_sidecar")
        if side and Path(side).exists():
            from .subs import load_cues
            cues = load_cues(Path(side))
            step = max(1, len(cues) // 8)
            pick = cues[::step][:8]
            files["subtitles"] = _sheet(output, [(f"cue {fmt_short(c.start)}", (c.start + c.end) / 2) for c in pick],
                                        aspect, f"Subtitles ({len(cues)} cues; frames at cue midpoints)",
                                        d / "subtitles.jpg", tmp, w)
    if meta["audio"]:
        wav = d / "waveform.png"
        ffmpeg.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(output), "-filter_complex",
                    "aformat=channel_layouts=mono,showwavespic=s=1600x240:colors=0xE8B53A", "-frames:v", "1",
                    str(wav)], log=project.log, check=False)
        if wav.exists():
            files["waveform"] = wav
    for p in tmp.iterdir():  # our own temporary frame files
        p.unlink()
    tmp.rmdir()
    # viewer-side checks: pacing for every render, platform UI zones for vertical ones
    from . import checks
    rhythm = safe = None
    if v:
        try:
            if tl:
                st = [s["out_start"] for s in tl["segments"]]
                durs = [round(b - a, 3) for a, b in zip(st, st[1:] + [tl["duration"]])]
            else:
                cuts, _ = checks.shot_cuts(output)
                st = [0.0] + [c for c in cuts if 0.2 < c < meta["duration"] - 0.2]
                durs = [round(b - a, 3) for a, b in zip(st, st[1:] + [meta["duration"]])]
            rhythm = checks.rhythm(durs, starts=st, video=output)
        except Exception as e:  # pacing is advisory: never break the review
            rhythm = {"error": str(e)}
        if v["display_height"] > v["display_width"]:
            files["safezones"] = checks.safezone_sheet(output, meta["duration"], d / "safezones.jpg")
            safe = [z for z in checks.zone_activity(output, meta["duration"]) if z["share"] >= 0.25]
    unexpected = [f for f in findings if f["level"] == "UNEXPECTED"]
    tech_ok = qc_rep["pass"] if qc_rep else None
    verdict = ("PASS" if tech_ok is not False and not unexpected else
               "CHECK" if tech_ok is not False else "FAIL")
    report = {"output": str(output), "verdict": verdict, "technical_qc": tech_ok, "metadata": meta, "scan": sc,
              "findings": findings, "timeline": tl, "files": {k: str(v) for k, v in files.items() if v},
              "qc_checks": _checks_list((qc_rep or {}).get("checks")), "rhythm": rhythm, "safe_zone_detail": safe}
    (d / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    (d / "REPORT.md").write_text(markdown(report), encoding="utf-8")
    project.record("review", output=str(rel), verdict=verdict, unexpected=len(unexpected))
    report["dir"] = str(d)
    return report


def markdown(r: dict) -> str:
    m = r["metadata"]
    v = m["video"] or {}
    L = [f"# Review: {Path(r['output']).name}", "",
         f"**Verdict: {r['verdict']}**  (PASS = technical QC passed and no unexpected findings; CHECK = look at the "
         f"unexpected findings; FAIL = technical QC failed)", "",
         f"- Duration {fmt_ts(m['duration'])}, {v.get('width')}x{v.get('height')} {v.get('fps')} fps {v.get('codec')}, "
         f"audio: {', '.join(a['codec'] for a in m['audio']) or 'none'}, subtitles tracks: {len(m['subtitles'])}"]
    ld = r["scan"].get("loudness")
    if ld:
        L.append(f"- Loudness {ld['integrated_lufs']} LUFS, true peak {ld['true_peak_dbfs']} dBFS, LRA {ld['lra_lu']} LU")
    if r.get("qc_checks"):
        L += ["", "## Technical QC"]
        L += [f"- [{'ok' if c['ok'] else 'XX'}] {c['check']}: {c['detail']}" for c in r["qc_checks"]]
    else:
        L += ["", "Technical QC: no .qc.json found (file not rendered by the studio); run `studio qc` for spec checks."]
    L += ["", f"## Content findings ({len(r['findings'])})"]
    if not r["findings"]:
        L.append("None: no black (>=0.3 s), frozen (>=2 s) or silent (>=1.5 s, -50 dB) sections.")
    for f in sorted(r["findings"], key=lambda f: (f["level"] != "UNEXPECTED", f["start"])):
        L.append(f"- **{f['level']}** {f['kind']} {fmt_ts(f['start'])} - {fmt_ts(f['end'])} ({f['duration']:.1f}s): {f['reason']}")
    tl = r.get("timeline")
    if tl:
        L += ["", "## Timeline", "| # | media | kind | output | source | speed | join |", "|---|---|---|---|---|---|---|"]
        for s in tl["segments"]:
            tr = s["transition_in"]
            L.append(f"| {s['index']} | {s['media']} | {s['kind']} | {fmt_short(s['out_start'])}-{fmt_short(s['out_end'])} "
                     f"| {fmt_short(s['src_start'])}-{fmt_short(s['src_end'])} | {s['speed']:g}x | "
                     f"{(tr['type'] + ' ' + str(tr['duration']) + 's') if tr else ('cut' if s['index'] > 1 else '-')} |")
    rh = r.get("rhythm")
    if rh and rh.get("shots"):
        from .checks import describe_rhythm
        L += ["", "## Rhythm (advisory)"] + [f"- {x}" for x in describe_rhythm(rh).split("\n")]
    if r.get("safe_zone_detail") is not None:
        L += ["", "## Platform safe zones (9:16)",
              "See `safezones` image: red boxes are the TikTok / Reels / Shorts UI. Titles, faces and the CTA must "
              "stay outside them."]
        L += [f"- detail inside '{z['zone']}' in {int(z['share'] * 100)}% of sampled frames: check it is not "
              f"important text" for z in r["safe_zone_detail"]]
    L += ["", "## Evidence to look at (read these images before approving)"]
    for k, p in r["files"].items():
        L.append(f"- {k}: `{p}`")
    return "\n".join(L) + "\n"
