"""Documentary scene set (remotion/src/components/Documentary.tsx): compose validation.
Run: uv run python -m unittest tests.test_documentary -v
"""

import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

TMP = tempfile.mkdtemp(prefix="studio_doc_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import compose  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402


def setUpModule():
    global PRJ
    fx = Path(TMP) / "_fx"
    fx.mkdir(parents=True, exist_ok=True)
    make(fx / "a.mp4", 640, 360)
    PRJ = Project.create("doc")
    PRJ.import_media(fx / "a.mp4", media_id="a")
    Image.new("RGB", (320, 180), (10, 18, 36)).save(PRJ.dir / "assets" / "shot.png")


def all_types():
    return [
        {"type": "dcHook", "duration": 3, "lines": ["Every product starts as a blank screen."], "flash": ["source/a.mp4", "assets/shot.png"]},
        {"type": "dcYear", "duration": 3, "year": 2017, "from": 2015, "lines": ["Junior developer."], "transition": {"type": "focus", "duration": 0.5}},
        {"type": "dcGraph", "duration": 3, "nodes": [{"year": "2017", "title": "Junior Developer"}, {"year": "2023", "title": "Team Lead"}]},
        {"type": "dcMorph", "duration": 3, "from": "com.old", "to": "dev.example.*", "transition": {"type": "lightsweep", "duration": 0.5}},
        {"type": "dcScreen", "duration": 3, "file": "source/a.mp4", "title": "A product"},
        {"type": "dcLines", "duration": 3, "lines": ["The tools are changing."]},
        {"type": "dcQuote", "duration": 3, "text": "Great software isn't just about code."},
        {"type": "dcEnd", "duration": 3, "name": "NAME", "role": "Role", "platforms": "Web", "tagline": "Tag", "url": "example.dev"},
    ]


class TestDocumentaryScenes(unittest.TestCase):
    def test_dc_types_validate(self):
        s = compose.validate(PRJ, {"format": "16:9", "scenes": all_types()})
        self.assertEqual([x["type"] for x in s["scenes"]], [x["type"] for x in all_types()])
        self.assertTrue(all(f.startswith("source/") or f.startswith("assets/") for f in s["scenes"][0]["flash"]))

    def test_dc_missing_key(self):
        end = dict(all_types()[-1])
        del end["url"]
        with self.assertRaises(StudioError) as cm:
            compose.validate(PRJ, {"scenes": [end]})
        self.assertIn("url", str(cm.exception))

    def test_flash_file_must_exist(self):
        hook = dict(all_types()[0], flash=["assets/nope.mp4"])
        with self.assertRaises(StudioError):
            compose.validate(PRJ, {"scenes": [hook]})

    def test_new_transitions_accepted(self):
        for t in ("focus", "lightsweep"):
            with self.subTest(t=t):
                compose.validate(PRJ, {"scenes": [
                    {"type": "dcLines", "duration": 2, "lines": ["a"]},
                    {"type": "dcLines", "duration": 2, "lines": ["b"], "transition": {"type": t, "duration": 0.5}}]})


if __name__ == "__main__":
    unittest.main()
