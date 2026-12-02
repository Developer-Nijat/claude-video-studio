"""Hardware/encoder capability probe, cached in .cache/caps.json.

Encoders are tested by actually encoding a tiny clip, because a listed encoder
(e.g. h264_nvenc with an old driver) may still fail at runtime.
"""

from __future__ import annotations

import datetime as _dt
import json
import tempfile
from pathlib import Path

from . import ffmpeg
from .project import ROOT

CACHE = ROOT / ".cache" / "caps.json"

# Preference order per codec: GPU first, CPU last (always works).
ENCODERS = {
    "h264": ["h264_nvenc", "h264_qsv", "libx264"],
    "hevc": ["hevc_nvenc", "hevc_qsv", "libx265"],
    "av1": ["av1_nvenc", "libsvtav1"],
}


def _try(args: list[str]) -> tuple[bool, str]:
    p = ffmpeg.run(["ffmpeg", "-hide_banner", "-loglevel", "error", *args], check=False)
    return p.returncode == 0, p.stderr.strip().splitlines()[0] if p.stderr.strip() else ""


def probe_all() -> dict:
    result = {"probed": _dt.datetime.now().isoformat(timespec="seconds"),
              "ffmpeg": ffmpeg.version("ffmpeg"), "encoders": {}, "decode": {}}
    for codec, names in ENCODERS.items():
        for enc in names:
            ok, err = _try(["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=0.3",
                            "-pix_fmt", "yuv420p", "-c:v", enc, "-f", "null", "-"])
            result["encoders"][enc] = {"ok": ok, "error": "" if ok else err}
    with tempfile.TemporaryDirectory() as td:
        sample = Path(td) / "s.mp4"
        _try(["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=0.5", "-c:v", "libx264", str(sample)])
        for hw in ("cuda", "qsv", "d3d11va"):
            ok, err = _try(["-hwaccel", hw, "-i", str(sample), "-f", "null", "-"])
            result["decode"][hw] = {"ok": ok, "error": "" if ok else err}
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


def get(refresh: bool = False) -> dict:
    if not refresh and CACHE.exists():
        try:
            return json.loads(CACHE.read_text(encoding="utf-8-sig"))
        except json.JSONDecodeError:
            pass
    return probe_all()


def best_encoder(codec: str = "h264", *, prefer_hw: bool = True) -> str:
    caps = get()
    names = ENCODERS[codec] if prefer_hw else [ENCODERS[codec][-1]]
    for enc in names:
        if caps["encoders"].get(enc, {}).get("ok"):
            return enc
    return ENCODERS[codec][-1]


def hw_decode() -> str | None:
    caps = get()
    for hw in ("cuda", "qsv", "d3d11va"):
        if caps["decode"].get(hw, {}).get("ok"):
            return hw
    return None
