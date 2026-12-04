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
