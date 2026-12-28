"""`studio` command line. Run `uv run studio --help`."""

from __future__ import annotations

import argparse
import json
import shutil
import re
import sys
from pathlib import Path

from . import __version__, analyze, caps, ffmpeg, frames, ops, profiles, qc, render, review
from . import plan as plan_mod
from .project import PROJECTS_DIR, ROOT, Project, StudioError, unique_path
from .timeutil import fmt_ts, parse_time


def _p(*a):
    print(*a, flush=True)


# ---------------- commands ----------------
def cmd_doctor(a):
    _p(f"Studio {__version__}  root={ROOT}")
    _p(f"projects dir: {PROJECTS_DIR}")
    for tool in ("ffmpeg", "ffprobe", "node", "uv", "nvidia-smi"):
        path = shutil.which(tool)
        _p(f"  {tool:<11} {'OK  ' + path if path else 'MISSING'}")
    _p("  ffmpeg:     " + ffmpeg.version("ffmpeg"))
    c = caps.get(refresh=a.refresh)
    _p(f"\nEncoder probe ({c['probed']}{', cached' if not a.refresh else ''}):")
    for enc, r in c["encoders"].items():
        _p(f"  {enc:<12} {'OK' if r['ok'] else 'FAIL  ' + r['error'][:110]}")
    _p("Hardware decode:")
    for hw, r in c["decode"].items():
        _p(f"  {hw:<12} {'OK' if r['ok'] else 'FAIL'}")
    _p(f"\nSelected: h264={caps.best_encoder('h264')}  hevc={caps.best_encoder('hevc')}  decode={caps.hw_decode()}")
    free = shutil.disk_usage(ROOT).free / 1e9
    _p(f"Disk free: {free:.0f} GB")


def cmd_new(a):
    p = Project.create(a.name, a.description or "")
    _p(f"Created project '{p.name}' at {p.dir}")


def cmd_list(a):
    names = Project.list_all()
    if not names:
        _p(f"No projects yet in {PROJECTS_DIR}")
    for n in names:
        p = Project.open(n)
        _p(f"- {n} ({len(p.media_list())} media)")


def cmd_info(a):
    p = Project.open(a.project)
    m = p.manifest()
    _p(f"Project {m['name']}  created {m['created']}  dir {p.dir}")
    if m.get("description"):
        _p(f"  {m['description']}")
    for item in p.media_list():
        meta_file = p.dir / "analysis" / "metadata" / f"{item.id}.json"
        extra = ""
        if meta_file.exists():
            s = json.loads(meta_file.read_text(encoding="utf-8-sig"))["summary"]
            v = s["video"]
            extra = f"  {fmt_ts(s['duration'])}" + (f" {v['display_width']}x{v['display_height']} {v['fps']}fps" if v else " audio")
        _p(f"  [{item.id}] {item.file} ({item.mode}){extra}")
    for h in m.get("history", [])[-a.history:]:
        _p(f"  {h['time']} {h['action']} {', '.join(f'{k}={v}' for k, v in h.items() if k not in ('time', 'action'))}")


def cmd_import(a):
    import glob as _glob
    p = Project.open(a.project)
    files: list[str] = []
    for f in a.files:  # PowerShell does not expand wildcards for native programs; do it here
        files += sorted(_glob.glob(f)) if any(ch in f for ch in "*?[") else [f]
    if not files:
        raise StudioError("No files matched")
    for f in files:
        m = p.import_media(Path(f), reference=a.reference, media_id=a.id if len(files) == 1 else None)
        s = analyze.metadata(p, m)
        v = s["video"]
        desc = f"{v['display_width']}x{v['display_height']} {v['fps']}fps" if v else "audio only"
        _p(f"Imported [{m.id}] {m.file} as {m.mode}: {fmt_ts(s['duration'])}, {desc}")


def cmd_probe(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    s = analyze.metadata(p, m)
    _p(json.dumps(s, indent=2, ensure_ascii=False) if a.json else analyze.human_summary(s, {}))


def cmd_detect(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    want = tuple(a.only.split(",")) if a.only else ("scenes", "black", "silence", "loudness")
    det = analyze.detect(p, m, scene_threshold=a.threshold, min_scene=a.min_scene, noise_db=a.noise,
                         silence_min=a.silence_min, want=want, engine=a.engine, engine_threshold=a.engine_threshold)
    _p(analyze.human_summary(analyze.load_metadata(p, m), det))


def _times_from_args(p, m, a):
    at = [parse_time(x) for x in a.at.split(",")] if a.at else None
    return frames.times_for(p, m, mode="scenes" if a.scenes else "even", count=a.count, every=a.every, at=at)


def cmd_frames(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    times, label = _times_from_args(p, m, a)
    got = frames.extract(p, m, times, label=label, width=a.width, fmt=a.format, max_frames=a.max)
    _p(f"Extracted {len(got)} frames to {got[0][1].parent}")
    for t, path in got[:a.list]:
        _p(f"  {fmt_ts(t)}  {path.name}")


def cmd_sheet(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    times, label = _times_from_args(p, m, a)
    out = frames.contact_sheet(p, m, times, label=label, cols=a.cols)
    _p(f"Contact sheet: {out}")


def cmd_analyze(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    meta = analyze.metadata(p, m)
    det = analyze.detect(p, m, scene_threshold=a.threshold, noise_db=a.noise, engine=a.engine)
    sheet = None
    if meta["video"]:
        n_scenes = len(det.get("scenes", []))
        mode = "scenes" if 4 <= n_scenes <= a.count else "even"
        times, label = frames.times_for(p, m, mode=mode, count=a.count)
        sheet = frames.contact_sheet(p, m, times, label=label)
    text = analyze.human_summary(meta, det, sheet)
    out = p.dir / "analysis" / f"{m.id}_summary.md"
    out.write_text(text + "\n", encoding="utf-8")
    p.record("analyze", media=m.id)
    _p(text)
    _p(f"\nSummary saved: {out}")


# ---------------- Phase 2: plans, rendering, editing ----------------
def _policy(key: str) -> str:
    cfg = ROOT / "studio.config.json"
    if cfg.exists():
        try:
            return json.loads(cfg.read_text(encoding="utf-8-sig")).get("execution_policy", {}).get(key, "ask")
        except json.JSONDecodeError:
            raise StudioError(f"{cfg} is not valid JSON") from None
    return "ask"


def _overrides(a) -> dict:
    return {"fps": getattr(a, "fps", None), "video.quality": getattr(a, "quality", None),
            "video.codec": getattr(a, "vcodec", None), "width": getattr(a, "width", None),
            "height": getattr(a, "height", None)}


def _execute(p: Project, data: dict, a, *, save_plan: bool = True) -> None:
    if save_plan:
        path = plan_mod.save(p, data)
        _p(f"Plan saved: {path}")
    pl = plan_mod.build(p, data, overrides=_overrides(a))
    enc = profiles.resolve_encoder(pl.profile, a.encoder)
    ext = pl.profile["container"]
    target = f"renders/{pl.name}_preview.{ext}" if a.preview else f"output/{pl.name}.{ext}"
    _p(plan_mod.summary(pl, enc, target))
    if getattr(a, "graph", False):
        _p("\n" + render.build_graph(pl, preview=a.preview)[1])
    if a.plan_only:
        _p("\n(plan only: nothing rendered)")
        return
    if not a.preview and not a.yes and _policy("final_render") == "ask":
        raise StudioError("Final render needs approval (execution_policy.final_render = 'ask' in studio.config.json). "
                          "Review the plan above, then re-run with --yes, or use --preview.")
    report = render.render(p, pl, encoder=enc, preview=a.preview, keep_intermediate=getattr(a, "keep_intermediate", False))
    _p("\n" + qc.format_report(report))
    for note in report.get("notes") or []:
        _p(f"  NOTE: {note}")
    if not report["pass"]:
        raise StudioError("Render finished but QC failed; see the .qc.json next to the output")
    want_review = (not a.preview and not getattr(a, "no_review", False)) or getattr(a, "review", False)
    if want_review:
        _print_review(review.build(p, Path(report["output"])))


def _print_review(r: dict) -> None:
    un = [f for f in r["findings"] if f["level"] == "UNEXPECTED"]
    _p(f"\nReview package: {r['dir']}  verdict {r['verdict']}  "
       f"({len(r['findings'])} findings, {len(un)} unexpected)")
    for f in un[:10]:
        _p(f"  UNEXPECTED {f['kind']} {fmt_ts(f['start'])}-{fmt_ts(f['end'])}: {f['reason']}")
    _p(f"  Read {r['dir']}\\REPORT.md and its images before approving.")


def _media_plan(a, segments_fn, default_name: str):
    p = Project.open(a.project)
    m = p.media(a.media)
    segs = segments_fn(p, m)
    data = ops.base_plan(a.name or f"{m.id}_{default_name}", a.profile, segs, reframe=a.reframe, fade=a.fade,
                         normalize=False if a.no_normalize else a.normalize,
                         crop=_crop(a.crop) if getattr(a, "crop", None) else None)
    _execute(p, data, a)


def _crop(text: str) -> dict:
    parts = [int(x) for x in text.replace(":", "x").replace(",", "x").split("x")]
    if len(parts) == 2:
        return {"w": parts[0], "h": parts[1]}
    if len(parts) == 4:
        return {"w": parts[0], "h": parts[1], "x": parts[2], "y": parts[3]}
    raise StudioError("--crop must be WxH or WxHxXxY (e.g. 576x1024 or 576x1024x0x136)")


def cmd_profiles(a):
    for pr in profiles.list_profiles():
        size = f"{pr['width']}x{pr['height']}" if pr["width"] else "source size"
        _p(f"- {pr['name']:<11} {size:<11} fps={pr['fps'] or 'source'}  {pr['video']['codec']}/{pr['audio']['codec']}"
           f"  .{pr['container']}  loudness={pr['loudness']}  reframe={pr['reframe']}  | {pr['description']}")


def cmd_plan(a):
    p = Project.open(a.project)
    path, data = plan_mod.load_file(p, a.plan)
    a.plan_only = True
    _p(f"Plan file: {path}")
    _execute(p, data, a, save_plan=False)


def cmd_render(a):
    p = Project.open(a.project)
    path, data = plan_mod.load_file(p, a.plan)
    _p(f"Plan file: {path}")
    _execute(p, data, a, save_plan=False)


def cmd_trim(a):
    _media_plan(a, lambda p, m: ops.trim_segments(m, parse_time(a.start or 0),
                                                  parse_time(a.end) if a.end else None), "trim")


def cmd_cut(a):
    if bool(a.remove) == bool(a.keep):
        raise StudioError("Use exactly one of --remove or --keep")
    _media_plan(a, lambda p, m: ops.cut_segments(p, m, a.remove) if a.remove else ops.keep_segments(m, a.keep), "cut")


def cmd_speed(a):
    _media_plan(a, lambda p, m: ops.speed_segments(p, m, a.factor, a.range), f"speed{a.factor:g}x")


def cmd_convert(a):
    _media_plan(a, lambda p, m: ops.trim_segments(m, 0, None), a.profile)


def cmd_merge(a):
    p = Project.open(a.project)
    segs = ops.merge_segments(p, a.media_ids, a.transition)
    data = ops.base_plan(a.name or "merge", a.profile, segs, reframe=a.reframe, fade=a.fade,
                         normalize=False if a.no_normalize else a.normalize)
    _execute(p, data, a)


def cmd_audio_replace(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    data = ops.base_plan(a.name or f"{m.id}_newaudio", a.profile, ops.trim_segments(m, 0, None), reframe=a.reframe,
                         fade=a.fade, normalize=False if a.no_normalize else a.normalize)
    au = data.setdefault("audio", {})
    if a.mix is None:
        au["replace"] = {"file": a.audio, "start": parse_time(a.audio_start)}
    else:
        au["music"] = {"file": a.audio, "volume_db": a.mix, "start": parse_time(a.audio_start), "loop": True}
    _execute(p, data, a)


def cmd_audio_extract(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    out = ops.audio_extract(p, m, a.format, parse_time(a.start) if a.start else None,
                            parse_time(a.end) if a.end else None)
    _p(f"Audio extracted: {out}")


def cmd_normalize(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    out, measured = ops.normalize(p, m, a.lufs, a.tp)
    _p(f"Input loudness {measured['input_i']} LUFS, true peak {measured['input_tp']} dBTP")
    # video is stream-copied: timestamp quirks of the source are inherited, not introduced
    src_check = qc.check(None, m.path, {})
    inherited = any(c["check"] == "timestamps" for c in src_check["checks"])
    rep = qc.check(p, Path(out), {"loudness": a.lufs, "audio": True, "source_timestamps_inherited": inherited})
    if inherited:
        _p("Note: the source video has irregular timestamps (common in phone and messenger files). normalize copies the "
           "video untouched; use `studio convert` or an edit plan for a clean constant-frame-rate file.")
    _p(f"Normalized: {out}\n" + qc.format_report(rep))


def cmd_qc(a):
    p = Project.open(a.project)
    path = Path(a.file)
    if not path.is_absolute():
        path = p.dir / path
    expect = {k: v for k, v in {"width": a.width, "height": a.height, "fps": a.fps, "loudness": a.lufs,
                                "audio": True if a.audio else None}.items() if v is not None}
    _p(qc.format_report(qc.check(p, path, expect)))


# ---------------- Phase 3: transcription, subtitles, silence ----------------
def cmd_transcribe(a):
    from . import subs, transcribe
    p = Project.open(a.project)
    m = p.media(a.media)
    r = transcribe.transcribe(p, m, language=a.language, model=a.model, device=a.device, compute_type=a.compute_type,
                              beam_size=a.beam, vad=not a.no_vad, prompt=a.prompt,
                              batched=a.batched,
                              start=parse_time(a.start) if a.start else None, end=parse_time(a.end) if a.end else None)
    _p(f"Transcript: {r['path']}")
    _p(f"  model {r['model']} on {r['device']}/{r['compute_type']}, language {r['language']} "
       f"(detected {r['detected_language']} p={r['language_probability']}), {r['audio_duration']}s audio in "
       f"{r['elapsed_s']}s ({r['realtime_factor']}x realtime), {len(r['segments'])} segments")
    if not r["segments"]:
        _p("  No speech detected (voice activity detection found none). Try --no-vad if speech is very quiet.")
        return
    if r["low_confidence_segments"]:
        _p(f"  Low-confidence segments (check these): {r['low_confidence_segments']}")
    cues = subs.cues_from_transcript(r, max_chars=a.max_chars, max_line=a.max_line)
    for ext in ("srt", "vtt"):
        path = subs.save(cues, p.out_path("subtitles", f"{m.id}.{r['language']}.{ext}"))
        _p(f"  {ext.upper()}: {path}")
    issues = subs.check(cues, max_line=a.max_line)
    if issues:
        _p(f"  Readability notes ({len(issues)}): " + "; ".join(issues[:8]))
    _p("\n" + transcribe.compact(r, max_lines=a.show))


def cmd_transcript(a):
    from . import transcribe
    p = Project.open(a.project)
    m = p.media(a.media)
    tr = transcribe.load_transcript(p, m, a.language)
    if a.find:
        needle = a.find.lower()
        hits = 0
        for s in tr["segments"]:
            if needle in s["text"].lower():
                hits += 1
                ws = [w for w in s.get("words", []) if w["word"].strip().lower().strip(".,!?") in needle.split()]
                at = f" (word at {fmt_ts(ws[0]['start'])})" if ws else ""
                _p(f"[{fmt_ts(s['start'])} - {fmt_ts(s['end'])}]{at} {s['text']}")
        _p(f"{hits} matching segment(s)")
        return
    if a.words:
        for s in tr["segments"]:
            _p(" ".join(f"{w['word'].strip()}@{w['start']:.2f}" for w in s.get("words", [])))
        return
    _p(transcribe.compact(tr))


def cmd_subs(a):
    from . import subs, transcribe
    p = Project.open(a.project)
    if a.build:
        m = p.media(a.media)
        tr = transcribe.load_transcript(p, m, a.language)
        cues = subs.cues_from_transcript(tr, max_chars=a.max_chars, max_line=a.max_line)
        path = subs.save(cues, p.out_path("subtitles", f"{m.id}.{tr['language']}.{a.suffix}.srt"))
        _p(f"Built {len(cues)} cues: {path}")
    else:
        if not a.file:
            raise StudioError("Give a subtitle file to check, or --build from a transcript")
        path = subs.resolve(p, a.file)
        cues = subs.load_cues(path)
    for i, c in enumerate(cues, 1):
        _p(f"{i:>3} {fmt_ts(c.start)} {fmt_ts(c.end)} | {c.text.replace(chr(10), ' / ')}")
    issues = subs.check(cues, max_line=a.max_line)
    _p(f"\n{len(cues)} cues, {len(issues)} readability issue(s)")
    for line in issues:
        _p(f"  - {line}")


def _sub_block(a) -> dict | None:
    if not getattr(a, "subs", None):
        return None
    style = {"font": a.font, "size": a.size, "box": a.box or None, "position": a.position, "margin": a.margin,
             "color": a.color, "bold": a.bold or None, "animation": a.animate, "highlight": a.highlight,
             "words_per_cue": a.words, "uppercase": a.upper or None}
    return {"file": a.subs, "burn": not a.no_burn, "embed": a.embed, "language": a.sub_lang,
            "style": {k: v for k, v in style.items() if v is not None}}


def cmd_subtitle(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    data = ops.base_plan(a.name or f"{m.id}_subtitled", a.profile, ops.trim_segments(m, 0, None), reframe=a.reframe,
                         fade=a.fade, normalize=False if a.no_normalize else a.normalize)
    data["subtitles"] = {**_sub_block(a), "media": m.id}
    _execute(p, data, a)


def cmd_silence_cut(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    keep, st = ops.silence_keep_ranges(p, m, noise_db=a.noise, min_silence=a.min, pad=a.pad, speech=a.speech,
                                       language=a.language)
    _p(f"Silence cut via {st['source']}: keep {st['kept']:.1f}s of {st['original']:.1f}s "
       f"(remove {st['removed']:.1f}s) in {st['segments']} segments")
    data = ops.base_plan(a.name or f"{m.id}_tight", a.profile, [ops.seg(m, x, y) for x, y in keep],
                         reframe=a.reframe, fade=a.fade, normalize=False if a.no_normalize else a.normalize)
    if _sub_block(a):
        data["subtitles"] = {**_sub_block(a), "media": m.id}
    _execute(p, data, a)


# ---------------- Phase 4: templates and batch ----------------
def cmd_templates(a):
    from . import templates
    for t in templates.list_templates():
        vars_ = ", ".join(f"{k}={v!r}" for k, v in (t.get("vars") or {}).items())
        _p(f"- {t['template']:<20} {t.get('description', '')}\n    vars: {vars_ or '-'}")


def cmd_apply(a):
    """Apply a template to one, several or all media of a project (batch). Continues past failures."""
    import datetime as _dt
    from . import templates
    p = Project.open(a.project)
    tpl = templates.load(a.template)
    extra = templates.parse_vars(a.var)
    ids = [m.id for m in p.media_list()] if a.all else (a.media_ids or [p.media(None).id])
    results = []
    for n, mid in enumerate(ids, 1):
        _p(f"\n=== [{n}/{len(ids)}] {mid} with template '{tpl['template']}' ===")
        try:
            m = p.media(mid)
            data, notes = templates.build_plan(p, tpl, m, extra)
            if a.skip_existing and not a.preview:
                ext = profiles.load(data.get("profile", "youtube"))["container"]
                done = p.dir / "output" / f"{data['name']}.{ext}"
                qcf = done.with_name(done.name + ".qc.json")
                if done.exists() and qcf.exists() and json.loads(qcf.read_text(encoding="utf-8-sig")).get("pass"):
                    _p(f"  skipped: {done.relative_to(p.dir)} already rendered and passed QC")
                    results.append({"media": mid, "status": "skipped", "plan": data["name"]})
                    continue
            for note in notes:
                _p(f"  {note}")
            _execute(p, data, a)
            results.append({"media": mid, "status": "ok", "plan": data["name"]})
        except (StudioError, ffmpeg.FFmpegError, ValueError) as e:
            _p(f"  FAILED: {e}")
            results.append({"media": mid, "status": "failed", "error": str(e)[:500]})
    stamp = _dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    rep = p.out_path("logs", f"batch_{tpl['template']}_{stamp}.json")
    rep.write_text(json.dumps({"template": tpl["template"], "vars": extra, "results": results}, indent=2,
                              ensure_ascii=False), encoding="utf-8")
    ok = sum(r["status"] in ("ok", "skipped") for r in results)
    _p(f"\nBatch done: {ok}/{len(results)} succeeded or already done. Report: {rep}")
    if ok < len(results):
        raise StudioError(f"{len(results) - ok} item(s) failed; see the report. Fix and re-run with --skip-existing "
                          f"to process only the remaining items.")


# ---------------- Phase 5: compositions ----------------
def cmd_compose(a):
    from . import compose
    p = Project.open(a.project)
    path, raw = compose.load(p, a.spec)
    if raw.get("i18n") or a.lang:  # language versions: one render per language
        from . import i18n
        strings = i18n.load_strings(i18n.strings_path(p, raw, path))
        langs = list(strings) if a.lang in (None, "all") else [x.strip() for x in a.lang.split(",")]
        if len(langs) > 1:
            for lang in langs:
                _p(f"\n===== {lang} =====")
                cmd_compose(argparse.Namespace(**{**vars(a), "lang": lang}))
            return
        raw = {**i18n.apply(raw, strings, langs[0]), "name": f"{raw.get('name') or path.stem}-{langs[0]}"}
    spec = compose.validate(p, {"name": path.stem, **raw})
    _p(f"Composition file: {path}" + (f"  (language {raw['lang']})" if raw.get("lang") and a.lang else ""))
    _p(compose.summary(spec))
    if a.still:
        outs = compose.stills(p, spec, [parse_time(x) for x in a.still.split(",")])
        _p("Stills (read these to check the design):")
        for o in outs:
            _p(f"  {o}")
        return
    if a.plan_only:
        _p("\n(validated only: nothing rendered)")
        return
    a.preview = a.preview or a.hq  # --hq is a preview too: it never writes into output/
    if not a.preview and not a.yes and _policy("final_render") == "ask":
        raise StudioError("Final render needs approval (execution_policy.final_render = 'ask'). "
                          "Check stills/preview, then re-run with --yes.")
    rep = compose.render(p, spec, preview=a.preview, hq=a.hq)
    _p(f"\n{'QC PASS' if rep['pass'] else 'QC FAIL'}: {rep['output']}")
    for k, ok in rep["checks"].items():
        _p(f"  [{'ok' if ok else 'XX'}] {k}")
    m = rep["metadata"]
    _p(f"  {fmt_ts(m['duration'])}, {m['video']['width']}x{m['video']['height']}, {m['video']['codec']} "
       f"{m['video']['pix_fmt']}, audio: {'yes' if m['audio'] else 'no'}")
    if not rep["pass"]:
        raise StudioError("Composition rendered but QC failed")
    if a.import_media and not a.preview:
        mid = a.id or f"comp-{spec['name']}"
        item = p.import_media(Path(rep["output"]), reference=True, media_id=mid)
        from . import analyze as _an
        _an.metadata(p, item)
        _p(f"Imported as media '{item.id}' (use it as a segment in edit plans)")


# ---------------- Phase 6: review, cleanup ----------------
def cmd_review(a):
    p = Project.open(a.project)
    path = Path(a.file)
    if not path.is_absolute():
        path = p.dir / path
    _print_review(review.build(p, path, scan_kwargs={"freeze_min": a.freeze_min, "silence_min": a.silence_min}))


def cmd_clean(a):
    """Delete regenerable files: intermediates/, preview renders, review packages. Never source/ or output/."""
    import shutil as _sh
    p = Project.open(a.project)
    targets: list[Path] = []
    if a.intermediates or a.all:
        targets += [x for x in (p.dir / "intermediates").iterdir()]
    if a.previews or a.all:
        targets += [x for x in (p.dir / "renders").iterdir() if x.is_file()]
        rc = p.dir / "renders" / "compositions"
        if rc.exists():
            targets += [x for x in rc.iterdir() if x.is_file()]
    if a.reviews or a.all:
        rv = p.dir / "renders" / "review"
        if rv.exists():
            targets += list(rv.iterdir())
    for t in targets:  # defence in depth: only ever inside these regenerable folders
        if not (t.resolve().is_relative_to((p.dir / "intermediates").resolve())
                or t.resolve().is_relative_to((p.dir / "renders").resolve())):
            raise StudioError(f"Refusing to delete outside intermediates/ and renders/: {t}")
    size = sum((f.stat().st_size for t in targets for f in ([t] if t.is_file() else t.rglob("*")) if f.is_file()), 0)
    _p(f"{len(targets)} item(s), {size / 1e6:.1f} MB:")
    for t in targets[:30]:
        _p(f"  {t.relative_to(p.dir)}")
    if len(targets) > 30:
        _p(f"  ... {len(targets) - 30} more")
    if not targets:
        return
    if not a.yes:
        _p("\nDry run. Re-run with --yes to delete (source/ and output/ are never touched).")
        return
    for t in targets:
        _sh.rmtree(t) if t.is_dir() else t.unlink()
    p.record("clean", items=len(targets), mb=round(size / 1e6, 1))
    _p(f"Deleted {len(targets)} item(s), freed {size / 1e6:.1f} MB")


def cmd_fetch(a):
    from . import fetch as fetch_mod
    p = Project.open(a.project)
    m, origin = fetch_mod.fetch(p, a.url, media_id=a.id, max_height=None if a.max_height == 0 else a.max_height,
                                audio_only=a.audio_only, allow_playlist=a.playlist)
    s = analyze.load_metadata(p, m)
    v = s["video"]
    desc = f"{v['display_width']}x{v['display_height']} {v['fps']}fps {v['codec']}" if v else "audio only"
    _p(f"Fetched [{m.id}] {origin.get('title') or m.file}: {fmt_ts(s['duration'])}, {desc}")
    _p(f"  from {origin.get('extractor')} {origin.get('webpage_url') or a.url}"
       + (f", uploader {origin['uploader']}" if origin.get("uploader") else "")
       + (f", license {origin['license']}" if origin.get("license") else ""))
    _p("  Use only content you have the rights to (your own uploads, licensed or Creative Commons footage).")


# ---------------- Phase 7: overview ----------------
def _du(path: Path) -> int:
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) if path.exists() else 0


def cmd_status(a):
    """One-screen overview: projects, media, finished outputs with QC/review verdicts, disk use."""
    names = [a.project] if a.project else Project.list_all()
    if not names:
        _p(f"No projects in {PROJECTS_DIR}")
        return
    total = 0
    for n in names:
        p = Project.open(n)
        media = p.media_list()
        dur = 0.0
        for m in media:
            mf = p.dir / "analysis" / "metadata" / f"{m.id}.json"
            if mf.exists():
                dur += json.loads(mf.read_text(encoding="utf-8-sig"))["summary"]["duration"]
        sizes = {k: _du(p.dir / k) for k in ("source", "output", "renders", "intermediates")}
        size = _du(p.dir)
        total += size
        _p(f"\n## {n}  ({len(media)} media, {fmt_ts(dur)} of footage, {size / 1e9:.2f} GB: "
           f"output {sizes['output'] / 1e6:.0f} MB, renders {sizes['renders'] / 1e6:.0f} MB, "
           f"intermediates {sizes['intermediates'] / 1e6:.0f} MB)")
        outs = sorted(x for x in (p.dir / "output").rglob("*") if x.suffix in (".mp4", ".mov", ".webm", ".mkv"))
        reviews = {}
        rv = p.dir / "renders" / "review"
        if rv.exists():
            for d in sorted(rv.iterdir(), key=lambda x: x.stat().st_mtime):
                rj = d / "report.json"
                if rj.exists():
                    r = json.loads(rj.read_text(encoding="utf-8-sig"))
                    reviews[Path(r["output"]).resolve()] = r["verdict"]
        for o in outs[-(a.limit):]:
            qcf = o.with_name(o.name + ".qc.json")
            qcv = "-"
            if qcf.exists():
                qcv = "PASS" if json.loads(qcf.read_text(encoding="utf-8-sig")).get("pass") else "FAIL"
            _p(f"  {str(o.relative_to(p.dir)):<48} {o.stat().st_size / 1e6:7.1f} MB  QC {qcv:<4}  "
               f"review {reviews.get(o.resolve(), '-')}")
        plans = sorted((p.dir / "edit-plans").glob("*.json"))
        rendered = {x.stem for x in outs}
        pending = [x.stem for x in plans if not any(r == x.stem or r.startswith(x.stem + "_v") for r in rendered)]
        if pending:
            _p(f"  plans not rendered yet: {', '.join(pending[:10])}")
    if len(names) > 1:
        free = shutil.disk_usage(PROJECTS_DIR).free
        _p(f"\nAll projects: {total / 1e9:.2f} GB; free on drive: {free / 1e9:.0f} GB")


# ---------------- Phase 8: rhythm, voice, captions, framing ----------------
def cmd_beats(a):
    from . import beats
    from .plan import resolve_file
    p = Project.open(a.project)
    path = resolve_file(p, a.file)
    d = beats.analyze(p, path, refresh=a.refresh)
    _p(beats.describe(d))
    _p(f"  analysis: {beats.cache_path(p, path)}")
    if a.every:
        g = beats.grid(d, a.grid)
        picks, last = [], -1e9
        for t in g:
            if t - last >= a.every - 0.15:  # beat times jitter by a few ms
                picks.append(t)
                last = t
        _p(f"\nCut points on the {a.grid} grid about every {a.every:g}s ({len(picks)}):")
        _p("  " + ", ".join(f"{t:.3f}" for t in picks))


def _plan_or_spec(p: Project, ref: str):
    """('plan', Plan) for an edit plan, ('spec', dict) for a composition, ('file', Path) for a video."""
    from . import compose
    for kind in ("plan", "spec"):
        try:
            if kind == "plan":
                path, data = plan_mod.load_file(p, ref)
                if "segments" in data:
                    return "plan", plan_mod.build(p, data)
            else:
                path, raw = compose.load(p, ref)
                if "scenes" in raw:
                    return "spec", compose.validate(p, {"name": path.stem, **raw})
        except StudioError as e:
            if "not found" not in str(e):
                raise
        except (UnicodeDecodeError, json.JSONDecodeError):
            break  # a binary file (a rendered video), not a plan or composition
    path = Path(ref) if Path(ref).is_absolute() else p.dir / ref
    if path.is_file():
        return "file", path
    try:
        return "file", Path(p.media(ref).path)
    except StudioError:
        raise StudioError(f"'{ref}' is not an edit plan, composition, project file or media id") from None


def _spec_shots(spec: dict) -> tuple[list[float], list[float]]:
    starts, durs, t = [], [], 0.0
    for i, sc in enumerate(spec["scenes"]):
        tr = sc.get("transition") or {}
        if i and tr and tr.get("type", "fade") != "none":
            t -= float(tr.get("duration", 0.5))
        starts.append(round(t, 3))
        durs.append(float(sc["duration"]))
        t += float(sc["duration"])
    # a shot lasts until the next one starts
    return starts, [(starts[i + 1] - starts[i]) if i + 1 < len(starts) else durs[i] for i in range(len(starts))]


def cmd_lint(a):
    from . import checks
    p = Project.open(a.project)
    kind, obj = _plan_or_spec(p, a.ref)
    if kind == "file":
        raise StudioError("lint checks an edit plan or a composition; for a rendered video use `studio safezone`")
    notes = (checks.legibility_composition(obj) if kind == "spec" else
             checks.legibility_plan(obj) + checks.safe_zones_plan(obj, a.platform))
    w, h = (obj["width"], obj["height"]) if kind == "spec" else (obj.width, obj.height)
    _p(f"Lint {a.ref} ({'composition' if kind == 'spec' else 'edit plan'}, {w}x{h}): "
       f"{len(notes)} issue{'s' if len(notes) != 1 else ''}")
    for n in notes:
        _p(f"  - {n}")
    if kind == "spec" and h > w:
        _p("  (composition scenes lay out their own safe margins; check the render with `studio safezone`)")
    if not notes:
        _p("  OK: reading speed, text size and contrast within limits")


def cmd_safezone(a):
    from . import checks
    p = Project.open(a.project)
    kind, path = _plan_or_spec(p, a.file)
    if kind != "file":
        raise StudioError("safezone needs a rendered video (path in the project or media id)")
    meta = ffmpeg.probe(path)
    v = next((s for s in meta["streams"] if s.get("codec_type") == "video"), None)
    if not v:
        raise StudioError("no video stream")
    dur = float(meta["format"]["duration"])
    out = p.out_path("analysis/frames", f"{path.stem}_safezones_{a.platform}.jpg")
    checks.safezone_sheet(path, dur, out, a.platform, a.count)
    _p(f"Safe-zone sheet ({a.platform}): {out}")
    _p("  Red boxes = platform UI (top bar, caption block, buttons). Read the image: titles, faces and the CTA "
       "must stay out of them.")
    if int(v["height"]) <= int(v["width"]):
        _p("  Note: this video is not vertical; the zones apply to 9:16 feeds.")
    for z in checks.zone_activity(path, dur, a.platform):
        if z["share"] >= 0.25:
            _p(f"  detail (text/edges) inside '{z['zone']}' in {int(z['share'] * 100)}% of sampled frames -> check")


def cmd_rhythm(a):
    from . import checks
    p = Project.open(a.project)
    kind, obj = _plan_or_spec(p, a.ref)
    video = None
    if kind == "plan":
        tl = review.timeline_of(p, obj)
        starts = [s["out_start"] for s in tl["segments"]]
        durs = [round(b - s, 3) for s, b in zip(starts, starts[1:] + [tl["duration"]])]
    elif kind == "spec":
        starts, durs = _spec_shots(obj)
    else:
        video = obj
        cuts, total = checks.shot_cuts(obj, a.threshold)
        starts = [0.0] + [c for c in cuts if 0.2 < c < total - 0.2]
        durs = [round(b - s, 3) for s, b in zip(starts, starts[1:] + [total])]
    beats_list = None
    if a.music:
        from . import beats
        from .plan import resolve_file
        beats_list = beats.grid(beats.analyze(p, resolve_file(p, a.music)), "beat")
        off = float(a.music_start or 0)
        beats_list = [t + off for t in beats_list]  # music time -> output time
    r = checks.rhythm(durs, starts=starts, beats=beats_list, video=video)
    _p(f"Rhythm of {a.ref}:")
    _p("  " + checks.describe_rhythm(r).replace("\n", "\n  "))


def cmd_voiceover(a):
    from . import compose, voiceover
    p = Project.open(a.project)
    m = p.media(a.media)
    script = Path(a.script)
    if not script.is_absolute():
        script = p.dir / script
    if not script.is_file():
        raise StudioError(f"Script not found: {a.script}")
    al = voiceover.align(p, m, script, language=a.language)
    _p(f"Voiceover '{m.id}' aligned to {script.name} ({len(al['blocks'])} blocks):")
    for b in al["blocks"]:
        flag = "" if b["coverage"] >= 0.6 else "   <- CHECK: little of this block was recognised"
        _p(f"  {b['index']:>2}. {fmt_ts(b['start'])} - {fmt_ts(b['end'])}  {int(b['coverage'] * 100):>3}%  "
           f"{b['text'][:60]}{flag}")
    _p(f"  saved: {p.dir / 'analysis' / 'voiceover' / (m.id + '.align.json')}")
    if a.fit:
        path, raw = compose.load(p, a.fit)
        new = voiceover.fit_composition(p, raw, al, m.path, lead=a.lead, pre=a.pre, tail=a.tail, duck=a.duck)
        new["name"] = f"{path.stem}_vo"
        compose.validate(p, {**new})  # refuse to write a spec that would not render
        out = p.out_path("compositions", f"{path.stem}_vo.json")
        out.write_text(json.dumps(new, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        _p(f"\nComposition fitted to the narration: {out}")
        _p(compose.summary(compose.validate(p, {"name": out.stem, **new})))


def cmd_tts(a):
    from . import voiceover
    if a.list:
        voices = voiceover.tts_voices()
        _p("\n".join(f"  {v}" for v in voices) or "No offline voices found")
        return
    p = Project.open(a.project)
    if not a.script:
        raise StudioError("Give --script (a text file in the project) or --list")
    script = Path(a.script) if Path(a.script).is_absolute() else p.dir / a.script
    text = "\n\n".join(voiceover.read_script(script))
    out = p.out_path("assets", f"{a.name or script.stem}_draft_tts.wav")
    voiceover.tts(p, text, out, voice=a.voice, rate=a.rate)
    _p(f"DRAFT narration (guide track only, not for final videos): {out}")


def cmd_autozoom(a):
    from . import autozoom
    p = Project.open(a.project)
    ref = Path(a.events)
    path = ref if ref.is_absolute() else p.dir / ref
    if not path.is_file():  # a media id: find the recording's events file
        path = autozoom.find_events(p, p.media(a.events).path)
    ev = autozoom.load_events(path)
    keys = autozoom.camera(ev["events"], duration=ev.get("duration"), zoom=a.zoom, hold=a.hold, gap=a.gap, lead=a.lead)
    kinds = [e.get("type") for e in ev["events"]]
    _p(f"{path.name}: {len(kinds)} events ({', '.join(f'{kinds.count(k)} {k}' for k in dict.fromkeys(kinds))}), "
       f"{len(keys)} camera keys")
    for k in keys:
        _p(f"  {k['t']:>7.2f}s  zoom {k['zoom']:<5g} focus {k['x']:.3f}, {k['y']:.3f}")
    _p('\nUse: segment "autozoom": true (edit plans) or scene "autoCam": true (device / pane compositions)')


def cmd_voice_clean(a):
    p = Project.open(a.project)
    m = p.media(a.media)
    data = ops.base_plan(a.name or f"{m.id}_voice", a.profile, ops.trim_segments(m, 0, None), reframe=a.reframe,
                         fade=a.fade, normalize=False if a.no_normalize else (a.normalize if a.normalize else -16))
    voice = {"preset": a.preset}
    for k in ("highpass", "denoise", "deess", "compress"):
        if getattr(a, k) is not None:
            voice[k] = getattr(a, k)
    data.setdefault("audio", {})["voice"] = voice
    _execute(p, data, a)


def _fractions(text: str, option: str) -> list[float]:
    try:
        return [float(v) for v in text.split(",")]
    except ValueError:
        raise StudioError(f"{option} is x,y,w,h as fractions of the picture, e.g. 0.42,0.3,0.1,0.12") from None


def cmd_matte(a):
    from . import matte
    p = Project.open(a.project)
    m = p.media(a.media)
    out = matte.cut_out(p, m, start=parse_time(a.start) if a.start else 0.0, end=parse_time(a.end) if a.end else None,
                        quality="fine" if a.fine else "fast", only=_fractions(a.only, "--only") if a.only else None, name=a.name)
    rel = out.relative_to(p.dir).as_posix()
    _p(f"Cut-out: {out}")
    _p(f'Use: scene {{"type": "ftBehind", "file": "...{m.path.suffix}", "cutout": "{rel}", "start": {parse_time(a.start) if a.start else 0:g}, "title": "..."}}')


def cmd_track(a):
    from . import track
    p = Project.open(a.project)
    m = p.media(a.media)
    out, data = track.track(p, m, at=parse_time(a.at), box=_fractions(a.box, "--box"), start=parse_time(a.start) if a.start else None,
                            end=parse_time(a.end) if a.end else None, name=a.name)
    _p(f"Track: {out}")
    _p(f"  {len(data['keys'])} frames, {data['start']:.2f}s to {data['end']:.2f}s"
       + ("  (the target was lost before the end of the range)" if data["lost"] else ""))
    _p(f'Use: scene "ftTrack", label {{"track": "{out.relative_to(p.dir).as_posix()}", "text": "..."}}')


def cmd_music(a):
    from . import compose, score
    p = Project.open(a.project)
    if a.composition:
        path, raw = compose.load(p, a.composition)
        spec = compose.validate(p, {"name": path.stem, **raw, "beatSync": None, "music": None, "sfx": None})
        cuts, energies, total = score.scene_starts(spec, compose.frames)
        name = a.name or f"{spec['name']}-{a.style}"
    elif a.duration:
        total = parse_time(a.duration)
        cuts, energies = [0.0, *[parse_time(x) for x in (a.cuts or "").split(",") if x]], None
        name = a.name or f"score-{a.style}"
    else:
        raise StudioError("music: name a composition, or give --duration (and --cuts)")
    if not 4 <= total <= 900:
        raise StudioError("music: the length must be between 4 seconds and 15 minutes")
    sections = score.plan_sections(cuts, total, energies)
    bpm = a.bpm or score.fit_tempo(cuts, *score.STYLES[a.style].bpm)
    _p(f"{a.style}, {fmt_ts(total)}\n{score.describe(sections, bpm)}")
    if a.plan_only:
        return
    hits = [parse_time(x) for x in (a.hits or "").split(",") if x]
    raw_wav = p.out_path("intermediates", f"{name}.wav")
    out = p.out_path("assets/music", f"{name}.m4a")
    try:
        score.write(raw_wav, score.compose(a.style, sections, total, bpm, hits, a.seed))
        # one fixed gain, not loudnorm's moving one: the quiet and the loud parts must stay different
        heard = ffmpeg.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(raw_wav), "-af", "ebur128", "-f", "null", "-"]).stderr
        now = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", heard)[-1])
        ffmpeg.run(["ffmpeg", "-v", "error", "-n", "-i", str(raw_wav), "-af",
                    f"volume={-16 - now:.2f}dB,alimiter=limit=0.84:attack=3:release=80:level=0", "-ar", "48000",
                    "-c:a", "aac", "-b:a", "256k", str(out)], log=p.log)
    finally:
        raw_wav.unlink(missing_ok=True)
    unique_path(out.with_suffix(".json")).write_text(score.notes(sections, bpm), encoding="utf-8")
    p.record("music", output=str(out.relative_to(p.dir)), style=a.style, bpm=bpm)
    rel = out.relative_to(p.dir).as_posix()
    _p(f'Music: {out}\nUse: "music": {{"file": "{rel}", "volume": 0.6, "fadeIn": 0, "fadeOut": 0}} (its shape already fits the film)')


def cmd_enhance(a):
    from . import enhance
    p = Project.open(a.project)
    m = p.media(a.media)
    out = enhance.run(p, m, slow=a.slow, fps=a.fps, upscale=a.upscale, start=parse_time(a.start) if a.start else 0.0,
                      end=parse_time(a.end) if a.end else None, photo=a.photo, strength=a.strength, name=a.name)
    v = next(s for s in ffmpeg.probe(out)["streams"] if s["codec_type"] == "video")
    _p(f"Enhanced: {out}\n  {v['width']}x{v['height']}, {v['avg_frame_rate']} fps, {float(v['duration']):.2f}s")


def cmd_sfx(a):
    from . import sfx
    for name, (_, dur, _, pk) in sfx.LIBRARY.items():
        path = sfx.ensure(name)
        _p(f"  {name:<8} {dur:>5.2f}s  peak at {pk:.2f}s  {path}")
    if a.project:
        p = Project.open(a.project)
        for name in sfx.LIBRARY:
            sfx.project_file(p, name)
        _p(f"Copied into {p.dir / 'assets' / 'sfx'}")
    _p('\nUse: plan "audio": {"auto_sfx": {"transitions": "whoosh", "cuts": "tick"}}, '
       'composition "sfx": {"transitions": "swoosh"}')


def cmd_thumbnail(a):
    from . import thumbnail
    p = Project.open(a.project)
    m = p.media(a.media)
    if not a.title:
        picks = thumbnail.candidates(p, m, count=a.count)
        _p(f"Thumbnail candidates for '{m.id}' (best frames, in time order):")
        for c in picks:
            _p(f"  #{c['index']}  {fmt_ts(c['t'])}  score {c['score']:.2f}  sharp {c['sharpness']:.0f}  "
               f"light {c['brightness']:.0f}  colour {c['colour']:.0f}{'  face' if c['faces'] else ''}  {c['file']}")
        _p(f"  sheet: {p.dir / 'analysis' / 'thumbnails' / (m.id + '_candidates.jpg')}")
        _p('Then: studio thumbnail <p> <media> --pick N --title "..." [--emphasis WORD] [--badge TEXT]')
        return
    if a.at is not None:
        out = p.out_path("analysis/thumbnails", f"{m.id}_at_{parse_time(a.at):g}.jpg")
        ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-ss", f"{parse_time(a.at):.3f}",
                    "-i", str(m.path), "-frames:v", "1", "-q:v", "2", str(out)], log=p.log)
        image = out.relative_to(p.dir).as_posix()
    else:
        cj = p.dir / "analysis" / "thumbnails" / f"{m.id}_candidates.json"
        if not cj.exists():
            raise StudioError("Run `studio thumbnail <p> <media>` first (candidates), or pass --at SECONDS")
        picks = json.loads(cj.read_text(encoding="utf-8"))
        sel = [c for c in picks if c["index"] == (a.pick or 1)]
        if not sel:
            raise StudioError(f"--pick must be 1..{len(picks)}")
        image = sel[0]["file"]
    logo = a.logo
    if logo == "brand":
        from . import brand
        b = brand.load(p) or {}
        logo = b.get("logo") or None
    out = thumbnail.render(p, image, a.title, name=a.name or f"{m.id}_thumb", fmt=a.format,
                           subtitle=a.subtitle, emphasis=[w.strip() for w in a.emphasis.split(",")] if a.emphasis else None,
                           badge=a.badge, layout=a.layout, logo=logo)
    _p(f"Thumbnail: {out}  (read it before sending)")


def cmd_record_app(a):
    from . import apprec
    if a.list:
        devs = apprec.devices()
        for d in devs:
            _p(f"  {d['platform']:<8} {d['serial']:<22} {d['model']}{' (emulator)' if d['emulator'] else ''}")
        if not devs:
            _p("  no device: start an emulator, or connect a phone with USB debugging")
        return
    if not a.project or not a.name:
        raise StudioError("Give the project and --name (or --list)")
    p = Project.open(a.project)
    if a.ios:
        r = apprec.record_ios(p, a.name, udid=a.serial or "booted", seconds=a.seconds or 10)
    else:
        script = None
        if a.script:
            script = Path(a.script) if Path(a.script).is_absolute() else p.dir / a.script
            if not script.is_file():
                raise StudioError(f"Scenario not found: {a.script}")
        r = apprec.record_android(p, a.name, serial=a.serial, package=a.package, locale=a.locale, script=script,
                                  seconds=a.seconds, demo=not a.no_demo, size=a.size)
    _p(f"Recorded {r['output']}  ({r['duration']:.1f}s, {r['size']}, constant 30 fps, {r['taps']} taps logged)")
    if r["events"]:
        _p(f"  events: {r['events']}  (use with autozoom / autoCam)")
    _p("  Review it (contact sheet) before importing: studio import <p> <file>")


def cmd_i18n(a):
    from . import compose, i18n
    p = Project.open(a.project)
    path, raw = compose.load(p, a.spec)
    if a.extract:
        new, table = i18n.extract(raw, a.extract)
        sp_out = p.out_path("compositions", f"{path.stem}.i18n.json")
        st_out = p.out_path("compositions", f"{path.stem}.i18n.strings.json")
        new["i18n"] = st_out.relative_to(p.dir).as_posix()
        sp_out.write_text(json.dumps(new, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        st_out.write_text(json.dumps(table, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        _p(f"Keyed spec: {sp_out}\nStrings ({len(table[a.extract])} keys, '{a.extract}'): {st_out}")
        _p("Add the other languages to the strings file (same keys), then: studio compose <p> <spec> --lang all")
        return
    strings = i18n.load_strings(i18n.strings_path(p, raw, path))
    _p(f"Languages: {', '.join(strings)}; keys: {len(set().union(*(set(t) for t in strings.values())))}")
    issues = i18n.check(strings)
    for lang in strings:
        try:
            compose.validate(p, {"name": path.stem, **i18n.apply(raw, strings, lang)})
        except StudioError as e:
            issues.append(f"{lang}: {e}")
    _p("\n".join(f"  - {x}" for x in issues) if issues else "  all languages complete and valid")


def cmd_brand(a):
    from . import brand
    p = Project.open(a.project)
    if a.init:
        _p(f"Brand kit created: {brand.init(p)}  (fill in name, logo, tone, captions)")
    b = brand.load(p)
    if b:
        c = b.get("colors") or {}
        _p(f"Brand '{b.get('name') or p.name}': " + ", ".join(f"{k} {v}" for k, v in c.items() if v))
        f = b.get("fonts") or {}
        _p(f"  fonts: body {f.get('body') or '-'}, heading {f.get('heading') or '-'};  logo: {b.get('logo') or '-'}")
        for k in ("tone", "audience", "motion"):
            if b.get(k):
                _p(f"  {k}: {b[k]}")
        cap = brand.caption_style(b)
        if cap:
            _p("  captions: " + ", ".join(f"{k}={v}" for k, v in cap.items()))
        if b.get("logo") and not (p.dir / b["logo"]).is_file():
            _p(f"  WARNING: logo file not found: {b['logo']}")
    elif not a.compare:
        _p(f"No brand.json in {p.dir}. Create one with --init.")
    if a.compare:
        rows = brand.compare(p)
        _p("\nDistance to other projects (higher = more distinct; colour difference in CIE76 dE):")
        for r in rows:
            flag = "  <- TOO CLOSE: change palette / fonts" if r["too_close"] else ""
            _p(f"  {r['project']:<22} distinct {r['distinct']:>5}  bg dE {r['background_de']:>5}  accent dE "
               f"{r['accent_de']:>5}{'  same heading font' if r['same_heading_font'] else ''}{flag}")
        if not rows:
            _p("  (no other project has a brand kit or composition theme)")


def sub_opts(s, required: bool = False):
    g = s.add_argument_group("subtitles")
    g.add_argument("--subs", required=required, help="SRT/VTT/ASS on the SOURCE timeline (e.g. subtitles/clip.az.srt)")
    g.add_argument("--no-burn", action="store_true", help="do not burn into the picture")
    g.add_argument("--embed", action="store_true", help="add a soft subtitle track")
    g.add_argument("--sub-lang", default="und", help="ISO 639-2 code for the track, e.g. aze, eng, rus")
    g.add_argument("--font")
    g.add_argument("--size", type=float, help="fraction of frame height, e.g. 0.04")
    g.add_argument("--box", action="store_true", help="semi-transparent box behind text")
    g.add_argument("--bold", action="store_true")
    g.add_argument("--position", choices=["bottom", "middle", "top"])
    g.add_argument("--margin", type=float, help="distance from edge, fraction of height")
    g.add_argument("--color", help="#RRGGBB")
    g.add_argument("--animate", choices=["highlight", "pop", "karaoke", "reveal"],
                   help="word-by-word captions from the transcript word timings")
    g.add_argument("--highlight", help="#RRGGBB of the active word (default #FFD43B)")
    g.add_argument("--words", type=int, help="at most N words on screen (e.g. 3 for Shorts)")
    g.add_argument("--upper", action="store_true", help="UPPERCASE captions")


def render_opts(s, profile_default: str = "source", plan_ops: bool = True):
    g = s.add_argument_group("render options")
    if plan_ops:
        g.add_argument("--profile", default=profile_default, help=f"export profile (default {profile_default})")
        g.add_argument("--reframe", choices=["fit", "crop", "blur", "stretch", "smart"],
                       help="aspect handling (profile default); smart = crop follows faces / motion")
        g.add_argument("--fade", type=float, help="fade video+audio in and out (seconds)")
        g.add_argument("--normalize", type=float, help="loudness target LUFS (profile default)")
        g.add_argument("--no-normalize", action="store_true")
        g.add_argument("--name", help="output/plan base name")
    g.add_argument("--fps", type=float, help="override output fps")
    g.add_argument("--quality", type=int, help="override quality (CRF-like, lower = better)")
    g.add_argument("--vcodec", choices=["h264", "hevc", "av1", "vp9", "prores"], help="override video codec")
    g.add_argument("--width", type=int)
    g.add_argument("--height", type=int)
    g.add_argument("--encoder", help="auto (default) | gpu | cpu | explicit ffmpeg encoder name")
    g.add_argument("--preview", action="store_true", help="fast half-resolution preview into renders/")
    g.add_argument("--plan-only", action="store_true", help="write and show the plan, do not render")
    g.add_argument("--yes", action="store_true", help="approve a final render (needed when final_render policy is 'ask')")
    g.add_argument("--graph", action="store_true", help="also print the FFmpeg filter graph")
    g.add_argument("--keep-intermediate", action="store_true", help="keep the stage-1 intermediate file")
    g.add_argument("--review", action="store_true", help="build a review package also for previews")
    g.add_argument("--no-review", action="store_true", help="skip the review package for final renders")


# ---------------- parser ----------------
def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="studio", description="Local video studio engine (FFmpeg based).")
    ap.add_argument("--version", action="version", version=__version__)
    sp = ap.add_subparsers(dest="cmd", required=True)

    s = sp.add_parser("doctor", help="check tools and probe GPU/CPU encoders")
    s.add_argument("--refresh", action="store_true", help="re-run the encoder probe (e.g. after a driver update)")
    s.set_defaults(func=cmd_doctor)

    s = sp.add_parser("new", help="create a project")
    s.add_argument("name")
    s.add_argument("-d", "--description")
    s.set_defaults(func=cmd_new)

    s = sp.add_parser("list", help="list projects")
    s.set_defaults(func=cmd_list)

    s = sp.add_parser("info", help="show project media and history")
    s.add_argument("project")
    s.add_argument("--history", type=int, default=10)
    s.set_defaults(func=cmd_info)

    s = sp.add_parser("import", help="add media to a project (copied read-only, or referenced in place)")
    s.add_argument("project")
    s.add_argument("files", nargs="+")
    s.add_argument("--reference", action="store_true", help="do not copy; reference the original path (never modified)")
    s.add_argument("--id", help="media id (single file only)")
    s.set_defaults(func=cmd_import)

    def media_args(s):
        s.add_argument("project")
        s.add_argument("media", nargs="?", help="media id (optional if the project has one file)")

    s = sp.add_parser("probe", help="metadata via ffprobe")
    media_args(s)
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_probe)

    s = sp.add_parser("detect", help="scene cuts, silence, black frames, loudness (single pass)")
    media_args(s)
    s.add_argument("--only", help="comma list: scenes,black,silence,loudness")
    s.add_argument("--threshold", type=float, default=10.0, help="scdet threshold 0-100 (lower = more cuts)")
    s.add_argument("--min-scene", type=float, default=0.5)
    s.add_argument("--noise", type=float, default=-35.0, help="silence threshold dB")
    s.add_argument("--silence-min", type=float, default=0.5)
    s.add_argument("--engine", default="scdet", choices=["scdet", "adaptive", "content"],
                   help="scene detector: scdet (FFmpeg, default) or PySceneDetect adaptive / content")
    s.add_argument("--engine-threshold", type=float,
                   help="PySceneDetect threshold (adaptive default 3.0, content default 27); lower = more cuts")
    s.set_defaults(func=cmd_detect)

    def time_args(s, count_default):
        g = s.add_mutually_exclusive_group()
        g.add_argument("--every", type=float, help="one frame every N seconds")
        g.add_argument("--at", help="comma separated timestamps (62.5, 1:02.5, 00:01:02.500)")
        g.add_argument("--scenes", action="store_true", help="one frame per detected scene (midpoint)")
        s.add_argument("--count", type=int, default=count_default, help="evenly spaced frames (default mode)")

    s = sp.add_parser("frames", help="extract frames")
    media_args(s)
    time_args(s, 12)
    s.add_argument("--width", type=int, help="scale to width (default: source size)")
    s.add_argument("--format", default="jpg", choices=["jpg", "png"])
    s.add_argument("--max", type=int, default=300, help="safety limit on frame count")
    s.add_argument("--list", type=int, default=5, help="print the first N frame paths")
    s.set_defaults(func=cmd_frames)

    s = sp.add_parser("sheet", help="labeled contact sheet image")
    media_args(s)
    time_args(s, 16)
    s.add_argument("--cols", type=int)
    s.set_defaults(func=cmd_sheet)

    s = sp.add_parser("analyze", help="full first-look: metadata + detection + contact sheet + summary")
    media_args(s)
    s.add_argument("--count", type=int, default=16, help="frames on the contact sheet")
    s.add_argument("--threshold", type=float, default=10.0)
    s.add_argument("--engine", default="scdet", choices=["scdet", "adaptive", "content"],
                   help="scene detector (content = PySceneDetect, best untuned choice for screen recordings)")
    s.add_argument("--noise", type=float, default=-35.0)
    s.set_defaults(func=cmd_analyze)

    # ----- Phase 2 -----
    s = sp.add_parser("profiles", help="list export profiles")
    s.set_defaults(func=cmd_profiles)

    s = sp.add_parser("plan", help="validate an edit plan and show the review summary (renders nothing)")
    s.add_argument("project")
    s.add_argument("plan", help="file in edit-plans/ (with or without .json) or a path")
    render_opts(s, plan_ops=False)
    s.set_defaults(func=cmd_plan)

    s = sp.add_parser("render", help="render an edit plan (final -> output/, --preview -> renders/)")
    s.add_argument("project")
    s.add_argument("plan")
    render_opts(s, plan_ops=False)
    s.set_defaults(func=cmd_render)

    s = sp.add_parser("trim", help="keep one range")
    media_args(s)
    s.add_argument("--start", help="default 0")
    s.add_argument("--end", help="default end of media")
    render_opts(s)
    s.set_defaults(func=cmd_trim)

    s = sp.add_parser("cut", help="remove ranges (--remove) or keep only ranges (--keep)")
    media_args(s)
    s.add_argument("--remove", help="'0-1.8,47.4-47.8'")
    s.add_argument("--keep", help="'5-12,20.5-31'")
    render_opts(s)
    s.set_defaults(func=cmd_cut)

    s = sp.add_parser("speed", help="change speed of the whole clip or one range")
    media_args(s)
    s.add_argument("--factor", type=float, required=True, help="2 = twice as fast, 0.5 = slow motion")
    s.add_argument("--range", help="only this range, e.g. 22-30")
    render_opts(s)
    s.set_defaults(func=cmd_speed)

    s = sp.add_parser("reframe", help="convert aspect ratio via a profile (shorts, square, youtube...)")
    media_args(s)
    s.add_argument("--crop", help="source crop before reframing: WxH or WxHxXxY")
    render_opts(s, profile_default="shorts")
    s.set_defaults(func=lambda a: _media_plan(a, lambda p, m: ops.trim_segments(m, 0, None), a.profile))

    s = sp.add_parser("convert", help="re-encode with a profile (format/codec conversion)")
    media_args(s)
    render_opts(s, profile_default="youtube")
    s.set_defaults(func=cmd_convert)

    s = sp.add_parser("merge", help="join media in order, optional transitions")
    s.add_argument("project")
    s.add_argument("media_ids", nargs="+")
    s.add_argument("--transition", help="cut (default) or TYPE:SECONDS, e.g. fade:0.5, wipeleft:0.4")
    render_opts(s, profile_default="youtube")
    s.set_defaults(func=cmd_merge)

    s = sp.add_parser("audio-replace", help="replace the soundtrack, or mix music under it with --mix DB")
    media_args(s)
    s.add_argument("--audio", required=True, help="file inside the project (e.g. assets/music.mp3) or input/")
    s.add_argument("--mix", type=float, help="mix instead of replace, music level in dB (e.g. -18)")
    s.add_argument("--audio-start", default="0", help="offset into the audio file")
    render_opts(s)
    s.set_defaults(func=cmd_audio_replace)

    s = sp.add_parser("audio-extract", help="extract the audio track (no re-encode of video)")
    media_args(s)
    s.add_argument("--format", default="wav", choices=list(ops.AUDIO_FORMATS))
    s.add_argument("--start")
    s.add_argument("--end")
    s.set_defaults(func=cmd_audio_extract)

    s = sp.add_parser("normalize", help="two-pass EBU R128 loudness normalization, video copied untouched")
    media_args(s)
    s.add_argument("--lufs", type=float, default=-14.0)
    s.add_argument("--tp", type=float, default=-1.5, help="true peak ceiling dBTP")
    s.set_defaults(func=cmd_normalize)

    s = sp.add_parser("qc", help="quality-check any rendered file")
    s.add_argument("project")
    s.add_argument("file", help="path (relative to the project or absolute)")
    s.add_argument("--width", type=int)
    s.add_argument("--height", type=int)
    s.add_argument("--fps", type=float)
    s.add_argument("--lufs", type=float)
    s.add_argument("--audio", action="store_true", help="expect an audio stream")
    s.set_defaults(func=cmd_qc)

    # ----- Phase 3 -----
    s = sp.add_parser("transcribe", help="local Whisper transcription -> JSON + SRT + VTT")
    media_args(s)
    s.add_argument("--language", help="az, en, ru, ... (default: auto-detect)")
    s.add_argument("--model", default="large-v3-turbo", help="faster-whisper model (large-v3-turbo, large-v3, medium, small...)")
    s.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    s.add_argument("--compute-type", help="float16 (GPU default), int8_float16, int8 (CPU default)")
    s.add_argument("--beam", type=int, default=5)
    s.add_argument("--no-vad", action="store_true", help="disable voice activity filtering")
    s.add_argument("--batched", action="store_true",
                   help="faster batched decoding for long audio; verified against VAD speech coverage, falls back "
                        "to sequential decoding automatically if words are missing")
    s.add_argument("--prompt", help="initial prompt: names/terms to bias spelling (glossary terms are used by default)")
    s.add_argument("--start")
    s.add_argument("--end")
    s.add_argument("--max-line", type=int, default=42, help="max chars per subtitle line (28 for vertical video)")
    s.add_argument("--max-chars", type=int, default=84, help="max chars per cue")
    s.add_argument("--show", type=int, default=60, help="print at most N transcript lines")
    s.set_defaults(func=cmd_transcribe)

    s = sp.add_parser("transcript", help="print a transcript compactly, search it, or list word timings")
    media_args(s)
    s.add_argument("--language")
    s.add_argument("--find", help="phrase to locate (prints timestamps)")
    s.add_argument("--words", action="store_true", help="word-level timings")
    s.set_defaults(func=cmd_transcript)

    s = sp.add_parser("subs", help="list/check a subtitle file, or --build a new layout from the transcript")
    s.add_argument("project")
    s.add_argument("file", nargs="?", help="subtitle file (path or name in subtitles/)")
    s.add_argument("--build", action="store_true", help="rebuild cues from the transcript")
    s.add_argument("--media", help="media id for --build")
    s.add_argument("--language")
    s.add_argument("--suffix", default="layout", help="file suffix for --build output")
    s.add_argument("--max-line", type=int, default=42)
    s.add_argument("--max-chars", type=int, default=84)
    s.set_defaults(func=cmd_subs)

    s = sp.add_parser("subtitle", help="burn and/or embed subtitles into a video (plan-based)")
    media_args(s)
    sub_opts(s, required=True)
    render_opts(s)
    s.set_defaults(func=cmd_subtitle)

    s = sp.add_parser("silence-cut", help="remove pauses (audio silence, or non-speech with --speech)")
    media_args(s)
    s.add_argument("--noise", type=float, default=-30, help="silence threshold dB (silencedetect mode)")
    s.add_argument("--min", type=float, default=0.5, help="only remove pauses longer than this (s)")
    s.add_argument("--pad", type=float, default=0.15, help="keep this much around speech (s)")
    s.add_argument("--speech", action="store_true", help="use transcript word timings instead of audio level")
    s.add_argument("--language", help="which transcript to use with --speech")
    sub_opts(s)
    render_opts(s)
    s.set_defaults(func=cmd_silence_cut)

    # ----- Phase 4 -----
    s = sp.add_parser("templates", help="list reusable edit templates (templates/edits/*.json)")
    s.set_defaults(func=cmd_templates)

    s = sp.add_parser("apply", help="apply an edit template to media (batch with several ids or --all)")
    s.add_argument("project")
    s.add_argument("template")
    s.add_argument("media_ids", nargs="*")
    s.add_argument("--all", action="store_true", help="every media in the project")
    s.add_argument("--var", action="append", help="template variable key=value (repeatable)")
    s.add_argument("--skip-existing", action="store_true",
                   help="skip items whose final output already exists and passed QC (resume a batch)")
    render_opts(s, plan_ops=False)
    s.set_defaults(func=cmd_apply)

    # ----- Phase 5 -----
    s = sp.add_parser("compose", help="render a Remotion motion-graphics composition (compositions/<name>.json)")
    s.add_argument("project")
    s.add_argument("spec", help="name in compositions/ (with or without .json) or a path")
    s.add_argument("--still", help="render PNG stills at these times (seconds, comma separated) for review")
    s.add_argument("--preview", action="store_true", help="half-resolution render into renders/compositions/")
    s.add_argument("--hq", action="store_true", help="full-quality check render (motion blur, all 3D samples), still into renders/compositions/")
    s.add_argument("--yes", action="store_true", help="approve the final render (output/compositions/)")
    s.add_argument("--plan-only", action="store_true", help="validate and show the timeline only")
    s.add_argument("--import", dest="import_media", action="store_true",
                   help="register the final render as project media (for use in edit plans)")
    s.add_argument("--id", help="media id for --import (default comp-<name>)")
    s.add_argument("--lang", help="language version(s) from the strings file: az, en, az,en or all")
    s.set_defaults(func=cmd_compose)

    s = sp.add_parser("matte", help="cut a person out of a clip without a green screen (local AI) for `ftBehind` scenes")
    s.add_argument("project")
    s.add_argument("media", nargs="?")
    s.add_argument("--start")
    s.add_argument("--end")
    s.add_argument("--fine", action="store_true", help="finer edges and any main subject, many times slower")
    s.add_argument("--only", help="x,y,w,h (0..1): keep only what stands in this part of the picture")
    s.add_argument("--name")
    s.set_defaults(func=cmd_matte)

    s = sp.add_parser("track", help="follow a flat thing in a clip, to hang labels on it (`ftTrack` scenes)")
    s.add_argument("project")
    s.add_argument("media", nargs="?")
    s.add_argument("--at", required=True, help="time at which the box is drawn")
    s.add_argument("--box", required=True, help="x,y,w,h of the thing at that time, 0..1 of the picture")
    s.add_argument("--start")
    s.add_argument("--end")
    s.add_argument("--name")
    s.set_defaults(func=cmd_track)

    s = sp.add_parser("music", help="write music that follows the scenes of a composition (synthesized, licence-free)")
    s.add_argument("project")
    s.add_argument("composition", nargs="?", help="the film; a scene can set \"energy\": 0..1")
    s.add_argument("--style", choices=["cinematic", "tech", "uplift", "playful", "tension"], default="cinematic")
    s.add_argument("--duration", help="without a composition: length")
    s.add_argument("--cuts", help="without a composition: scene changes, comma separated")
    s.add_argument("--hits", help="extra impacts at these times")
    s.add_argument("--bpm", type=float, help="default: the tempo that fits the scene changes best")
    s.add_argument("--seed", type=int, default=1)
    s.add_argument("--plan-only", action="store_true", help="show sections and tempo only")
    s.add_argument("--name")
    s.set_defaults(func=cmd_music)

    s = sp.add_parser("enhance", help="smooth slow motion, higher frame rate or upscaling with local AI models")
    s.add_argument("project")
    s.add_argument("media", nargs="?")
    g = s.add_mutually_exclusive_group(required=True)
    g.add_argument("--slow", type=int, choices=[2, 4, 8], help="slow motion: new in-between frames, no sound")
    g.add_argument("--fps", type=int, choices=[50, 60], help="higher frame rate at normal speed")
    g.add_argument("--upscale", type=int, choices=[2, 3, 4], help="enlarge the picture")
    s.add_argument("--start")
    s.add_argument("--end")
    s.add_argument("--photo", action="store_true", help="--upscale: photo model, more texture, much slower")
    s.add_argument("--strength", type=float, default=0.5, help="--upscale: share of the AI picture, 0..1 (default 0.5; 1 for screens and graphics, faces look painted above 0.6)")
    s.add_argument("--name")
    s.set_defaults(func=cmd_enhance)

    # ----- Phase 6 -----
    s = sp.add_parser("review", help="review package for a rendered file: scans, classified findings, evidence images")
    s.add_argument("project")
    s.add_argument("file", help="path relative to the project (e.g. output/promo.mp4) or absolute")
    s.add_argument("--freeze-min", type=float, default=2.0, help="report frozen picture longer than this (s)")
    s.add_argument("--silence-min", type=float, default=1.5, help="report dead air longer than this (s)")
    s.set_defaults(func=cmd_review)

    s = sp.add_parser("clean", help="free disk: delete intermediates / preview renders / review packages (dry run by default)")
    s.add_argument("project")
    s.add_argument("--intermediates", action="store_true")
    s.add_argument("--previews", action="store_true", help="files in renders/ and renders/compositions/")
    s.add_argument("--reviews", action="store_true")
    s.add_argument("--all", action="store_true")
    s.add_argument("--yes", action="store_true", help="actually delete (needs the user's approval)")
    s.set_defaults(func=cmd_clean)

    # ----- Phase 7 -----
    s = sp.add_parser("status", help="overview of projects, outputs (QC / review verdicts), pending plans, disk use")
    s.add_argument("project", nargs="?")
    s.add_argument("--limit", type=int, default=10, help="outputs listed per project")
    s.set_defaults(func=cmd_status)

    s = sp.add_parser("fetch", help="download a video from a URL (yt-dlp) and import it as project media")
    s.add_argument("project")
    s.add_argument("url")
    s.add_argument("--id", help="media id (default: from the title)")
    s.add_argument("--max-height", type=int, default=1080, help="limit resolution (0 = best available)")
    s.add_argument("--audio-only", action="store_true")
    s.add_argument("--playlist", action="store_true", help="allow playlist URLs")
    s.set_defaults(func=cmd_fetch)
    # ----- Phase 8 -----
    s = sp.add_parser("beats", help="music analysis: tempo, beats, downbeats, energy, drops (for beat-synced cuts)")
    s.add_argument("project")
    s.add_argument("file", help="audio file inside the project (e.g. assets/music.mp3) or input/")
    s.add_argument("--grid", default="downbeat", choices=["beat", "half", "downbeat", "bar2"])
    s.add_argument("--every", type=float, help="also list grid cut points about every N seconds")
    s.add_argument("--refresh", action="store_true", help="re-analyze instead of using the cache")
    s.set_defaults(func=cmd_beats)

    s = sp.add_parser("voiceover", help="align a narration to its script; --fit a composition to it")
    media_args(s)
    s.add_argument("--script", required=True, help="text file: one block per paragraph (or per line)")
    s.add_argument("--language", help="az, en, ru ... (always az for Azerbaijani)")
    s.add_argument("--fit", help="composition to fit: writes compositions/<name>_vo.json")
    s.add_argument("--lead", type=float, default=0.4, help="seconds before the first word")
    s.add_argument("--pre", type=float, default=0.15, help="scene changes this much before its block is spoken")
    s.add_argument("--tail", type=float, default=0.8, help="seconds after the last word")
    s.add_argument("--duck", type=float, default=0.3, help="music gain while the narrator speaks (0-1)")
    s.set_defaults(func=cmd_voiceover)

    s = sp.add_parser("tts", help="DRAFT narration from a script with an offline system voice (guide track)")
    s.add_argument("project")
    s.add_argument("--script", help="text file in the project")
    s.add_argument("--voice", help="voice name (see --list)")
    s.add_argument("--rate", type=int, default=0, help="-10..10 (Windows)")
    s.add_argument("--name", help="output base name in assets/")
    s.add_argument("--list", action="store_true", help="list installed voices")
    s.set_defaults(func=cmd_tts)

    s = sp.add_parser("autozoom", help="camera keys (zoom onto clicks / marked elements) from a web-recorder events file")
    s.add_argument("project")
    s.add_argument("events", help="events JSON (path in the project) or the media id of the recording")
    s.add_argument("--zoom", type=float, help="zoom on clicks (default 1.6)")
    s.add_argument("--hold", type=float, help="seconds to stay after the last click of a shot (default 1.2)")
    s.add_argument("--gap", type=float, help="clicks closer than this share one zoomed shot (default 2.5)")
    s.add_argument("--lead", type=float, help="arrive this many seconds before the click (default 0.5)")
    s.set_defaults(func=cmd_autozoom)

    s = sp.add_parser("record-app", help="record an Android device/emulator (or iOS simulator) for app promos")
    s.add_argument("project", nargs="?")
    s.add_argument("--name", help="output base name (intermediates/recordings/<name>.mp4)")
    s.add_argument("--list", action="store_true", help="list connected devices")
    s.add_argument("--serial", help="device serial (adb) or simulator udid")
    s.add_argument("--package", help="app package to launch (and to require in the foreground)")
    s.add_argument("--locale", help="app locale, e.g. az (Android 13+)")
    s.add_argument("--script", help="scenario .py defining scenario(dev): taps, swipes, waits")
    s.add_argument("--seconds", type=float, help="record this long (after the scenario, if any)")
    s.add_argument("--size", help="screenrecord size WxH (default: the screen)")
    s.add_argument("--no-demo", action="store_true", help="keep the real status bar")
    s.add_argument("--ios", action="store_true", help="iOS simulator (macOS only)")
    s.set_defaults(func=cmd_record_app)

    s = sp.add_parser("i18n", help="language versions of a composition: --extract texts to a strings file, or check")
    s.add_argument("project")
    s.add_argument("spec")
    s.add_argument("--extract", metavar="LANG", help="write <spec>.i18n.json + strings file from the spec's texts")
    s.set_defaults(func=cmd_i18n)

    s = sp.add_parser("brand", help="project brand kit (brand.json): show, --init, --compare with other projects")
    s.add_argument("project")
    s.add_argument("--init", action="store_true", help="create brand.json (from the newest composition theme)")
    s.add_argument("--compare", action="store_true", help="how distinct the look is from every other project")
    s.set_defaults(func=cmd_brand)

    s = sp.add_parser("thumbnail", help="best-frame candidates, then a designed cover image (--title)")
    media_args(s)
    s.add_argument("--count", type=int, default=6, help="number of candidates")
    s.add_argument("--pick", type=int, help="candidate number to design on (default 1)")
    s.add_argument("--at", help="use the frame at this time instead of a candidate")
    s.add_argument("--title", help="heading text (renders the thumbnail)")
    s.add_argument("--subtitle")
    s.add_argument("--emphasis", help="comma separated words drawn in the accent colour")
    s.add_argument("--badge", help="small label above the title")
    s.add_argument("--logo", help="image in the project, or 'brand'")
    s.add_argument("--layout", choices=["left", "bottom", "center"])
    s.add_argument("--format", default="16:9", choices=["16:9", "9:16", "1:1", "4:5"])
    s.add_argument("--name", help="output name in output/thumbnails/")
    s.set_defaults(func=cmd_thumbnail)

    s = sp.add_parser("sfx", help="built-in sound effects (synthesized): list / generate, copy into a project")
    s.add_argument("project", nargs="?")
    s.set_defaults(func=cmd_sfx)

    s = sp.add_parser("voice-clean", help="speech cleanup: rumble cut, noise reduction, EQ, de-esser, compressor")
    media_args(s)
    s.add_argument("--preset", default="podcast", choices=["light", "podcast", "strong"])
    s.add_argument("--highpass", type=float, help="Hz (0 = off)")
    s.add_argument("--denoise", type=float, help="0-1")
    s.add_argument("--deess", type=float, help="0-1")
    s.add_argument("--compress", type=float, help="0-1")
    render_opts(s)
    s.set_defaults(func=cmd_voice_clean)

    s = sp.add_parser("lint", help="viewer checks before rendering: reading speed, text size, contrast, safe zones")
    s.add_argument("project")
    s.add_argument("ref", help="edit plan or composition")
    s.add_argument("--platform", default="all", choices=["tiktok", "reels", "shorts", "all"])
    s.set_defaults(func=cmd_lint)

    s = sp.add_parser("safezone", help="frames of a vertical video with TikTok/Reels/Shorts UI zones drawn on")
    s.add_argument("project")
    s.add_argument("file", help="rendered video (path in the project) or media id")
    s.add_argument("--platform", default="all", choices=["tiktok", "reels", "shorts", "all"])
    s.add_argument("--count", type=int, default=6, help="frames in the sheet")
    s.set_defaults(func=cmd_safezone)

    s = sp.add_parser("rhythm", help="pacing: shot lengths, cuts per minute, long static shots, cuts on the beat")
    s.add_argument("project")
    s.add_argument("ref", help="edit plan, composition, or a video (scene detection)")
    s.add_argument("--music", help="music file: count cuts that land on a beat")
    s.add_argument("--music-start", type=float, help="output time where the music starts (default 0)")
    s.add_argument("--threshold", type=float, default=10.0, help="scene-cut threshold for videos")
    s.set_defaults(func=cmd_rhythm)
    return ap


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except AttributeError:
            pass
    a = build_parser().parse_args(argv)
    try:
        a.func(a)
        return 0
    except (StudioError, ffmpeg.FFmpegError, ValueError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
