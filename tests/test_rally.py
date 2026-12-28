"""Rally scene set (remotion/src/components/Rally.tsx): compose validation.
Run: uv run python -m unittest tests.test_rally -v
"""

import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

TMP = tempfile.mkdtemp(prefix="studio_rally_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import compose  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402

V = "source/a.mp4"
CAP = {"title": "The cat plays too"}


def setUpModule():
    global PRJ
    fx = Path(TMP) / "_fx"
    fx.mkdir(parents=True, exist_ok=True)
    make(fx / "a.mp4", 640, 360)
    PRJ = Project.create("rally")
    PRJ.import_media(fx / "a.mp4", media_id="a")
    Image.new("RGB", (320, 180), (10, 18, 36)).save(PRJ.dir / "assets" / "shot.png")


def scenes():
    return [
        {"type": "ryDesk", "duration": 3, "file": V, "note": "3 PM."},
        {"type": "ryClip", "duration": 3, "file": V, "caption": CAP, "stripes": True},
        {"type": "ryCard", "duration": 3, "file": V, "aspect": 1.5, "caption": CAP},
        {"type": "ryTables", "duration": 3, "title": "Tracks", "items": [{"file": V, "label": "Desk"}]},
        {"type": "ryTv", "duration": 3, "file": V, "phones": ["assets/shot.png"], "caption": CAP},
        {"type": "ryEnd", "duration": 3, "name": "Game", "spin": "assets/spin", "backdrop": "assets/shot.png", "chips": ["Free"], "cta": "Play"},
    ]


class RallyScenes(unittest.TestCase):
    def test_all_types_validate(self):
        spec = compose.validate(PRJ, {"name": "r", "fps": 60, "scenes": scenes()})
        self.assertEqual(compose.total_seconds(spec), 18)

    def test_missing_files_are_reported(self):
        s = scenes()
        s[3]["items"][0]["file"] = "assets/no.mp4"
        s[4]["phones"] = ["assets/no.png"]
        with self.assertRaises(StudioError) as e:
            compose.validate(PRJ, {"name": "r", "scenes": s})
        self.assertIn("no.mp4", str(e.exception))
        self.assertIn("no.png", str(e.exception))


if __name__ == "__main__":
    unittest.main()
