"""Phase 9 tests: web banner tool (HTML page -> looping MP4 + poster, stills, before / after sheet).
Needs Node.js and `npm install` in tools/web-recorder. Skipped without them.
Run: uv run python -m unittest tests.test_phase9 -v
"""

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "tools" / "web-banner"
HAVE = all(shutil.which(x) for x in ("node", "ffmpeg", "ffprobe")) and (ROOT / "tools" / "web-recorder" / "node_modules" / "playwright").exists()

# 1 s page, 200x40: slide 0 red, slide 1 blue; the picture opens as a circle, two text lines rise
PAGE = """<!DOCTYPE html><meta charset="utf-8"><style>*{margin:0}body{width:200px;height:40px;overflow:hidden}
canvas{position:absolute;left:0;top:0}span{position:absolute;left:5px;color:#fff;font:10px Arial}</style>
<canvas id="c" width="200" height="40"></canvas><span id="a">AAAA</span><span id="b" style="left:60px">BBBB</span>
<script src="%s"></script><script>
const x=document.getElementById('c').getContext('2d'),st=Kit.slides(1,[.3,.7],.2),fill=c=>()=>{x.fillStyle=c;x.fillRect(0,0,200,40)};
const C=['#f00','#00f'],T=['a','b'].map(i=>[document.getElementById(i)]);
window.DURATION=1;window.seek=t=>{const s=st(t);Kit.circleReveal(x,0,20,260,s.progress,fill(C[s.previous]),fill(C[s.current]));
T.forEach((l,i)=>Kit.riseLines(l,i===s.current?'in':i===s.previous?'out':'off',s.age*5))};window.ready=Promise.resolve();
</script>"""


def node(script, *args):
    return subprocess.run(["node", str(TOOL / script), *map(str, args)], capture_output=True, text=True, encoding="utf-8")


@unittest.skipUnless(HAVE, "Node.js or tools/web-recorder/node_modules is missing")
class TestWebBanner(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(tempfile.mkdtemp(prefix="studio_p9_"))
        cls.page = cls.dir / "page.html"
        cls.page.write_text(PAGE % (TOOL / "kit.js").as_uri(), encoding="utf-8")
        cls.size = ["--width", 200, "--height", 40]

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dir, ignore_errors=True)

    def test_video_poster_and_versioning(self):
        out = self.dir / "v" / "loop.mp4"
        for _ in range(2):
            r = node("render.cjs", self.page, out, *self.size, "--fps", 10, "--workers", 2)
            self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(sorted(p.name for p in out.parent.iterdir()), ["loop.jpg", "loop.mp4", "loop_v2.jpg", "loop_v2.mp4"])
        info = json.loads(subprocess.run(
            ["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_type,width,height,nb_read_frames,color_space",
             "-of", "json", str(out)], capture_output=True, text=True).stdout)["streams"]
        self.assertEqual(len(info), 1)  # no audio track
        self.assertEqual((info[0]["width"], info[0]["height"], info[0]["nb_read_frames"], info[0]["color_space"]), (400, 80, "10", "bt709"))
        self.assertRegex(r.stdout, r"loop seam \d+ .* ok")
        self.assertFalse(list(out.parent.glob(".frames-*")))

    def _page(self, name, script, body=""):
        page = self.dir / name
        page.write_text(f'<!DOCTYPE html><meta charset="utf-8"><style>*{{margin:0}}</style>{body}<script src="{(TOOL / "kit.js").as_uri()}">'
                        f"</script><script>{script}</script>", encoding="utf-8")
        return page

    def test_seam_warning_for_a_small_jump(self):
        page = self._page("jump.html", "window.DURATION=1;window.seek=t=>{d.style.left=t<.5?'0px':'150px'}",
                          '<div id="d" style="position:absolute;width:20px;height:10px;background:#08f"></div>')
        r = node("render.cjs", page, self.dir / "jump" / "j.mp4", *self.size, "--fps", 10, "--workers", 1)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("WARNING", r.stdout)

    def test_failure_in_the_middle_leaves_nothing(self):
        page = self._page("mid.html", "window.DURATION=2;window.seek=t=>{if(t>=1)throw new Error('boom')}")
        out = self.dir / "mid" / "m.mp4"
        r = node("render.cjs", page, out, *self.size, "--fps", 10, "--workers", 3)
        self.assertEqual(r.returncode, 1)
        self.assertIn("boom", r.stderr)
        self.assertEqual(list(out.parent.iterdir()), [])

    def test_poster_and_video_share_a_version(self):
        out = self.dir / "pair" / "p.mp4"
        out.parent.mkdir()
        out.with_suffix(".jpg").write_bytes(b"mine")
        r = node("render.cjs", self.page, out, *self.size, "--fps", 5, "--workers", 1)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(sorted(p.name for p in out.parent.iterdir()), ["p.jpg", "p_v2.jpg", "p_v2.mp4"])
        self.assertEqual(out.with_suffix(".jpg").read_bytes(), b"mine")

    def test_beam_wipe_is_clean_at_both_ends(self):
        for slant in (0.45, -0.45):  # tall layer: the slanted edge has to clear the corners
            body = ('<div id="o" style="position:absolute;width:600px;height:600px;background:#f00"></div>'
                    '<div id="n" style="position:absolute;width:600px;height:600px;background:#00f"></div><canvas id="c" width="600" height="600"></canvas>')
            page = self._page("beam.html", "window.DURATION=1;const x=c.getContext('2d');window.seek=t=>"
                              f"Kit.beamWipe(x,600,600,t,{{outgoing:[o],incoming:[n],slant:{slant}}})", body)
            out = self.dir / f"beam{slant}"
            r = node("render.cjs", page, out, "--width", 600, "--height", 600, "--scale", 1, "--still", "0,0.5,1")
            self.assertEqual(r.returncode, 0, r.stderr)
            first, mid, last = (Image.open(out / f"still_{t}s.png").convert("RGB") for t in ("0.00", "0.50", "1.00"))
            self.assertEqual(first.getextrema(), ((255, 255), (0, 0), (0, 0)))
            self.assertEqual(last.getextrema(), ((0, 0), (0, 0), (255, 255)))
            self.assertEqual(mid.getpixel((5, 300)), (0, 0, 255))     # the new layer is in on the left ...
            self.assertEqual(mid.getpixel((594, 300))[2], 0)          # ... and not yet on the right

    def test_slides_reject_bad_cuts(self):
        for cuts in ("[]", "[.7,.3]", "[.3,.4]", "[.3,.9]"):
            r = node("render.cjs", self._page("cuts.html", f"window.DURATION=1;window.seek=()=>{{}};Kit.slides(1,{cuts},.2)"),
                     self.dir / "cuts", "--still", "0")
            self.assertEqual(r.returncode, 1, cuts)
            self.assertIn("cuts must rise", r.stderr)

    def test_stills_follow_the_timeline(self):
        out = self.dir / "stills"
        r = node("render.cjs", self.page, out, *self.size, "--scale", 1, "--still", "0,0.4,0.6,1")
        self.assertEqual(r.returncode, 0, r.stderr)
        img = {t: Image.open(out / f"still_{t}s.png").convert("RGB") for t in ("0.00", "0.40", "0.60", "1.00")}
        self.assertEqual(img["0.00"].getpixel((190, 35)), (255, 0, 0))
        self.assertEqual(img["0.40"].getpixel((2, 35)), (0, 0, 255))      # circle has reached the left side ...
        self.assertEqual(img["0.40"].getpixel((190, 35)), (255, 0, 0))    # ... but not the right one
        self.assertEqual(img["0.60"].getpixel((190, 35)), (0, 0, 255))
        white = lambda im, box: ImageStat.Stat(im.crop(box)).mean[1]      # green channel: only the text has it
        self.assertGreater(white(img["0.00"], (5, 0, 40, 14)), 10)
        self.assertEqual(white(img["0.00"], (60, 0, 95, 14)), 0)
        self.assertGreater(white(img["0.60"], (60, 0, 95, 14)), 10)
        self.assertEqual(white(img["0.60"], (5, 0, 40, 14)), 0)
        self.assertIsNone(ImageChops.difference(img["0.00"], img["1.00"]).getbbox())  # the loop closes

    def test_clear_errors(self):
        bad = self.dir / "bad.html"
        bad.write_text("<!DOCTYPE html><p>no seek</p>", encoding="utf-8")
        for args, text in (([bad, self.dir / "x.mp4"], "window.seek"), ([self.page, self.dir / "x.mov"], ".mp4"),
                           ([self.page, self.dir / "x.mp4", "--height", 41, "--scale", 1], "even"),
                           ([self.page, self.dir / "x.mp4", "--speed", 2], "unknown option"),
                           ([self._page("inf.html", "window.DURATION=Infinity;window.seek=()=>{}"), self.dir / "x.mp4"], "window.DURATION")):
            r = node("render.cjs", *args)
            self.assertEqual(r.returncode, 1)
            self.assertIn(text, r.stderr)
        self.assertFalse(list(self.dir.glob("x.*")) + list(self.dir.glob(".frames-*")))

    def test_compare_sheet(self):
        for name, color in (("old", (200, 30, 30)), ("new", (30, 30, 200))):
            Image.new("RGB", (400, 80), color).save(self.dir / f"{name}.png")
        # a gamma tag must not change the colours on the sheet
        png = (self.dir / "old.png").read_bytes()
        (self.dir / "old.png").write_bytes(png[:33] + bytes.fromhex("0000000467414d410000d6d8") + _crc(b"gAMA\x00\x00\xd6\xd8") + png[33:])
        cfg = self.dir / "sheet.json"
        cfg.write_text(json.dumps({"title": "T <b>", "width": 400, "points": ["one"], "groups": [
            {"label": "Before", "tone": "old", "images": ["old.png"]}, {"label": "After", "images": ["new.png"]}]}), encoding="utf-8")
        r = node("compare.cjs", cfg, self.dir / "sheet.png")
        self.assertEqual(r.returncode, 0, r.stderr)
        im = Image.open(self.dir / "sheet.png").convert("RGB")
        self.assertEqual(im.width, 960)
        column = [im.getpixel((480, y)) for y in range(im.height)]
        self.assertGreater(column.count((200, 30, 30)), 140)
        self.assertGreater(column.count((30, 30, 200)), 140)


def _crc(data):
    import zlib
    return zlib.crc32(data).to_bytes(4, "big")


if __name__ == "__main__":
    unittest.main()
