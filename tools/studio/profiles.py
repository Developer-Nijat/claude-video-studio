"""Export profiles (profiles/*.json) and encoder argument mapping."""

from __future__ import annotations

import json

from . import caps
from .project import ROOT, StudioError

PROFILES_DIR = ROOT / "profiles"
STANDARD_FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60]
CODEC_NAMES = {"h264": "h264", "hevc": "hevc", "prores": "prores", "vp9": "vp9", "av1": "av1"}
CPU_ENCODER = {"h264": "libx264", "hevc": "libx265", "prores": "prores_ks", "vp9": "libvpx-vp9", "av1": "libsvtav1"}


def list_profiles() -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8-sig")) for p in sorted(PROFILES_DIR.glob("*.json"))]


def load(name: str, overrides: dict | None = None) -> dict:
    path = PROFILES_DIR / f"{name}.json"
    if not path.exists():
        raise StudioError(f"Unknown profile '{name}'. Available: " + ", ".join(p["name"] for p in list_profiles()))
    prof = json.loads(path.read_text(encoding="utf-8-sig"))
    for key, val in (overrides or {}).items():  # dotted keys: "video.quality": 18
        if val is None:
            continue
        node = prof
        parts = key.split(".")
        for part in parts[:-1]:
            node = node.setdefault(part, {})
        node[parts[-1]] = val
    return prof


def snap_fps(fps: float | None) -> float:
    if not fps:
        return 30
    return min(STANDARD_FPS, key=lambda s: abs(s - fps))


def fps_arg(fps: float) -> str:
    return {23.976: "24000/1001", 29.97: "30000/1001", 59.94: "60000/1001"}.get(fps, f"{fps:g}")


def resolve_encoder(prof: dict, choice: str | None = None) -> str:
    codec = prof["video"]["codec"]
    choice = choice or prof["video"].get("encoder") or "auto"
    if choice == "cpu":
        return CPU_ENCODER[codec]
    if choice in ("auto", "gpu"):
        if codec in ("h264", "hevc"):
            enc = caps.best_encoder(codec, prefer_hw=True)
            if choice == "gpu" and enc == CPU_ENCODER[codec]:
                raise StudioError(f"No working GPU encoder for {codec}; run `studio doctor --refresh`")
            return enc
        return CPU_ENCODER[codec]
    return choice


def video_args(prof: dict, encoder: str, *, preview: bool = False) -> list[str]:
    v = prof["video"]
    q = v.get("quality")
    if preview and q is not None:
        q += 6
    args = ["-c:v", encoder]
    if encoder == "libx264":
        args += ["-preset", "veryfast" if preview else "medium", "-crf", str(q), "-profile:v", "high"]
    elif encoder == "libx265":
        args += ["-preset", "veryfast" if preview else "medium", "-crf", str(q), "-tag:v", "hvc1"]
    elif encoder.endswith("_nvenc"):
        args += ["-preset", "p2" if preview else "p6", "-tune", "hq", "-rc", "vbr", "-cq", str(q), "-b:v", "0",
                 "-spatial-aq", "1", "-bf", "3" if encoder.startswith("h264") else "4"]
        args += ["-profile:v", "high"] if encoder.startswith("h264") else ["-tag:v", "hvc1"]
    elif encoder.endswith("_qsv"):
        args += ["-preset", "veryfast" if preview else "slower", "-global_quality", str((q or 20) + 2)]
        if encoder.startswith("hevc"):
            args += ["-tag:v", "hvc1"]
    elif encoder == "prores_ks":
        args += ["-profile:v", "0" if preview else "3", "-vendor", "apl0"]
    elif encoder == "libvpx-vp9":
        args += ["-crf", str(q), "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "5" if preview else "2"]
    elif encoder == "libsvtav1":
        args += ["-crf", str(q), "-preset", "10" if preview else "6"]
    pix = v.get("pix_fmt") or "yuv420p"
    if encoder.endswith("_qsv") and pix == "yuv420p":
        pix = "nv12"
    args += ["-pix_fmt", pix]
    mb = v.get("max_bitrate")
    if mb and not preview and encoder not in ("prores_ks",):
        num = float(mb.rstrip("MmKk")) * (1e6 if mb[-1] in "Mm" else 1e3)
        args += ["-maxrate", mb, "-bufsize", f"{int(num * 2)}"]
    return args


def audio_args(prof: dict) -> list[str]:
    a = prof["audio"]
    args = ["-c:a", a["codec"], "-ar", str(a.get("sample_rate") or 48000), "-ac", str(a.get("channels") or 2)]
    if a.get("bitrate"):
        args += ["-b:a", a["bitrate"]]
    return args


def container_args(prof: dict) -> list[str]:
    return ["-movflags", "+faststart"] if prof["container"] in ("mp4", "mov") else []
