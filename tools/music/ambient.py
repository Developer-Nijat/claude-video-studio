"""Soft background music for promos, synthesized with numpy (no samples, no AI, no licences).

    uv run python tools/music/ambient.py <preset> <out.wav> --duration 47.3 [--hit 42.5] [--seed 1]

Presets (all quiet, made to sit under on-screen text):
  calm   92 BPM, A minor: warm pads, plucked arpeggio, soft kick and offbeat hats
  glass  108 BPM, D major: glassy bell arpeggio, pulsing sub bass, light 16th hats
  drift  70 BPM, C minor: long cinematic pads, sparse piano motif, no drums, swell before the hit
  terrace 124 BPM, A minor: upbeat and driving (four-on-floor kick, claps, offbeat hats, 8th bass, bright
         pluck arpeggio) for short social promos; --hit adds a lift into the end card
  lens   96 BPM, E minor: minimal electronic, soft 16th sine pulse, layers enter one by one (sub bass,
         half-time kick, hats) so the track builds slightly toward the hit

--hit puts a resolving chord accent at that time (e.g. when the end card starts); the track rings out
to --duration with a fade. Output: 48 kHz 16-bit stereo WAV. Normalize after, e.g.
    ffmpeg -i out.wav -af loudnorm=I=-18:TP=-2 -c:a libmp3lame -b:a 192k out.mp3
"""
from __future__ import annotations

import argparse
import wave

import numpy as np

SR = 48000


def mtof(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def env_adsr(n: int, a: float, r: float, sus: float = 1.0) -> np.ndarray:
    t = np.arange(n) / SR
    dur = n / SR
    e = np.minimum(1.0, t / max(a, 1e-3)) * sus
    rel = np.clip((dur - t) / max(r, 1e-3), 0, 1)
    return e * rel


class Mix:
    def __init__(self, dur: float, seed: int):
        self.n = int(dur * SR)
        self.buf = np.zeros((2, self.n))
        self.rng = np.random.default_rng(seed)

    def add(self, sig: np.ndarray, t0: float, gain: float, pan: float = 0.0):
        i = int(t0 * SR)
        if i >= self.n or i + len(sig) <= 0:
            return
        s = sig[: self.n - i]
        lg, rg = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        self.buf[0, i : i + len(s)] += s * gain * lg * 1.414
        self.buf[1, i : i + len(s)] += s * gain * rg * 1.414


def pad_note(m: float, dur: float, att=1.4, rel=1.8, bright=1.6, detune_c=7.0, rng=None) -> np.ndarray:
    n = int((dur + rel) * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for d in (-detune_c, 0.0, detune_c):
        f = mtof(m) * 2 ** (d / 1200)
        ph = rng.uniform(0, 2 * np.pi) if rng is not None else 0
        for h in range(1, 9):
            if f * h > 9000:
                break
            out += np.sin(2 * np.pi * f * h * t + ph * h) / h**bright
    lfo = 1 + 0.08 * np.sin(2 * np.pi * 0.17 * t)
    return out * lfo * env_adsr(n, att, rel) / 3


def pluck(m: float, decay=1.2, partials=(1, 2, 3, 4, 5), tone=1.8) -> np.ndarray:
    n = int(decay * 3 * SR)
    t = np.arange(n) / SR
    f = mtof(m)
    out = np.zeros(n)
    for k, p in enumerate(partials, 1):
        out += np.sin(2 * np.pi * f * p * t) * np.exp(-t * (1 + k * tone) / decay) / k**1.2
    return out * np.minimum(1, t / 0.004)


def bell(m: float, decay=1.6) -> np.ndarray:
    return pluck(m, decay, partials=(1, 2.0, 2.76, 4.07, 5.4), tone=1.4)


def piano(m: float, decay=2.6) -> np.ndarray:
    n = int(decay * 2.5 * SR)
    t = np.arange(n) / SR
    f = mtof(m)
    out = np.zeros(n)
    for k in range(1, 8):
        fk = f * k * (1 + 0.0004 * k * k)  # slight inharmonicity
        out += np.sin(2 * np.pi * fk * t) * np.exp(-t * (0.8 + k * 0.9) / decay) / k**1.5
    return out * np.minimum(1, t / 0.006)


def sine_bass(m: float, dur: float) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = mtof(m)
    s = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)
    return s * env_adsr(n, 0.02, min(0.25, dur * 0.5))


def kick() -> np.ndarray:
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    f = 45 + 75 * np.exp(-t * 28)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 7.5) * np.minimum(1, t / 0.002)


def hat(rng, dur=0.05) -> np.ndarray:
    n = int(dur * 3 * SR)
    x = rng.standard_normal(n)
    x = np.diff(x, prepend=0)  # gentle high-pass
    x = lowpass_fft(x[None, :], 7000)[0]  # soft top
    t = np.arange(n) / SR
    return x * np.exp(-t / dur) * 0.25


def lowpass_fft(x: np.ndarray, cutoff: float) -> np.ndarray:
    X = np.fft.rfft(x, axis=-1)
    f = np.fft.rfftfreq(x.shape[-1], 1 / SR)
    X *= 1 / np.sqrt(1 + (f / cutoff) ** 4)
    return np.fft.irfft(X, n=x.shape[-1], axis=-1)


def reverb(buf: np.ndarray, rng, length=2.8, wet=0.32) -> np.ndarray:
    m = int(length * SR)
    t = np.arange(m) / SR
    out = np.empty_like(buf)
    nfft = 1 << int(np.ceil(np.log2(buf.shape[1] + m)))
    for c in range(2):
        ir = rng.standard_normal(m) * np.exp(-t * 6.9 / length)
        ir = lowpass_fft(ir[None, :], 5500)[0]
        ir[: int(0.02 * SR)] *= np.linspace(0, 1, int(0.02 * SR))
        ir /= np.sqrt(np.sum(ir**2))
        y = np.fft.irfft(np.fft.rfft(buf[c], nfft) * np.fft.rfft(ir, nfft), nfft)[: buf.shape[1]]
        out[c] = buf[c] * (1 - wet) + y * wet * 1.6
    return out


def clap(rng) -> np.ndarray:
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    x = np.diff(rng.standard_normal(n), prepend=0)
    x = lowpass_fft(x[None, :], 6500)[0]
    return x * (np.exp(-t * 26) + 0.7 * np.exp(-np.maximum(t - 0.012, 0) * 30) * (t > 0.012)) * 0.55


PRESETS = {
    "terrace": dict(bpm=124, bars=2, chords=[[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]],
                    roots=[45, 41, 48, 43], end=[57, 64, 69, 72, 76]),
    # chords as MIDI notes; each lasts `bars` bars
    "calm": dict(bpm=92, bars=2, chords=[[57, 64, 67, 71, 72], [53, 60, 64, 67, 69], [48, 55, 64, 67, 71], [55, 59, 62, 64, 67]],
                 roots=[45, 41, 48, 43], end=[57, 64, 69, 71, 76]),
    "glass": dict(bpm=108, bars=2, chords=[[62, 66, 69, 73, 76], [59, 62, 66, 69, 74], [55, 62, 66, 71, 74], [57, 62, 64, 69, 73]],
                  roots=[38, 35, 43, 45], end=[62, 69, 73, 76, 78]),
    "drift": dict(bpm=70, bars=2, chords=[[48, 55, 62, 63, 67], [44, 51, 55, 60, 63], [51, 55, 58, 62, 67], [46, 53, 58, 62, 65]],
                  roots=[36, 32, 39, 34], end=[48, 55, 60, 62, 67]),
    "lens": dict(bpm=96, bars=2, chords=[[52, 59, 62, 66, 71], [48, 55, 59, 62, 67], [55, 62, 66, 69, 71], [50, 57, 62, 64, 69]],
                 roots=[40, 36, 43, 38], end=[52, 59, 64, 66, 71]),
}


def render_lens(dur: float, hit: float | None, seed: int) -> np.ndarray:
    """Minimal electronic bed: pads from the start, then a soft sine pulse, sub bass, a half-time kick and
    hats enter at fixed fractions of the time before the hit, each a little louder as it goes."""
    p = PRESETS["lens"]
    mix = Mix(dur, seed)
    rng = mix.rng
    beat = 60 / p["bpm"]
    seg = beat * 4 * p["bars"]
    end_at = hit if hit is not None else dur
    k, t = 0, 0.0
    while t < end_at - 0.3:
        ch, root = p["chords"][k % 4], p["roots"][k % 4]
        sd = min(seg, end_at - t)
        for j, m in enumerate(ch):
            mix.add(pad_note(m, sd + 0.3, att=1.8, rel=2.0, bright=2.0, rng=rng), t, 0.05, pan=(j - 2) * 0.28)
        for s16 in range(int(round(sd / (beat / 4)))):
            ts = t + s16 * beat / 4
            e = min(1.0, ts / end_at)  # 0 -> 1 over the piece
            if ts >= end_at - beat / 4:
                break
            if e >= 0.07 and (s16 % 2 == 0 or e > 0.45):
                seq = [ch[0] + 12, ch[2] + 12, ch[4], ch[3] + 12, ch[1] + 12, ch[4] + 12, ch[2] + 12, ch[3]]
                g = (0.018 + 0.026 * e) * (1.0 if s16 % 4 == 0 else 0.7)
                mix.add(pluck(seq[s16 % 8], decay=0.2 + 0.14 * e, partials=(1, 2, 3), tone=3.2 - 1.6 * e), ts, g, pan=0.4 * np.sin(s16 * 0.7))
            if e >= 0.3 and s16 % 4 == 0:
                mix.add(sine_bass(root, beat * 0.85), ts, 0.045 + 0.035 * e)
            if e >= 0.58 and s16 % 8 == 0:
                mix.add(kick(), ts, 0.07 + 0.07 * e)
            if e >= 0.74 and s16 % 4 == 2:
                mix.add(hat(rng, 0.04), ts, 0.018 + 0.012 * e, pan=0.25)
        t += seg
        k += 1
    if hit is not None:  # soft filtered-noise swell into the hit
        n = int(2.6 * SR)
        x = lowpass_fft(rng.standard_normal((1, n)), 3000)[0]
        mix.add(x * np.linspace(0, 1, n) ** 3 * 0.5, end_at - 2.6, 0.05)
    tail = dur - end_at
    for j, m in enumerate(p["end"]):
        mix.add(pad_note(m, max(1.0, tail - 1.0), att=0.3, rel=2.4, rng=rng), end_at, 0.06, pan=(j - 2) * 0.25)
        mix.add(bell(m + 12, 2.4), end_at + j * 0.07, 0.04, pan=(j - 2) * 0.3)
    mix.add(sine_bass(p["roots"][0], 2.2), end_at, 0.08)
    mix.add(kick(), end_at, 0.1)
    buf = lowpass_fft(mix.buf, 8000)
    buf = reverb(buf, rng, length=3.0, wet=0.34)
    ts = np.arange(buf.shape[1]) / SR
    build = 0.68 + 0.32 * np.clip(ts / end_at, 0, 1) ** 1.5  # about +3.3 dB from start to hit
    buf *= build * np.minimum(1, ts / 1.5) * np.clip((dur - ts) / 2.8, 0, 1)
    return buf / np.max(np.abs(buf)) * 0.85


def render_terrace(dur: float, hit: float | None, seed: int) -> np.ndarray:
    """Upbeat promo bed: drums and bass from the first beat (so cuts land on a pulse), arpeggio enters after
    one bar, claps after two; a short riser and accent lift into --hit."""
    p = PRESETS["terrace"]
    mix = Mix(dur, seed)
    rng = mix.rng
    beat = 60 / p["bpm"]
    bar = beat * 4
    end_at = hit if hit is not None else dur - 3.0
    nbeats = int(dur / beat) + 1
    for b in range(nbeats):
        tb = b * beat
        ci = int(tb // (bar * p["bars"])) % len(p["chords"])
        chord, root = p["chords"][ci], p["roots"][ci]
        build = 0.8 + 0.2 * min(1, tb / max(end_at, 1))
        if tb < end_at + 0.01 or tb < end_at + beat * 8:
            mix.add(kick(), tb, 0.26 * build)
        mix.add(hat(rng, 0.04), tb + beat / 2, 0.3 * build, pan=0.25)
        if tb >= bar * 2 and b % 2 == 1:
            mix.add(clap(rng), tb, 0.2 * build, pan=-0.1)
        for h in (0, 1):  # driving 8th bass
            mix.add(sine_bass(root + (12 if (b * 2 + h) % 8 == 7 else 0), beat * 0.45), tb + h * beat / 2, 0.15 * build)
        if tb >= bar:  # bright 16th arpeggio
            for q in range(4):
                m = chord[(b * 4 + q) % len(chord)] + 12
                mix.add(pluck(m, 0.35, tone=2.4), tb + q * beat / 4, 0.055 * build, pan=((q % 2) * 2 - 1) * 0.35)
        if b % 8 == 0:
            for j, m in enumerate(chord):
                mix.add(pad_note(m, bar * 2, att=0.2, rel=0.6, rng=rng), tb, 0.03, pan=(j - 1.5) * 0.3)
    if hit is not None:  # riser then accent
        n = int(1.6 * SR)
        tt = np.arange(n) / SR
        riser = lowpass_fft(rng.standard_normal(n)[None, :], 9000)[0] * (tt / 1.6) ** 2 * 0.12
        mix.add(riser, max(0, hit - 1.6), 1.0)
        for j, m in enumerate(p["end"]):
            mix.add(pluck(m, 1.6), hit + j * 0.03, 0.07, pan=(j - 2) * 0.3)
        mix.add(kick(), hit, 0.3)
    buf = lowpass_fft(mix.buf, 10000)
    buf = reverb(buf, rng, length=1.4, wet=0.16)
    ts = np.arange(buf.shape[1]) / SR
    buf *= np.minimum(1, ts / 0.05) * np.clip((dur - ts) / 1.8, 0, 1)
    return buf / np.max(np.abs(buf)) * 0.85


def render(preset: str, dur: float, hit: float | None, seed: int) -> np.ndarray:
    if preset == "lens":
        return render_lens(dur, hit, seed)
    if preset == "terrace":
        return render_terrace(dur, hit, seed)
    p = PRESETS[preset]
    mix = Mix(dur, seed)
    rng = mix.rng
    beat = 60 / p["bpm"]
    bar = beat * 4
    seg = bar * p["bars"]
    end_at = hit if hit is not None else dur
    k = 0
    t = 0.0
    while t < end_at - 0.5:
        ch = p["chords"][k % 4]
        root = p["roots"][k % 4]
        sd = min(seg, end_at - t)
        for j, m in enumerate(ch):
            g = {"calm": 0.055, "glass": 0.04, "drift": 0.065}[preset]
            mix.add(pad_note(m, sd + 0.3, att=1.2 if preset != "drift" else 2.4, rng=rng), t, g, pan=(j - 2) * 0.25)
        steps = int(round(sd / (beat / 2)))
        for s in range(steps):
            ts = t + s * beat / 2
            if preset == "calm" and ts >= 3.6:
                seq = [ch[0] + 12, ch[2] + 12, ch[3] + 12, ch[1] + 12, ch[4] + 12, ch[2] + 12, ch[3] + 12, ch[1] + 24]
                mix.add(pluck(seq[s % 8], decay=0.9), ts, 0.07, pan=0.35 * np.sin(s * 1.3))
            if preset == "glass" and ts >= 2.2 and s % 2 == 0 or (preset == "glass" and ts >= 9 and s % 4 == 3):
                seq = [ch[4] + 12, ch[2] + 12, ch[3] + 12, ch[1] + 12, ch[4], ch[3] + 12]
                mix.add(bell(seq[s % 6], decay=1.4), ts, 0.05, pan=0.5 * np.sin(s * 0.9))
            if preset == "drift" and s % 4 == 0 and ts >= 2.5 and rng.random() < 0.85:
                motif = [ch[4] + 12, ch[3] + 12, ch[2] + 12, ch[4] + 12]
                mix.add(piano(motif[(s // 4) % 4], decay=2.4), ts + rng.uniform(0, 0.03), 0.07, pan=0.2 * np.sin(s))
            # bass
            if preset == "glass" and ts >= 6 and s % 1 == 0:
                mix.add(sine_bass(root, beat / 2 * 0.8), ts, 0.07 if s % 2 == 0 else 0.045)
            if preset == "calm" and ts >= 8 and s % 4 == 0:
                mix.add(sine_bass(root, beat * 1.8), ts, 0.08)
            # drums
            on = 8.7 <= ts < end_at - beat
            if preset == "calm" and on and s % 4 == 0:
                mix.add(kick(), ts, 0.16)
            if preset == "calm" and ts >= 13 and ts < end_at - beat and s % 2 == 1:
                mix.add(hat(rng), ts, 0.03, pan=0.3)
            if preset == "glass" and on and s % 4 == 0:
                mix.add(kick(), ts, 0.13)
            if preset == "glass" and ts >= 6 and ts < end_at - beat and s % 2 == 1:
                mix.add(hat(rng, 0.035), ts, 0.028, pan=-0.3)
        if preset == "drift":
            mix.add(sine_bass(root, sd), t, 0.05)
        t += seg
        k += 1
    if preset == "drift" and hit is not None:  # soft noise swell into the hit
        sw = 3.0
        n = int(sw * SR)
        x = lowpass_fft(rng.standard_normal((1, n)), 2500)[0]
        mix.add(x * np.linspace(0, 1, n) ** 3 * 0.6, end_at - sw, 0.05)
    # resolving end chord
    tail = dur - end_at
    for j, m in enumerate(p["end"]):
        mix.add(pad_note(m, max(1.0, tail - 1.0), att=0.25, rel=2.2, rng=rng), end_at, 0.06, pan=(j - 2) * 0.25)
        mix.add((bell if preset == "glass" else piano if preset == "drift" else pluck)(m + 12, 2.2), end_at + j * 0.06, 0.05, pan=(j - 2) * 0.3)
    if preset != "drift":
        mix.add(kick(), end_at, 0.12)
        mix.add(sine_bass(p["roots"][0], 2.0), end_at, 0.08)
    buf = lowpass_fft(mix.buf, {"calm": 7000, "glass": 11000, "drift": 6000}[preset])
    buf = reverb(buf, rng, length={"calm": 2.6, "glass": 2.2, "drift": 3.6}[preset], wet={"calm": 0.3, "glass": 0.28, "drift": 0.42}[preset])
    ts = np.arange(buf.shape[1]) / SR
    fade = np.minimum(1, ts / 1.2) * np.clip((dur - ts) / 2.5, 0, 1)
    buf *= fade
    peak = np.max(np.abs(buf))
    return buf / peak * 0.85


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("preset", choices=sorted(PRESETS))
    ap.add_argument("out")
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--hit", type=float)
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args()
    buf = render(a.preset, a.duration, a.hit, a.seed)
    pcm = (np.clip(buf.T, -1, 1) * 32767).astype("<i2")
    with wave.open(a.out, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print(f"wrote {a.out} ({a.preset}, {a.duration:g}s)")


if __name__ == "__main__":
    main()
