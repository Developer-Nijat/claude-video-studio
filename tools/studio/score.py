"""Music written for a film: `studio music`. Synthesized with numpy (no samples, no licences), like
tools/music/ambient.py, but with a dramatic shape: sections follow the scenes of a composition, tension rises
into the peak, impacts land exactly on scene changes, and the ending resolves on the last scene.

Styles
  cinematic  D minor: string ostinato, deep drums, low brass, wide pads
  tech       A minor: pulsing bass, arpeggio, four-on-the-floor drums, sidechained pads
  uplift     D major: piano, plucks, claps, warm pads
  playful    G major: marimba, plucked bass, finger snaps
  tension    C minor: ticking pulse, drones, sparse low hits
"""

from __future__ import annotations

import json
import wave
from dataclasses import dataclass
from pathlib import Path

import numpy as np

SR = 48000
LEVELS = {"intro": 0.2, "calm": 0.35, "drive": 0.62, "build": 0.7, "peak": 1.0, "outro": 0.25}


@dataclass(frozen=True)
class Style:
    root: int  # MIDI note of the bass root
    minor: bool
    chords: tuple[int, ...]  # scale degrees, one per bar
    bpm: tuple[int, int]
    lead: str
    drums: str


STYLES = {
    "cinematic": Style(38, True, (0, 5, 2, 6), (84, 104), "strings", "deep"),
    "tech": Style(33, True, (0, 5, 2, 6), (112, 126), "arp", "four"),
    "uplift": Style(38, False, (0, 4, 5, 3), (100, 120), "piano", "clap"),
    "playful": Style(43, False, (0, 3, 4, 3), (104, 124), "marimba", "snap"),
    "tension": Style(36, True, (0, 0, 5, 1), (76, 96), "tick", "sparse"),
}
MINOR, MAJOR = (0, 2, 3, 5, 7, 8, 10), (0, 2, 4, 5, 7, 9, 11)


@dataclass(frozen=True)
class Section:
    start: float
    end: float
    kind: str

    @property
    def level(self) -> float:
        return LEVELS[self.kind]


# ----- plan -------------------------------------------------------------------------------------

def plan_sections(cuts: list[float], total: float, energies: list[float | None] | None = None) -> list[Section]:
    """Scene starts -> sections. The first scene opens, the last one resolves, the fullest stretch lies at about
    two thirds of the film, and the scene before it builds up to it. `energies` (0..1 per scene) override this."""
    starts = [0.0]
    given: list[float | None] = [energies[0] if energies else None]
    for i, c in enumerate(cuts[1:], 1):
        wish = energies[i] if energies else None
        if c - starts[-1] >= 3.0 and total - c >= 2.0 or wish is not None:
            starts.append(c)
            given.append(wish)
    ends = [*starts[1:], total]
    n = len(starts)
    if n == 1:
        return [Section(0.0, total, "drive")]
    middle = list(range(1, n - 1))
    peak = min(middle, key=lambda i: abs((starts[i] + ends[i]) / 2 - total * 0.68)) if middle else None
    out = []
    for i in range(n):
        if given[i] is not None:
            kind = min(LEVELS, key=lambda k: abs(LEVELS[k] - given[i]))
        elif i == 0:
            kind = "intro" if n > 2 else "drive"
        elif i == n - 1:
            kind = "outro"
        elif i == peak:
            kind = "peak"
        elif peak is not None and i == peak - 1:
            kind = "build"
        else:
            # breathing space: after the opening, after the peak and after every third busy scene
            busy = 0
            for prev in reversed(out):
                if prev.kind != "drive":
                    break
                busy += 1
            rest = (i == 1 and n > 4) or (peak is not None and i == peak + 1 and i < n - 2) or busy >= 3
            kind = "calm" if rest else "drive"
        out.append(Section(starts[i], ends[i], kind))
    return out


def fit_tempo(cuts: list[float], low: int, high: int) -> float:
    """The tempo whose beats lie closest to the scene changes."""
    marks = np.array([c for c in cuts if c > 0.5])
    best = np.arange(low, high + 0.01, 0.1)
    if not len(marks):
        return float((low + high) / 2)
    beat = 60 / best[:, None]
    off = np.abs(marks / beat - np.round(marks / beat)) * beat
    return round(float(best[np.argmin((off**2).mean(axis=1))]), 2)


# ----- sound ------------------------------------------------------------------------------------

def hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def shape(n: int, attack: float, release: float) -> np.ndarray:
    t = np.arange(n) / SR
    return np.minimum(1, t / max(attack, 1e-4)) * np.clip((n / SR - t) / max(release, 1e-4), 0, 1)


def band(x: np.ndarray, low: float | None = None, high: float | None = None, slope: float = 2) -> np.ndarray:
    """Zero-phase filter in the frequency domain."""
    n = 1 << int(np.ceil(np.log2(x.shape[-1] + SR // 10)))
    f = np.fft.rfftfreq(n, 1 / SR)
    g = np.ones_like(f)
    if low:
        g *= 1 / np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** (2 * slope))
    if high:
        g *= 1 / np.sqrt(1 + (f / high) ** (2 * slope))
    return np.fft.irfft(np.fft.rfft(x, n) * g, n)[..., : x.shape[-1]]


class Voices:
    def __init__(self, rng: np.random.Generator):
        self.rng = rng
        self.cache: dict[tuple, np.ndarray] = {}

    def __call__(self, kind: str, note: float, length: float, bright: float = 0.5) -> np.ndarray:
        key = (kind, round(note, 2), round(length, 2), round(bright, 1))
        if key not in self.cache:
            self.cache[key] = getattr(self, f"_{kind}")(note, length, round(bright, 1))
        return self.cache[key]

    def _saws(self, note: float, n: int, bright: float, spread: float, voices: int = 5) -> np.ndarray:
        t = np.arange(n) / SR
        out = np.zeros(n)
        top = 500 + 5200 * bright**1.5
        for d in np.linspace(-spread, spread, voices):
            f = hz(note + d / 100)
            phase = self.rng.uniform(0, 2 * np.pi)
            for h in range(1, max(2, min(28, int(9000 / f)))):
                out += np.sin(2 * np.pi * f * h * t + phase * h) / h / (1 + (f * h / top) ** 3)
        return out / voices

    def _pad(self, note, length, bright):
        n = int((length + 1.2) * SR)
        return self._saws(note, n, bright * 0.7, 9) * shape(n, 0.5, 1.4) * 0.5

    def _strings(self, note, length, bright):
        n = int((length + 0.12) * SR)
        t = np.arange(n) / SR
        bow = band(self.rng.standard_normal(n), 1800, 6000) * np.exp(-t * 30) * 0.12
        return (self._saws(note, n, 0.35 + bright * 0.6, 6, 4) * (0.45 + 0.55 * np.exp(-t * 7)) + bow) * shape(n, 0.012, 0.09)

    def _brass(self, note, length, bright):
        n = int((length + 0.5) * SR)
        t = np.arange(n) / SR
        swell = np.minimum(1, t / max(0.25, length * 0.75))
        dark, open_ = self._saws(note, n, 0.15, 5, 3), self._saws(note, n, 0.45 + 0.5 * bright, 5, 3)
        return (dark * (1 - swell) + open_ * swell) * swell**1.4 * shape(n, 0.06, 0.5)

    def _arp(self, note, length, bright):
        n = int(0.42 * SR)
        t = np.arange(n) / SR
        soft, sharp = self._saws(note, n, 0.12, 4, 2), self._saws(note, n, 0.4 + 0.6 * bright, 4, 2)
        k = np.exp(-t * 16)
        return (soft * (1 - k) + sharp * k) * np.exp(-t * 7) * shape(n, 0.003, 0.08)

    def _bass(self, note, length, bright):
        n = int((length + 0.05) * SR)
        t = np.arange(n) / SR
        f = hz(note)
        return (np.sin(2 * np.pi * f * t) + 0.35 * self._saws(note + 12, n, 0.08 + 0.35 * bright, 3, 2) * np.exp(-t * 3)) * shape(n, 0.006, 0.05)

    def _piano(self, note, length, bright):
        n = int(min(4.0, length + 1.6) * SR)
        t = np.arange(n) / SR
        f, out = hz(note), np.zeros(n)
        for h in range(1, 13):
            fh = f * h * np.sqrt(1 + 0.0004 * h * h)
            if fh > 9000:
                break
            out += np.sin(2 * np.pi * fh * t + h) * np.exp(-t * (0.9 + 0.55 * h)) / h ** (1.9 - 0.8 * bright)
        knock = band(self.rng.standard_normal(n), 200, 2200) * np.exp(-t * 90) * 0.12
        return (out + knock) * shape(n, 0.002, 0.4)

    def _marimba(self, note, length, bright):
        n = int(0.9 * SR)
        t = np.arange(n) / SR
        f = hz(note)
        return (np.sin(2 * np.pi * f * t) * np.exp(-t * 6) + 0.35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 19)
                + 0.12 * bright * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t * 45)) * shape(n, 0.002, 0.1)

    def _tick(self, note, length, bright):
        n = int(0.12 * SR)
        t = np.arange(n) / SR
        return (np.sin(2 * np.pi * 2100 * t) * 0.5 + band(self.rng.standard_normal(n), 3000, 9000)) * np.exp(-t * 85)

    # drums: `note` is ignored
    def _kick(self, note, length, bright):
        n = int(0.42 * SR)
        t = np.arange(n) / SR
        return np.sin(2 * np.pi * (47 * t + 5.2 * (1 - np.exp(-t * 34)))) * np.exp(-t * 8.5) + band(self.rng.standard_normal(n), 1500, 7000) * np.exp(-t * 220) * 0.2

    def _taiko(self, note, length, bright):
        n = int(1.5 * SR)
        t = np.arange(n) / SR
        skin = band(self.rng.standard_normal(n), 90, 900) * np.exp(-t * 16) * 0.8
        return np.sin(2 * np.pi * (54 * t + 2.6 * (1 - np.exp(-t * 16)))) * np.exp(-t * 3.6) + skin

    def _clap(self, note, length, bright):
        n = int(0.32 * SR)
        t = np.arange(n) / SR
        env = np.exp(-t * 17) * 0.7 + sum(np.exp(-np.maximum(0, t - d) * 170) * (t >= d) for d in (0, 0.011, 0.023))
        return band(self.rng.standard_normal(n), 900, 5200) * env * 0.8

    def _snap(self, note, length, bright):
        n = int(0.16 * SR)
        t = np.arange(n) / SR
        return band(self.rng.standard_normal(n), 1600, 4200) * np.exp(-t * 52) * 1.4

    def _hat(self, note, length, bright):
        n = int(0.09 * SR)
        t = np.arange(n) / SR
        return band(self.rng.standard_normal(n), 7500) * np.exp(-t * 62)

    def _impact(self, note, length, bright):
        n = int(3.4 * SR)
        t = np.arange(n) / SR
        boom = np.sin(2 * np.pi * (31 * t + 5.5 * (1 - np.exp(-t * 7)))) * np.exp(-t * 1.5)
        return boom * 1.3 + band(self.rng.standard_normal(n), 60, 2400) * np.exp(-t * 4.2) * 0.8 + band(self.rng.standard_normal(n), 3000) * np.exp(-t * 2.4) * 0.12

    def _riser(self, note, length, bright):
        n = int(length * SR)
        t = np.arange(n) / SR
        k = t / length
        air, noise = np.zeros(n), self.rng.standard_normal(n)
        for i, (a, b) in enumerate([(300, 1200), (900, 3500), (2500, 8000), (6000, 14000)]):
            air += band(noise, a, b) * np.clip(1 - np.abs(k * 4.2 - i - 0.4), 0, 1)
        tone = np.sin(2 * np.pi * np.cumsum(hz(note) * 2 ** (k**2 * 1.0)) / SR)
        return (air * 0.8 + tone * 0.18) * k**2.2


class Mix:
    def __init__(self, seconds: float):
        self.n = int(seconds * SR)
        self.buses = {b: np.zeros((2, self.n)) for b in ("dry", "duck", "wet")}

    def add(self, bus: str, sound: np.ndarray, at: float, gain: float, pan: float = 0.0, send: float = 0.0) -> None:
        i = round(at * SR)
        if i < 0 or i >= self.n or gain <= 0:
            return
        s = sound[: self.n - i]
        sides = np.array([[np.cos((pan + 1) * np.pi / 4)], [np.sin((pan + 1) * np.pi / 4)]]) * gain * 1.414 * s
        self.buses[bus][:, i:i + len(s)] += sides
        if send:
            self.buses["wet"][:, i:i + len(s)] += sides * send


def room(x: np.ndarray, rng: np.random.Generator, seconds: float) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    size = 1 << int(np.ceil(np.log2(x.shape[1] + n)))
    out = np.empty_like(x)
    for c in range(2):
        ir = band(rng.standard_normal(n), 180, 6500) * np.exp(-t * 6.9 / seconds) * np.minimum(1, t / 0.018)
        ir /= np.sqrt((ir**2).sum())
        out[c] = np.fft.irfft(np.fft.rfft(x[c], size) * np.fft.rfft(ir, size), size)[: x.shape[1]]
    return out


# ----- composition ------------------------------------------------------------------------------

def degree(style: Style, d: int) -> int:
    scale = MINOR if style.minor else MAJOR
    return scale[d % 7] + 12 * (d // 7)


def compose(style_name: str, sections: list[Section], total: float, bpm: float, hits: list[float], seed: int = 1) -> np.ndarray:
    st = STYLES[style_name]
    rng = np.random.default_rng(seed)
    v = Voices(rng)
    mix = Mix(total)
    beat = 60 / bpm
    bar = beat * 4
    final = sections[-1] if sections[-1].kind == "outro" else None
    kicks: list[float] = []

    def section_at(t: float) -> Section:
        return next((s for s in reversed(sections) if t >= s.start - 0.02), sections[0])

    def energy(t: float) -> float:
        s = section_at(t)
        k = (t - s.start) / max(0.1, s.end - s.start)
        return 0.45 + 0.5 * k if s.kind == "build" else s.level

    for b in range(int(np.ceil(total / bar))):
        t0 = b * bar
        e = energy(t0 + 0.05)
        if final and t0 >= final.start - 0.05:
            break
        d = st.chords[b % len(st.chords)]
        tones = [st.root + 24 + degree(st, d + k) for k in (0, 2, 4)]
        tones = [n - 12 if n > st.root + 24 + 12 else n for n in tones]
        root = st.root + degree(st, d) - (12 if degree(st, d) > 7 else 0)
        end = min(t0 + bar, final.start if final else total)
        for i, n in enumerate(sorted(tones)):
            mix.add("duck", v("pad", n, end - t0, 0.25 + 0.6 * e), t0, 0.1 + 0.07 * e, (-0.75, 0.0, 0.75)[i], 0.6)
        if e > 0.9:
            for n in tones:
                mix.add("duck", v("pad", n + 12, end - t0, 0.8), t0, 0.1, rng.uniform(-0.6, 0.6), 0.5)

        def step(count: int):
            for i in range(count):
                t = t0 + i * bar / count
                if t < end - 0.01:
                    yield i, t, energy(t)

        # lead
        if st.lead == "strings" and e > 0.3:
            seq = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2]
            for i, t, q in step(16 if e > 0.55 else 8):
                accent = 1.0 if i % 4 == 0 else 0.62
                note = tones[seq[i]] + (12 if q > 0.9 and i % 4 == 0 else 0)
                mix.add("dry", v("strings", note, beat / 4 * 0.9, q), t, 0.3 * accent * (0.5 + q), -0.45 + 0.4 * (i % 3), 0.4)
        if st.lead == "arp" and e > 0.3:
            seq = [0, 2, 1, 2, 3, 2, 1, 2]
            for i, t, q in step(16):
                n = (tones + [tones[0] + 12])[seq[i % 8]] + 12
                mix.add("duck", v("arp", n, 0.3, q), t, 0.27 * (0.5 + q), 0.65 * np.sin(i * 0.8), 0.45)
        if st.lead == "piano":
            for i, t, q in step(8):
                if i in ((0, 3, 6) if q < 0.5 else (0, 2, 3, 5, 6, 7)):
                    mix.add("dry", v("piano", tones[(i * 2 + b) % 3] + (12 if i % 2 else 24 if q > 0.9 else 0), beat, 0.4 + 0.5 * q), t, 0.2 * (0.6 + 0.5 * q), 0.2 * (-1) ** i, 0.4)
            mix.add("dry", v("piano", root + 12, bar, 0.3), t0, 0.22, 0, 0.3)
        if st.lead == "marimba":
            for i, t, q in step(8):
                if i in ((0, 3, 5) if q < 0.5 else (0, 2, 3, 5, 6)):
                    mix.add("dry", v("marimba", tones[(i + b) % 3] + 12 + (12 if i == 5 else 0), 0.4, q), t, 0.26, 0.3 * (-1) ** i, 0.3)
        if st.lead == "tick":
            for i, t, q in step(8 if e < 0.7 else 16):
                mix.add("dry", v("tick", 0, 0.1), t, 0.05 * (1.3 if i % 4 == 0 else 0.7) * (0.6 + q), 0.4 * (-1) ** i, 0.35)
            mix.add("duck", v("brass", root + 12, bar * 0.95, 0.2), t0, 0.13 + 0.12 * e, 0, 0.5)

        # bass and low brass
        if e > 0.3:
            if st.drums in ("four", "clap") and e > 0.5:
                for i, t, q in step(8):
                    mix.add("duck", v("bass", root, beat / 2 * 0.85, q), t, 0.11, 0)
            elif st.drums == "snap":
                for i in (0, 3):
                    mix.add("dry", v("bass", root, beat * 0.6, 0.4), t0 + i * beat, 0.13 if t0 + i * beat < end else 0, 0)
            else:
                mix.add("duck", v("bass", root, end - t0, e), t0, 0.035 + 0.045 * e, 0)
        if st.drums == "deep" and e > 0.55:
            for n in (root + 12, root + 19):
                mix.add("dry", v("brass", n, (end - t0) * 0.92, e), t0, 0.17 * e, 0.15, 0.4)

        # drums
        for i, t, q in step(16):
            if st.drums == "four" and q > 0.5:
                if i % 4 == 0:
                    mix.add("dry", v("kick", 0, 0), t, 0.32)
                    kicks.append(t)
                if i % 4 == 2:
                    mix.add("dry", v("hat", 0, 0), t, 0.07, 0.25, 0.1)
                if q > 0.85 and i % 2:
                    mix.add("dry", v("hat", 0, 0), t, 0.035, -0.3)
                if q > 0.6 and i in (4, 12):
                    mix.add("dry", v("clap", 0, 0), t, 0.13, 0, 0.3)
            if st.drums == "clap" and q > 0.5:
                if i in (0, 8) or (q > 0.9 and i == 10):
                    mix.add("dry", v("kick", 0, 0), t, 0.28)
                    kicks.append(t)
                if i in (4, 12):
                    mix.add("dry", v("clap", 0, 0), t, 0.13, 0.05, 0.35)
                if i % 4 == 2:
                    mix.add("dry", v("hat", 0, 0), t, 0.05, 0.3)
            if st.drums == "snap" and q > 0.3:
                if i in (4, 12):
                    mix.add("dry", v("snap", 0, 0), t, 0.16, 0.1, 0.35)
                if q > 0.55 and i in (0, 6, 8):
                    mix.add("dry", v("kick", 0, 0), t, 0.2)
            if st.drums == "deep" and q > 0.5:
                if i in ((0, 6, 12) if q < 0.8 else (0, 3, 6, 8, 11, 14)):
                    mix.add("dry", v("taiko", 0, 0), t, (0.27 if i in (0, 8) else 0.17) * (0.6 + 0.5 * q), rng.uniform(-0.25, 0.25), 0.4)
            if st.drums == "sparse" and q > 0.3 and i == 0:
                mix.add("dry", v("taiko", 0, 0), t, 0.2 * (0.5 + q), 0, 0.55)

    # drama: a riser into the peak and into every stronger section, an impact exactly on its first frame
    for prev, cur in zip(sections, sections[1:]):
        lift = cur.level - (0.95 if prev.kind == "build" else prev.level)
        if cur.kind == "peak" or lift > 0.2:
            length = min(prev.end - prev.start, 3.2 if cur.kind == "peak" else 1.8)
            mix.add("dry", v("riser", st.root + 36, length), cur.start - length, 0.3 if cur.kind == "peak" else 0.16, 0, 0.3)
            mix.add("dry", v("impact", 0, 0), cur.start, 0.42 if cur.kind == "peak" else 0.2, 0, 0.35)
    for h in hits:
        mix.add("dry", v("impact", 0, 0), h, 0.34, 0, 0.35)
    if final:
        length = total - final.start
        for i, d in enumerate((0, 2, 4, 7)):
            n = st.root + 24 + degree(st, d)
            mix.add("dry", v("pad", n, length, 0.35), final.start, 0.09, (-0.5, 0.2, 0.5, 0)[i], 0.7)
            mix.add("dry", v("piano" if st.lead in ("piano", "strings", "tick") else st.lead if st.lead != "arp" else "piano", n, 3.0, 0.5), final.start + 0.09 * i, 0.2, (-0.3, 0.1, 0.3, 0)[i], 0.6)
        mix.add("dry", v("bass", st.root, length, 0.2), final.start, 0.07)
        mix.add("dry", v("impact", 0, 0), final.start, 0.24, 0, 0.5)

    pump = np.ones(mix.n)
    for k in kicks:  # pads and bass make room for the kick
        i = round(k * SR)
        m = min(mix.n - i, int(0.3 * SR))
        pump[i:i + m] = np.minimum(pump[i:i + m], 0.42 + 0.58 * np.minimum(1, np.arange(m) / (0.26 * SR)) ** 1.4)
    out = mix.buses["dry"] + mix.buses["duck"] * pump + room(mix.buses["wet"], rng, 2.6 if st.drums in ("deep", "sparse") else 1.7) * 0.55
    return master(out * dynamics(sections, mix.n), total)


def dynamics(sections: list[Section], n: int) -> np.ndarray:
    """Loudness follows the story: quiet parts are really quieter (up to 9 dB), the build climbs into the peak."""
    gain = np.empty(n)
    for s in sections:
        a, b = round(s.start * SR), min(n, round(s.end * SR))
        db = np.linspace(-5.0, -1.5, max(0, b - a)) if s.kind == "build" else np.full(max(0, b - a), {"intro": -3.0, "calm": -4.0, "drive": -3.0, "peak": 0.0, "outro": -4.0}[s.kind])
        gain[a:b] = db
    k = int(0.06 * SR) | 1  # 60 ms: no clicks, still in time with the cut
    smooth = np.cumsum(np.pad(gain, (k // 2 + 1, k // 2), mode="edge"))
    return 10 ** ((smooth[k:] - smooth[:-k]) / k / 20)


def master(x: np.ndarray, total: float) -> np.ndarray:
    x = band(x, 30)
    x = x - 0.4 * band(x, None, 110, 1)  # keeps the low end from covering everything on small speakers
    x = x / (np.percentile(np.abs(x), 99.7) + 1e-9) * 0.72
    x = np.tanh(x * 1.15) / np.tanh(1.15)  # rounds the loudest hits instead of clipping them
    t = np.arange(x.shape[1]) / SR
    fade = np.minimum(1, t / 0.03) * np.clip((total - t) / min(1.6, total * 0.2), 0, 1) ** 1.3
    return x * fade * 0.89 / max(0.89, np.abs(x).max())


def write(path: Path, x: np.ndarray) -> None:
    noise = np.random.default_rng(0).random(x.shape) - 0.5
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(np.clip(x.T * 32767 + noise.T, -32768, 32767).astype("<i2").tobytes())


def scene_starts(spec: dict, frames) -> tuple[list[float], list[float | None], float]:
    """(start of every scene, its "energy" or None, length) of a validated composition, in seconds."""
    fps, at, starts = spec["fps"], 0, []
    for i, sc in enumerate(spec["scenes"]):
        tr = sc.get("transition")
        over = frames(tr.get("duration", 0.5), fps) if i and tr and tr.get("type", "fade") != "none" else 0
        at -= over
        starts.append((at + over / 2) / fps)  # the change is felt in the middle of a transition
        at += frames(sc["duration"], fps)
    return starts, [sc.get("energy") for sc in spec["scenes"]], at / fps


def describe(sections: list[Section], bpm: float) -> str:
    return "\n".join([f"  {bpm:g} BPM"] + [f"  {s.start:6.2f}s  {s.kind}" for s in sections])


def notes(sections: list[Section], bpm: float) -> str:
    return json.dumps({"bpm": bpm, "sections": [[round(s.start, 3), s.kind] for s in sections]})
