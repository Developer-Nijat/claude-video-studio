"""Media analysis: metadata, scene cuts, silence, black segments, loudness.

Detection runs as ONE decode pass (video downscaled) to keep long files cheap.
"""

from __future__ import annotations

import json
import re
import sys
from fractions import Fraction
from pathlib import Path

from . import caps, ffmpeg
from .project import Media, Project, StudioError
from .timeutil import fmt_ts


def _rate(s: str | None) -> float | None:
    try:
        f = Fraction(s)
        return round(float(f), 3) if f else None
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def _int(v) -> int | None:
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def summarize(raw: dict, path: Path) -> dict:
    fmt = raw.get("format", {})
    streams = raw.get("streams", [])
    vids = [s for s in streams if s.get("codec_type") == "video" and not s.get("disposition", {}).get("attached_pic")]
    auds = [s for s in streams if s.get("codec_type") == "audio"]
    subs = [s for s in streams if s.get("codec_type") == "subtitle"]
    out = {
        "file": path.name,
        "container": fmt.get("format_name"),
        "duration": round(float(fmt.get("duration", 0) or 0), 3),
        "size_bytes": _int(fmt.get("size")) or (path.stat().st_size if path.exists() else None),
        "bitrate": _int(fmt.get("bit_rate")),
        "video": None,
        "audio": [],
        "subtitles": [],
        "chapters": len(raw.get("chapters", [])),
    }
    if vids:
        v = vids[0]
        w, h = v.get("width"), v.get("height")
        rot = 0
        for sd in v.get("side_data_list", []) or []:
            if "rotation" in sd:
                rot = int(sd["rotation"])
        rot = rot or _int(v.get("tags", {}).get("rotate")) or 0
        dw, dh = (h, w) if abs(rot) % 180 == 90 else (w, h)
        sar = v.get("sample_aspect_ratio", "1:1")
        out["video"] = {
            "codec": v.get("codec_name"), "profile": v.get("profile"),
            "width": w, "height": h, "rotation": rot, "display_width": dw, "display_height": dh,
            "orientation": "portrait" if dh > dw else ("square" if dh == dw else "landscape"),
            "aspect": f"{Fraction(dw, dh).limit_denominator(100)}".replace("/", ":") if dw and dh else None,
            "sar": sar, "dar": v.get("display_aspect_ratio"),
            "fps": _rate(v.get("avg_frame_rate")) or _rate(v.get("r_frame_rate")),
            "r_frame_rate": v.get("r_frame_rate"),
            "variable_frame_rate": v.get("avg_frame_rate") != v.get("r_frame_rate"),
            "pix_fmt": v.get("pix_fmt"), "bit_depth": _int(v.get("bits_per_raw_sample")),
            "color_space": v.get("color_space"), "color_transfer": v.get("color_transfer"),
            "frames": _int(v.get("nb_frames")), "bitrate": _int(v.get("bit_rate")),
        }
    for a in auds:
        out["audio"].append({
            "index": a.get("index"), "codec": a.get("codec_name"), "channels": a.get("channels"),
            "layout": a.get("channel_layout"), "sample_rate": _int(a.get("sample_rate")),
            "bitrate": _int(a.get("bit_rate")), "language": a.get("tags", {}).get("language"),
        })
    for s in subs:
        out["subtitles"].append({"index": s.get("index"), "codec": s.get("codec_name"),
                                 "language": s.get("tags", {}).get("language")})
    return out


def metadata(project: Project, m: Media, *, save: bool = True) -> dict:
    raw = ffmpeg.probe(m.path)
    summ = summarize(raw, m.path)
    if save:
        path = project.dir / "analysis" / "metadata" / f"{m.id}.json"
        path.write_text(json.dumps({"summary": summ, "ffprobe": raw}, indent=2, ensure_ascii=False), encoding="utf-8")
    return summ


def load_metadata(project: Project, m: Media) -> dict:
    path = project.dir / "analysis" / "metadata" / f"{m.id}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8-sig"))["summary"]
    return metadata(project, m)


_SCDET = re.compile(r"lavfi\.scd\.score:\s*([\d.]+),\s*lavfi\.scd\.time:\s*([\d.]+)")
_BLACK = re.compile(r"black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)\s+black_duration:\s*([\d.]+)")
_SIL_S = re.compile(r"silence_start:\s*(-?[\d.]+)")
_SIL_E = re.compile(r"silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)")
_I = re.compile(r"^\s*I:\s*(-?[\d.]+|-inf)\s*LUFS", re.M)
_LRA = re.compile(r"^\s*LRA:\s*([\d.]+)\s*LU", re.M)
_PEAK = re.compile(r"^\s*Peak:\s*(-?[\d.]+|-inf)\s*dBFS", re.M)


def _num(s: str) -> float | None:
    return None if s in ("-inf", "inf") else float(s)


SCENE_ENGINES = ("scdet", "adaptive", "content")


def pyscenedetect_cuts(path: Path, engine: str, fps: float | None, min_scene: float,
                       threshold: float | None = None) -> list[float]:
    """Cut times via PySceneDetect. adaptive = AdaptiveDetector (robust to fast camera motion / gradual
    changes), content = ContentDetector (HSV content difference). threshold None = library default."""
    from scenedetect import SceneManager, open_video
    from scenedetect.detectors import AdaptiveDetector, ContentDetector
    video = open_video(str(path))
    min_len = max(1, int(round(min_scene * (fps or video.frame_rate))))
    if engine == "adaptive":
        det = AdaptiveDetector(min_scene_len=min_len, **({"adaptive_threshold": threshold} if threshold else {}))
    else:
        det = ContentDetector(min_scene_len=min_len, **({"threshold": threshold} if threshold else {}))
    sm = SceneManager()
    sm.auto_downscale = True
    sm.add_detector(det)
    sm.detect_scenes(video)
    return [s[0].get_seconds() for s in sm.get_scene_list()[1:]]


def detect(project: Project, m: Media, *, scene_threshold: float = 10.0, min_scene: float = 0.5,
           noise_db: float = -35.0, silence_min: float = 0.5, black_min: float = 0.5,
           want=("scenes", "black", "silence", "loudness"), engine: str = "scdet",
           engine_threshold: float | None = None) -> dict:
    """engine: scdet (FFmpeg, same decode pass, default) | adaptive | content (PySceneDetect, extra pass)."""
    if engine not in SCENE_ENGINES:
        raise StudioError(f"Scene engine must be one of {', '.join(SCENE_ENGINES)}")
    meta = load_metadata(project, m)
    dur = meta["duration"]
    v, has_a = meta["video"], bool(meta["audio"])
    args = ["ffmpeg", "-hide_banner", "-nostdin"]
    hw = caps.hw_decode() if v else None
    if hw:
        args += ["-hwaccel", hw]
    args += ["-i", str(m.path)]
    vf, af = [], []
    if v and ("scenes" in want or "black" in want):
        h = min(360, v["height"] or 360) // 2 * 2
        vf.append(f"scale=-2:{h}")
        if "scenes" in want and engine == "scdet":
            vf.append(f"scdet=threshold={scene_threshold}")
        if "black" in want:
            vf.append(f"blackdetect=d={black_min}:pix_th=0.10")
    if has_a:
        if "silence" in want:
            af.append(f"silencedetect=noise={noise_db}dB:d={silence_min}")
        if "loudness" in want:
            af.append("ebur128=peak=true:framelog=verbose")
    if not vf and not af:
        return {}
    if vf:
        args += ["-map", "0:v:0", "-filter:v", ",".join(vf)]
    if af:
        args += ["-map", "0:a:0", "-filter:a", ",".join(af)]
    args += ["-f", "null", "-"]
    try:
        res = ffmpeg.run_progress(args, duration=dur, label=f"analyzing {m.id}", log=project.log)
    except ffmpeg.FFmpegError:
        if not hw:
            raise
        args = [a for a in args if a not in ("-hwaccel", hw)]
        res = ffmpeg.run_progress(args, duration=dur, label=f"analyzing {m.id} (cpu)", log=project.log)
    err = res.stderr
    out: dict = {"media": m.id, "duration": dur, "params": {
        "scene_engine": engine, "scene_threshold": scene_threshold if engine == "scdet" else engine_threshold,
        "min_scene": min_scene, "noise_db": noise_db, "silence_min": silence_min, "black_min": black_min}}

    if "scenes" in want and v:
        if engine == "scdet":
            raw = [(float(score), float(t)) for score, t in _SCDET.findall(err)]
        else:
            print(f"  scene detection ({engine}, PySceneDetect)...", file=sys.stderr, flush=True)
            raw = [(0.0, t) for t in pyscenedetect_cuts(m.path, engine, v["fps"], min_scene, engine_threshold)]
        cuts = []
        for score, t in raw:
            if t < min_scene or dur - t < min_scene:
                continue
            if cuts and t - cuts[-1]["time"] < min_scene:
                if score > cuts[-1]["score"]:
                    cuts[-1] = {"time": round(t, 3), "score": score}
                continue
            cuts.append({"time": round(t, 3), "score": score})
        bounds = [0.0, *[c["time"] for c in cuts], dur]
        out["scenes"] = [{"index": i + 1, "start": round(a, 3), "end": round(b, 3), "duration": round(b - a, 3)}
                         for i, (a, b) in enumerate(zip(bounds, bounds[1:]))]
        out["cuts"] = cuts
        _write(project, "scenes", m, {k: out[k] for k in ("media", "duration", "params", "cuts", "scenes")})
    if "black" in want and v:
        out["black"] = [{"start": float(a), "end": float(b), "duration": float(d)} for a, b, d in _BLACK.findall(err)]
    if has_a and "silence" in want:
        starts = [float(x) for x in _SIL_S.findall(err)]
        ends = [(float(e), float(d)) for e, d in _SIL_E.findall(err)]
        sil = []
        for i, s in enumerate(starts):
            if i < len(ends):
                sil.append({"start": round(max(s, 0), 3), "end": round(ends[i][0], 3), "duration": round(ends[i][1], 3)})
            else:  # silence runs to end of file
                sil.append({"start": round(max(s, 0), 3), "end": dur, "duration": round(dur - s, 3)})
        out["silence"] = sil
        total = sum(x["duration"] for x in sil)
        out["silence_total"] = round(total, 3)
    if has_a and "loudness" in want:
        i, lra, pk = _I.findall(err), _LRA.findall(err), _PEAK.findall(err)
        out["loudness"] = {"integrated_lufs": _num(i[-1]) if i else None, "lra_lu": float(lra[-1]) if lra else None,
                           "true_peak_dbfs": _num(pk[-1]) if pk else None}
    if any(k in out for k in ("black", "silence", "loudness")):
        _write(project, "audio", m, {k: out.get(k) for k in ("media", "duration", "params", "silence",
                                                             "silence_total", "loudness", "black")})
    return out


def _write(project: Project, kind: str, m: Media, data: dict) -> Path:
    path = project.dir / "analysis" / kind / f"{m.id}.json"
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    return path


def load_scenes(project: Project, m: Media) -> list[dict]:
    path = project.dir / "analysis" / "scenes" / f"{m.id}.json"
    if not path.exists():
        detect(project, m, want=("scenes",))
    return json.loads(path.read_text(encoding="utf-8-sig"))["scenes"]


def human_summary(meta: dict, det: dict, sheet: Path | None = None, max_rows: int = 40) -> str:
    """Compact markdown digest for Claude: small, token-cheap."""
    L = [f"# {meta['file']}"]
    mb = (meta["size_bytes"] or 0) / 1e6
    L.append(f"- Duration {fmt_ts(meta['duration'])}, {mb:.1f} MB, container {meta['container']}, "
             f"bitrate {(meta['bitrate'] or 0) / 1e3:.0f} kb/s")
    v = meta["video"]
    if v:
        L.append(f"- Video {v['codec']} {v['display_width']}x{v['display_height']} ({v['aspect']}, {v['orientation']}), "
                 f"{v['fps']} fps{' VFR' if v['variable_frame_rate'] else ''}, {v['pix_fmt']}"
                 f"{', rotation ' + str(v['rotation']) if v['rotation'] else ''}")
    else:
        L.append("- No video stream")
    for a in meta["audio"]:
        L.append(f"- Audio #{a['index']} {a['codec']} {a['channels']}ch {a['sample_rate']} Hz"
                 f"{' [' + a['language'] + ']' if a['language'] else ''}")
    if not meta["audio"]:
        L.append("- No audio stream")
    if meta["subtitles"]:
        L.append(f"- Subtitle streams: {len(meta['subtitles'])}")
    if "loudness" in det:
        ld = det["loudness"]
        L.append(f"- Loudness {ld['integrated_lufs']} LUFS, LRA {ld['lra_lu']} LU, true peak {ld['true_peak_dbfs']} dBFS")
    if "scenes" in det:
        sc = det["scenes"]
        L.append(f"\n## Scenes ({len(sc)})")
        for s in sc[:max_rows]:
            L.append(f"{s['index']:>3}. {fmt_ts(s['start'])} - {fmt_ts(s['end'])} ({s['duration']:.1f}s)")
        if len(sc) > max_rows:
            L.append(f"... {len(sc) - max_rows} more in analysis/scenes/")
    if det.get("silence") is not None:
        L.append(f"\n## Silence ({len(det['silence'])} ranges, {det['silence_total']:.1f}s total)")
        for s in det["silence"][:max_rows]:
            L.append(f"- {fmt_ts(s['start'])} - {fmt_ts(s['end'])} ({s['duration']:.1f}s)")
    if det.get("black"):
        L.append(f"\n## Black segments ({len(det['black'])})")
        for b in det["black"][:max_rows]:
            L.append(f"- {fmt_ts(b['start'])} - {fmt_ts(b['end'])} ({b['duration']:.1f}s)")
    if sheet:
        L.append(f"\nContact sheet: {sheet}")
    return "\n".join(L)
