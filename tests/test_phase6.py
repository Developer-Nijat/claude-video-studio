"""Phase 6 tests: content scans, finding classification, review packages, error recovery, cleanup, batch resume.
Run: uv run python -m unittest tests.test_phase6 -v
"""

import json
import os
import shutil
import sys
import tempfile
import unittest
from collections import namedtuple
from pathlib import Path
from unittest import mock

from PIL import Image

TMP = tempfile.mkdtemp(prefix="studio_p6_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import ffmpeg, profiles, qc, render, review  # noqa: E402
from studio import plan as P  # noqa: E402
from studio.cli import main  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402

FX = Path(TMP) / "_fx"


def setUpModule():
    global PRJ
    FX.mkdir(parents=True, exist_ok=True)
    make(FX / "a.mp4", 640, 360)  # cuts 3.0/4.5/7.5, black 3.0-4.5, silence 3.0-5.5
    PRJ = Project.create("p6")
    PRJ.import_media(FX / "a.mp4", media_id="a")
    Image.new("RGB", (640, 360), (0, 0, 0)).save(PRJ.dir / "assets" / "black.png")


def go(data: dict, encoder: str = "libx264") -> dict:
    return render.render(PRJ, P.build(PRJ, {"version": 1, "profile": "source", **data}), encoder=encoder)


def levels(rep: dict) -> dict:
    return {(f["kind"], f["level"]) for f in rep["findings"]}


class TestScanAndClassify(unittest.TestCase):
    def test_scan_finds_black_and_silence(self):
        sc = qc.scan(PRJ.media("a").path)
        self.assertTrue(any(abs(a - 3.0) < 0.1 and abs(b - 4.5) < 0.1 for a, b in sc["black"]), sc["black"])
        self.assertTrue(any(abs(a - 3.0) < 0.1 and abs(b - 5.5) < 0.15 for a, b in sc["silence"]), sc["silence"])
        self.assertIsNotNone(sc["loudness"]["integrated_lufs"])

    def test_expected_fades(self):
        r = go({"name": "fades", "segments": [{"media": "a", "start": 0, "end": 3}, {"media": "a", "start": 5.5, "end": 7.5}],
                "video": {"fade_in": 0.8, "fade_out": 0.8}})
        rv = review.build(PRJ, Path(r["output"]))
        # a 0.8 s fade is fully black for only a few frames (below the 0.3 s threshold): no false alarms
        self.assertFalse([f for f in rv["findings"] if f["level"] == "UNEXPECTED"], rv["findings"])
        self.assertEqual(rv["verdict"], "PASS")
        # longer black at the very start/end is attributed to the fades by the classifier
        tl = review.timeline_of(PRJ, P.build(PRJ, {"version": 1, "profile": "source", "segments": [{"media": "a", "end": 3}],
                                                   "video": {"fade_in": 0.8, "fade_out": 0.8}}))
        self.assertEqual(review.classify("black", 0.0, 0.5, tl)[0], "expected")
        self.assertEqual(review.classify("black", 2.4, 3.0, tl)[0], "expected")

    def test_inherited_from_source(self):
        r = go({"name": "inh", "segments": [{"media": "a", "start": 2.0, "end": 6.0}]})
        rv = review.build(PRJ, Path(r["output"]))
        self.assertIn(("black", "inherited"), levels(rv))
        self.assertIn(("silence", "inherited"), levels(rv))
        self.assertEqual(rv["verdict"], "PASS")

    def test_unexpected_black_and_freeze(self):
        # moving testsrc2 section of the source (0-3 s), covered by an opaque black image for 2.6 s
        r = go({"name": "bad", "segments": [{"media": "a", "start": 0, "end": 3}],
                "overlays": [{"type": "image", "file": "assets/black.png", "position": "center", "width": 1.0,
                              "start": 0.3, "end": 2.9}]})
        rv = review.build(PRJ, Path(r["output"]))
        self.assertIn(("black", "UNEXPECTED"), levels(rv))
        self.assertIn(("freeze", "UNEXPECTED"), levels(rv))
        self.assertEqual(rv["verdict"], "CHECK")
        d = Path(rv["dir"])
        for name in ("REPORT.md", "report.json", "sheet.jpg", "findings.jpg", "waveform.png"):
            self.assertTrue((d / name).exists(), name)
        self.assertIn("UNEXPECTED", (d / "REPORT.md").read_text(encoding="utf-8"))
        self.assertFalse((d / "_frames").exists())

    def test_joins_show_correct_frames(self):
        # regression: frames from an earlier sheet were reused for the joins sheet
        r = go({"name": "joins", "segments": [{"media": "a", "start": 0, "end": 2},
                                              {"media": "a", "start": 5.0, "end": 7.0}]})
        rv = review.build(PRJ, Path(r["output"]))
        self.assertIn("joins", rv["files"])
        tmp = Path(TMP) / "jcheck"
        tmp.mkdir(exist_ok=True)
        after = review.frames.grab_file(Path(r["output"]), 2.15, tmp / "after.jpg", 64)
        with Image.open(after) as im:  # smptebars (source 5.0+) has a grey top-left bar, testsrc2 does not
            self.assertGreater(min(im.convert("RGB").getpixel((2, 2))), 150)


class TestRecovery(unittest.TestCase):
    def test_gpu_encoder_failure_falls_back_to_cpu(self):
        r = go({"name": "fallback", "segments": [{"media": "a", "end": 2}]}, encoder="h264_amf")  # no AMD GPU here
        self.assertTrue(r["pass"], qc.format_report(r))
        self.assertEqual(r["encoder"], "libx264")
        self.assertTrue(any("h264_amf failed" in n for n in r["notes"]))

    def test_failed_render_leaves_nothing_behind(self):
        before_out = set((PRJ.dir / "output").glob("*"))
        before_int = set((PRJ.dir / "intermediates").glob("*_stage1.*"))
        with mock.patch.object(profiles, "video_args", return_value=["-c:v", "libx264", "-crf", "notanumber"]):
            with self.assertRaises(ffmpeg.FFmpegError):
                go({"name": "broken", "segments": [{"media": "a", "end": 2}]})
        self.assertEqual(set((PRJ.dir / "output").glob("*")), before_out)
        self.assertEqual(set((PRJ.dir / "intermediates").glob("*_stage1.*")), before_int)

    def test_disk_space_guard(self):
        DU = namedtuple("DU", "total used free")
        with mock.patch.object(render.shutil, "disk_usage", return_value=DU(10**12, 10**12, 10 * 10**6)):
            with self.assertRaises(StudioError) as cm:
                go({"name": "nospace", "segments": [{"media": "a", "end": 2}]})
        self.assertIn("disk space", str(cm.exception))

    def test_clean_dry_run_then_delete(self):
        (PRJ.dir / "intermediates" / "junk.bin").write_bytes(b"x" * 1000)
        self.assertEqual(main(["clean", "p6", "--intermediates"]), 0)
        self.assertTrue((PRJ.dir / "intermediates" / "junk.bin").exists())  # dry run
        outputs = set((PRJ.dir / "output").glob("*"))
        sources = set((PRJ.dir / "source").glob("*"))
        self.assertEqual(main(["clean", "p6", "--all", "--yes"]), 0)
        self.assertFalse((PRJ.dir / "intermediates" / "junk.bin").exists())
        self.assertEqual(set((PRJ.dir / "output").glob("*")), outputs)
        self.assertEqual(set((PRJ.dir / "source").glob("*")), sources)

    def test_batch_skip_existing(self):
        args = ["apply", "p6", "youtube-clean", "a", "--yes", "--no-review", "--width", "640", "--height", "360"]
        self.assertEqual(main(args), 0)
        n = len(list((PRJ.dir / "output").glob("a_youtube*.mp4")))
        self.assertEqual(main(args + ["--skip-existing"]), 0)
        self.assertEqual(len(list((PRJ.dir / "output").glob("a_youtube*.mp4"))), n)  # nothing re-rendered
        rep = sorted((PRJ.dir / "logs").glob("batch_youtube-clean_*.json"))[-1]
        self.assertEqual(json.loads(rep.read_text())["results"][0]["status"], "skipped")


if __name__ == "__main__":
    unittest.main()
