"""Phase 1 tests. Run: uv run python -m unittest discover -s tests -v

Uses a temporary STUDIO_PROJECTS_DIR so real projects are never touched.
"""

import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

TMP = tempfile.mkdtemp(prefix="studio_test_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import analyze, frames  # noqa: E402
from studio.cli import main  # noqa: E402
from studio.project import Project, StudioError, unique_path  # noqa: E402
from studio.timeutil import fmt_ts, parse_time  # noqa: E402

FIXTURE = Path(TMP) / "_fixtures" / "sample.mp4"


def setUpModule():
    make(FIXTURE)


class TestTime(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(parse_time("62.5"), 62.5)
        self.assertEqual(parse_time("1:02.5"), 62.5)
        self.assertEqual(parse_time("00:01:02.500"), 62.5)
        self.assertEqual(parse_time("3s"), 3.0)
        self.assertEqual(fmt_ts(3723.25), "01:02:03.250")
        with self.assertRaises(ValueError):
            parse_time("abc")


class TestProject(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = Project.create("t-proj")
        cls.m = cls.p.import_media(FIXTURE)

    def test_copy_is_readonly_and_original_untouched(self):
        self.assertEqual(self.m.mode, "copy")
        self.assertFalse(os.stat(self.m.path).st_mode & stat.S_IWRITE)
        self.assertTrue(FIXTURE.exists())

    def test_duplicate_import_refused(self):
        with self.assertRaises(StudioError):
            self.p.import_media(FIXTURE)

    def test_output_safety(self):
        with self.assertRaises(StudioError):
            self.p.out_path("source", "x.mp4")
        with self.assertRaises(StudioError):
            self.p.out_path("../elsewhere", "x.mp4")
        with self.assertRaises(StudioError):
            Project("../evil")

    def test_unique_path_never_overwrites(self):
        a = self.p.out_path("renders", "a.txt")
        a.write_text("1")
        b = self.p.out_path("renders", "a.txt")
        self.assertNotEqual(a, b)
        self.assertEqual(b.name, "a_v2.txt")
        self.assertEqual(unique_path(a).name, "a_v2.txt")

    def test_metadata(self):
        s = analyze.metadata(self.p, self.m)
        self.assertAlmostEqual(s["duration"], 10.0, delta=0.1)
        self.assertEqual((s["video"]["width"], s["video"]["height"]), (1280, 720))
        self.assertEqual(s["video"]["fps"], 30.0)
        self.assertEqual(s["video"]["aspect"], "16:9")
        self.assertEqual(s["audio"][0]["codec"], "aac")

    def test_detection(self):
        d = analyze.detect(self.p, self.m)
        cuts = [c["time"] for c in d["cuts"]]
        for expected in (3.0, 4.5, 7.5):
            self.assertTrue(any(abs(c - expected) < 0.1 for c in cuts), f"cut {expected} not in {cuts}")
        self.assertEqual(len(d["scenes"]), len(cuts) + 1)
        self.assertTrue(any(abs(b["start"] - 3.0) < 0.1 and abs(b["end"] - 4.5) < 0.1 for b in d["black"]), d["black"])
        self.assertTrue(any(abs(s["start"] - 3.0) < 0.1 and abs(s["end"] - 5.5) < 0.1 for s in d["silence"]), d["silence"])
        self.assertIsNotNone(d["loudness"]["integrated_lufs"])
        self.assertTrue((self.p.dir / "analysis" / "scenes" / f"{self.m.id}.json").exists())

    def test_frames_and_sheet(self):
        got = frames.extract(self.p, self.m, [0, 5, 9.99], label="t", width=320)
        self.assertEqual(len(got), 3)
        for _, path in got:
            self.assertGreater(path.stat().st_size, 1000)
        times, label = frames.times_for(self.p, self.m, mode="even", count=9)
        sheet = frames.contact_sheet(self.p, self.m, times, label=label)
        from PIL import Image
        with Image.open(sheet) as im:
            self.assertLessEqual(max(im.size), frames.SHEET_MAX)
        side = json.loads(sheet.with_suffix(".json").read_text())
        self.assertEqual(len(side["frames"]), 9)

    def test_frame_limit(self):
        with self.assertRaises(StudioError):
            frames.extract(self.p, self.m, [0.1] * 400, label="too-many")


class TestCLI(unittest.TestCase):
    def test_end_to_end(self):
        self.assertEqual(main(["new", "t-cli"]), 0)
        self.assertEqual(main(["import", "t-cli", str(FIXTURE), "--reference"]), 0)
        self.assertEqual(main(["analyze", "t-cli"]), 0)
        self.assertEqual(main(["sheet", "t-cli", "--scenes"]), 0)
        self.assertEqual(main(["frames", "t-cli", "--every", "2.5"]), 0)
        self.assertEqual(main(["info", "t-cli"]), 0)
        self.assertEqual(main(["probe", "t-cli", "nope"]), 1)
        p = Project.open("t-cli")
        self.assertTrue(list((p.dir / "analysis").glob("*_summary.md")))
        self.assertEqual(p.media_list()[0].mode, "reference")


if __name__ == "__main__":
    unittest.main()
