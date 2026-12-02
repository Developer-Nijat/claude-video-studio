"""Basic render QC (Phase 2). Phase 6 extends this with black/freeze/silence scans and review packages."""

from __future__ import annotations

import re
from pathlib import Path

from . import ffmpeg
from .analyze import _I, _PEAK, _num, summarize
from .project import Project


def loudness(path: Path, log: Path | None = None) -> dict:
    res = ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", str(path), "-vn",
                      "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"], log=log)
    i, pk = _I.findall(res.stderr), _PEAK.findall(res.stderr)
    return {"integrated_lufs": _num(i[-1]) if i else None, "true_peak_dbfs": _num(pk[-1]) if pk else None}


def frame_timing(path: Path, fps: float) -> tuple[bool, str]:
    """Constant frame rate check from real packet timestamps (no decode)."""
    p = ffmpeg.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time",
                    "-of", "csv=p=0", str(path)], check=False)
    pts = sorted(float(x) for x in p.stdout.split() if x.strip() and x.strip() != "N/A")
    if len(pts) < 2:
        return False, "could not read frame timestamps"
    deltas = [b - a for a, b in zip(pts, pts[1:])]
    step = 1 / fps
    bad = sum(1 for d in deltas if abs(d - step) > step * 0.05)
    real = (len(pts) - 1) / (pts[-1] - pts[0]) if pts[-1] > pts[0] else 0
    return bad == 0, (f"{real:.3f} fps measured over {len(pts)} frames, "
                      f"{'constant' if not bad else f'{bad} irregular frame gaps'} vs {fps:g}")


def check(project: Project | None, path: Path, expect: dict) -> dict:
    checks: list[dict] = []

    def add(name: str, ok: bool, detail: str) -> None:
        checks.append({"check": name, "ok": bool(ok), "detail": detail})

    exists = path.exists() and path.stat().st_size > 0
    add("file exists", exists, f"{path.stat().st_size / 1e6:.2f} MB" if exists else "missing or empty")
    if not exists:
        return {"output": str(path), "pass": False, "checks": checks}
    try:
        meta = summarize(ffmpeg.probe(path), path)
    except ffmpeg.FFmpegError as e:
        add("readable", False, str(e)[:200])
        return {"output": str(path), "pass": False, "checks": checks}
    # full decode catches truncated/corrupt streams
    dec = ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-v", "error", "-i", str(path), "-f", "null", "-"],
                     check=False)
    lines = [ln for ln in dec.stderr.strip().splitlines() if ln.strip()]
    ts_lines = [ln for ln in lines if "monotonically increasing dts" in ln]
    err_lines = [ln for ln in lines if ln not in ts_lines]
    add("decodes cleanly", dec.returncode == 0 and not err_lines, "ok" if not err_lines else err_lines[0][:200])
    if ts_lines:
        inherited = expect.get("source_timestamps_inherited", False)
        add("timestamps", inherited,
            f"{len(ts_lines)} duplicate frame timestamps" + (" (inherited: video stream copied from a source that has "
                                                              "the same issue)" if inherited else ""))
    v = meta["video"]
    if "duration" in expect:
        fps = expect.get("fps") or 30
        tol = max(0.1, 3 / fps)
        diff = abs(meta["duration"] - expect["duration"])
        add("duration", diff <= tol, f"{meta['duration']:.3f}s vs expected {expect['duration']:.3f}s")
    if v:
        if expect.get("width"):
            add("resolution", (v["width"], v["height"]) == (expect["width"], expect["height"]),
                f"{v['width']}x{v['height']} vs {expect['width']}x{expect['height']}")
        if expect.get("fps"):
            ok, detail = frame_timing(path, expect["fps"])
            add("frame rate", ok, detail)
        if expect.get("codec"):
            add("video codec", v["codec"] == expect["codec"], f"{v['codec']} vs {expect['codec']}")
    else:
        add("video stream", False, "no video stream")
    if expect.get("audio") is not None:
        has = bool(meta["audio"])
        add("audio stream", has == expect["audio"], f"{'present' if has else 'absent'}")
    if expect.get("subtitles") is not None:
        n = len(meta["subtitles"])
        add("subtitle stream", (n > 0) == expect["subtitles"], f"{n} subtitle stream(s)")
    result = {"output": str(path), "metadata": meta}
    if expect.get("loudness") is not None and meta["audio"]:
        ld = loudness(path, project.log if project else None)
        result["loudness"] = ld
        lufs = ld["integrated_lufs"]
        add("loudness", lufs is not None and abs(lufs - expect["loudness"]) <= 1.0,
            f"{lufs} LUFS vs target {expect['loudness']}, true peak {ld['true_peak_dbfs']} dBFS")
    result["checks"] = checks
    result["pass"] = all(c["ok"] for c in checks)
    return result


_FREEZE_S = re.compile(r"freeze_start:\s*([\d.]+)")
_FREEZE_E = re.compile(r"freeze_end:\s*([\d.]+)")
_BLACK = re.compile(r"black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)")
_SIL_S = re.compile(r"silence_start:\s*(-?[\d.]+)")
_SIL_E = re.compile(r"silence_end:\s*([\d.]+)")
_LRA = re.compile(r"^\s*LRA:\s*([\d.]+)\s*LU", re.M)


def _pairs(starts: list[float], ends: list[float], dur: float) -> list[list[float]]:
    out = []
    for i, s in enumerate(starts):
        e = ends[i] if i < len(ends) else dur
        out.append([round(max(0.0, s), 3), round(e, 3)])
    return out


def scan(path: Path, *, log: Path | None = None, black_min: float = 0.3, freeze_min: float = 2.0,
         silence_min: float = 1.5, silence_db: float = -50.0) -> dict:
    """Content scan of a rendered file in one decode pass: black, frozen picture, dead air, loudness."""
    meta = summarize(ffmpeg.probe(path), path)
    dur = meta["duration"]
    args = ["ffmpeg", "-hide_banner", "-nostdin", "-i", str(path)]
    if meta["video"]:
        args += ["-map", "0:v:0", "-filter:v",
                 f"scale=-2:'min(360,ih)',blackdetect=d={black_min}:pix_th=0.10,freezedetect=n=0.003:d={freeze_min}"]
    if meta["audio"]:
        args += ["-map", "0:a:0", "-filter:a",
                 f"silencedetect=noise={silence_db}dB:d={silence_min},ebur128=peak=true:framelog=verbose"]
    args += ["-f", "null", "-"]
    err = ffmpeg.run_progress(args, duration=dur, label=f"scanning {path.name}", log=log).stderr
    res = {"duration": dur,
           "black": [[float(a), float(b)] for a, b in _BLACK.findall(err)],
           "freeze": _pairs([float(x) for x in _FREEZE_S.findall(err)], [float(x) for x in _FREEZE_E.findall(err)], dur),
           "silence": _pairs([float(x) for x in _SIL_S.findall(err)], [float(x) for x in _SIL_E.findall(err)], dur)}
    if meta["audio"]:
        i, pk, lra = _I.findall(err), _PEAK.findall(err), _LRA.findall(err)
        res["loudness"] = {"integrated_lufs": _num(i[-1]) if i else None,
                           "true_peak_dbfs": _num(pk[-1]) if pk else None,
                           "lra_lu": float(lra[-1]) if lra else None}
    return res


def format_report(r: dict) -> str:
    L = [f"QC {'PASS' if r['pass'] else 'FAIL'}: {r['output']}"]
    for c in r["checks"]:
        L.append(f"  [{'ok' if c['ok'] else 'XX'}] {c['check']}: {c['detail']}")
    return "\n".join(L)
