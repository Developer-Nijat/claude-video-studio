"""Edit plans: declarative JSON describing an edit. Validated before any rendering.

Schema (version 1); times accept seconds or "m:ss.s" / "hh:mm:ss.mmm":
{
  "version": 1,
  "name": "shorts-cut",                       # output base name
  "profile": "shorts",                        # profiles/<name>.json
  "profile_overrides": {"fps": 30, "video.quality": 18},   # optional
  "reframe": {"mode": "blur", "color": "black", "focus_x": 0.5, "focus_y": 0.5},  # fit|crop|blur|stretch
  "crop": {"x": 0, "y": 0, "w": 576, "h": 1024},            # optional source crop (display pixels)
  "segments": [
    {"media": "clip1", "start": 1.8, "end": 22.0},
    {"media": "clip1", "start": 22.0, "end": 30.0, "speed": 2.0, "volume_db": -3, "mute": false,
     "transition": {"type": "fade", "duration": 0.5}}         # transition INTO this segment
  ],
  "video": {"fade_in": 0.5, "fade_out": 0.8},
  "audio": {"normalize": -14, "fade_in": 0.2, "fade_out": 0.8, "mute": false,
            "music": {"file": "assets/music.mp3", "volume_db": -18, "start": 0, "loop": true},
            "replace": {"file": "assets/voice.wav", "start": 0}},
  "subtitles": {"file": "subtitles/clip.az.srt", "media": "clip", "burn": true, "embed": false,
                "language": "aze", "style": {"font": "Segoe UI Semibold", "size": 0.034, "box": false,
                "position": "bottom", "margin": 0.2, "color": "#FFFFFF"}}   # cue times = source media timeline
}
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from . import profiles
from .analyze import load_metadata
from .project import INPUT_DIR, Project, StudioError, is_within
from .timeutil import fmt_ts, parse_time

XFADE = {"fade", "fadeblack", "fadewhite", "dissolve", "wipeleft", "wiperight", "wipeup", "wipedown",
         "slideleft", "slideright", "slideup", "slidedown", "circleopen", "circleclose", "radial",
         "smoothleft", "smoothright", "distance", "pixelize", "zoomin"}
REFRAME = {"fit", "crop", "blur", "stretch", "smart"}
_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$")


@dataclass
class Segment:
    media: str
    path: Path
    start: float
    end: float
    speed: float = 1.0
    volume_db: float = 0.0
    mute: bool = False
    has_audio: bool = True
    transition: dict | None = None
    crop: dict | None = None
    color: dict | None = None        # effective (plan color merged with segment color)
    stabilize: dict | None = None    # vid.stab params, or None
    trf: Path | None = None          # set by the renderer after the stabilization analysis pass
    src_height: int = 0              # source display height (decides GPU decoding for heavy sources)
    src_width: int = 0
    track: dict | None = None        # smart reframe keyframes (set by the renderer)
    autozoom: list | None = None     # camera keys {t, zoom, x, y} in segment output seconds

    @property
    def out_duration(self) -> float:
        return (self.end - self.start) / self.speed


@dataclass
class Plan:
    name: str
    profile: dict
    segments: list[Segment]
    reframe: dict
    crop: dict | None
    video: dict
    audio: dict
    width: int
    height: int
    fps: float
    subtitles: dict | None = None
    overlays: list = field(default_factory=list)
    cleanup: list = field(default_factory=list)
    look: dict | None = None
    source_file: Path | None = None
    raw: dict = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    @property
    def duration(self) -> float:
        total = 0.0
        for i, s in enumerate(self.segments):
            total += s.out_duration
            if i and s.transition:
                total -= s.transition["duration"]
        return total


def _t(v, what: str) -> float:
    try:
        return parse_time(v)
    except ValueError:
        raise StudioError(f"{what}: invalid time {v!r}") from None


def resolve_file(project: Project, ref: str) -> Path:
    """Asset path: relative to the project, or inside the studio input/ folder."""
    p = Path(ref)
    cand = p if p.is_absolute() else project.dir / p
    if not cand.exists() and not p.is_absolute():
        cand = INPUT_DIR.parent / p
    cand = cand.resolve()
    if not cand.is_file():
        raise StudioError(f"Audio/asset file not found: {ref}")
    if not (is_within(cand, project.dir) or is_within(cand, INPUT_DIR)):
        raise StudioError(f"Asset must be inside the project or input/: {cand}")
    return cand


_COLOR_RANGES = {"brightness": (-1, 1), "contrast": (0, 3), "saturation": (0, 3), "gamma": (0.1, 5),
                 "temperature": (1000, 40000), "lut_strength": (0, 1), "denoise": (0, 1), "sharpen": (0, 1)}


def _color(project: Project, c: dict, what: str, errs: list[str]) -> dict | None:
    if not c:
        return None
    c = dict(c)
    for k, v in c.items():
        if k == "lut":
            continue
        if k not in _COLOR_RANGES:
            errs.append(f"{what}: unknown key {k!r} (allowed: {', '.join(_COLOR_RANGES)}, lut)")
            continue
        lo, hi = _COLOR_RANGES[k]
        try:
            ok = lo <= float(v) <= hi
        except (TypeError, ValueError):
            ok = False
        if not ok:
            errs.append(f"{what}: {k}={v!r} outside {lo}..{hi}")
    if c.get("lut"):
        try:
            c["_lut_path"] = resolve_file(project, c["lut"])
            if c["_lut_path"].suffix.lower() not in (".cube", ".3dl", ".dat", ".m3d", ".csp"):
                errs.append(f"{what}: LUT must be .cube/.3dl/.dat/.m3d/.csp")
        except StudioError as e:
            errs.append(f"{what}: {e}")
    return c


def _overlays(project: Project, items: list, total: float, errs: list[str], warns: list[str]) -> list[dict]:
    from .fx import POSITIONS
    out = []
    for k, o in enumerate(items, 1):
        o = dict(o)
        t = o.get("type")
        where = f"overlay {k} ({t})"
        if t not in ("image", "text", "blur", "video"):
            errs.append(f"overlay {k}: type must be image, text, blur or video")
            continue
        if t == "video":
            try:
                o["_path"] = resolve_file(project, o["file"])
            except (StudioError, KeyError) as e:
                if o.get("optional"):
                    warns.append(f"{where}: skipped ({e})")
                    continue
                errs.append(f"{where}: {e}")
            if o.get("position", "center") not in POSITIONS:
                errs.append(f"{where}: position must be one of {', '.join(sorted(POSITIONS))}")
            if o.get("start") is not None:
                o["start"] = _t(o["start"], f"{where} start")
            if (o.get("start") or 0) >= total:
                errs.append(f"{where}: start is after the end of the output")
            out.append(o)
            continue
        for key in ("start", "end"):
            if o.get(key) is not None:
                o[key] = _t(o[key], f"{where} {key}")
        a, b = o.get("start") or 0, o.get("end") if o.get("end") is not None else total
        if a < 0 or b <= a or a >= total:
            errs.append(f"{where}: time range {a}-{b} outside the {total:.2f}s output")
        if t in ("image", "text") and o.get("position", "top-right" if t == "image" else "top") not in POSITIONS:
            errs.append(f"{where}: position must be one of {', '.join(sorted(POSITIONS))}")
        if t == "image":
            try:
                o["_path"] = resolve_file(project, o["file"])
            except (StudioError, KeyError) as e:
                if o.get("optional"):
                    warns.append(f"{where}: skipped ({e})")
                    continue
                errs.append(f"{where}: {e}")
            if not 0.01 <= float(o.get("width", 0.14)) <= 1 or not 0 <= float(o.get("opacity", 1)) <= 1:
                errs.append(f"{where}: width 0.01-1 and opacity 0-1 (fractions)")
        elif t == "text":
            if not str(o.get("text", "")).strip():
                errs.append(f"{where}: empty text")
        else:
            try:
                x, y, w, h = (float(o[k2]) for k2 in ("x", "y", "w", "h"))
                if not (0 <= x < 1 and 0 <= y < 1 and 0 < w <= 1 - x + 1e-9 and 0 < h <= 1 - y + 1e-9):
                    errs.append(f"{where}: x, y, w, h are fractions of the frame and must stay inside it")
            except (KeyError, TypeError, ValueError):
                errs.append(f"{where}: needs numeric x, y, w, h (fractions of the frame)")
        out.append(o)
    return out


def _cleanup(items: list, medias: set, errs: list[str]) -> list[dict]:
    """Regions to remove (logos, burned-in text) in SOURCE pixels and SOURCE seconds."""
    out = []
    for k, it in enumerate(items, 1):
        try:
            x, y, w, h = (int(it[q]) for q in ("x", "y", "w", "h"))
            if x < 0 or y < 0 or w < 2 or h < 2:
                raise ValueError
        except (KeyError, TypeError, ValueError):
            errs.append(f"cleanup {k}: needs integer x, y, w >= 2, h >= 2 (source pixels)")
            continue
        if it.get("media") and it["media"] not in medias:
            errs.append(f"cleanup {k}: media {it['media']!r} is not used by any segment")
        out.append({**it, "start": _t(it["start"], f"cleanup {k} start") if it.get("start") is not None else None,
                    "end": _t(it["end"], f"cleanup {k} end") if it.get("end") is not None else None})
    return out


def _beat_sync(project: Project, data: dict, segs: list[Segment], errs: list[str], warns: list[str]) -> None:
    """Move cut points (segment ends) onto the music's beat grid. Block:
    "beat_sync": {"file": "assets/music.mp3" (default: audio.music.file), "grid": "beat|half|downbeat|bar2",
                  "max_shift": 0.25}"""
    from . import beats
    bs = data["beat_sync"] if isinstance(data["beat_sync"], dict) else {}
    music = (data.get("audio") or {}).get("music") or {}
    ref = bs.get("file") or music.get("file")
    if not ref:
        errs.append("beat_sync: needs a file, or audio.music.file")
        return
    try:
        path = resolve_file(project, ref)
        info = beats.analyze(project, path)
        g = beats.grid(info, bs.get("grid", "beat"))
    except StudioError as e:
        errs.append(f"beat_sync: {e}")
        return
    offset = float(music.get("start", 0)) if not bs.get("file") or bs.get("file") == music.get("file") else 0.0
    g = [t - offset for t in g if t - offset > 0]
    max_lens = []
    for s in segs:
        m = project.media(s.media)
        max_lens.append((load_metadata(project, m)["duration"] - s.start) / s.speed)
    durs, n = beats.snap_durations([s.out_duration for s in segs], g, float(bs.get("max_shift", 0.25)),
                                   [s.transition["duration"] if s.transition else 0.0 for s in segs],
                                   max_lens=max_lens)
    for s, d in zip(segs, durs):
        s.end = round(s.start + d * s.speed, 6)
    total_cuts = len(segs) - 1
    warns.append(f"beat_sync: {n}/{total_cuts} cut(s) moved onto the {bs.get('grid', 'beat')} grid "
                 f"({info['bpm']:.1f} BPM, {info['file']})")


def _even(n: float) -> int:
    return max(2, int(round(n / 2)) * 2)


def build(project: Project, data: dict, *, overrides: dict | None = None) -> Plan:
    errs: list[str] = []
    warns: list[str] = []
    if data.get("version", 1) != 1:
        errs.append("Unsupported plan version")
    name = str(data.get("name") or "edit")
    if not _NAME.match(name):
        errs.append(f"Invalid plan name {name!r} (letters, digits, . _ -)")
    ov = dict(data.get("profile_overrides") or {})
    ov.update({k: v for k, v in (overrides or {}).items() if v is not None})  # unset CLI flags must not clobber
    prof = profiles.load(data.get("profile", "youtube"), ov)

    segs: list[Segment] = []
    raw_segs = data.get("segments") or []
    if not raw_segs:
        errs.append("Plan has no segments")
    first_meta = None
    for i, rs in enumerate(raw_segs, 1):
        try:
            m = project.media(rs.get("media"))
        except StudioError as e:
            errs.append(f"Segment {i}: {e}")
            continue
        meta = load_metadata(project, m)
        if first_meta is None:
            first_meta = meta
        if not meta["video"]:
            errs.append(f"Segment {i}: media '{m.id}' has no video")
            continue
        dur = meta["duration"]
        start = _t(rs.get("start", 0), f"Segment {i} start")
        end = dur if rs.get("end") in (None, "end") else _t(rs["end"], f"Segment {i} end")
        if end > dur + 0.05:
            errs.append(f"Segment {i}: end {fmt_ts(end)} is beyond media duration {fmt_ts(dur)}")
        end = min(end, dur)
        if start < 0 or end - start < 0.04:
            errs.append(f"Segment {i}: invalid range {fmt_ts(start)} - {fmt_ts(end)}")
        speed = float(rs.get("speed", 1.0))
        if not 0.1 <= speed <= 16:
            errs.append(f"Segment {i}: speed {speed} out of range 0.1-16")
        tr = rs.get("transition")
        if tr and tr.get("type", "cut") != "cut":
            if i == 1:
                warns.append("Transition on the first segment is ignored (use video.fade_in)")
                tr = None
            elif tr["type"] not in XFADE:
                errs.append(f"Segment {i}: unknown transition {tr['type']!r}. Options: {', '.join(sorted(XFADE))}")
            else:
                tr = {"type": tr["type"], "duration": float(tr.get("duration", 0.5))}
        else:
            tr = None
        color = _color(project, {**(data.get("color") or {}), **(rs.get("color") or {})}, f"Segment {i} color", errs)
        stab = None
        if rs.get("stabilize"):
            from .fx import stab_params
            stab = stab_params(rs["stabilize"])
            zoom_ok = stab["zoom"] == "auto" or (isinstance(stab["zoom"], (int, float)) and 0 <= stab["zoom"] <= 30)
            if not zoom_ok or not 1 <= stab["shakiness"] <= 10:
                errs.append(f"Segment {i}: stabilize shakiness 1-10, zoom 'auto' or 0-30")
        az = None
        if rs.get("autozoom"):
            from . import autozoom
            azo = rs["autozoom"] if isinstance(rs["autozoom"], dict) else {}
            try:
                evp = resolve_file(project, azo["events"]) if azo.get("events") else autozoom.find_events(project, m.path)
                ev = autozoom.load_events(evp)
                keys = autozoom.camera(ev["events"], duration=ev.get("duration"),
                                       **{k: azo.get(k) for k in autozoom.DEFAULTS})
                az = [{**k, "t": round((k["t"] - start) / speed, 3)} for k in keys]
            except StudioError as e:
                errs.append(f"Segment {i} autozoom: {e}")
        segs.append(Segment(m.id, m.path, start, end, speed, float(rs.get("volume_db", 0)),
                            bool(rs.get("mute", False)), bool(meta["audio"]), tr, rs.get("crop"), color, stab,
                            src_height=int(meta["video"].get("height") or 0),
                            src_width=int(meta["video"].get("width") or 0), autozoom=az))
    if data.get("beat_sync") and segs:
        _beat_sync(project, data, segs, errs, warns)
    for i, s in enumerate(segs):
        if s.transition:
            d = s.transition["duration"]
            prev = segs[i - 1].out_duration
            if d <= 0 or d >= min(prev, s.out_duration):
                errs.append(f"Segment {i + 1}: transition {d}s must be shorter than both neighbouring segments")

    reframe = {"mode": prof.get("reframe", "fit"), "color": "black", "focus_x": 0.5, "focus_y": 0.5}
    reframe.update(data.get("reframe") or {})
    if reframe["mode"] not in REFRAME:
        errs.append(f"Unknown reframe mode {reframe['mode']!r}. Options: {', '.join(sorted(REFRAME))}")
    crop = data.get("crop")
    if reframe["mode"] == "smart" and (crop or any(s.crop for s in segs)):
        errs.append("reframe 'smart' tracks the full source frame: remove crop")
    if reframe["mode"] == "smart" and reframe.get("subject", "auto") not in ("auto", "face", "motion"):
        errs.append("reframe.subject must be auto, face or motion")
    if crop and not all(k in crop for k in ("w", "h")):
        errs.append("crop needs at least w and h (x, y default to centered)")

    # output geometry: profile size, else source (after crop) size
    w, h = prof.get("width"), prof.get("height")
    if first_meta and (not w or not h):
        v = first_meta["video"]
        w = crop["w"] if crop else v["display_width"]
        h = crop["h"] if crop else v["display_height"]
    w, h = _even(w or 1920), _even(h or 1080)
    fps = prof.get("fps") or profiles.snap_fps(first_meta["video"]["fps"] if first_meta else None)
    if first_meta and first_meta["video"].get("variable_frame_rate"):
        warns.append(f"Source is variable frame rate; output is constant {fps} fps")

    # Snap each segment to whole output frames so video and audio lengths are identical (no A/V drift
    # accumulating across many cuts). Moves each end by less than half a frame.
    for s in segs:
        frames = max(1, round(s.out_duration * fps))
        s.end = round(s.start + frames / fps * s.speed, 6)

    video = dict(data.get("video") or {})
    audio = dict(data.get("audio") or {})
    if "normalize" not in audio and prof.get("loudness") is not None:
        audio["normalize"] = prof["loudness"]
    if audio.get("normalize") is not None and not -40 <= float(audio["normalize"]) <= -5:
        errs.append("audio.normalize must be between -40 and -5 LUFS")
    for key in ("music", "replace", "voiceover"):
        if audio.get(key):
            try:
                audio[key] = {**audio[key], "path": resolve_file(project, audio[key]["file"])}
            except (StudioError, KeyError) as e:
                errs.append(f"audio.{key}: {e}")
    from . import brand as _brand
    bk = _brand.load(project) if data.get("brand", True) else None
    subtitles = None
    if data.get("subtitles"):
        sd = dict(data["subtitles"])
        if bk:  # brand caption defaults; the plan's own style wins
            sd["style"] = {**_brand.caption_style(bk), **(sd.get("style") or {})}
        try:
            from .subs import resolve as _resolve_sub
            sd["path"] = _resolve_sub(project, sd["file"])
        except (StudioError, KeyError) as e:
            errs.append(f"subtitles: {e}")
        sd.setdefault("media", segs[0].media if segs else None)
        if segs and sd["media"] not in {s.media for s in segs}:
            errs.append(f"subtitles.media {sd['media']!r} is not used by any segment")
        if not sd.get("burn", True) and not sd.get("embed", False):
            warns.append("subtitles: burn and embed both off; only a sidecar .srt will be written")
        sd.setdefault("burn", True)
        anim = (sd.get("style") or {}).get("animation")
        if anim:
            from .subs import ANIMATIONS
            if anim not in ANIMATIONS:
                errs.append(f"subtitles.style.animation must be one of {', '.join(sorted(ANIMATIONS))}")
            elif not sd.get("burn", True):
                warns.append("subtitles: animation only applies to burned-in subtitles")
        subtitles = sd
    if audio.get("music") and audio["music"].get("duck"):
        from .fx import duck_params
        audio["music"]["duck"] = duck_params(audio["music"]["duck"])
    if audio.get("voice"):
        from .fx import voice_params
        try:
            audio["voice"] = voice_params(audio["voice"])
        except StudioError as e:
            errs.append(f"audio.voice: {e}")
    sfx = []
    for j, fxd in enumerate(audio.get("sfx") or [], 1):
        try:
            sfx.append({**fxd, "path": resolve_file(project, fxd["file"]), "at": _t(fxd.get("at", 0), f"sfx {j} at")})
        except (StudioError, KeyError) as e:
            errs.append(f"audio.sfx {j}: {e}")
    audio["sfx"] = sfx
    plan = Plan(name, prof, segs, reframe, crop, video, audio, w, h, fps, subtitles=subtitles, raw=data,
                warnings=warns)
    total = plan.duration if segs else 0
    if audio.get("auto_sfx") and segs:  # effects on every join (peak on the cut / transition midpoint)
        from . import sfx as _sfx
        opts = audio["auto_sfx"] if isinstance(audio["auto_sfx"], dict) else {"transitions": "whoosh"}
        joins, t = [], 0.0
        for i, sg in enumerate(segs):
            if i:
                d = sg.transition["duration"] if sg.transition else 0.0
                joins.append({"time": t - d / 2, "kind": "transition" if sg.transition else "cut"})
                t -= d
            t += sg.out_duration
        try:
            for e in _sfx.place(project, joins, opts):
                audio["sfx"].append({**e, "path": project.dir / e["file"]})
        except StudioError as e:
            errs.append(f"audio.auto_sfx: {e}")
    raw_ov = []
    for o in data.get("overlays") or []:
        o = dict(o)
        if o.get("file") == "brand:logo":
            if not (bk and bk.get("logo")):
                errs.append("overlay uses brand:logo but brand.json has no logo")
                continue
            o["file"] = bk["logo"]
        if bk and o.get("type") == "text":
            o.setdefault("font", (bk.get("fonts") or {}).get("heading") or "Segoe UI Semibold")
        raw_ov.append(o)
    plan.overlays = _overlays(project, raw_ov, total, errs, warns)
    plan.cleanup = _cleanup(data.get("cleanup") or [], {s.media for s in segs}, errs)
    look = data.get("look")
    if look:
        for k, v in look.items():
            if k not in ("vignette", "grain", "fade"):
                errs.append(f"look: unknown key {k!r} (vignette, grain, fade)")
            elif not 0 <= float(v) <= 1:
                errs.append(f"look.{k} must be 0..1")
        plan.look = look
    for key in ("fade_in", "fade_out"):
        for sect in (video, audio):
            if sect.get(key) and not 0 < float(sect[key]) <= total / 2:
                errs.append(f"{key} {sect[key]}s must be > 0 and at most half the output duration")
    if errs:
        raise StudioError("Plan validation failed:\n  - " + "\n  - ".join(errs))
    return plan


def load_file(project: Project, ref: str) -> tuple[Path, dict]:
    p = Path(ref)
    cands = [p, project.dir / "edit-plans" / ref, project.dir / "edit-plans" / f"{ref}.json"]
    for c in cands:
        if c.is_file():
            try:
                return c.resolve(), json.loads(c.read_text(encoding="utf-8-sig"))
            except json.JSONDecodeError as e:
                raise StudioError(f"Plan {c} is not valid JSON: {e}") from None
    raise StudioError(f"Plan '{ref}' not found in {project.dir / 'edit-plans'}")


def save(project: Project, data: dict, filename: str | None = None) -> Path:
    path = project.out_path("edit-plans", (filename or data.get("name", "edit")) + ".json")
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path


def summary(plan: Plan, encoder: str, out: str) -> str:
    p = plan.profile
    L = [f"Plan '{plan.name}'  ->  {out}",
         f"  Output {plan.width}x{plan.height} @ {plan.fps} fps, {p['video']['codec']} via {encoder}, "
         f"audio {p['audio']['codec']}, container {p['container']}, profile '{p['name']}'",
         f"  Reframe: {plan.reframe['mode']}" + (f", source crop {plan.crop}" if plan.crop else ""),
         f"  Total duration: {fmt_ts(plan.duration)} ({len(plan.segments)} segments)", "",
         "   #  media            source in     source out    speed  timeline in   join"]
    t = 0.0
    for i, s in enumerate(plan.segments):
        if i and s.transition:
            t -= s.transition["duration"]
        join = f"{s.transition['type']} {s.transition['duration']}s" if s.transition else ("cut" if i else "-")
        flags = (" mute" if s.mute else "") + (f" vol{s.volume_db:+g}dB" if s.volume_db else "")
        L.append(f"  {i + 1:>2}  {s.media[:15]:<15}  {fmt_ts(s.start)}  {fmt_ts(s.end)}  {s.speed:>5g}x  "
                 f"{fmt_ts(t)}  {join}{flags}")
        t += s.out_duration
    a, v = plan.audio, plan.video
    extras = []
    if v.get("fade_in") or v.get("fade_out"):
        extras.append(f"video fade in {v.get('fade_in', 0)}s / out {v.get('fade_out', 0)}s")
    if a.get("fade_in") or a.get("fade_out"):
        extras.append(f"audio fade in {a.get('fade_in', 0)}s / out {a.get('fade_out', 0)}s")
    if a.get("normalize") is not None:
        extras.append(f"loudness normalize to {a['normalize']} LUFS (two-pass)")
    if a.get("mute"):
        extras.append("audio muted")
    if a.get("replace"):
        extras.append(f"audio replaced by {a['replace']['file']}")
    if a.get("music"):
        extras.append(f"music {a['music']['file']} at {a['music'].get('volume_db', -18)} dB")
    if a.get("voice"):
        extras.append("voice cleanup (" + ", ".join(k for k in ("highpass", "denoise", "eq", "deess", "compress")
                                                   if a["voice"].get(k)) + ")")
    if a.get("voiceover"):
        extras.append(f"voiceover {a['voiceover']['file']} at {a['voiceover'].get('at', 0)}s")
    if a.get("music", {}).get("duck"):
        extras.append("music ducked under speech" + (" and voiceover" if a.get("voiceover") else ""))
    if a.get("sfx"):
        extras.append(f"{len(a['sfx'])} sound effect(s)")
    az = sum(1 for s in plan.segments if s.autozoom and len(s.autozoom) > 1)
    if az:
        extras.append(f"auto zoom on {az} segment(s)")
    stab = sum(1 for s in plan.segments if s.stabilize)
    if stab:
        extras.append(f"stabilization on {stab} segment(s)")
    colored = sum(1 for s in plan.segments if s.color)
    if colored:
        extras.append(f"color on {colored} segment(s)")
    if plan.overlays:
        kinds = [o["type"] for o in plan.overlays]
        extras.append("overlays: " + ", ".join(f"{kinds.count(t)} {t}" for t in dict.fromkeys(kinds)))
    if plan.subtitles:
        sd = plan.subtitles
        mode = "+".join(k for k in ("burn", "embed") if sd.get(k)) or "sidecar only"
        extras.append(f"subtitles {sd['file']} ({mode})")
    if extras:
        L += ["", "  " + "; ".join(extras)]
    for w in plan.warnings:
        L.append(f"  WARNING: {w}")
    return "\n".join(L)
