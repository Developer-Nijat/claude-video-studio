"""Tracking, cut-out helpers, depth layers, model downloads and written music (no network, no models needed).
Run: uv run python -m unittest tests.test_localai -v
"""

import hashlib
import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

import cv2
import numpy as np

TMP = tempfile.mkdtemp(prefix="studio_ai_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP

from studio import depth, ffmpeg, matte, models, score, track  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402


def moving_sign(path: Path) -> list[tuple[float, float, float]]:
    """2 s clip: a textured sign drifts, grows and turns over a flat wall. Returns its true places."""
    rng = np.random.default_rng(3)
    sign = cv2.resize(rng.integers(0, 255, (16, 24), np.uint8), (240, 160), interpolation=cv2.INTER_CUBIC)
    truth, frames = [], []
    for i in range(50):
        s, a = 1 + 0.004 * i, 0.3 * i
        x, y = 300 + 3.1 * i, 240 + 1.3 * i
        m = cv2.getRotationMatrix2D((120, 80), -a, s)
        m[:, 2] += (x - 120, y - 80)
        f = cv2.warpAffine(sign, m, (800, 450), borderMode=cv2.BORDER_CONSTANT, borderValue=128)
        frames.append(f)
        truth.append((x / 800, y / 450, s))
    p = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", "800x450", "-r", "25", "-i", "-", "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", str(path)]
    import subprocess
    subprocess.run(p, input=np.stack(frames).tobytes(), check=True)
    return truth


class Tracking(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.prj = Project.create("ai")
        src = Path(TMP) / "sign.mp4"
        cls.truth = moving_sign(src)
        cls.media = cls.prj.import_media(src, media_id="sign")

    def test_follows_place_and_size_both_ways(self):
        x, y, _ = self.truth[25]
        out, data = track.track(self.prj, self.media, at=1.0, box=[x - 0.1, y - 0.12, 0.2, 0.24], start=0, end=2)
        self.assertTrue(out.is_file())
        self.assertFalse(data["lost"])
        self.assertEqual(len(data["keys"]), 50)
        for i, (_t, kx, ky, ks, _r) in enumerate(data["keys"]):
            tx, ty, ts = self.truth[i]
            self.assertLess(np.hypot((kx - tx) * 800, (ky - ty) * 450), 2.5, f"frame {i}")
            self.assertAlmostEqual(ks, ts / self.truth[25][2], delta=0.02)

    def test_plain_wall_is_refused(self):
        with self.assertRaises(StudioError) as e:
            track.track(self.prj, self.media, at=1.0, box=[0.8, 0.02, 0.15, 0.15], start=0, end=2)
        self.assertIn("too little detail", str(e.exception))


class Pictures(unittest.TestCase):
    def test_matte_area_is_solid_at_the_frame_edge(self):
        a = matte._area(400, 200, [0.0, 0.0, 0.5, 1.0])
        self.assertGreater(a[0, 0], 0.99)
        self.assertGreater(a[199, 100], 0.99)
        self.assertLess(a[100, 260], 0.01)
        with self.assertRaises(StudioError):
            matte._area(400, 200, [0, 0, 2, 1])

    def test_edges_take_the_subjects_colour(self):
        frame = np.zeros((120, 120, 3), np.uint8)
        frame[:, :60], frame[:, 60:] = (200, 40, 40), (0, 255, 0)
        a = np.zeros((120, 120), np.float32)
        a[:, :60], a[:, 60:64] = 1, 0.5
        out = matte.clean_colour(frame, a)
        self.assertLess(int(out[60, 62, 1]), 180)  # less of the green wall
        self.assertTrue((out[:, :50] == frame[:, :50]).all())

    def test_depth_layers_open_the_photo_at_the_outline(self):
        image = np.full((400, 600, 3), (200, 180, 160), np.uint8)
        d = np.full((400, 600), 0.1, np.float32)
        image[100:300, 200:400], d[100:300, 200:400] = (20, 20, 220), 0.9
        maps, plate = depth.split(image, d)
        solid = maps[:, :, 1]
        self.assertLess(solid[200, 193:206].min(), 60)
        self.assertEqual(solid[200, 300], 255)
        self.assertEqual(solid[20, 20], 255)
        self.assertLess(int(plate[200, 300, 2]) - int(plate[200, 300, 0]), 40)  # the red box is gone from the plate
        self.assertLess(maps[200, 210, 0], 60)  # and the plate lies far behind it


class Downloads(unittest.TestCase):
    def item(self, data: bytes, name: str, sha: str | None = None) -> models.Item:
        src = Path(TMP) / name
        src.write_bytes(data)
        return models.Item(src.as_uri(), sha or hashlib.sha256(data).hexdigest(), 1, "test")

    def test_wrong_checksum_is_deleted(self):
        target = Path(TMP) / "got.bin"
        with self.assertRaises(StudioError):
            models._download("x", self.item(b"evil", "a.bin", "0" * 64), target)
        self.assertFalse(target.exists() or target.with_suffix(".bin.part").exists())
        self.assertEqual(models._download("x", self.item(b"good", "a.bin"), target).read_bytes(), b"good")

    def test_tool_keeps_only_the_wanted_files_and_stays_in_its_folder(self):
        old, models.HOME = models.HOME, Path(TMP) / "home"
        try:
            z = Path(TMP) / "t.zip"
            with zipfile.ZipFile(z, "w") as f:
                for n in ("pkg/run.exe", "pkg/m/a.bin", "pkg/other.txt"):
                    f.writestr(n, n)
            folder = models.tool("t", self.item(z.read_bytes(), "t2.zip"), ("run.exe", "m/"), 1)
            self.assertEqual(sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()), [".ok", "m/a.bin", "run.exe"])
            with zipfile.ZipFile(z, "w") as f:
                f.writestr("m/../../../escape.txt", "x")
            with self.assertRaises(StudioError):
                models.tool("t", self.item(z.read_bytes(), "t3.zip"), ("m/",), 0)
            self.assertFalse((Path(TMP) / "escape.txt").exists())
        finally:
            models.HOME = old


class Score(unittest.TestCase):
    CUTS = [0.0, 4.0, 9.0, 10.0, 15.0, 20.0, 25.0]

    def test_sections_follow_the_scenes(self):
        s = score.plan_sections(self.CUTS, 30.0)
        self.assertEqual([x.start for x in s], [0.0, 4.0, 9.0, 15.0, 20.0, 25.0])  # the 1 s scene joins its neighbour
        self.assertEqual((s[0].kind, s[-1].kind), ("intro", "outro"))
        kinds = [x.kind for x in s]
        self.assertEqual(kinds[kinds.index("peak") - 1], "build")
        self.assertEqual(score.plan_sections([0.0, 5.0, 10.0], 15.0, [None, 1.0, None])[1].kind, "peak")

    def test_tempo_fits_the_cuts(self):
        self.assertAlmostEqual(score.fit_tempo([0, 6, 12, 18], 95, 104), 100, delta=0.2)

    def test_music_has_shape_and_no_clipping(self):
        s = [score.Section(1.6 * i, 1.6 * (i + 1), k) for i, k in enumerate(("intro", "build", "peak", "outro"))]
        for style in score.STYLES:
            x = score.compose(style, s, 6.4, 100, [])
            self.assertEqual(x.shape, (2, int(6.4 * score.SR)))
            self.assertLessEqual(np.abs(x).max(), 0.9)
            self.assertTrue(np.isfinite(x).all())
            level = {p.kind: np.sqrt((x[:, int(p.start * score.SR):int(p.end * score.SR)] ** 2).mean()) for p in s}
            self.assertGreater(level["peak"], 1.3 * level["intro"], style)
            f = np.abs(np.fft.rfft(x.mean(0))) ** 2
            low = f[: int(120 * 6.4)].sum() / f.sum()
            self.assertLess(low, 0.65, f"{style}: {low:.0%} of the sound lies under 120 Hz")


if __name__ == "__main__":
    unittest.main()
