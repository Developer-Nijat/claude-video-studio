"""Cinematic rendering, story / data / footage scenes: validation, frame maths and the finishing pass.
Run: uv run python -m unittest tests.test_cinema -v
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from PIL import Image

TMP = tempfile.mkdtemp(prefix="studio_cinema_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import cinema, compose, ffmpeg, story  # noqa: E402
from studio.project import Project, StudioError  # noqa: E402

V = "source/a.mp4"


def setUpModule():
    global PRJ
    fx = Path(TMP) / "_fx"
    fx.mkdir(parents=True, exist_ok=True)
    make(fx / "a.mp4", 640, 360)
    PRJ = Project.create("cinema")
    PRJ.import_media(fx / "a.mp4", media_id="a")
    Image.new("RGB", (320, 180), (10, 18, 36)).save(PRJ.dir / "assets" / "page.png")
    (PRJ.dir / "assets" / "logo.svg").write_text("<svg/>")
    (PRJ.dir / "assets" / "page.layers.json").write_text(json.dumps({"file": "page.png", "layers": [{"rect": [0.1, 0.1, 0.3, 0.2], "label": "x"}]}))


def validate(*scenes, **spec):
    return compose.validate(PRJ, {"name": "t", "fps": 30, "scenes": list(scenes), **spec})


class Base(unittest.TestCase):
    def rejects(self, part, *scenes, **spec):
        with self.assertRaises(StudioError) as e:
            validate(*scenes, **spec)
        self.assertIn(part, str(e.exception))


class CinematicScenes(Base):
    def test_all_types_validate(self):
        spec = validate({"type": "cnDevice", "duration": 4, "file": V, "second": {"file": "assets/page.png"}, "exit": "dive"},
                        {"type": "cnLayers", "duration": 4, "layers": "assets/page.layers.json"},
                        {"type": "cnLogo", "duration": 3, "file": "assets/logo.svg"}, {"type": "cnTitle", "duration": 2, "title": "Salam"},
                        theme={"backdrop": "aurora"})
        self.assertEqual(spec["scenes"][1]["file"], "assets/page.png")
        self.assertEqual(spec["theme"]["backdrop"], {"name": "aurora"})
        self.assertTrue(cinema.needs_gpu(spec))

    def test_bad_values_are_named(self):
        d = {"type": "cnDevice", "duration": 4, "file": V}
        self.rejects("device must be one of", {**d, "device": "watch"})
        self.rejects("enter and exit need", {**d, "duration": 2, "enter": "pullout", "exit": "dive"})
        self.rejects("dof must be", {**d, "dof": 3})
        self.rejects("no.mp4", {**d, "second": {"file": "assets/no.mp4"}})
        self.rejects("SVG", {"type": "cnLogo", "duration": 2, "file": "assets/page.png"})
        self.rejects("'rect'", {"type": "cnLayers", "duration": 3, "file": "assets/page.png", "layers": [{"rect": [0.9, 0, 0.3, 0.2]}]})
        self.rejects("backdrop", {"type": "cnTitle", "duration": 2, "title": "x"}, theme={"backdrop": "lava"})

    def test_card_transitions_need_their_card(self):
        a, b = {"type": "cnTitle", "duration": 2, "title": "a"}, {"type": "cnTitle", "duration": 2, "title": "b"}
        self.rejects("needs 'rect'", a, {**b, "transition": {"type": "expand", "duration": 0.5}})
        validate(a, {**b, "transition": {"type": "expand", "duration": 0.5, "rect": [0.1, 0.1, 0.2, 0.2]}})


class MotionBlur(Base):
    def spec(self, **mb):
        t = lambda d: {"type": "cnTitle", "duration": d, "title": "x"}  # noqa: E731
        return validate(t(2.0), {**t(1.01), "transition": {"type": "whip", "duration": 0.35}}, {**t(1), "motionBlur": True}, t(2),
                        motionBlur={"samples": 4, **mb})

    def test_only_transitions_and_chosen_scenes(self):
        # 0.35 s is 11 frames; scene 2 ends at 60 - 11 + 30 = 79, right where the chosen scene starts
        self.assertEqual(cinema.blur_ranges(self.spec(), compose.frames), [(49, 60), (79, 109)])
        self.assertEqual(cinema.blur_ranges(self.spec(scope="all"), compose.frames), [(0, 169)])

    def test_subframe_version_has_the_same_length(self):
        spec = self.spec()
        sub = cinema.subframe_spec(spec, compose.frames)
        n = round(compose.total_seconds(spec) * 30)
        self.assertEqual(round(compose.total_seconds(sub) * sub["fps"]), n * 4)
        self.assertEqual(sub["motion"], {"subframes": 4, "averaged": 2, "quality": 1})

    def test_options(self):
        self.rejects("shutter must be", {"type": "cnTitle", "duration": 2, "title": "x"}, motionBlur={"shutter": 900})
        self.rejects("true or an object", {"type": "cnTitle", "duration": 2, "title": "x"}, finish={"glow": 1})
        self.rejects("transparent", {"type": "cnTitle", "duration": 2, "title": "x"}, transparent=True, finish=True)

    def test_blurred_ranges_replace_exactly_their_frames(self):
        """Master: frame number as grey level. Range 10..15 comes from sub-frames of a constant grey."""
        d = PRJ.dir / "intermediates"
        master, part, out = d / "m.mp4", d / "b.mp4", d / "o.mp4"
        lossless = ["-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv420p"]
        ffmpeg.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=64x64:r=30:d=1", "-vf", "geq=lum='16+N*6':cb=128:cr=128", *lossless, str(master)])
        ffmpeg.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=64x64:r=120", "-frames:v", "20", "-vf", "geq=lum=230:cb=128:cr=128", *lossless, str(part)])
        spec = {"fps": 30.0, "height": 64, "finish": None, "motionBlur": {"samples": 4, "shutter": 180}}
        cinema.finish_video(PRJ, master, out, spec, crf=1, blurred=[(10, 15, part)], total=30)
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(out), "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
        level = [raw[i * 4096 + 2080] for i in range(len(raw) // 4096)]
        self.assertEqual(len(level), 30)
        self.assertTrue(all(v > 200 for v in level[10:15]), level)
        rest = [v for i, v in enumerate(level) if not 10 <= i < 15]
        steps = [b - a for a, b in zip(level[:9], level[1:10])] + [b - a for a, b in zip(level[15:-1], level[16:])]
        self.assertTrue(max(rest) < 215 and all(4 <= s <= 9 for s in steps), level)


class DataScenes(Base):
    def table(self, name, rows):
        (PRJ.dir / "assets" / name).write_text("\n".join(";".join(r) for r in rows), encoding="utf-8")
        return f"assets/{name}"

    def test_direction_is_recognised(self):
        wide = self.table("wide.csv", [["Kanal", "2024", "2025"], ["Zəng", "1 200", "1 350,5"], ["Çat", "10", "20"]])
        tall = self.table("tall.csv", [["İl", "Zəng", "Çat"], ["2024", "1200", "10"], ["2025", "1350,5", "20"]])
        for ref in (wide, tall):
            sc = validate({"type": "dtRace", "duration": 4, "title": "t", "data": ref})["scenes"][0]
            self.assertEqual(sc["periods"], ["2024", "2025"])
            self.assertEqual([(r["name"], r["values"]) for r in sc["series"]], [("Zəng", [1200, 1350.5]), ("Çat", [10, 20])])

    def test_excel(self):
        from openpyxl import Workbook
        wb = Workbook()
        wb.active.title = "A"
        ws = wb.create_sheet("B")
        for r in (["", "Yan", "Fev"], ["Satış", 5, 7.5]):
            ws.append(r)
        wb.save(PRJ.dir / "assets" / "x.xlsx")
        sc = validate({"type": "dtLines", "duration": 4, "title": "t", "data": {"file": "assets/x.xlsx", "sheet": "B", "series": "rows"}})["scenes"][0]
        self.assertEqual(sc["series"], [{"name": "Satış", "values": [5, 7.5]}])
        self.rejects("no sheet 'C'", {"type": "dtLines", "duration": 4, "title": "t", "data": {"file": "assets/x.xlsx", "sheet": "C"}})

    def test_gaps_are_reported_not_guessed(self):
        ref = self.table("gap.csv", [["Kanal", "2024", "2025"], ["Zəng", "5", ""]])
        self.rejects("'Zəng' / '2025': empty cell", {"type": "dtRace", "duration": 4, "title": "t", "data": ref})

    def test_numbers_as_people_type_them(self):
        for text, value in (("1 234,5", 1234.5), ("1.234,5", 1234.5), ("1,234.5", 1234.5), ("12%", 12), ("950 ₼", 950), ("yox", None)):
            self.assertEqual(story._to_number(text), value, text)

    def test_builtin_map(self):
        ok = {"type": "dtMap", "duration": 4, "title": "t", "geo": "azerbaijan", "values": [{"name": "Laçın", "value": 3}, {"name": "Xankəndi", "value": 2}]}
        self.assertRegex(validate(ok)["scenes"][0]["geo"], r"^assets/maps/azerbaijan-[0-9a-f]{8}\.geojson$")
        self.rejects("not on the map: Atlantida", {**ok, "values": [{"name": "Atlantida", "value": 1}]})
        self.rejects("no built-in map", {**ok, "geo": "moon"})


class OtherScenes(Base):
    def test_code_shell_people(self):
        validate({"type": "cdEditor", "duration": 4, "code": ["a = 1", "b = 2"], "focus": [{"lines": [2, 2]}]},
                 {"type": "cdShell", "duration": 4, "lines": [{"cmd": "ls"}, {"progress": "x"}, {"out": "ok", "tone": "ok"}]},
                 {"type": "exScene", "duration": 4, "actors": [{"pose": "talk", "say": [{"at": 1, "text": "Salam"}]}]})
        self.rejects("between 1 and 1", {"type": "cdEditor", "duration": 4, "code": "a", "focus": [{"lines": [1, 3]}]})
        self.rejects("pose must be", {"type": "exScene", "duration": 4, "actors": [{"pose": "fly"}]})
        self.rejects("1 to 5 people", {"type": "exScene", "duration": 4, "actors": [{}] * 6})

    def test_track_keys_are_loaded(self):
        (PRJ.dir / "analysis" / "t.json").write_text(json.dumps({"keys": [[0, 0.5, 0.5, 1, 0]], "aspect": 1.7}))
        sc = validate({"type": "ftTrack", "duration": 2, "file": V, "labels": [{"track": "analysis/t.json", "text": "x"}]})["scenes"][0]
        self.assertEqual(sc["labels"][0]["keys"], [[0, 0.5, 0.5, 1, 0]])
        self.rejects("'text' and 'track'", {"type": "ftTrack", "duration": 2, "file": V, "labels": [{"text": "x"}]})
        self.rejects("studio matte", {"type": "ftBehind", "duration": 2, "file": V, "cutout": V})


class WrongForms(Base):
    """Specs and tables are made by hand: every mistake must be named, never end in a traceback."""

    def test_scene_fields(self):
        (PRJ.dir / "assets" / "other.json").write_text("{}")
        dev = {"type": "cnDevice", "duration": 4, "file": V}
        man = {"type": "exScene", "duration": 4}
        label = {"type": "ftTrack", "duration": 3, "file": V}
        for scene in ({**dev, "side": ["left"]}, {**dev, "enter": "pullout", "enterDuration": "fast"}, {**dev, "second": {"file": 5}},
                      {**dev, "energy": "0.8"}, {**dev, "energy": 3}, {"type": "cnLayers", "duration": 3, "layers": "assets/other.json"},
                      {"type": "phDepth", "duration": 3, "file": "assets/page.png", "move": ["push"]},
                      {**label, "labels": [{"text": "a", "track": 5}]}, {**label, "labels": [{"text": "a", "track": "assets/other.json"}]},
                      {**man, "actors": [{"poses": ["wave"]}]}, {**man, "actors": [{"skin": ["tan"]}]}, {**man, "actors": [{"say": 5}]},
                      {"type": "dtRace", "duration": 4, "title": "t", "data": 7}):
            with self.subTest(scene=scene):
                self.rejects("scene 1", scene)
        self.rejects("theme.backdrop", dev, theme={"backdrop": {"name": ["silk"]}})

    def test_tables(self):
        def table(name, data):
            (PRJ.dir / "assets" / name).write_bytes(data)
            return {"type": "dtMap", "duration": 4, "title": "t", "geo": "azerbaijan", "data": f"assets/{name}"}
        self.rejects("not UTF-8", table("a.csv", "ad;say\nŞəki;5".replace("ə", "e").encode("cp1254")))
        self.rejects("not a real Excel file", table("b.xlsx", b"ad;say"))
        self.rejects("two columns", table("c.csv", "ad\nŞəki".encode()))
        self.rejects("read in two ways", table("d.csv", "ad;say\nŞəki;1,234".encode()))
        self.rejects("not a number", table("e.csv", "ad;say\nŞəki;nan".encode()))
        ok = table("f.csv", "ad;say\nŞəki;1 234,5".encode())
        self.assertEqual(validate(ok)["scenes"][0]["values"], [{"name": "Şəki", "value": 1234.5}])
        (PRJ.dir / "assets" / "one.geojson").write_text('{"type": "Feature"}')
        self.rejects("FeatureCollection", {**ok, "geo": "assets/one.geojson"})


class Files(Base):
    def test_same_moment_twice_is_one_still(self):
        shots = []
        spec = validate({"type": "cnTitle", "duration": 2, "title": "Salam"})
        with mock.patch.object(compose, "_run", lambda args, *_: shots.append(args)):
            self.assertEqual(len(compose.stills(PRJ, spec, [1, 1.0])), 1)
        self.assertEqual(len(shots), 1)

    def test_failed_render_leaves_no_master(self):
        spec = validate({"type": "cnTitle", "duration": 2, "title": "Salam"}, finish=True)

        def fail(args, *_):
            Path(args[3]).write_bytes(b"x")
            raise StudioError("stopped")
        with mock.patch.object(compose, "_run", fail), self.assertRaises(StudioError):
            compose.render(PRJ, spec, preview=True, hq=True)
        self.assertEqual(list((PRJ.dir / "intermediates").glob("*master*")), [])


if __name__ == "__main__":
    unittest.main()
