"""Phase 2 tests: plans, rendering, editing ops, profiles, QC.
Run: uv run python -m unittest tests.test_phase2 -v
"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

TMP = tempfile.mkdtemp(prefix="studio_p2_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import analyze, ffmpeg, ops, profiles, qc, render  # noqa: E402
from studio import plan as P  # noqa: E402
from studio.cli import main  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402

FX = Path(TMP) / "_fx" / "a.mp4"
FX2 = Path(TMP) / "_fx" / "b.mp4"
TONE = Path(TMP) / "_fx" / "tone.wav"


def meta(path: Path) -> dict:
    return analyze.summarize(ffmpeg.probe(path), path)


def setUpModule():
    make(FX, 640, 360)
    make(FX2, 480, 640)  # portrait source
    ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=220:d=4", str(TONE)])
    global PRJ
    PRJ = Project.create("p2")
    PRJ.import_media(FX, media_id="a")
    PRJ.import_media(FX2, media_id="b")
    (PRJ.dir / "assets" / "tone.wav").write_bytes(TONE.read_bytes())


def go(data: dict, preview=False, overrides=None) -> dict:
    pl = P.build(PRJ, data, overrides=overrides)
    enc = profiles.resolve_encoder(pl.profile, None)
    rep = render.render(PRJ, pl, encoder=enc, preview=preview)
    assert rep["pass"], qc.format_report(rep)
    return rep


class TestUnits(unittest.TestCase):
    def test_ranges(self):
        self.assertEqual(ops.parse_ranges("0-1.8, 0:47.4-0:47.8"), [(0, 1.8), (47.4, 47.8)])
        self.assertEqual(ops.keep_from_removals(10, [(0, 1), (3, 4.5)]), [(1, 3), (4.5, 10)])
        with self.assertRaises(StudioError):
            ops.parse_ranges("5-2")
        with self.assertRaises(StudioError):
            ops.keep_from_removals(10, [(0, 10)])

    def test_atempo_chain(self):
        self.assertEqual(render._atempo(4.0), ["atempo=2.0", "atempo=2.000000"])
        self.assertEqual(render._atempo(0.25), ["atempo=0.5", "atempo=0.500000"])
        self.assertEqual(render._atempo(1.0), [])

    def test_profiles(self):
        names = {p["name"] for p in profiles.list_profiles()}
        self.assertTrue({"youtube", "youtube-4k", "shorts", "square", "source", "prores", "webm"} <= names)
        self.assertEqual(profiles.load("youtube", {"video.quality": 17})["video"]["quality"], 17)
        self.assertEqual(profiles.snap_fps(24.292), 24)
        self.assertIn("-crf", profiles.video_args(profiles.load("youtube"), "libx264"))

    def test_validation_errors(self):
        bad = [
            {"segments": []},
            {"segments": [{"media": "zzz"}]},
            {"segments": [{"media": "a", "start": 5, "end": 20}]},
            {"segments": [{"media": "a", "speed": 50}]},
            {"segments": [{"media": "a", "end": 2}, {"media": "a", "start": 2, "end": 3,
                                                     "transition": {"type": "fade", "duration": 5}}]},
            {"segments": [{"media": "a"}], "reframe": {"mode": "zoom"}},
            {"segments": [{"media": "a"}], "audio": {"music": {"file": "../../x.mp3"}}},
            {"segments": [{"media": "a"}], "video": {"fade_in": 9}},
            {"name": "../evil", "segments": [{"media": "a"}]},
        ]
        for d in bad:
            with self.subTest(d=d), self.assertRaises(StudioError):
                P.build(PRJ, {"version": 1, "profile": "source", **d})

    def test_duration_math(self):
        pl = P.build(PRJ, {"profile": "source", "segments": [
            {"media": "a", "start": 0, "end": 4}, {"media": "a", "start": 4, "end": 8, "speed": 2},
            {"media": "a", "start": 8, "end": 10, "transition": {"type": "fade", "duration": 0.5}}]})
        self.assertAlmostEqual(pl.duration, 4 + 2 + 2 - 0.5)


class TestRenders(unittest.TestCase):
    def test_trim_source_profile(self):
        rep = go(ops.base_plan("trim", "source", ops.trim_segments(PRJ.media("a"), 1, 6)))
        m = rep["metadata"]
        self.assertAlmostEqual(m["duration"], 5, delta=0.1)
        self.assertEqual((m["video"]["width"], m["video"]["height"]), (640, 360))

    def test_cut_removes_black_and_silence(self):
        segs = ops.cut_segments(PRJ, PRJ.media("a"), "3-4.5")
        rep = go(ops.base_plan("cut", "source", segs))
        self.assertAlmostEqual(rep["metadata"]["duration"], 8.5, delta=0.1)
        out = Path(rep["output"])
        m = PRJ.import_media(out, reference=True, media_id="cutcheck")
        d = analyze.detect(PRJ, m, want=("black",))
        self.assertEqual(d["black"], [], "black section should be gone")

    def test_speed_and_slowmo(self):
        rep = go(ops.base_plan("fast", "source", ops.speed_segments(PRJ, PRJ.media("a"), 2.0, None)))
        self.assertAlmostEqual(rep["metadata"]["duration"], 5, delta=0.1)
        rep = go(ops.base_plan("slow", "source", ops.speed_segments(PRJ, PRJ.media("a"), 0.5, "2-3")))
        self.assertAlmostEqual(rep["metadata"]["duration"], 11, delta=0.1)

    def test_merge_with_transition_and_mixed_aspect(self):
        segs = ops.merge_segments(PRJ, ["a", "b"], "wipeleft:0.5")
        rep = go(ops.base_plan("merge", "youtube", segs), overrides={"width": 640, "height": 360})
        self.assertAlmostEqual(rep["metadata"]["duration"], 19.5, delta=0.1)
        self.assertAlmostEqual(rep["loudness"]["integrated_lufs"], -14, delta=1)

    def test_reframe_modes_geometry(self):
        for mode in ("fit", "crop", "blur"):
            with self.subTest(mode=mode):
                rep = go(ops.base_plan(f"rf-{mode}", "shorts", ops.trim_segments(PRJ.media("a"), 0, 2), reframe=mode),
                         overrides={"width": 360, "height": 640})
                v = rep["metadata"]["video"]
                self.assertEqual((v["width"], v["height"], v["fps"]), (360, 640, 30.0))

    def test_source_crop(self):
        data = ops.base_plan("crop", "source", ops.trim_segments(PRJ.media("a"), 0, 2),
                             crop={"w": 320, "h": 180, "x": 0, "y": 0})
        v = go(data)["metadata"]["video"]
        self.assertEqual((v["width"], v["height"]), (320, 180))

    def test_fades_music_replace(self):
        data = ops.base_plan("mix", "source", ops.trim_segments(PRJ.media("a"), 0, 6), fade=1.0, normalize=-16)
        data["audio"]["music"] = {"file": "assets/tone.wav", "volume_db": -12, "loop": True}
        rep = go(data)
        self.assertAlmostEqual(rep["loudness"]["integrated_lufs"], -16, delta=1)
        self.assertAlmostEqual(rep["metadata"]["duration"], 6, delta=0.1)
        data = ops.base_plan("replace", "source", ops.trim_segments(PRJ.media("a"), 0, 6))
        data["audio"] = {"replace": {"file": "assets/tone.wav"}}  # 4 s audio padded to 6 s
        self.assertAlmostEqual(go(data)["metadata"]["duration"], 6, delta=0.1)
        data = ops.base_plan("muted", "source", ops.trim_segments(PRJ.media("a"), 0, 3))
        data["audio"] = {"mute": True}
        rep = go(data)
        self.assertLessEqual(qc.loudness(Path(rep["output"]))["integrated_lufs"], -69)  # ebur128 floor = silence

    def test_cpu_and_other_codecs(self):
        for prof, codec in (("prores", "prores"), ("webm", "vp9")):
            with self.subTest(prof=prof):
                rep = go(ops.base_plan(f"c-{prof}", prof, ops.trim_segments(PRJ.media("a"), 0, 2)))
                self.assertEqual(rep["metadata"]["video"]["codec"], codec)
        pl = P.build(PRJ, ops.base_plan("x264", "source", ops.trim_segments(PRJ.media("a"), 0, 2)))
        rep = render.render(PRJ, pl, encoder="libx264")
        self.assertTrue(rep["pass"], qc.format_report(rep))

    def test_preview_goes_to_renders(self):
        rep = go(ops.base_plan("pv", "youtube", ops.trim_segments(PRJ.media("a"), 0, 2)), preview=True)
        self.assertIn(f"{os.sep}renders{os.sep}", rep["output"])
        self.assertEqual(rep["metadata"]["video"]["width"], 960)

    def test_no_overwrite(self):
        data = ops.base_plan("same", "source", ops.trim_segments(PRJ.media("a"), 0, 1))
        a, b = go(data)["output"], go(data)["output"]
        self.assertNotEqual(a, b)
        self.assertTrue(b.endswith("same_v2.mp4"))


class TestDirectOpsAndCLI(unittest.TestCase):
    def test_audio_extract_and_normalize(self):
        out = ops.audio_extract(PRJ, PRJ.media("a"), "wav", 0, 3)
        m = meta(Path(out))
        self.assertIsNone(m["video"])
        self.assertAlmostEqual(m["duration"], 3, delta=0.05)
        out, measured = ops.normalize(PRJ, PRJ.media("a"), -20)
        ld = qc.loudness(Path(out))
        self.assertAlmostEqual(ld["integrated_lufs"], -20, delta=1)
        self.assertEqual(meta(Path(out))["video"]["codec"], "h264")  # video copied

    def test_qc_detects_mismatch(self):
        rep = qc.check(PRJ, PRJ.media("a").path, {"width": 1920, "height": 1080, "duration": 3})
        self.assertFalse(rep["pass"])

    def test_cli_plan_flow(self):
        self.assertEqual(main(["cut", "p2", "a", "--remove", "0-1", "--plan-only", "--name", "cli-cut"]), 0)
        plan_file = PRJ.dir / "edit-plans" / "cli-cut.json"
        self.assertTrue(plan_file.exists())
        data = json.loads(plan_file.read_text())
        self.assertEqual(data["segments"][0]["start"], 1)
        self.assertFalse(list((PRJ.dir / "output").glob("cli-cut*")))
        self.assertEqual(main(["plan", "p2", "cli-cut"]), 0)
        self.assertEqual(main(["render", "p2", "cli-cut", "--preview"]), 0)
        self.assertTrue(list((PRJ.dir / "renders").glob("cli-cut_preview*.mp4")))
        self.assertEqual(main(["render", "p2", "missing-plan"]), 1)
        # default policy 'ask': final render refused without --yes, allowed with it
        self.assertEqual(main(["render", "p2", "cli-cut"]), 1)
        self.assertFalse(list((PRJ.dir / "output").glob("cli-cut*.mp4")))
        self.assertEqual(main(["render", "p2", "cli-cut", "--yes"]), 0)
        self.assertTrue(list((PRJ.dir / "output").glob("cli-cut*.mp4")))
        self.assertEqual(main(["profiles"]), 0)


if __name__ == "__main__":
    unittest.main()
