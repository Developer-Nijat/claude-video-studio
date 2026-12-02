"""Phase 4 tests: color/LUT, overlays (image, text, blur), stabilization, ducking, sfx, templates, batch.
Effects are verified by measuring pixels / audio of the rendered output, not just by QC.
Run: uv run python -m unittest tests.test_phase4 -v
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

TMP = tempfile.mkdtemp(prefix="studio_p4_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import fx, profiles, qc, render, templates  # noqa: E402
from studio import plan as P  # noqa: E402
from studio.cli import main  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402

FX = Path(TMP) / "_fx"
HAS_SAPI = os.name == "nt" and shutil.which("powershell") is not None


def ff(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)


def frame(path: Path, t: float, w: int, h: int) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(t), "-i", str(path), "-frames:v", "1",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(np.float32)


def band_rms(path: Path, start: float, dur: float, freq: int = 6000) -> float:
    p = subprocess.run(["ffmpeg", "-hide_banner", "-ss", str(start), "-t", str(dur), "-i", str(path), "-vn", "-af",
                        f"bandpass=f={freq}:width_type=h:w=300,astats", "-f", "null", "-"],
                       capture_output=True, text=True)
    vals = re.findall(r"RMS level dB:\s*(-?[\d.]+|-inf)", p.stderr)
    return -120.0 if not vals or vals[-1] == "-inf" else float(vals[-1])


def shift_series(path: Path, n: int = 40) -> float:
    """Mean frame-to-frame global translation (pixels) via phase correlation on grayscale frames."""
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-vf", "scale=160:100,format=gray",
                          "-frames:v", str(n), "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    fr = np.frombuffer(raw, np.uint8).reshape(-1, 100, 160).astype(np.float32)
    shifts = []
    for a, b in zip(fr, fr[1:]):
        A, B = np.fft.fft2(a - a.mean()), np.fft.fft2(b - b.mean())
        R = A * np.conj(B)
        r = np.abs(np.fft.ifft2(R / (np.abs(R) + 1e-9)))
        y, x = np.unravel_index(np.argmax(r), r.shape)
        y = y - 100 if y > 50 else y
        x = x - 160 if x > 80 else x
        shifts.append(np.hypot(x, y))
    return float(np.mean(shifts))


def go(data: dict) -> dict:
    pl = P.build(PRJ, data)
    rep = render.render(PRJ, pl, encoder=profiles.resolve_encoder(pl.profile, None))
    assert rep["pass"], qc.format_report(rep)
    return rep


def setUpModule():
    global PRJ
    FX.mkdir(parents=True, exist_ok=True)
    make(FX / "a.mp4", 640, 360)
    # textured image with hand-shake jitter (6-11 Hz). Test patterns with repeating bars are ambiguous for
    # motion estimation, so a random texture stands in for real footage.
    rng = np.random.default_rng(7)
    tex = Image.fromarray((rng.random((240, 360, 3)) * 255).astype("uint8")).resize((720, 480), Image.BICUBIC)
    tex.save(FX / "tex.png")
    ff("-loop", "1", "-i", FX / "tex.png", "-t", "4", "-r", "30", "-vf",
       "crop=640:400:40+16*sin(t*41)+9*sin(t*67):40+13*cos(t*47)+7*sin(t*73),format=yuv420p",
       "-c:v", "libx264", FX / "shaky.mp4")
    ff("-f", "lavfi", "-i", "sine=f=6000:d=30", "-af", "volume=0.5", FX / "music6k.wav")
    ff("-f", "lavfi", "-i", "sine=f=6000:d=0.3", FX / "ding.wav")
    PRJ = Project.create("p4")
    PRJ.import_media(FX / "a.mp4", media_id="a")
    PRJ.import_media(FX / "shaky.mp4", media_id="shaky")
    assets = PRJ.dir / "assets"
    Image.new("RGBA", (200, 100), (255, 0, 0, 255)).save(assets / "red.png")
    lut = ["LUT_3D_SIZE 2"] + ["0.0 0.0 1.0"] * 8  # everything -> pure blue
    (assets / "blue.cube").write_text("\n".join(lut) + "\n")
    for n in ("music6k.wav", "ding.wav"):
        shutil.copy(FX / n, assets / n)


class TestUnits(unittest.TestCase):
    def test_positions(self):
        self.assertEqual(fx._xy("top-right", 10), ("W-w-10", "10"))
        self.assertEqual(fx._xy("bottom-left", 5), ("5", "H-h-5"))
        self.assertEqual(fx._xy("center", 5), ("(W-w)/2", "(H-h)/2"))
        self.assertEqual(fx._xy("left", 5), ("5", "(H-h)/2"))

    def test_color_filters(self):
        f = fx.color_filters({"brightness": 0.1, "saturation": 1.2, "temperature": 5000, "denoise": 0.5, "sharpen": 1})
        self.assertTrue(f[0].startswith("hqdn3d") and f[-1].startswith("unsharp"))
        self.assertIn("eq=brightness=0.1:saturation=1.2", f)
        self.assertIn("colortemperature=temperature=5000", f)

    def test_validation(self):
        base = {"version": 1, "profile": "source", "segments": [{"media": "a", "end": 4}]}
        bad = [
            {"overlays": [{"type": "sticker"}]},
            {"overlays": [{"type": "image", "file": "assets/missing.png"}]},
            {"overlays": [{"type": "image", "file": "assets/red.png", "position": "upper"}]},
            {"overlays": [{"type": "text", "text": "  "}]},
            {"overlays": [{"type": "blur", "x": 0.9, "y": 0, "w": 0.5, "h": 0.1}]},
            {"overlays": [{"type": "text", "text": "x", "start": 10}]},
            {"color": {"saturation": 9}},
            {"color": {"vibe": 1}},
            {"color": {"lut": "assets/red.png"}},
            {"segments": [{"media": "a", "end": 4, "stabilize": {"zoom": 99}}]},
            {"audio": {"sfx": [{"file": "assets/nope.wav", "at": 1}]}},
        ]
        for extra in bad:
            with self.subTest(extra=extra), self.assertRaises(StudioError):
                P.build(PRJ, {**base, **extra})
        pl = P.build(PRJ, {**base, "overlays": [{"type": "image", "file": "assets/missing.png", "optional": True}]})
        self.assertEqual(pl.overlays, [])
        self.assertTrue(any("skipped" in w for w in pl.warnings))

    def test_template_substitution(self):
        tpl = templates.load("shorts-branded")
        data, _ = templates.build_plan(PRJ, tpl, PRJ.media("a"), {"logo": "assets/red.png"})
        self.assertEqual(data["name"], "a_shorts")
        self.assertEqual(data["overlays"][0]["file"], "assets/red.png")
        self.assertNotIn("music", data["audio"])          # empty music var -> block dropped
        self.assertEqual(data["audio"]["normalize"], -14)
        data2, _ = templates.build_plan(PRJ, tpl, PRJ.media("a"))
        self.assertEqual(data2["overlays"], [])           # empty logo -> overlay dropped
        with self.assertRaises(StudioError):
            templates.parse_vars(["novalue"])


class TestVisualEffects(unittest.TestCase):
    def test_image_overlay_position_and_opacity(self):
        rep = go({"name": "logo", "profile": "source", "segments": [{"media": "a", "end": 2}],
                  "overlays": [{"type": "image", "file": "assets/red.png", "position": "bottom-right",
                                "width": 0.25, "margin": 0.0, "opacity": 1.0}]})
        f = frame(Path(rep["output"]), 1.0, 640, 360)
        br = f[300:355, 500:635].mean(axis=(0, 1))   # inside the 160x80 logo at bottom-right
        self.assertGreater(br[0], 200)
        self.assertLess(br[1], 60)

    def test_blur_region_reduces_detail(self):
        base = go({"name": "noblur", "profile": "source", "segments": [{"media": "a", "end": 2}]})
        rep = go({"name": "blur", "profile": "source", "segments": [{"media": "a", "end": 2}],
                  "overlays": [{"type": "blur", "x": 0, "y": 0, "w": 0.5, "h": 0.5, "strength": 30}]})
        a, b = frame(Path(base["output"]), 1, 640, 360), frame(Path(rep["output"]), 1, 640, 360)
        grad = lambda img: np.abs(np.diff(img[:170, :310].mean(axis=2), axis=1)).mean()
        self.assertLess(grad(b), grad(a) * 0.5)
        np.testing.assert_allclose(a[200:, 340:].mean(), b[200:, 340:].mean(), atol=3)  # rest untouched

    def test_text_overlay_draws_pixels(self):
        base = go({"name": "notext", "profile": "source", "segments": [{"media": "a", "start": 3.2, "end": 4.4}]})
        rep = go({"name": "text", "profile": "source", "segments": [{"media": "a", "start": 3.2, "end": 4.4}],
                  "overlays": [{"type": "text", "text": "Şəki Gəncə", "position": "center", "size": 0.12,
                                "color": "#FFFFFF"}]})
        a, b = frame(Path(base["output"]), 0.5, 640, 360), frame(Path(rep["output"]), 0.5, 640, 360)
        self.assertLess(a[150:210, 200:440].mean(), 10)        # black section of fixture
        self.assertGreater(b[150:210, 200:440].mean(), 15)     # white text on it (text covers part of the box)

    def test_color_and_lut(self):
        rep = go({"name": "gray", "profile": "source", "segments": [{"media": "a", "end": 2}],
                  "color": {"saturation": 0}})
        f = frame(Path(rep["output"]), 1, 640, 360)
        self.assertLess(np.abs(f[..., 0] - f[..., 2]).mean(), 6)  # no chroma
        rep = go({"name": "lut", "profile": "source", "segments": [{"media": "a", "end": 2}],
                  "color": {"lut": "assets/blue.cube"}})
        f = frame(Path(rep["output"]), 1, 640, 360).mean(axis=(0, 1))
        self.assertGreater(f[2], 200)
        self.assertLess(f[0], 40)
        rep = go({"name": "lut50", "profile": "source", "segments": [{"media": "a", "end": 2}],
                  "color": {"lut": "assets/blue.cube", "lut_strength": 0.5}})
        f2 = frame(Path(rep["output"]), 1, 640, 360).mean(axis=(0, 1))
        self.assertGreater(f2[0], f[0] + 40)  # half strength keeps original red channel partly

    def test_stabilization_reduces_motion(self):
        rep = go({"name": "stab", "profile": "source", "segments": [{"media": "shaky", "stabilize": True}]})
        before = shift_series(PRJ.media("shaky").path)
        after = shift_series(Path(rep["output"]))
        self.assertLess(after, before * 0.25, f"motion {before:.2f}px -> {after:.2f}px")
        self.assertTrue(list((PRJ.dir / "analysis" / "stabilize").glob("*.trf")))


@unittest.skipUnless(HAS_SAPI, "needs Windows SAPI text-to-speech")
class TestAudioEffects(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from make_speech import make as make_speech
        PRJ.import_media(make_speech("en", FX / "speech_en.mp4"), media_id="talk")

    def test_ducking_lowers_music_under_speech(self):
        # speech muted in the output so the band measurement sees only music; duck regions still come from the
        # source media (transcript words or silence analysis). Speech in this clip: ~1.1-2.9, 5.6-8.5, 11.2-13 s.
        seg = [{"media": "talk", "start": 0, "end": 13, "mute": True}]
        flat = go({"name": "flat", "profile": "source", "segments": seg, "audio": {"normalize": None,
                   "music": {"file": "assets/music6k.wav", "volume_db": -10}}})
        duck = go({"name": "duck", "profile": "source", "segments": seg, "audio": {"normalize": None,
                   "music": {"file": "assets/music6k.wav", "volume_db": -10, "duck": True}}})
        speech_win, pause_win = (6.0, 2.0), (9.3, 1.3)
        d_speech = band_rms(Path(flat["output"]), *speech_win) - band_rms(Path(duck["output"]), *speech_win)
        d_pause = band_rms(Path(flat["output"]), *pause_win) - band_rms(Path(duck["output"]), *pause_win)
        self.assertAlmostEqual(d_speech, 12.0, delta=2.0, msg=f"music {d_speech:.1f} dB lower during speech")
        self.assertLess(d_pause, 1.0, f"music should be back to full level in pauses ({d_pause:.1f} dB)")

    def test_sfx_lands_at_time(self):
        rep = go({"name": "sfx", "profile": "source", "segments": [{"media": "a", "start": 3.0, "end": 5.4}],
                  "audio": {"normalize": None, "sfx": [{"file": "assets/ding.wav", "at": 1.0}]}})
        out = Path(rep["output"])
        self.assertGreater(band_rms(out, 1.0, 0.3), band_rms(out, 0.2, 0.3) + 20)  # source is silent there

    def test_batch_with_failure_report(self):
        rc = main(["apply", "p4", "talking-head-tight", "a", "talk", "--var", "language=en", "--preview"])
        self.assertEqual(rc, 1)  # neither media has a transcript yet -> both fail, batch reports it
        reports = sorted((PRJ.dir / "logs").glob("batch_talking-head-tight_*.json"))
        res = json.loads(reports[-1].read_text())["results"]
        self.assertEqual([r["status"] for r in res], ["failed", "failed"])
        from studio import transcribe
        transcribe.transcribe(PRJ, PRJ.media("talk"), language="en")
        rc = main(["apply", "p4", "talking-head-tight", "talk", "--var", "language=en", "--preview"])
        self.assertEqual(rc, 0)
        rep = json.loads(sorted((PRJ.dir / "renders").glob("talk_tight_preview*.mp4.qc.json"))[-1].read_text())
        self.assertTrue(rep["pass"])
        self.assertLess(rep["metadata"]["duration"], 13.5)  # pauses removed
        self.assertTrue(rep["subtitles_sidecar"])


if __name__ == "__main__":
    unittest.main()
