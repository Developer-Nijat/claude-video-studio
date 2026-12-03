"""Render an edit plan with FFmpeg.

Stage 1: one filter_complex graph (segments -> speed -> CFR -> reframe -> joins -> fades, audio chain)
         encoded video + lossless PCM audio into intermediates/<name>_stage1.mkv
Stage 2: measure loudness (if normalizing), then mux: copy video, encode audio with loudnorm (linear, two-pass).
Stage 3: QC on the final file.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
from fractions import Fraction
from pathlib import Path

from . import ffmpeg, fx, profiles, subs
from .plan import Plan, Segment
from .project import Project, StudioError
from .qc import check

_LN_JSON = re.compile(r"\{[^{}]*\"input_i\"[^{}]*\}", re.S)


def _atempo(speed: float) -> list[str]:
    parts = []
    while speed > 2.0:
        parts.append("atempo=2.0")
        speed /= 2.0
    while speed < 0.5:
        parts.append("atempo=0.5")
        speed /= 0.5
    if abs(speed - 1.0) > 1e-6:
        parts.append(f"atempo={speed:.6f}")
    return parts


def _video_chain(plan: Plan, s: Segment, idx: int, label: str, W: int, H: int,
                 pre_override: list[str] | None = None, span: tuple[float, float] | None = None) -> list[str]:
    """Return filter_complex statements producing [label] for one segment (or a group via pre_override).
    Order: stabilize (source frames) -> speed -> CFR -> trim -> crop -> color -> reframe."""
    if pre_override is not None:
        pre = list(pre_override)
    else:
        pre = [fx.stab_filter(s.trf, s.stabilize)] if s.trf else []
        # Timestamps after an input seek are already relative to the cut point. Do NOT subtract STARTPTS: the
        # first decodable frame can sit up to one frame after the cut while audio starts exactly at it, so
        # re-zeroing the video put the picture up to 1 frame early. fps start_time=0 anchors the CFR grid at 0.
        pre += [f"setpts=PTS/{s.speed:.6f}" if s.speed != 1 else "setpts=PTS",
                f"fps={profiles.fps_arg(plan.fps)}:start_time=0", f"trim=duration={s.out_duration:.6f}"]
        if s.autozoom and len(s.autozoom) > 1:
            from .autozoom import zoompan_filter
            pre.append(zoompan_filter(s.autozoom, s.src_width, s.src_height, profiles.fps_arg(plan.fps)))
    crop = s.crop or plan.crop
    if crop:
        cw, ch = int(crop["w"]), int(crop["h"])
        x = crop.get("x", f"(iw-{cw})/2")
        y = crop.get("y", f"(ih-{ch})/2")
        pre.append(f"crop={cw}:{ch}:{x}:{y}")
    mode, color = plan.reframe["mode"], plan.reframe.get("color", "black")
    fx_, fy_ = float(plan.reframe.get("focus_x", 0.5)), float(plan.reframe.get("focus_y", 0.5))
    post = "setsar=1,format=yuv420p"
    # logo / text removal runs first, on raw source frames (times relative to this input's cut point)
    a, b = span or (s.start, s.end)
    clean = fx.cleanup_graph(plan.cleanup, s.media, a, b, s.src_width, s.src_height, f"{idx}:v:0", f"{label}cl", f"{label}q")
    first = f"[{label}cl]" if clean else f"[{idx}:v:0]"
    stmts = [*(clean or []), f"{first}{','.join(pre)}[{label}s]",
             *fx.color_chain(s.color, f"{label}s", f"{label}c", f"{label}k")]
    src = f"[{label}c]"
    if mode == "blur":
        bw, bh = max(2, W // 8 // 2 * 2), max(2, H // 8 // 2 * 2)
        return stmts + [
            f"{src}split[{label}a][{label}b]",
            f"[{label}a]scale={bw}:{bh}:force_original_aspect_ratio=increase,crop={bw}:{bh},"
            f"boxblur=4:2,scale={W}:{H},eq=brightness=-0.06[{label}bg]",
            f"[{label}b]scale={W}:{H}:force_original_aspect_ratio=decrease:flags=lanczos[{label}fg]",
            f"[{label}bg][{label}fg]overlay=(W-w)/2:(H-h)/2,{post}[{label}]",
        ]
    if mode == "smart":  # crop window follows the subject (keyframes from reframe.path)
        from . import reframe as _rf
        keys = s.track or {"x": [(0.0, fx_)], "y": [(0.0, fy_)]}
        return stmts + [f"{src}{_rf.crop_filter(keys, W, H)},{post}[{label}]"]
    if mode == "crop":
        rf = (f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,"
              f"crop={W}:{H}:(iw-{W})*{fx_}:(ih-{H})*{fy_}")
    elif mode == "stretch":
        rf = f"scale={W}:{H}:flags=lanczos"
    else:  # fit
        rf = (f"scale={W}:{H}:force_original_aspect_ratio=decrease:flags=lanczos,"
              f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color={color}")
    return stmts + [f"{src}{rf},{post}[{label}]"]


def _audio_chain(s: Segment, idx: int, label: str) -> str:
    d = s.out_duration
    if not s.has_audio or s.mute:
        return f"anullsrc=r=48000:cl=stereo,atrim=0:{d:.6f}[{label}]"
    f = ["aresample=first_pts=0", *_atempo(s.speed)]  # anchored at the cut point, like the video
    if s.volume_db:
        f.append(f"volume={s.volume_db}dB")
    f += ["aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo", "apad", f"atrim=0:{d:.6f}"]
    return f"[{idx}:a:0]{','.join(f)}[{label}]"


# ---------------- single-decoder groups (many cuts from one source) ----------------
GROUP_MIN = 4  # runs shorter than this use the per-segment path


def _groupable(a: Segment, b: Segment) -> bool:
    return (b.media == a.media and b.transition is None and a.speed == 1 and b.speed == 1
            and b.start >= a.end - 1e-6 and a.crop == b.crop and a.color == b.color
            and not a.stabilize and not b.stabilize and not a.autozoom and not b.autozoom and a.volume_db == b.volume_db and a.mute == b.mute)


def groups_of(segs: list[Segment]) -> list[list[int]]:
    """Consecutive hard-cut segments from the same source with identical settings -> one decoder.
    (One input per segment made 150 cuts use 10 GB of RAM: every input is a separate decoder.)"""
    runs: list[list[int]] = []
    for i, s in enumerate(segs):
        if runs and _groupable(segs[runs[-1][-1]], s):
            runs[-1].append(i)
        else:
            runs.append([i])
    out: list[list[int]] = []
    for r in runs:
        out += [r] if len(r) >= GROUP_MIN else [[i] for i in r]
    return out


def _group_ranges(plan: Plan, segs: list[Segment]) -> list[tuple[Fraction, Fraction]]:
    """Kept ranges relative to the group's input start, snapped to the output frame grid so that the
    selected frame count and the trimmed audio length are identical for every range (no drift)."""
    F = Fraction(profiles.fps_arg(plan.fps))
    bs = segs[0].start
    out = []
    for s in segs:
        k0 = round(Fraction(s.start - bs).limit_denominator(10**6) * F)
        n = max(1, round(Fraction(s.out_duration).limit_denominator(10**6) * F))
        out.append((k0 / F, (k0 + n) / F))
    return out


def _group_chains(plan: Plan, segs: list[Segment], idx: int, label: str, W: int, H: int) -> tuple[list[str], float]:
    F = Fraction(profiles.fps_arg(plan.fps))
    ranges = _group_ranges(plan, segs)
    q = 1 / (4 * F)  # quarter-frame guard: between() is inclusive, frames sit exactly on k/F
    sel = "+".join(f"between(t\\,{float(a - q):.6f}\\,{float(b - q):.6f})" for a, b in ranges)
    # after fps= the timebase is exactly 1/F, so the frame counter IS the timestamp. (N/F/TB evaluates to
    # 122.99999 for N=123 and FFmpeg truncates it: duplicate timestamps, a dropped frame per cut.)
    pre = [f"fps={profiles.fps_arg(plan.fps)}:start_time=0", f"select='{sel}'", "setpts=N"]
    stmts = _video_chain(plan, segs[0], idx, f"v{label}", W, H, pre_override=pre, span=(segs[0].start, segs[-1].end))
    dur = float(sum(b - a for a, b in ranges))
    s0 = segs[0]
    if not s0.has_audio or s0.mute:
        stmts.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{dur:.6f}[a{label}]")
        return stmts, dur
    vol = f"volume={s0.volume_db}dB," if s0.volume_db else ""
    n = len(ranges)
    outs = "".join(f"[{label}p{j}]" for j in range(n))
    stmts.append(f"[{idx}:a:0]aresample=first_pts=0,{vol}aresample=48000,"
                 f"aformat=sample_fmts=fltp:channel_layouts=stereo,asplit={n}{outs}")
    for j, (a, b) in enumerate(ranges):
        stmts.append(f"[{label}p{j}]atrim=start={float(a):.6f}:end={float(b):.6f},asetpts=PTS-STARTPTS[{label}q{j}]")
    stmts.append("".join(f"[{label}q{j}]" for j in range(n)) + f"concat=n={n}:v=0:a=1,apad,atrim=0:{dur:.6f}[a{label}]")
    return stmts, dur


def out_size(plan: Plan, preview: bool) -> tuple[int, int]:
    if preview:
        return max(2, plan.width // 2 // 2 * 2), max(2, plan.height // 2 // 2 * 2)
    return plan.width, plan.height


HW_DECODE_MIN_HEIGHT = 1440  # measured: 4K HEVC -> 1080p 36% faster with NVDEC; no gain for small sources


def _hw(s: Segment, enabled: bool) -> list[str]:
    """NVDEC for heavy sources (frames come back to system memory, so all CPU filters still work)."""
    return ["-hwaccel", "cuda"] if enabled and s.src_height >= HW_DECODE_MIN_HEIGHT else []


def build_graph(plan: Plan, *, preview: bool = False, subtitle_ass=None, text_ass=None,
                hw_decode: bool = False) -> tuple[list[str], str, float, int, int]:
    W, H = out_size(plan, preview)
    inputs: list[str] = []
    fc: list[str] = []
    # units = single segments or single-decoder groups; each becomes one input and one [v][a] pair
    units: list[dict] = []
    unit_groups = groups_of(plan.segments)
    if plan.reframe["mode"] == "smart":  # every segment has its own camera path
        unit_groups = [[i] for i in range(len(plan.segments))]
    for g in unit_groups:
        k = len(units)
        segs = [plan.segments[i] for i in g]
        if len(g) == 1:
            s = segs[0]
            inputs += [*_hw(s, hw_decode), "-ss", f"{s.start:.3f}", "-t", f"{s.end - s.start:.3f}", "-i", str(s.path)]
            fc += _video_chain(plan, s, k, f"v{k}", W, H)
            fc.append(_audio_chain(s, k, f"a{k}"))
            dur = s.out_duration
        else:
            span = segs[-1].end - segs[0].start + 0.2
            inputs += [*_hw(segs[0], hw_decode), "-ss", f"{segs[0].start:.3f}", "-t", f"{span:.3f}", "-i",
                       str(segs[0].path)]
            stmts, dur = _group_chains(plan, segs, k, str(k), W, H)
            fc += stmts
        units.append({"v": f"v{k}", "a": f"a{k}", "dur": dur, "transition": segs[0].transition})
    n_in = len(units)

    # units joined by hard cuts form blocks (one concat); transitions xfade between blocks
    blocks: list[list[int]] = []
    for i, u in enumerate(units):
        if i == 0 or u["transition"]:
            blocks.append([i])
        else:
            blocks[-1].append(i)
    cur_v = cur_a = None
    cur_d = 0.0
    for b, idxs in enumerate(blocks):
        bd = sum(units[i]["dur"] for i in idxs)
        if len(idxs) == 1:
            bv, ba = units[idxs[0]]["v"], units[idxs[0]]["a"]
        else:
            pairs = "".join(f"[{units[i]['v']}][{units[i]['a']}]" for i in idxs)
            bv, ba = f"bv{b}", f"ba{b}"
            # concat outputs a 1/1000000 timebase; xfade needs both inputs on the frame clock -> re-clock
            fc.append(f"{pairs}concat=n={len(idxs)}:v=1:a=1[{bv}c][{ba}]")
            fc.append(f"[{bv}c]fps={profiles.fps_arg(plan.fps)}[{bv}]")
        if cur_v is None:
            cur_v, cur_a, cur_d = bv, ba, bd
            continue
        tr = units[idxs[0]]["transition"]
        d = tr["duration"]
        fc.append(f"[{cur_v}][{bv}]xfade=transition={tr['type']}:duration={d}:offset={cur_d - d:.6f}[xv{b}]")
        fc.append(f"[{cur_a}][{ba}]acrossfade=d={d}:c1=tri:c2=tri[xa{b}]")
        cur_v, cur_a, cur_d = f"xv{b}", f"xa{b}", cur_d + bd - d
    total = cur_d

    # image / blur overlays (output timeline), then subtitles + text overlays, then fades (fade covers all)
    ov_inputs, ov_fc, cur_v, n_ov = fx.overlay_inputs_and_graph(plan.overlays, cur_v, W, H, total, n_in)
    inputs += ov_inputs
    fc += ov_fc
    v = plan.video
    vf = []
    vf += fx.look_filters(plan.look, W, H)  # film look under text and subtitles
    for ass in (subtitle_ass, text_ass):
        if ass:
            vf.append(subs.subtitles_filter(ass))
    if v.get("fade_in"):
        vf.append(f"fade=t=in:st=0:d={v['fade_in']}")
    if v.get("fade_out"):
        vf.append(f"fade=t=out:st={total - float(v['fade_out']):.6f}:d={v['fade_out']}")
    fc.append(f"[{cur_v}]{','.join(vf) if vf else 'null'}[vout]")

    a = plan.audio
    extra = n_in + n_ov
    if a.get("replace"):
        r = a["replace"]
        inputs += ["-ss", f"{float(r.get('start', 0)):.3f}", "-i", str(r["path"])]
        fc.append(f"[{extra}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                  f"volume={r.get('volume_db', 0)}dB,apad,atrim=0:{total:.6f}[abase]")
        fc.append(f"[{cur_a}]anullsink")  # original audio is discarded but must be consumed
        extra += 1
    elif a.get("voice"):  # speech cleanup on the programme audio
        fc.append(f"[{cur_a}]{','.join(fx.voice_filters(a['voice'])) or 'anull'}[abase]")
    else:
        fc.append(f"[{cur_a}]anull[abase]")
    if a.get("mute"):
        fc.append("[abase]anullsink")
        fc.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{total:.6f}[abase2]")
    else:
        fc.append("[abase]anull[abase2]")
    if a.get("voiceover"):  # narration on top of the programme audio (music ducks under it, see render())
        vo = a["voiceover"]
        inputs += ["-i", str(vo["path"])]
        fc.append(f"[{extra}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                  f"volume={vo.get('volume_db', 0)}dB,adelay={int(float(vo.get('at', 0)) * 1000)}:all=1,apad,"
                  f"atrim=0:{total:.6f}[vo]")
        fc.append("[abase2][vo]amix=inputs=2:duration=first:normalize=0[abase3]")
        extra += 1
    else:
        fc.append("[abase2]anull[abase3]")
    if a.get("music"):
        mu = a["music"]
        loop = ["-stream_loop", "-1"] if mu.get("loop", True) else []
        inputs += [*loop, "-ss", f"{float(mu.get('start', 0)):.3f}", "-i", str(mu["path"])]
        fc.append(f"[{extra}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                  f"volume={mu.get('volume_db', -18)}dB,apad,atrim=0:{total:.6f}[mus]")
        duck = mu.get("duck")
        if duck:  # deterministic gain envelope from speech regions (computed in render())
            expr = fx.duck_expr(mu.get("_regions") or [], duck)
            fc.append(f"[mus]volume=volume='{expr}':eval=frame[musd]")
            fc.append("[abase3][musd]amix=inputs=2:duration=first:normalize=0[amixed]")
        else:
            fc.append("[abase3][mus]amix=inputs=2:duration=first:normalize=0[amixed]")
        extra += 1
    else:
        fc.append("[abase3]anull[amixed]")
    if a.get("sfx"):
        labels = []
        for j, e in enumerate(a["sfx"]):
            inputs += ["-i", str(e["path"])]
            fc.append(f"[{extra}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                      f"volume={e.get('volume_db', 0)}dB,adelay={int(e['at'] * 1000)}:all=1,apad,"
                      f"atrim=0:{total:.6f}[sfx{j}]")
            labels.append(f"[sfx{j}]")
            extra += 1
        fc.append(f"[amixed]{''.join(labels)}amix=inputs={len(labels) + 1}:duration=first:normalize=0[amixed2]")
        fc.append("[amixed2]anull[amixed3]")
    else:
        fc.append("[amixed]anull[amixed3]")
    af = []
    if a.get("fade_in"):
        af.append(f"afade=t=in:st=0:d={a['fade_in']}")
    if a.get("fade_out"):
        af.append(f"afade=t=out:st={total - float(a['fade_out']):.6f}:d={a['fade_out']}")
    fc.append(f"[amixed3]{','.join(af) if af else 'anull'}[aout]")
    return inputs, ";\n".join(fc), total, W, H


def measure_loudness(path, log) -> dict:
    res = ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", str(path), "-vn",
                      "-af", "loudnorm=print_format=json", "-f", "null", "-"], log=log)
    m = _LN_JSON.findall(res.stderr)
    if not m:
        raise ffmpeg.FFmpegError("Could not read loudnorm measurement")
    return json.loads(m[-1])


def loudnorm_filter(target: float, measured: dict, tp: float = -1.5, lra: float = 11.0) -> str:
    """Reach the loudness target with plain gain when the peaks allow it (loudnorm linear, two-pass).
    When the needed gain would push true peaks above `tp`, apply the gain and catch the few peaks with a
    limiter instead (loudnorm would silently stop short of the target in that case)."""
    gain = target - float(measured["input_i"])
    if float(measured["input_tp"]) + gain <= tp:
        return (f"loudnorm=I={target}:TP={tp}:LRA={lra}:measured_I={measured['input_i']}:"
                f"measured_TP={measured['input_tp']}:measured_LRA={measured['input_lra']}:"
                f"measured_thresh={measured['input_thresh']}:offset={measured['target_offset']}:linear=true")
    ceiling = 10 ** ((tp - 0.5) / 20)  # 0.5 dB margin for inter-sample peaks
    return (f"aresample=192000,volume={gain:.2f}dB,"
            f"alimiter=limit={ceiling:.4f}:attack=2:release=60:level=0,aresample=48000")


def fit_loudness(mux, measured: dict, target: float, tmp: Path, out: Path, tp: float = -1.5) -> None:
    """mux(af_args, path) writes the output with the given audio filter. With the limiter path, limiting
    lowers loudness a little, so measure and correct the gain (at most twice) before publishing to `out`."""
    from .qc import loudness
    f = loudnorm_filter(target, measured, tp)
    mux(["-af", f + ",aresample=48000"], tmp)
    if not f.startswith("loudnorm"):
        for _ in range(2):
            got = loudness(tmp)["integrated_lufs"]
            if got is None or abs(got - target) <= 0.4:
                break
            measured = {**measured, "input_i": str(float(measured["input_i"]) - (target - got))}
            mux(["-af", loudnorm_filter(target, measured, tp) + ",aresample=48000"], tmp)
    os.replace(tmp, out)


def check_disk_space(project: Project, plan: Plan, seconds: float) -> None:
    """Refuse to start when the drive clearly cannot hold intermediate + output (PCM audio + video)."""
    mb = plan.profile["video"].get("max_bitrate") or "40M"
    vbps = float(mb.rstrip("MmKk")) * (1e6 if mb[-1] in "Mm" else 1e3)
    if plan.profile["video"]["codec"] == "prores":
        vbps = 220e6 * (plan.width * plan.height) / (1920 * 1080)
    need = seconds * (vbps * 2 + 1.6e6) / 8 + 300e6  # stage1 + output + PCM + margin
    free = shutil.disk_usage(project.dir).free
    if free < need:
        raise StudioError(f"Not enough disk space: about {need / 1e9:.1f} GB needed, {free / 1e9:.1f} GB free "
                          f"on the project drive. Free space (e.g. `studio clean`) and retry.")


def render(project: Project, plan: Plan, *, encoder: str, preview: bool = False, keep_intermediate: bool = False) -> dict:
    prof = plan.profile
    ext = prof["container"]
    if preview:
        out = project.out_path("renders", f"{plan.name}_preview.{ext}")
    else:
        out = project.out_path("output", f"{plan.name}.{ext}")
    W, H = out_size(plan, preview)
    notes: list[str] = []
    sub_ass = sub_srt = None
    sd = plan.subtitles
    if sd:
        cues = subs.remap(subs.load_cues(sd["path"]), plan.segments, sd["media"])
        if not cues:
            raise StudioError("Subtitles: no cue falls inside the kept segments")
        sub_srt = subs.save(cues, project.out_path(out.parent.name, f"{out.stem}.srt"))  # sidecar deliverable, output timeline
        st = sd.get("style") or {}
        if sd.get("burn", True) and st.get("animation"):  # word-by-word captions
            src = subs.load_cues(sd["path"])
            wl = subs.cue_words(src, subs.transcript_words(project, sd["media"], sd.get("transcript_language")))
            if st.get("words_per_cue"):
                src, wl = subs.rechunk(src, wl, int(st["words_per_cue"]))
            items = subs.remap_words(src, wl, plan.segments, sd["media"])
            sub_ass = subs.write_ass_animated(items, project.out_path("intermediates", f"{plan.name}_subs.ass"),
                                              W, H, st)
        elif sd.get("burn", True):
            sub_ass = subs.write_ass(cues, project.out_path("intermediates", f"{plan.name}_subs.ass"), W, H, st)
    mu = plan.audio.get("music")
    if mu and mu.get("duck") and "_regions" not in mu:
        mu["_regions"] = fx.speech_regions(project, plan, mu["duck"])
        if plan.audio.get("voiceover"):
            from .ops import merge_ranges
            mu["_regions"] = merge_ranges(mu["_regions"] + fx.file_speech_regions(
                plan.audio["voiceover"], mu["duck"], plan.duration), mu["duck"]["gap"])
    for s in plan.segments:  # two-pass stabilization: analysis first (cached)
        if s.stabilize and s.trf is None:
            s.trf = fx.stabilize_pass(project, s.path, s.start, s.end, s.stabilize)
    if plan.reframe["mode"] == "smart":
        from . import reframe as _rf
        rf = plan.reframe
        for s in plan.segments:
            if s.track is None:
                tr = _rf.analyze(project, s.path, s.start, s.end, fps=float(rf.get("sample_fps", 5)),
                                 subject=rf.get("subject", "auto"))
                s.track = _rf.path(tr, smooth=float(rf.get("smooth", 0.8)), deadzone=float(rf.get("deadzone", 0.05)),
                                   speed=s.speed)
                notes.append(f"smart reframe {s.media} {s.start:.1f}-{s.end:.1f}s: {tr['faces']}/"
                             f"{len(tr['samples'])} samples with a face, {len(s.track['x'])} keyframes")
    text_ass = None
    if any(o["type"] == "text" for o in plan.overlays):
        text_ass = fx.write_text_ass(plan.overlays, project.out_path("intermediates", f"{plan.name}_text.ass"),
                                     W, H, plan.duration)
    from . import caps
    use_hw = caps.hw_decode() == "cuda"
    inputs, graph, total, W, H = build_graph(plan, preview=preview, subtitle_ass=sub_ass, text_ass=text_ass,
                                             hw_decode=use_hw)
    # MOV keeps exact frame timestamps (MKV's 1 ms timebase makes 29.97/30 fps output VFR); VP9 needs MKV
    s1_ext = "mkv" if prof["video"]["codec"] == "vp9" else "mov"
    stage1 = project.out_path("intermediates", f"{plan.name}_stage1.{s1_ext}")
    graph_file = project.out_path("intermediates", f"{plan.name}_graph.txt")
    graph_file.write_text(graph + "\n", encoding="utf-8")

    check_disk_space(project, plan, total)

    def stage1_encode(enc: str, inp: list[str]) -> None:
        ffmpeg.run_progress(["ffmpeg", "-hide_banner", "-nostdin", "-y", *inp,  # -y: our own stage1 temp file
                             "-/filter_complex", str(graph_file),
                             "-map", "[vout]", "-map", "[aout]", *profiles.video_args(prof, enc, preview=preview),
                             "-c:a", "pcm_s16le", "-ar", "48000", "-t", f"{total:.6f}", str(stage1)],
                            duration=total, label=f"render {plan.name} ({enc})", log=project.log)

    sw_inputs = [x for i, x in enumerate(inputs)
                 if not (x == "-hwaccel" or (i and inputs[i - 1] == "-hwaccel"))]
    try:
        try:
            try:
                stage1_encode(encoder, inputs)
            except ffmpeg.FFmpegError as e:
                if sw_inputs == inputs:
                    raise
                notes.append(f"GPU decoding failed ({str(e).splitlines()[-1][:120]}); decoded on the CPU")
                print("  WARNING: GPU decoding failed, retrying with CPU decoding", file=sys.stderr, flush=True)
                stage1_encode(encoder, sw_inputs)
        except ffmpeg.FFmpegError as e:
            cpu = profiles.CPU_ENCODER[prof["video"]["codec"]]
            if encoder == cpu:
                raise
            # GPU encoders can fail at runtime (driver update, VRAM full, session limit): retry on the CPU
            notes.append(f"{encoder} failed ({str(e).splitlines()[-1][:160]}); re-rendered with {cpu}")
            print(f"  WARNING: {encoder} failed, retrying with {cpu}", file=sys.stderr, flush=True)
            encoder = cpu
            stage1_encode(encoder, sw_inputs)
    except BaseException:
        stage1.unlink(missing_ok=True)  # never leave a partial intermediate behind (also on Ctrl+C)
        raise

    target = plan.audio.get("normalize")
    measured = None
    if target is not None and not plan.audio.get("mute"):
        measured = measure_loudness(stage1, project.log)
        if measured["input_i"] in ("-inf", "inf") or float(measured["input_i"]) <= -70:
            measured = None  # silence: nothing to normalize
    tag = ["-tag:v", "hvc1"] if encoder in ("libx265", "hevc_nvenc", "hevc_qsv") and ext in ("mp4", "mov") else []
    sub_in, sub_map = [], []
    embed = bool(sd and sd.get("embed"))
    if embed:
        scodec = {"mp4": "mov_text", "mov": "mov_text", "webm": "webvtt"}.get(ext, "srt")
        lang = sd.get("language", "und")
        sub_in = ["-i", str(sub_srt)]
        sub_map = ["-map", "1:0", "-c:s", scodec, "-metadata:s:s:0", f"language={lang}"]
    def mux(af: list[str], dst: Path) -> None:
        ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", str(stage1), *sub_in,
                    "-map", "0:v:0", "-map", "0:a:0", *sub_map, "-c:v", "copy", *tag, *af,
                    *profiles.audio_args(prof), *profiles.container_args(prof), str(dst)], log=project.log)

    # the output appears only when complete: mux into a temp file, then an atomic rename
    tmp_out = project.out_path("intermediates", f"{plan.name}_mux.{ext}")
    try:
        if measured:  # -y only ever touches our own temp file in intermediates/
            fit_loudness(mux, measured, float(target), tmp_out, out)
        else:
            mux([], tmp_out)
            os.replace(tmp_out, out)
    finally:
        tmp_out.unlink(missing_ok=True)
        if not keep_intermediate:
            stage1.unlink(missing_ok=True)  # our own temp file inside intermediates/

    expect = {"duration": total, "width": W, "height": H, "fps": plan.fps, "codec": profiles.CODEC_NAMES[prof["video"]["codec"]], "audio": True,
              "subtitles": True if embed else None,
              "loudness": None if preview or target is None or plan.audio.get("mute") else float(target)}
    report = check(project, out, expect)
    from .review import timeline_of
    report.update({"plan": plan.name, "encoder": encoder, "preview": preview, "notes": notes,
                   "measured_input_loudness": measured["input_i"] if measured else None,
                   "subtitles_sidecar": str(sub_srt) if sub_srt else None,
                   "timeline": timeline_of(project, plan)})
    out.with_name(out.name + ".qc.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    project.record("render", plan=plan.name, output=str(out.relative_to(project.dir)), encoder=encoder,
                   preview=preview, qc="pass" if report["pass"] else "FAIL")
    return report
