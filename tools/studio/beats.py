"""Music analysis for beat-synced editing: tempo, beats, downbeats, energy curve, drops.

`analyze(project, path)` decodes the track once (mono 22.05 kHz), computes a spectral-flux onset envelope,
estimates the tempo by autocorrelation, tracks beats with dynamic programming (Ellis 2007), picks the
downbeat phase from low-frequency (kick) energy, and writes analysis/audio/<stem>.beats.json (cached by
file size and modification time).

Snapping (`snap_times`) moves cut points to the nearest grid time (beat, downbeat, or every N beats)
when it is within `max_shift` seconds. Edit plans use it through the "beat_sync" block (plan.py) and
compositions through "beatSync" (compose.py).
"""

from __future__ import annotations

import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np

from . import ffmpeg
from .project import Project, StudioError

SR = 22050
HOP = 512
NFFT = 2048
GRIDS = ("beat", "downbeat", "half", "bar2")  # half = every 2nd beat, bar2 = every 2nd downbeat


def _decode(path: Path) -> np.ndarray:
    cmd = [ffmpeg.which("ffmpeg"), "-hide_banner", "-nostdin", "-loglevel", "error", "-i", str(path), "-vn",
           "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    p = subprocess.run(cmd, capture_output=True)
    if p.returncode != 0:
        raise StudioError(f"Cannot decode audio {path.name}: {p.stderr.decode(errors='replace')[-300:]}")
    y = np.frombuffer(p.stdout, np.float32)
    if y.size < SR:
        raise StudioError(f"{path.name}: less than one second of audio")
    return y


def _spectrogram(y: np.ndarray) -> np.ndarray:
    n = 1 + (len(y) - NFFT) // HOP
    if n < 4:
        raise StudioError("Audio too short for beat analysis")
    idx = np.arange(NFFT)[None, :] + HOP * np.arange(n)[:, None]
    frames = y[idx] * np.hanning(NFFT)[None, :].astype(np.float32)
    return np.abs(np.fft.rfft(frames, axis=1)).astype(np.float32)  # (frames, bins)


def _bands(mag: np.ndarray, n_bands: int = 48) -> np.ndarray:
    """Log-spaced bands 30 Hz - 11 kHz (a cheap mel substitute)."""
    freqs = np.fft.rfftfreq(NFFT, 1 / SR)
    edges = np.geomspace(30, SR / 2 - 1, n_bands + 1)
    out = np.zeros((mag.shape[0], n_bands), np.float32)
    for b in range(n_bands):
        sel = (freqs >= edges[b]) & (freqs < edges[b + 1])
        if sel.any():
            out[:, b] = mag[:, sel].mean(axis=1)
    return np.log1p(100 * out)


def _onset_envelope(bands: np.ndarray) -> np.ndarray:
    flux = np.maximum(0, np.diff(bands, axis=0)).sum(axis=1)
    flux = np.concatenate([[0], flux])
    # remove the slowly varying part, keep the attacks
    win = max(3, int(round(0.4 * SR / HOP)))
    local = np.convolve(flux, np.ones(win) / win, mode="same")
    env = np.maximum(0, flux - local)
    return env / (env.std() + 1e-9)


def _tempo(env: np.ndarray, lo: float = 60, hi: float = 200, prior: float = 120) -> float:
    fr = SR / HOP
    x = env - env.mean()
    ac = np.correlate(x, x, mode="full")[len(x) - 1:]
    ac = np.convolve(ac, [0.25, 0.5, 0.25], mode="same")  # beat periods fall between frames
    ac = ac / (ac[0] + 1e-9)

    def at(lag: float) -> float:  # linear interpolation
        i = int(lag)
        if i + 1 >= len(ac):
            return 0.0
        f = lag - i
        return float(ac[i] * (1 - f) + ac[i + 1] * f)

    # comb score: the true period also lines up at 2x, 3x and 4x the lag (rejects 3/2 and 2/3 artefacts)
    best, best_s = prior, -np.inf
    for b in np.arange(lo, hi + 0.01, 0.25):
        lag = 60 * fr / b
        s = sum(at(lag * k) / k ** 0.5 for k in (1, 2, 3, 4))
        s *= np.exp(-0.5 * (np.log2(b / prior) / 1.2) ** 2)
        if s > best_s:
            best, best_s = b, s
    return float(best)


def _track(env: np.ndarray, bpm: float, tightness: float = 100.0) -> np.ndarray:
    """Dynamic-programming beat tracker. Returns beat frame indices."""
    period = 60 * (SR / HOP) / bpm
    n = len(env)
    score = env.astype(np.float64).copy()
    back = np.full(n, -1)
    lo, hi = int(round(period / 2)), int(round(period * 2))
    offs = np.arange(-hi, -lo + 1)
    pen = -tightness * np.log(-offs / period) ** 2
    for t in range(n):
        cand = t + offs
        ok = cand >= 0
        if not ok.any():
            continue
        c = cand[ok]
        v = score[c] + pen[ok]
        k = int(np.argmax(v))
        if v[k] > 0:
            score[t] = env[t] + v[k]
            back[t] = c[k]
    # end on the best-scoring frame in the last period
    tail = max(0, n - int(period) - 1)
    t = tail + int(np.argmax(score[tail:]))
    beats = []
    while t >= 0:
        beats.append(t)
        t = back[t]
    beats = np.array(beats[::-1])
    # drop weak beats at the very start/end (silence padding)
    strong = env[beats] > 0.05 * env.max()
    if strong.any():
        first, last = np.argmax(strong), len(strong) - 1 - np.argmax(strong[::-1])
        beats = beats[first:last + 1]
    return beats


def analyze_file(path: Path) -> dict:
    y = _decode(path)
    dur = len(y) / SR
    mag = _spectrogram(y)
    bands = _bands(mag)
    env = _onset_envelope(bands)
    bpm = _tempo(env)
    beat_frames = _track(env, bpm)
    fr = SR / HOP
    lat = (NFFT / 2 + HOP) / SR  # a frame's flux peaks about half a window plus one hop before the attack
    beats = [round(float(b) / fr + lat, 3) for b in beat_frames]
    # downbeat phase: the beat position (of 4) with the most low-frequency attack energy
    low = np.maximum(0, np.diff(bands[:, :10], axis=0)).sum(axis=1)
    low = np.concatenate([[0], low])
    phase_score = [float(low[beat_frames[k::4]].mean()) if len(beat_frames[k::4]) else 0 for k in range(4)]
    phase = int(np.argmax(phase_score)) if len(beat_frames) >= 8 else 0
    downbeats = beats[phase::4]
    # energy curve (RMS per 0.5 s, 0..1) and drops (big sustained rises, snapped to downbeats)
    step = int(SR * 0.5)
    rms = np.array([np.sqrt(np.mean(y[i:i + step] ** 2)) for i in range(0, len(y) - step + 1, step)] or [0.0])
    db = 20 * np.log10(rms + 1e-6)
    lvl = np.clip((db - (db.max() - 30)) / 30, 0, 1)
    sm = np.convolve(lvl, np.ones(4) / 4, mode="same")
    drops = []
    for i in range(4, len(sm) - 4):
        before, after = sm[i - 4:i].mean(), sm[i:i + 4].mean()
        if after - before >= 0.22 and after >= 0.6:
            t = i * 0.5
            if downbeats:
                t = min(downbeats, key=lambda d: abs(d - t))
            if not drops or t - drops[-1] > 4:
                drops.append(round(t, 3))
    # sections: contiguous runs of similar energy (low / mid / high), at least 4 s long
    levels = np.digitize(sm, [0.45, 0.75])
    sections, start = [], 0
    for i in range(1, len(levels) + 1):
        if i == len(levels) or levels[i] != levels[start]:
            if (i - start) * 0.5 >= 4 or not sections:
                sections.append({"start": start * 0.5, "end": i * 0.5,
                                 "level": ["low", "mid", "high"][int(levels[start])]})
            elif sections:
                sections[-1]["end"] = i * 0.5
            start = i
    if sections:
        sections[-1]["end"] = round(dur, 3)
    return {"file": path.name, "duration": round(dur, 3), "bpm": round(bpm, 2), "beat_interval": round(60 / bpm, 4),
            "beats": beats, "downbeats": downbeats, "downbeat_phase": phase,
            "energy": {"hop": 0.5, "values": [round(float(v), 3) for v in lvl]},
            "drops": drops, "sections": sections}


def cache_path(project: Project, path: Path) -> Path:
    st = path.stat()
    key = hashlib.sha1(f"{path.resolve()}|{st.st_size}|{int(st.st_mtime)}".encode()).hexdigest()[:10]
    return project.dir / "analysis" / "audio" / f"{path.stem}_{key}.beats.json"


def analyze(project: Project, path: Path, *, refresh: bool = False) -> dict:
    out = cache_path(project, path)
    if out.exists() and not refresh:
        return json.loads(out.read_text(encoding="utf-8"))
    data = analyze_file(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, indent=1), encoding="utf-8")
    project.record("beats", file=path.name, bpm=data["bpm"])
    return data


def grid(data: dict, kind: str = "beat") -> list[float]:
    if kind not in GRIDS:
        raise StudioError(f"beat grid must be one of {', '.join(GRIDS)}")
    if kind == "beat":
        return list(data["beats"])
    if kind == "half":
        return list(data["beats"][::2])
    if kind == "downbeat":
        return list(data["downbeats"])
    return list(data["downbeats"][::2])


def snap_times(times: list[float], g: list[float], max_shift: float) -> list[tuple[float, float]]:
    """(original, snapped) per time; a time farther than max_shift from every grid point is left alone."""
    arr = np.asarray(g, dtype=float)
    out = []
    for t in times:
        if arr.size == 0:
            out.append((t, t))
            continue
        k = int(np.argmin(np.abs(arr - t)))
        s = float(arr[k])
        out.append((t, s if abs(s - t) <= max_shift else t))
    return out


def snap_durations(durations: list[float], g: list[float], max_shift: float, overlaps: list[float] | None = None,
                   min_len: float = 0.3, start: float = 0.0,
                   max_lens: list[float] | None = None) -> tuple[list[float], int]:
    """Adjust a sequence of clip durations so every boundary lands on the grid. overlaps[i] is the transition
    overlap INTO clip i (boundary time = the middle of the transition); max_lens[i] caps clip i (end of the
    source media). Returns (durations, snapped count)."""
    overlaps = overlaps or [0.0] * len(durations)
    max_lens = max_lens or [float("inf")] * len(durations)
    out = list(durations)
    t, snapped = start, 0
    for i in range(len(out) - 1):
        t += out[i] - (overlaps[i] if i else 0)
        boundary = t - overlaps[i + 1] / 2
        (_, s), = snap_times([boundary], g, max_shift)
        delta = s - boundary
        ok_len = max(min_len, overlaps[i] + overlaps[i + 1] + 0.05) <= out[i] + delta <= max_lens[i] + 1e-6
        if abs(s - boundary) < 1e-9 and not any(abs(x - boundary) < 1e-3 for x in g):
            continue  # nothing close enough
        if ok_len:
            out[i] += delta
            t += delta
            snapped += 1
    return out, snapped


def describe(data: dict, width: int = 60) -> str:
    vals = data["energy"]["values"]
    bars = " .:-=+*#%@"
    if vals:
        k = max(1, len(vals) // width)
        sketch = "".join(bars[min(9, int(max(vals[i:i + k]) * 9))] for i in range(0, len(vals), k))
    else:
        sketch = ""
    L = [f"{data['file']}: {data['duration']:.1f}s, {data['bpm']:.1f} BPM (beat every {data['beat_interval']:.3f}s), "
         f"{len(data['beats'])} beats, {len(data['downbeats'])} downbeats",
         f"  energy |{sketch}|",
         "  sections: " + ", ".join(f"{s['start']:.1f}-{s['end']:.1f}s {s['level']}" for s in data["sections"]),
         "  drops: " + (", ".join(f"{d:.2f}s" for d in data["drops"]) or "none"),
         "  first downbeats: " + ", ".join(f"{d:.2f}" for d in data["downbeats"][:8])]
    return "\n".join(L)
