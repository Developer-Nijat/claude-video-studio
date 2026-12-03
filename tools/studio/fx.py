"""Phase 4 effects: color/look filters, stabilization, overlays (image, text, blur), audio ducking helpers.

Plan blocks handled here (all optional):
  "color":   {"brightness": 0.03, "contrast": 1.05, "saturation": 1.1, "gamma": 1.0, "temperature": 6200,
              "lut": "assets/look.cube", "lut_strength": 0.7, "denoise": 0.5, "sharpen": 0.5}
             (plan level = whole timeline; segment level "color" = that clip only, applied first)
  segment "stabilize": true | {"shakiness": 5, "smoothing": 15, "zoom": 0}
  "overlays": [
     {"type": "image", "file": "assets/logo.png", "position": "top-right", "width": 0.14, "opacity": 0.9,
      "margin": 0.03, "start": 0, "end": null, "fade": 0.4, "optional": false},
     {"type": "text", "text": "Bələdçi", "position": "top", "size": 0.05, "font": "Segoe UI Semibold",
      "color": "#FFFFFF", "box": true, "box_color": "#000000", "box_alpha": 0.5, "bold": true,
      "margin": 0.05, "start": 1, "end": 5, "fade": 0.3},
     {"type": "blur", "x": 0.7, "y": 0.05, "w": 0.25, "h": 0.1, "strength": 20, "mode": "blur|pixelate",
      "start": 0, "end": null}
  ]
  Overlay times are on the OUTPUT timeline; positions/sizes are fractions of the output frame.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pysubs2

from . import ffmpeg
from .project import Project, StudioError
from .subs import _ass_color, ffmpeg_path, wrap

POSITIONS = {"top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"}
_ASS_ALIGN = {"bottom-left": 1, "bottom": 2, "bottom-right": 3, "left": 4, "center": 5, "right": 6,
              "top-left": 7, "top": 8, "top-right": 9}


# ---------------- color / look ----------------
def color_filters(c: dict | None, lut_path: Path | None = None) -> list[str]:
    """Filters for a color block. Order: denoise -> exposure/contrast/saturation -> temperature -> LUT -> sharpen."""
    if not c:
        return []
    out = []
    if c.get("denoise"):
        s = float(c["denoise"])  # 0..1
        out.append(f"hqdn3d={2 * s:.2f}:{1.5 * s:.2f}:{3 * s:.2f}:{2.25 * s:.2f}")
    eq = {k: c[k] for k in ("brightness", "contrast", "saturation", "gamma") if c.get(k) is not None}
    if eq:
        out.append("eq=" + ":".join(f"{k}={float(v):g}" for k, v in eq.items()))
    if c.get("temperature"):
        out.append(f"colortemperature=temperature={int(c['temperature'])}")
    if lut_path:
        out.append(f"lut3d=file='{ffmpeg_path(lut_path)}'")  # strength handled by caller via blend
    if c.get("sharpen"):
        s = float(c["sharpen"])
        out.append(f"unsharp=5:5:{0.4 + 0.8 * s:.2f}:5:5:0")
    return out


def color_chain(c: dict | None, src: str, dst: str, tag: str) -> list[str]:
    """filter_complex statements applying a color block from [src] to [dst] (handles LUT strength)."""
    if not c:
        return [f"[{src}]null[{dst}]"]
    lut = c.get("_lut_path")
    strength = float(c.get("lut_strength", 1.0))
    if lut and strength < 0.999:
        pre = color_filters({k: v for k, v in c.items() if k not in ("sharpen",)}, None)
        post = color_filters({"sharpen": c["sharpen"]}) if c.get("sharpen") else []
        pre_s = ",".join(pre) if pre else "null"
        return [
            f"[{src}]{pre_s},format=gbrp,split[{tag}o][{tag}l]",
            f"[{tag}l]lut3d=file='{ffmpeg_path(lut)}'[{tag}lt]",
            f"[{tag}o][{tag}lt]blend=all_mode=normal:all_opacity={strength:g}"
            f"{',' + ','.join(post) if post else ''},format=yuv420p[{dst}]",
        ]
    f = color_filters(c, lut)
    return [f"[{src}]{','.join(f) if f else 'null'}[{dst}]"]


# ---------------- cleanup (remove logos / burned-in text) ----------------
def cleanup_filters(items: list[dict], media: str, seg_start: float, seg_end: float,
                    src_w: int, src_h: int) -> list[str]:
    """delogo filters for one segment. Items use SOURCE pixels and SOURCE seconds; the chain's t is relative
    to the segment's cut point, so times are shifted. Regions are clipped 1 px inside the frame (delogo
    interpolates from the surrounding band)."""
    out = []
    for it in items:
        if it.get("media") not in (None, media):
            continue
        a = float(it.get("start") or 0)
        b = float(it["end"]) if it.get("end") is not None else 1e9
        if b <= seg_start or a >= seg_end:
            continue
        x, y = max(1, int(it["x"])), max(1, int(it["y"]))
        w = min(int(it["w"]), src_w - 1 - x)
        h = min(int(it["h"]), src_h - 1 - y)
        if w < 2 or h < 2:
            continue
        en = f"between(t\\,{max(0.0, a - seg_start):.3f}\\,{min(b, seg_end) - seg_start:.3f})"
        out.append(f"delogo=x={x}:y={y}:w={w}:h={h}:enable='{en}'")
    return out


def cleanup_graph(items: list[dict], media: str, seg_start: float, seg_end: float, src_w: int, src_h: int,
                  src: str, out: str, tag: str) -> list[str] | None:
    """Like cleanup_filters, plus optional "soften" (blur radius) on each filled region: delogo leaves
    interpolation streaks on large or busy areas; a light blur over the patch hides them.
    Returns statements reading [src] and writing [out], or None when nothing applies."""
    base = cleanup_filters(items, media, seg_start, seg_end, src_w, src_h)
    if not base:
        return None
    stmts = [f"[{src}]{','.join(base)}[{tag}d0]"]
    cur, k = f"{tag}d0", 0
    for it in items:
        r = int(it.get("soften") or 0)
        if r <= 0 or it.get("media") not in (None, media):
            continue
        a = float(it.get("start") or 0)
        b = float(it["end"]) if it.get("end") is not None else 1e9
        if b <= seg_start or a >= seg_end:
            continue
        # The blurred patch is LARGER than the filled region by the feather width: its solid centre covers
        # the whole delogo fill (which can streak), and the soft rim blends into clean original pixels.
        fe = max(2, int(it.get("feather") or r * 2))
        x = max(1, int(it["x"]) - fe)
        y = max(1, int(it["y"]) - fe)
        w = (min(int(it["x"]) + int(it["w"]) + fe, src_w - 1) - x) // 2 * 2
        h = (min(int(it["y"]) + int(it["h"]) + fe, src_h - 1) - y) // 2 * 2
        r = max(1, min(r, w // 2 - 1, h // 2 - 1))
        fe = max(2, min(fe, w // 3, h // 3))
        en = f"between(t\\,{max(0.0, a - seg_start):.3f}\\,{min(b, seg_end) - seg_start:.3f})"
        k += 1
        stmts.append(f"[{cur}]split[{tag}m{k}][{tag}s{k}]")
        alpha = f"255*min(1\\,min(min(X\\,W-1-X)\\,min(Y\\,H-1-Y))/{fe})"
        stmts.append(f"[{tag}s{k}]crop={w}:{h}:{x}:{y},boxblur={r}:2,format=yuva444p,"
                     f"geq=lum='lum(X\\,Y)':cb='cb(X\\,Y)':cr='cr(X\\,Y)':a='{alpha}'[{tag}b{k}]")
        stmts.append(f"[{tag}m{k}][{tag}b{k}]overlay={x}:{y}:enable='{en}'[{tag}d{k}]")
        cur = f"{tag}d{k}"
    stmts.append(f"[{cur}]null[{out}]")
    return stmts


# ---------------- final look (applied to the finished frame, under text/subtitles) ----------------
def look_filters(look: dict | None, W: int, H: int) -> list[str]:
    """vignette (0-1), grain (0-1, temporal film grain), fade (0-1, lifted blacks / softened whites)."""
    if not look:
        return []
    out = []
    if look.get("fade"):
        f = float(look["fade"])
        out.append(f"curves=all='0/{0.09 * f:.3f} 0.5/{0.5 + 0.02 * f:.3f} 1/{1 - 0.06 * f:.3f}'")
    if look.get("vignette"):
        out.append(f"vignette=angle={0.25 + 0.45 * float(look['vignette']):.3f}")
    if look.get("grain"):
        out.append(f"noise=alls={int(4 + 18 * float(look['grain']))}:allf=t")
    return out


# ---------------- stabilization ----------------
def stab_params(v) -> dict:
    """zoom: "auto" (default, adaptive zoom that hides black borders) or a fixed percentage."""
    p = {"shakiness": 5, "accuracy": 15, "smoothing": 15, "zoom": "auto"}
    if isinstance(v, dict):
        p.update({k: v[k] for k in p if k in v})
    return p


def stabilize_pass(project: Project, path: Path, start: float, end: float, params: dict) -> Path:
    """Run vidstabdetect once per (source, range, params); cached in analysis/stabilize/."""
    key = hashlib.sha1(json.dumps([str(path), round(start, 3), round(end, 3), params["shakiness"],
                                   params["accuracy"]]).encode()).hexdigest()[:12]
    d = project.dir / "analysis" / "stabilize"
    d.mkdir(parents=True, exist_ok=True)
    trf = d / f"{path.stem}_{key}.trf"
    if trf.exists() and trf.stat().st_size > 0:
        return trf
    ffmpeg.run_progress(["ffmpeg", "-hide_banner", "-nostdin", "-ss", f"{start:.3f}", "-t", f"{end - start:.3f}",
                         "-i", str(path), "-an", "-vf",
                         f"vidstabdetect=shakiness={params['shakiness']}:accuracy={params['accuracy']}:"
                         f"result='{ffmpeg_path(trf)}'", "-f", "null", "-"],
                        duration=end - start, label=f"stabilize analysis {path.stem}", log=project.log)
    if not trf.exists():
        raise StudioError("Stabilization analysis produced no transform file")
    return trf


def stab_filter(trf: Path, params: dict) -> str:
    zoom = "optzoom=2:zoomspeed=0.4" if params["zoom"] == "auto" else f"optzoom=0:zoom={float(params['zoom']):g}"
    return (f"vidstabtransform=input='{ffmpeg_path(trf)}':smoothing={params['smoothing']}:{zoom}:"
            f"interpol=bicubic,unsharp=5:5:0.6:3:3:0.3")


# ---------------- overlays ----------------
def _xy(position: str, m: int) -> tuple[str, str]:
    """overlay x/y expressions for a named position with margin m pixels."""
    horiz = "left" if "left" in position else "right" if "right" in position else "center"
    vert = "top" if position.startswith("top") else "bottom" if position.startswith("bottom") else "middle"
    x = {"left": f"{m}", "right": f"W-w-{m}", "center": "(W-w)/2"}[horiz]
    y = {"top": f"{m}", "bottom": f"H-h-{m}", "middle": "(H-h)/2"}[vert]
    return x, y


def _enable(ov: dict, total: float) -> str:
    a = float(ov.get("start") or 0)
    b = float(ov["end"]) if ov.get("end") is not None else total + 1
    return f"between(t\\,{a:.3f}\\,{b:.3f})"


def overlay_inputs_and_graph(overlays: list[dict], src: str, W: int, H: int, total: float,
                             first_input: int) -> tuple[list[str], list[str], str, int]:
    """Image + blur overlays. Returns (extra inputs, statements, output label, inputs used)."""
    inputs, fc = [], []
    cur, n = src, first_input
    for k, ov in enumerate(overlays):
        t = ov["type"]
        if t == "text":
            continue
        if t == "image":
            w = max(2, int(float(ov.get("width", 0.14)) * W) // 2 * 2)
            op = float(ov.get("opacity", 1.0))
            margin = int(float(ov.get("margin", 0.03)) * min(W, H))
            x, y = _xy(ov.get("position", "top-right"), margin)
            a = float(ov.get("start") or 0)
            b = float(ov["end"]) if ov.get("end") is not None else total
            fade = float(ov.get("fade", 0) or 0)
            inputs += ["-loop", "1", "-t", f"{total:.3f}", "-i", str(ov["_path"])]
            chain = [f"scale={w}:-2:flags=lanczos", "format=rgba"]
            if op < 0.999:
                chain.append(f"colorchannelmixer=aa={op:g}")
            if fade:
                chain.append(f"fade=t=in:st={a:.3f}:d={fade}:alpha=1")
                chain.append(f"fade=t=out:st={max(a, b - fade):.3f}:d={fade}:alpha=1")
            fc.append(f"[{n}:v]{','.join(chain)}[img{k}]")
            fc.append(f"[{cur}][img{k}]overlay=x={x}:y={y}:enable='{_enable(ov, total)}':format=auto[ov{k}]")
            cur, n = f"ov{k}", n + 1
        elif t == "video":  # motion graphic with alpha (e.g. Remotion ProRes 4444 lower third)
            a = float(ov.get("start") or 0)
            if ov.get("loop"):  # seamless loops (snow, particles): repeat to cover the rest of the output
                inputs += ["-stream_loop", "-1", "-t", f"{max(0.1, total - a):.3f}"]
            inputs += ["-i", str(ov["_path"])]
            chain = [f"setpts=PTS-STARTPTS+{a:.3f}/TB"]
            if ov.get("width"):
                w = max(2, int(float(ov["width"]) * W) // 2 * 2)
                chain.append(f"scale={w}:-2:flags=lanczos")
                margin = int(float(ov.get("margin", 0.03)) * min(W, H))
                x, y = _xy(ov.get("position", "center"), margin)
            else:  # full-frame graphic rendered at the output size
                chain.append(f"scale={W}:{H}:flags=lanczos")
                x, y = "0", "0"
            chain.append("format=yuva420p")
            fc.append(f"[{n}:v]{','.join(chain)}[mv{k}]")
            fc.append(f"[{cur}][mv{k}]overlay=x={x}:y={y}:eof_action=pass:format=auto[ov{k}]")
            cur, n = f"ov{k}", n + 1
        elif t == "blur":
            bw = max(2, int(float(ov["w"]) * W) // 2 * 2)
            bh = max(2, int(float(ov["h"]) * H) // 2 * 2)
            bx, by = int(float(ov["x"]) * W), int(float(ov["y"]) * H)
            s = int(ov.get("strength", 20))
            if ov.get("mode", "blur") == "pixelate":
                block = max(2, s // 2)  # pixel block size
                eff = (f"scale={max(2, bw // block)}:{max(2, bh // block)}:flags=neighbor,"
                       f"scale={bw}:{bh}:flags=neighbor")
            else:
                r = max(1, min(s, bw // 2 - 1, bh // 2 - 1))
                eff = f"boxblur={r}:2"
            fc.append(f"[{cur}]split[bb{k}][br{k}]")
            fc.append(f"[br{k}]crop={bw}:{bh}:{bx}:{by},{eff}[bl{k}]")
            fc.append(f"[bb{k}][bl{k}]overlay=x={bx}:y={by}:enable='{_enable(ov, total)}'[ov{k}]")
            cur = f"ov{k}"
        else:
            raise StudioError(f"Unknown overlay type {t!r}")
    return inputs, fc, cur, n - first_input


def write_text_ass(overlays: list[dict], path: Path, W: int, H: int, total: float) -> Path | None:
    texts = [o for o in overlays if o["type"] == "text"]
    if not texts:
        return None
    f = pysubs2.SSAFile()
    f.info["PlayResX"], f.info["PlayResY"] = str(W), str(H)
    f.info["WrapStyle"] = "2"
    for k, o in enumerate(texts):
        size = float(o.get("size", 0.05))
        margin = float(o.get("margin", 0.05))
        box = bool(o.get("box", False))
        style = pysubs2.SSAStyle(
            fontname=o.get("font", "Segoe UI Semibold"), fontsize=round(size * H), bold=bool(o.get("bold", True)),
            primarycolor=_ass_color(o.get("color", "#FFFFFF")),
            outlinecolor=_ass_color(o.get("box_color", "#000000"), 1 - float(o.get("box_alpha", 0.5))) if box
            else _ass_color(o.get("outline_color", "#000000")),
            backcolor=_ass_color("#000000", 0.6),
            outline=round(0.012 * H, 1) if box else round(0.003 * H, 1), shadow=0 if box else 1,
            borderstyle=3 if box else 1, alignment=_ASS_ALIGN[o.get("position", "top")],
            marginl=round(margin * W), marginr=round(margin * W), marginv=round(margin * H))
        name = f"T{k}"
        f.styles[name] = style
        a = float(o.get("start") or 0)
        b = float(o["end"]) if o.get("end") is not None else total
        fade = int(float(o.get("fade", 0) or 0) * 1000)
        max_line = int(o.get("max_line", 40 if W >= H else 24))
        text = "\\N".join(wrap(line, max_line).replace("\n", "\\N") for line in str(o["text"]).split("\n"))
        tags = f"{{\\fad({fade},{fade})}}" if fade else ""
        f.append(pysubs2.SSAEvent(start=int(a * 1000), end=int(b * 1000), text=tags + text, style=name))
    f.save(str(path), format_="ass", encoding="utf-8")
    return path


# ---------------- audio ----------------
VOICE_PRESETS = {
    "light": {"highpass": 70, "denoise": 0.3, "gate": 0.0, "deess": 0.3, "eq": True, "compress": 0.3},
    "podcast": {"highpass": 80, "denoise": 0.5, "gate": 0.5, "deess": 0.5, "eq": True, "compress": 0.6},
    "strong": {"highpass": 100, "denoise": 0.85, "gate": 0.8, "deess": 0.6, "eq": True, "compress": 0.75},
}


def voice_params(v) -> dict:
    """"voice": true | "light|podcast|strong" | {"preset": ..., "highpass": Hz, "denoise": 0-1, "gate": 0-1,
    "deess": 0-1, "eq": bool, "compress": 0-1}"""
    if v is True:
        v = "podcast"
    if isinstance(v, str):
        v = {"preset": v}
    v = dict(v or {})
    p = dict(VOICE_PRESETS.get(v.pop("preset", "podcast")) or {})
    if not p:
        raise StudioError(f"voice preset must be one of {', '.join(VOICE_PRESETS)}")
    p.update(v)
    return p


def voice_filters(p: dict) -> list[str]:
    """Speech cleanup chain: rumble cut -> noise reduction (adaptive) -> expander in pauses -> EQ (less mud, more presence)
    -> de-esser -> gentle compression. Loudness normalization still runs afterwards (two-pass)."""
    out = []
    if p.get("highpass"):
        out.append(f"highpass=f={int(p['highpass'])}:poles=2")
    if p.get("denoise"):
        d = float(p["denoise"])
        out.append(f"afftdn=nr={6 + 24 * d:.1f}:nf={-25 - 15 * (1 - d):.0f}:tn=1")
    if p.get("gate"):  # soft downward expander: pauses get quieter, so compression does not lift the noise
        g = float(p["gate"])
        out.append(f"agate=threshold=0.015:ratio=2:range={10 ** (-(6 + 12 * g) / 20):.3f}:attack=10:release=250")
    if p.get("eq"):
        out += ["equalizer=f=250:t=q:w=1.0:g=-2.5", "equalizer=f=3500:t=q:w=1.2:g=2.5",
                "equalizer=f=10000:t=q:w=0.8:g=1.5"]
    if p.get("deess"):
        out.append(f"deesser=i={0.2 + 0.6 * float(p['deess']):.2f}:m=0.5:f=0.5")
    if p.get("compress"):
        c = float(p["compress"])
        out.append(f"acompressor=threshold={-16 - 10 * c:.0f}dB:ratio={2 + 3 * c:.1f}:attack=8:release=120:"
                   f"makeup={1 + 2 * c:.1f}")
    return out

def duck_params(v) -> dict:
    """Envelope ducking: music lowered by amount_db wherever speech is, with smooth ramps (seconds).
    Speech regions come from the transcript (word timings) or, if none, from silence analysis."""
    p = {"amount_db": -12.0, "attack": 0.25, "release": 0.6, "gap": 0.8, "noise_db": -35.0}
    if isinstance(v, dict):
        p.update({k: float(v[k]) for k in p if k in v})
    return p


def speech_regions(project: Project, plan, params: dict) -> list[tuple[float, float]]:
    """Speech/programme-audio regions on the OUTPUT timeline."""
    from . import analyze, subs
    from .ops import merge_ranges
    out: list[tuple[float, float]] = []
    for mid in dict.fromkeys(s.media for s in plan.segments):
        m = project.media(mid)
        src: list[tuple[float, float]] = []
        tdir = project.dir / "analysis" / "transcripts"
        trs = sorted(tdir.glob(f"{m.id}.*.json"), key=lambda p: p.stat().st_mtime)
        if trs:
            tr = json.loads(trs[-1].read_text(encoding="utf-8-sig"))
            src = [(w["start"], w["end"]) for s in tr["segments"] for w in s.get("words", [])]
        if not src and analyze.load_metadata(project, m)["audio"]:
            det = analyze.detect(project, m, want=("silence",), noise_db=params["noise_db"], silence_min=0.3)
            dur = det["duration"]
            t = 0.0
            for s in det.get("silence", []):
                if s["start"] > t:
                    src.append((t, s["start"]))
                t = s["end"]
            if t < dur:
                src.append((t, dur))
        cues = [subs.Cue(a, b, "") for a, b in merge_ranges(src, params["gap"])]
        out += [(c.start, c.end) for c in subs.remap(cues, plan.segments, m.id, min_keep=0.05)]
    return merge_ranges(out, params["gap"])


def file_speech_regions(vo: dict, params: dict, total: float) -> list[tuple[float, float]]:
    """Non-silent regions of a narration file, shifted to the output timeline by vo["at"]."""
    import re as _re
    at = float(vo.get("at", 0))
    p = ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", str(vo["path"]), "-vn",
                    "-af", f"silencedetect=noise={params['noise_db']}dB:d=0.3", "-f", "null", "-"], check=False)
    starts = [float(x) for x in _re.findall(r"silence_start: (-?[\d.]+)", p.stderr)]
    ends = [float(x) for x in _re.findall(r"silence_end: (-?[\d.]+)", p.stderr)]
    dur_m = _re.search(r"Duration: (\d+):(\d+):([\d.]+)", p.stderr)
    dur = int(dur_m[1]) * 3600 + int(dur_m[2]) * 60 + float(dur_m[3]) if dur_m else total
    out, t = [], 0.0
    for a, b in zip(starts, ends + [dur]):
        if a > t:
            out.append((t, a))
        t = b
    if t < dur:
        out.append((t, dur))
    return [(a + at, min(total, b + at)) for a, b in out if a + at < total]


def duck_expr(regions: list[tuple[float, float]], params: dict) -> str:
    """volume expression: 1 outside speech, 10^(amount/20) under speech, linear ramps."""
    k = 1 - 10 ** (params["amount_db"] / 20)
    att, rel = max(params["attack"], 0.01), max(params["release"], 0.01)
    terms = [f"clip(min((t-{a - att:.3f})/{att:g}\\,({b + rel:.3f}-t)/{rel:g})\\,0\\,1)" for a, b in regions]
    if not terms:
        return "1"
    return f"1-{k:.5f}*clip({'+'.join(terms)}\\,0\\,1)"
