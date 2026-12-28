"""Sound-effects library and automatic placement on joins.

The library is synthesized with FFmpeg (no third-party samples, no licences to track) into .cache/sfx/ the
first time it is used; a project gets a copy in assets/sfx/ (compositions can only read project files).

Edit plans:   "audio": {"auto_sfx": {"transitions": "whoosh", "cuts": null, "volume_db": -10}}
Compositions: "sfx": {"transitions": "swoosh", "volume": 0.5, "extra": [{"name": "pop", "at": 3.2}]}
Each effect is aligned so that its peak falls on the join (a transition's midpoint, or the cut).
"""

from __future__ import annotations

import shutil
from pathlib import Path

from . import ffmpeg
from .project import ROOT, Project, StudioError

CACHE = ROOT / ".cache" / "sfx"
SR = 48000

# name -> (aevalsrc expression, duration s, extra filters, peak offset s)
LIBRARY: dict[str, tuple[str, float, str, float]] = {
    "whoosh": ("(2*random(0)-1)*pow(sin(PI*t/0.6)\\,2)", 0.6,
               "highpass=f=300,lowpass=f=5000,aphaser=in_gain=0.6:out_gain=0.8:delay=2:decay=0.5:speed=1.6,"
               "volume=2.2", 0.3),
    "swoosh": ("(2*random(0)-1)*pow(sin(PI*t/0.35)\\,3)", 0.35, "highpass=f=900,lowpass=f=9000,volume=2.4", 0.17),
    "pop": ("sin(2*PI*(300*t+900/30*(1-exp(-30*t))))*exp(-25*t)", 0.18, "volume=0.9", 0.01),
    "click": ("(0.6*(2*random(0)-1)*exp(-900*t)+sin(2*PI*2200*t)*exp(-350*t))", 0.05, "highpass=f=600", 0.0),
    "ding": ("(sin(2*PI*1320*t)+0.35*sin(2*PI*2640*t)+0.15*sin(2*PI*3960*t))*exp(-5*t)*0.5", 1.0, "", 0.0),
    "riser": ("((2*random(0)-1)*0.5+0.5*sin(2*PI*(200*t+300*t*t)))*pow(t/1.5\\,2)", 1.5,
              "highpass=f=200,volume=1.6", 1.5),
    "impact": ("(sin(2*PI*(45*t+60/8*(1-exp(-8*t))))*exp(-4*t)+(2*random(0)-1)*exp(-40*t)*0.5)", 0.9,
               "lowpass=f=4000,volume=1.4", 0.02),
    "tick": ("sin(2*PI*3500*t)*exp(-600*t)", 0.03, "", 0.0),
    # phone ring: 440+480 Hz trilled at 18 Hz, two 0.42 s bursts
    "ring": ("(sin(2*PI*440*t)+sin(2*PI*480*t))*0.3*(0.6+0.4*sin(2*PI*18*t))*lt(mod(t\\,0.6)\\,0.42)", 1.2,
             "lowpass=f=3200", 0.0),
}


def ensure(name: str) -> Path:
    if name not in LIBRARY:
        raise StudioError(f"Unknown sound effect {name!r}. Library: {', '.join(LIBRARY)}")
    out = CACHE / f"{name}.wav"
    if out.is_file() and out.stat().st_size > 1000:
        return out
    CACHE.mkdir(parents=True, exist_ok=True)
    expr, dur, extra, _ = LIBRARY[name]
    af = ",".join(x for x in (extra, "afade=t=out:st={:.3f}:d={:.3f}".format(dur * 0.85, dur * 0.15),
                              "alimiter=limit=0.89") if x)
    tmp = out.with_name(out.stem + "_tmp.wav")
    ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                f"aevalsrc='{expr}':s={SR}:d={dur}", "-af", af, "-ac", "2", str(tmp)])
    tmp.replace(out)
    return out


def project_file(project: Project, name: str) -> str:
    """Relative path of the effect inside the project (copied once into assets/sfx/)."""
    src = ensure(name)
    dst = project.dir / "assets" / "sfx" / f"{name}.wav"
    if not dst.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
    return dst.relative_to(project.dir).as_posix()


def peak(name: str) -> float:
    return LIBRARY[name][3]


def place(project: Project, joins: list[dict], opts: dict, volume_key: str = "volume_db",
          default_volume: float = -10.0) -> list[dict]:
    """Effects for joins [{"time", "kind": "cut"|"transition"}] -> [{"file", "at", volume_key}]."""
    out = []
    for j in joins:
        name = opts.get("transitions") if j["kind"] == "transition" else opts.get("cuts")
        if not name:
            continue
        at = max(0.0, j["time"] - peak(name))
        out.append({"file": project_file(project, name), "at": round(at, 3),
                    volume_key: opts.get(volume_key, default_volume), "name": name})
    for e in opts.get("extra") or []:
        out.append({"file": project_file(project, e["name"]), "at": float(e["at"]),
                    volume_key: e.get(volume_key, opts.get(volume_key, default_volume)), "name": e["name"]})
    return out
