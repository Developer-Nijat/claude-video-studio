"""Phase 5 tests: Remotion compositions, alpha overlays in edit plans, plus regressions found in Phase 5
(xfade after a concat block, full-range composition output, limiter-based loudness).
Run: uv run python -m unittest tests.test_phase5 -v   (renders with Remotion: ~1-2 minutes)
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

TMP = tempfile.mkdtemp(prefix="studio_p5_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import compose, ffmpeg, ops, profiles, qc, render  # noqa: E402
from studio import plan as P  # noqa: E402
from studio.analyze import summarize  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402

FX = Path(TMP) / "_fx"


def frame(path: Path, t: float, w: int, h: int) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(t), "-i", str(path), "-frames:v", "1",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(np.float32)


def setUpModule():
    global PRJ
    FX.mkdir(parents=True, exist_ok=True)
    make(FX / "a.mp4", 640, 360)
    PRJ = Project.create("p5")
    PRJ.import_media(FX / "a.mp4", media_id="a")
    Image.new("RGBA", (300, 150), (232, 181, 58, 255)).save(PRJ.dir / "assets" / "logo.png")


SMALL = {"width": 640, "height": 360, "fps": 30}


class TestValidation(unittest.TestCase):
    def test_errors(self):
        bad = [
            {"scenes": []},
            {"scenes": [{"type": "hologram", "duration": 2}]},
            {"scenes": [{"type": "title", "duration": 2}]},                       # missing title
            {"scenes": [{"type": "title", "title": "x", "duration": 0}]},
            {"scenes": [{"type": "logo", "file": "../../etc/x.png", "duration": 2}]},
            {"scenes": [{"type": "logo", "file": "assets/nope.png", "duration": 2}]},
            {"scenes": [{"type": "chart", "data": [{"label": "a"}], "duration": 2}]},
            {"scenes": [{"type": "text", "text": "a", "duration": 1},
                        {"type": "text", "text": "b", "duration": 2, "transition": {"type": "fade", "duration": 1.5}}]},
            {"format": "3:2", "scenes": [{"type": "text", "text": "a", "duration": 1}]},
        ]
        for spec in bad:
            with self.subTest(spec=spec), self.assertRaises(StudioError):
                compose.validate(PRJ, spec)

    def test_oc_diagram_shapes(self):
        ok_flow = {"type": "ocFlow", "title": "t", "ai": {"label": "AI"}, "operator": {"label": "Op"}, "duration": 2}
        compose.validate(PRJ, {"scenes": [ok_flow]})
        bad = [
            {"type": "ocLifecycle", "title": "t", "steps": ["Yeni"], "duration": 2},
            {"type": "ocHandoff", "title": "t", "message": "m", "rules": "Açar söz", "operator": {"label": "Op"}, "duration": 2},
            {"type": "ocHandoff", "title": "t", "message": "m", "rules": [{"detail": "x"}], "operator": {"label": "Op"}, "duration": 2},
            {"type": "oc360", "title": "t", "name": "n", "nodes": {"label": "a"}, "duration": 2},
            {"type": "oc360", "title": "t", "name": "n", "nodes": [{"label": "a", "icon": "rocket"}], "duration": 2},
            {**ok_flow, "ai": "AI bot"},
            {**ok_flow, "operator": {"sub": "x"}},
            {**ok_flow, "channels": ["whatsapp", "sms"]},
        ]
        for sc in bad:
            with self.subTest(sc=sc), self.assertRaises(StudioError):
                compose.validate(PRJ, {"scenes": [sc]})

    def test_em_route_shapes(self):
        rail = {"stops": ["Panel", "Profil"], "at": 1, "from": 0}
        ok = [
            {"type": "emOpen", "lines": ["a", "b"], "rail": {"stops": ["Panel"], "at": -1}, "duration": 2},
            {"type": "emSplit", "title": "t", "from": "Gross", "parts": ["Vergi"], "tray": "x", "to": "Net", "rail": rail, "duration": 2},
            {"type": "emSteps", "title": "t", "source": "s", "items": ["a"], "steps": ["a", "b"], "results": ["r"], "duration": 2},
            {"type": "emWord", "words": ["a"], "duration": 2},
            {"type": "emEnd", "name": "n", "rail": rail, "duration": 2},
        ]
        compose.validate(PRJ, {"scenes": ok})
        bad = [
            {**ok[0], "lines": "one line"},
            {**ok[0], "lines": ["a", 2]},
            {**ok[0], "rail": {"stops": [], "at": 0}},
            {**ok[0], "rail": {"stops": ["Panel"], "at": 1}},
            {**ok[0], "rail": {"stops": ["Panel"], "at": 0, "from": 3}},
            {**ok[0], "rail": ["Panel"]},
            {**ok[1], "parts": [{"label": "Vergi"}]},
            {**ok[2], "steps": ["only one"]},
            {**ok[2], "results": "r"},
            {**ok[3], "words": [""]},
            {"type": "emScreen", "file": "assets/nope.mp4", "title": "t", "duration": 2},
            {"type": "emScreen", "file": "assets/logo.png", "title": "t", "notes": "n", "duration": 2},
            {"type": "emScreen", "file": "assets/logo.png", "title": "t", "side": "top", "duration": 2},
        ]
        screen = {"type": "emScreen", "file": "assets/logo.png", "title": "t", "duration": 2}
        compose.validate(PRJ, {"scenes": [{**screen, "aspect": 1.78, "parts": [{"start": 1, "duration": 1.5, "rate": 2}]}]})
        bad += [
            {**ok[0], "rail": {"stops": ["Panel"], "at": None}},
            {**ok[0], "rail": {"stops": ["Panel", "Profil"], "at": 1, "from": -1}},
            {**ok[0], "subtitle": {"az": "x"}},
            {**ok[1], "title": {"az": "x"}},
            {**ok[1], "parts": [str(i) for i in range(9)]},
            {**ok[3], "words": [str(i) for i in range(7)]},
            {**screen, "aspect": 0},
            {**screen, "aspect": "16:9"},
            {**screen, "aspect": 2.6},
            {**screen, "parts": [{"start": 1}]},
            {**screen, "parts": [{"start": 1, "duration": 2, "rate": 0}]},
            {**screen, "parts": "ab"},
        ]
        for sc in bad:
            with self.subTest(sc=sc), self.assertRaises(StudioError):
                compose.validate(PRJ, {"scenes": [sc]})
        # The layouts are built for a landscape frame: a vertical spec must be refused, not drawn wrong.
        with self.assertRaises(StudioError):
            compose.validate(PRJ, {"format": "9:16", "scenes": [ok[3]]})

    def test_control_room_shapes(self):
        ok = [
            {"type": "crHook", "title": "t", "emphasis": ["t"], "duration": 2},
            {"type": "crAiCall", "title": "t", "customer": "c", "facts": [{"label": "a", "value": "b", "tone": "good"}], "duration": 2},
            {"type": "crOutcomes", "title": "t", "source": "AI", "items": [{"label": "a"}, {"label": "b", "tone": "bad"}], "duration": 2},
            {"type": "crFlow", "title": "t", "stages": [{"label": "a"}, {"label": "b"}], "links": [{"label": "R1"}], "duration": 2},
            {"type": "crStats", "title": "t", "items": [{"value": 61.3, "decimals": 1, "label": "x"}], "duration": 2},
            {"type": "crTypes", "title": "t", "items": [{"label": "a", "icon": "ai"}], "duration": 2},
            {"type": "crFunnel", "title": "t", "items": [{"label": "a", "value": 10}, {"label": "b", "value": 5}], "duration": 2},
            {"type": "crEnd", "name": "Acme", "logo": "assets/logo.png", "duration": 2},
            {"type": "crScreen", "file": "assets/logo.png", "title": "t", "points": ["a"], "duration": 2},
        ]
        compose.validate(PRJ, {"scenes": ok})
        bad = [
            {**ok[0], "emphasis": "t"},
            {**ok[1], "facts": "x"},
            {**ok[1], "facts": [{"label": "a"}]},
            {**ok[1], "facts": [{"label": "a", "value": "b", "tone": "pink"}]},
            {**ok[2], "items": [{"label": "a"}]},
            {**ok[2], "items": [{"label": str(i)} for i in range(7)]},
            {**ok[3], "stages": [{"label": "a"}]},
            {**ok[3], "links": [{"label": "R1"}, {"label": "R2"}]},
            {**ok[4], "items": [{"value": "61%", "label": "x"}]},
            {**ok[4], "items": [{"value": 1, "label": "x"}] * 7},
            {**ok[5], "items": [{"label": "a", "icon": "rocket"}]},
            {**ok[6], "items": [{"label": "a", "value": -1}]},
            {**ok[7], "logo": "assets/nope.png"},
            {**ok[8], "side": "top"},
            {**ok[8], "points": "a"},
            {**ok[8], "aspect": 3},
            {**ok[8], "points": ["a", "b", "c", "d", "e"]},
            {**ok[0], "title": 2025},
            {**ok[1], "summary": 5},
            {**ok[1], "seconds": "120"},
            {**ok[4], "items": [{"value": 1, "decimals": 200, "label": "x"}]},
            {**ok[4], "items": [{"value": 1, "suffix": 5, "label": "x"}]},
            {**ok[6], "aside": {"value": 3}},
            {**ok[2], "items": [{"label": "a", "value": 2}, {"label": "b"}]},
        ]
        for sc in bad:
            with self.subTest(sc=sc), self.assertRaises(StudioError):
                compose.validate(PRJ, {"scenes": [sc]})
        with self.assertRaises(StudioError):
            compose.validate(PRJ, {"format": "9:16", "scenes": [ok[0]]})

    def test_control_room_demo_shapes(self):
        ok = [
            {"type": "crProgressive", "title": "t", "operators": [{"label": "Aysel"}, {"label": "Fuad"}], "lines": 12,
             "labels": {"busy": "Məşğul"}, "counter": "12 zəng", "duration": 2},
            {"type": "crBroadcast", "title": "t", "message": "Hörmətli müştəri", "count": 1240, "countLabel": "x", "tag": "Operator: 0", "duration": 2},
            {"type": "crStatusLimits", "title": "t", "statuses": [{"label": "Hazır", "tone": "good", "minutes": 40}, {"label": "Fasilə", "tone": "warn"}],
             "limit": {"label": "Fasilə", "minutes": 15}, "approval": {"label": "Nahar", "by": "Menecer təsdiqi"}, "duration": 2},
            {"type": "crScreen", "file": "assets/logo.png", "title": "t", "layout": "wide", "brand": "Acme CRM",
             "chapter": {"index": "02", "title": "Borc yığımı", "sub": "s", "ai": False}, "duration": 2},
        ]
        compose.validate(PRJ, {"scenes": ok})
        bad = [
            {k: v for k, v in ok[0].items() if k != "operators"},
            {**ok[0], "operators": [{"label": str(i)} for i in range(7)]},
            {**ok[0], "lines": 30},
            {**ok[0], "lines": 8.5},
            {**ok[0], "labels": {"ringing": "x"}},
            {**ok[0], "labels": {"busy": 3}},
            {**ok[1], "count": "1240"},
            {**ok[1], "count": -1},
            {**ok[1], "message": 5},
            {**ok[2], "statuses": [{"label": "Hazır"}]},
            {**ok[2], "statuses": [{"label": "a", "minutes": 0}, {"label": "b"}]},
            {**ok[2], "statuses": [{"label": "a", "tone": "pink"}, {"label": "b"}]},
            {**ok[2], "limit": {"label": "Fasilə"}},
            {**ok[2], "limit": {"label": "Fasilə", "minutes": 15, "toast": 1}},
            {**ok[2], "approval": {"label": "Nahar"}},
            {**ok[3], "layout": "huge"},
            {**ok[3], "brand": 7},
            {**ok[3], "chapter": {"index": "02"}},
            {**ok[3], "chapter": {"index": "02", "title": "x", "ai": "yes"}},
            {**ok[1], "chapter": "Borc"},
        ]
        for sc in bad:
            with self.subTest(sc=sc), self.assertRaises(StudioError):
                compose.validate(PRJ, {"scenes": [sc]})

    def test_call_track_shapes(self):
        strip = {"tracks": [{"label": "Ekran 1", "kind": "screen"}, {"label": "Mikrofon", "kind": "mic"}], "from": 0, "to": 8}
        ok = [
            {"type": "ctHook", "lines": ["a", "b"], "switchAt": 1.2, "duration": 3},
            {"type": "ctName", "name": "Acme Recorder", "tagline": "t", "strip": strip, "duration": 2},
            {"type": "ctScreen", "file": "assets/logo.png", "title": "t", "badge": [{"at": 0, "text": "Recording"}], "strip": strip, "duration": 2},
            {"type": "ctSources", "title": "t", "sources": [{"label": "a", "kind": "screen"}, {"label": "b", "kind": "system"}],
             "result": {"label": "r"}, "duration": 2},
            {"type": "ctHold", "title": "t", "tracks": strip["tracks"], "switches": ["Ekran", "Səs"], "holdLabel": "Gözləmə",
             "modes": [{"label": "a", "keep": "all"}, {"label": "b", "keep": "none", "badge": "On hold"}], "duration": 4},
            {"type": "ctBadge", "title": "t", "file": "assets/logo.png", "left": "a", "right": "b",
             "badge": [{"at": 0, "text": "Recording"}, {"at": 1, "text": "On hold", "hold": True}], "duration": 2},
            {"type": "ctOutage", "title": "t", "title2": "u", "pc": "PC", "server": "Server", "labels": {"queue": "q"},
             "offAt": 1, "backAt": 2.5, "duration": 6},
            {"type": "ctWords", "items": ["a", "b"], "duration": 2},
            {"type": "ctEnd", "name": "Acme", "logo": "assets/logo.png", "duration": 2},
        ]
        compose.validate(PRJ, {"scenes": ok})
        compose.validate(PRJ, {"format": "9:16", "scenes": ok})
        bad = [
            {**ok[0], "lines": ["a"]},
            {**ok[0], "switchAt": 3},
            {**ok[1], "strip": {"tracks": [], "from": 0, "to": 1}},
            {**ok[1], "strip": {**strip, "to": -1}},
            {**ok[1], "strip": {**strip, "tracks": [{"label": "a", "kind": "camera"}]}},
            {**ok[1], "strip": {**strip, "hold": {"from": 2, "to": 1, "keep": "all"}}},
            {**ok[1], "strip": {**strip, "hold": {"from": 1, "to": 2, "keep": "half"}}},
            {**ok[2], "badge": [{"text": "x"}]},
            {**ok[2], "layout": "huge"},
            {**ok[2], "aspect": 9},
            {**ok[2], "parts": [{"start": 0}]},
            {**ok[3], "sources": [{"label": "a", "kind": "screen"}]},
            {**ok[3], "result": "r"},
            {**ok[4], "modes": [{"label": "a", "keep": "maybe"}]},
            {**ok[4], "switches": ["Ekran"]},
            {**ok[6], "offAt": 3},
            {**ok[6], "backAt": 9},
            {**ok[6], "backAt": 1.2},                      # too short to show the outage
            {**ok[6], "backAt": 5},                        # the files would not arrive before the end
            {**ok[4], "duration": 1},
            {**ok[7], "duration": 1},
            {**ok[2], "rate": 0},
            {**ok[2], "start": -1},
            {**ok[1], "strip": {**strip, "hold": {"from": 1, "to": 2, "keep": []}}},
            {**ok[1], "strip": {**strip, "tracks": [{"label": "a", "kind": {}}]}},
            {**ok[6], "labels": {"queue": 4}},
            {**ok[7], "items": "a"},
            {**ok[8], "logo": "assets/nope.png"},
            {**ok[8], "name": 5},
        ]
        for sc in bad:
            with self.subTest(sc=sc), self.assertRaises(StudioError):
                compose.validate(PRJ, {"scenes": [sc]})

        with self.assertRaises(StudioError):
            compose.validate(PRJ, {"format": "4:5", "scenes": [ok[0]]})
        compose.validate(PRJ, {"scenes": [{**ok[6], "duration": "6"}]})  # numbers as text work as in other scenes

    def test_formats_and_duration(self):
        s = compose.validate(PRJ, {"format": "9:16", "scenes": [
            {"type": "text", "text": "a", "duration": 2},
            {"type": "text", "text": "b", "duration": 3, "transition": {"type": "slide", "duration": 0.5}}]})
        self.assertEqual((s["width"], s["height"]), (1080, 1920))
        self.assertAlmostEqual(compose.total_seconds(s), 4.5)


class TestRender(unittest.TestCase):
    def test_still_and_opaque_render(self):
        spec = compose.validate(PRJ, {"name": "intro", **SMALL, "scenes": [
            {"type": "title", "title": "Bələdçi", "subtitle": "Şəki, Gəncə", "duration": 1.5},
            {"type": "chart", "data": [{"label": "A", "value": 3}, {"label": "B", "value": 5}], "duration": 1.5,
             "transition": {"type": "fade", "duration": 0.5}},
            {"type": "logo", "file": "assets/logo.png", "duration": 1.0, "transition": {"type": "wipe", "duration": 0.3}}]})
        still = compose.stills(PRJ, spec, [1.0])[0]
        with Image.open(still) as im:
            self.assertEqual(im.size, (640, 360))
        rep = compose.render(PRJ, spec)
        self.assertTrue(rep["pass"], rep["checks"])
        v = rep["metadata"]["video"]
        self.assertEqual(v["pix_fmt"], "yuv420p")                # regression: was yuvj420p (full range)
        self.assertAlmostEqual(rep["metadata"]["duration"], 3.2, delta=0.05)
        # logo scene at the end: the gold logo colour is in the centre of the frame
        c = frame(Path(rep["output"]), 3.0, 640, 360)[150:210, 290:350].mean(axis=(0, 1))
        self.assertGreater(c[0], 180)
        self.assertGreater(c[1], 130)
        self.assertLess(c[2], 110)

    def test_transparent_overlay_in_plan(self):
        spec = compose.validate(PRJ, {"name": "lt", **SMALL, "transparent": True, "scenes": [
            {"type": "lowerThird", "name": "Atlas", "role": "Bütün rayonlar", "duration": 2.5}]})
        rep = compose.render(PRJ, spec)
        self.assertTrue(rep["pass"], rep["checks"])
        self.assertTrue(rep["metadata"]["video"]["pix_fmt"].startswith("yuva"))
        rel = Path(rep["output"]).relative_to(PRJ.dir).as_posix()
        base = {"version": 1, "profile": "source", "segments": [{"media": "a", "start": 4.5, "end": 7.5}]}
        r0 = render.render(PRJ, P.build(PRJ, {**base, "name": "nolt"}), encoder="libx264")
        r1 = render.render(PRJ, P.build(PRJ, {**base, "name": "withlt",
                                              "overlays": [{"type": "video", "file": rel, "start": 0.5}]}),
                           encoder="libx264")
        self.assertTrue(r1["pass"], qc.format_report(r1))
        a0, a1 = frame(Path(r0["output"]), 1.8, 640, 360), frame(Path(r1["output"]), 1.8, 640, 360)
        changed = (np.abs(a1[200:360, 0:320] - a0[200:360, 0:320]).max(axis=2) > 40).mean()
        self.assertGreater(changed, 0.08, f"only {changed:.1%} of the lower-left area changed")  # lower third drawn
        self.assertLess(np.abs(a1[20:150, 350:620] - a0[20:150, 350:620]).mean(), 2)    # rest untouched (alpha)
        b0, b1 = frame(Path(r0["output"]), 0.2, 640, 360), frame(Path(r1["output"]), 0.2, 640, 360)
        self.assertLess(np.abs(b1 - b0).mean(), 2)                                         # not visible before start


class TestRegressions(unittest.TestCase):
    def test_xfade_after_concat_block(self):
        data = {"version": 1, "name": "blockfade", "profile": "source", "segments": [
            {"media": "a", "start": 0, "end": 2}, {"media": "a", "start": 2.5, "end": 4},
            {"media": "a", "start": 5, "end": 8, "transition": {"type": "fade", "duration": 0.5}}]}
        rep = render.render(PRJ, P.build(PRJ, data), encoder="libx264")
        self.assertTrue(rep["pass"], qc.format_report(rep))
        self.assertAlmostEqual(rep["metadata"]["duration"], 6.0, delta=0.07)

    def test_peaky_audio_reaches_target(self):
        # quiet tone with loud clicks: plain gain would clip, the limiter path must still reach -14 LUFS
        src = FX / "peaky.mp4"
        ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=gray:s=320x180:r=30:d=8",
                    "-f", "lavfi", "-i", "aevalsrc=0.02*sin(2*PI*300*t)+0.9*lt(mod(t\\,0.5)\\,0.003):s=48000:d=8",
                    "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-c:a", "aac", "-shortest", str(src)])
        m = PRJ.import_media(src, media_id="peaky")
        out, measured = ops.normalize(PRJ, m, -14)
        self.assertGreater(float(measured["input_tp"]) + (-14 - float(measured["input_i"])), -1.5)  # limiter needed
        ld = qc.loudness(Path(out))
        self.assertAlmostEqual(ld["integrated_lufs"], -14, delta=0.5)
        self.assertLess(ld["true_peak_dbfs"], -1.0)


if __name__ == "__main__":
    unittest.main()
