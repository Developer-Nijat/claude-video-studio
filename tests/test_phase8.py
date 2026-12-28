"""Phase 8 tests: beat sync, voiceover alignment, animated captions, smart reframe, auto zoom, brand kit,
voice cleanup, sound effects, thumbnails, i18n compositions, legibility / safe-zone / rhythm checks.
Run: uv run python -m unittest tests.test_phase8 -v
"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

TMP = tempfile.mkdtemp(prefix="studio_p8_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from studio import beats, ffmpeg  # noqa: E402
from studio import plan as P  # noqa: E402
from studio.cli import main  # noqa: E402
from studio.project import Project  # noqa: E402

FX = Path(TMP) / "_fx"
KICK = ("aevalsrc='(0.9+0.6*lt(mod(t-0.3\\,2)\\,0.25))*exp(-30*mod(t-0.3\\,0.5))*sin(2*PI*55*mod(t-0.3\\,0.5))"
        "*gte(t\\,0.3)+0.15*exp(-120*mod(t-0.3\\,0.25))*sin(2*PI*7000*t)*gte(t\\,0.3)':s=44100:d=30")


def setUpModule():
    global PRJ
    FX.mkdir(parents=True, exist_ok=True)
    PRJ = Project.create("p8")
    ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", KICK, str(PRJ.dir / "assets" / "music.wav")])
    clip = FX / "clip.mp4"
    ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=20",
                "-f", "lavfi", "-i", "sine=f=440:d=20", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-c:a", "aac", "-shortest", str(clip)])
    PRJ.import_media(clip, media_id="clip")


class TestBeats(unittest.TestCase):
    def test_tempo_and_downbeats(self):
        d = beats.analyze(PRJ, PRJ.dir / "assets" / "music.wav")
        self.assertAlmostEqual(d["bpm"], 120, delta=1.5)
        self.assertGreater(len(d["beats"]), 50)
        # beats sit on the 0.5 s kick grid (offset 0.3 s), within ~1 frame
        for b in d["beats"][2:20]:
            self.assertLess(abs(((b - 0.3) + 0.25) % 0.5 - 0.25), 0.035, b)
        # accented kick every 2 s at 0.3 + 2k: downbeats
        for b in d["downbeats"][1:5]:
            self.assertLess(abs(((b - 0.3) + 1) % 2 - 1), 0.035, b)

    def test_snap_durations(self):
        g = [0.5 * k for k in range(1, 40)]
        durs, n = beats.snap_durations([1.1, 2.9, 1.0], g, 0.25)
        self.assertEqual(n, 2)
        self.assertAlmostEqual(durs[0], 1.0)
        self.assertAlmostEqual(durs[0] + durs[1], 4.0)
        # max_shift respected: 1.3 is 0.2 from 1.5 -> snapped; with 0.1 limit it stays
        self.assertAlmostEqual(beats.snap_durations([1.3, 1], g, 0.1)[0][0], 1.3)

    def test_plan_beat_sync(self):
        data = {"version": 1, "profile": "source", "beat_sync": {"grid": "beat", "max_shift": 0.3},
                "audio": {"music": {"file": "assets/music.wav", "volume_db": -12}},
                "segments": [{"media": "clip", "start": 0, "end": 1.95}, {"media": "clip", "start": 5, "end": 7.1},
                             {"media": "clip", "start": 10, "end": 12}]}
        pl = P.build(PRJ, data)
        cut1 = pl.segments[0].out_duration
        cut2 = cut1 + pl.segments[1].out_duration
        for c in (cut1, cut2):
            self.assertLess(abs(((c - 0.3) + 0.25) % 0.5 - 0.25), 0.05, c)
        self.assertTrue(any("beat_sync" in w for w in pl.warnings))

    def test_cli_beats(self):
        self.assertEqual(main(["beats", "p8", "assets/music.wav", "--every", "4"]), 0)


class TestVoiceover(unittest.TestCase):
    def test_align_words(self):
        from studio import voiceover as V
        words = [{"word": w, "start": i * 0.4, "end": i * 0.4 + 0.3}
                 for i, w in enumerate("hello there this is the studio we edit real footage".split())]
        al = V.align_words(["Hello there!", "This is the Studio.", "We edit reel footage."], words)
        self.assertEqual([b["start"] for b in al], [0.0, 0.8, 2.4])
        self.assertAlmostEqual(al[2]["end"], 3.9)
        self.assertGreaterEqual(al[2]["coverage"], 0.99)  # "reel" fuzzy-matched to "real"

    def test_fit_composition(self):
        from studio import voiceover as V
        al = {"blocks": [{"start": 1.0, "end": 2.5}, {"start": 3.0, "end": 5.0}]}
        spec = {"scenes": [{"type": "title", "title": "A", "duration": 9},
                           {"type": "title", "title": "B", "duration": 9, "transition": {"type": "fade", "duration": 0.4}},
                           {"type": "outro", "duration": 2, "transition": {"type": "fade", "duration": 0.4}}]}
        vo = PRJ.dir / "assets" / "music.wav"
        new = V.fit_composition(PRJ, spec, al, vo, lead=0.5, pre=0.1, tail=0.5)
        # narration starts at 0.5 s (delay 0.5 - 1.0 < 0: trim 0.5 s of the file)
        self.assertAlmostEqual(new["voiceover"]["trim"], 0.5)
        # scene 2 (block 2) starts at 3.0 - 0.5 - 0.1 = 2.4 (transition midpoint)
        self.assertAlmostEqual(new["scenes"][0]["duration"], 2.4 + 0.2)
        self.assertEqual(new["scenes"][2]["duration"], 2.2)  # the end card keeps its length (+ half overlap)
        self.assertEqual(new["voiceover"]["regions"][1], [2.5, 4.5])

    @unittest.skipUnless(sys.platform == "win32", "Windows SAPI draft voice")
    def test_tts_align_end_to_end(self):
        from studio import voiceover as V
        script = PRJ.dir / "assets" / "vo.txt"
        script.write_text("Welcome to the video studio.\n\nEvery edit starts with a plan.\n\nThen we render it.",
                          encoding="utf-8")
        voices = [v.split(" | ")[0] for v in V.tts_voices() if "en-" in v]
        if not voices:
            self.skipTest("no English SAPI voice")
        wav = V.tts(PRJ, "\n\n".join(V.read_script(script)), PRJ.out_path("assets", "vo.wav"), voice=voices[0])
        m = PRJ.import_media(wav, media_id="vo")
        al = V.align(PRJ, m, script, language="en")
        self.assertEqual(len(al["blocks"]), 3)
        starts = [b["start"] for b in al["blocks"]]
        self.assertEqual(starts, sorted(starts))
        self.assertTrue(all(b["coverage"] >= 0.6 for b in al["blocks"]), al["blocks"])


class TestAnimatedCaptions(unittest.TestCase):
    def test_words_chunks_and_remap(self):
        from studio import subs as S
        cues = [S.Cue(1.0, 3.0, "one two three four")]
        words = [{"word": " one", "start": 1.0, "end": 1.4}, {"word": " two", "start": 1.5, "end": 1.9},
                 {"word": " three", "start": 2.0, "end": 2.4}, {"word": " four", "start": 2.5, "end": 2.9}]
        wl = S.cue_words(cues, words)
        self.assertEqual([w.start for w in wl[0]], [1.0, 1.5, 2.0, 2.5])
        # corrected text with a different word count: proportional split inside the spoken span
        wl2 = S.cue_words([S.Cue(1.0, 3.0, "one-two three four")], words)
        self.assertEqual(len(wl2[0]), 3)
        self.assertAlmostEqual(wl2[0][0].start, 1.0)
        self.assertAlmostEqual(wl2[0][-1].end, 2.9, places=2)
        c2, w2 = S.rechunk(cues, wl, 3)
        self.assertEqual([c.text for c in c2], ["one two three", "four"])
        self.assertAlmostEqual(c2[1].start, 2.5)
        # cut 1.45-1.95 out: "two" disappears, later words move 0.5 s earlier
        segs = P.build(PRJ, {"version": 1, "profile": "source", "segments": [
            {"media": "clip", "start": 0, "end": 1.45}, {"media": "clip", "start": 1.95, "end": 5}]}).segments
        items = S.remap_words(cues, wl, segs, "clip")
        texts = [w.text for _, ws in items for w in ws]
        self.assertEqual(texts, ["one", "three", "four"])
        self.assertAlmostEqual(items[-1][1][-1].start, 2.0, delta=0.04)

    def test_animated_ass(self):
        from studio import subs as S
        items = [(S.Cue(0, 2, "a b"), [S.Word("a", 0, 1), S.Word("b", 1, 2)])]
        out = S.write_ass_animated(items, PRJ.out_path("intermediates", "anim.ass"), 1080, 1920,
                                   {"animation": "karaoke", "highlight": "#FF0000"})
        txt = out.read_text(encoding="utf-8")
        self.assertIn("{\\c&H0000FF&}a{\\r} {\\c&H0000FF&}b{\\r}", txt)  # second event: both spoken
        self.assertEqual(txt.count("Dialogue:"), 2)


def _gray_frames(path, times, w=90, h=160):
    import subprocess

    import numpy as np
    out = []
    for t in times:
        raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(t), "-i", str(path), "-frames:v", "1",
                              "-vf", f"scale={w}:{h},format=gray", "-f", "rawvideo", "-"],
                             capture_output=True, check=True).stdout
        out.append(np.frombuffer(raw, np.uint8).reshape(h, w))
    return out


class TestSmartReframe(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # a white square moving from the left edge to the right edge of a 16:9 frame over 8 s
        mv = FX / "mover.mp4"
        ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x202020:s=640x360:r=30:d=8",
                    "-f", "lavfi", "-i", "color=c=white:s=60x60:r=30:d=8", "-filter_complex",
                    "[0:v][1:v]overlay=x='40+t*60':y=150,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast",
                    str(mv)])
        PRJ.import_media(mv, media_id="mover")

    def test_expr_piecewise(self):
        from studio import reframe as R
        e = R.expr([(0, 0.2), (2, 0.6), (4, 0.6)]).replace("\\,", ",")
        f = eval(e.replace("lt(", "_lt(").replace("gte(", "_gte("),  # noqa: S307 - test-only evaluator
                 {"_lt": lambda a, b: float(a < b), "_gte": lambda a, b: float(a >= b), "t": 1.0})
        self.assertAlmostEqual(f, 0.4)

    def test_follows_motion(self):
        data = {"version": 1, "name": "smart", "profile": "shorts", "reframe": {"mode": "smart", "subject": "motion",
                "smooth": 0.4}, "segments": [{"media": "mover", "start": 0, "end": 8}],
                "audio": {"normalize": None}}
        pl = P.build(PRJ, data)
        from studio import render
        rep = render.render(PRJ, pl, encoder="libx264", preview=True)
        self.assertTrue(rep["pass"], rep)
        frames = _gray_frames(Path(rep["output"]), [1.5, 4, 6.5])
        for f in frames:  # the square stays in view all the time (a centre crop loses it at both ends)
            self.assertGreater((f > 200).sum(), 40)


class TestAutoZoom(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rec = PRJ.dir / "intermediates" / "recordings"
        rec.mkdir(parents=True, exist_ok=True)
        ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=640x360:r=30:d=9",
                    "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", str(rec / "screen.mp4")])
        (rec / "screen.events.json").write_text(json.dumps({"video": "screen.mp4", "duration": 9, "events": [
            {"type": "click", "t": 2.0, "x": 0.85, "y": 0.2}, {"type": "click", "t": 3.2, "x": 0.6, "y": 0.4},
            {"type": "focus", "t": 6.5, "x": 0.25, "y": 0.75, "w": 0.2, "h": 0.1, "dur": 1.5}]}), encoding="utf-8")
        PRJ.import_media(rec / "screen.mp4", media_id="screen", reference=True)

    def test_camera_keys(self):
        from studio import autozoom as A
        ev = A.load_events(PRJ.dir / "intermediates" / "recordings" / "screen.events.json")
        keys = A.camera(ev["events"], duration=9)
        zoomed = [k for k in keys if k["zoom"] > 1]
        # one shot for the two close clicks (pan), one for the focus (zoom fits the element: 0.75/0.2)
        self.assertAlmostEqual(zoomed[0]["t"], 1.5)
        self.assertAlmostEqual(zoomed[0]["x"], 1 - 0.5 / 1.6, places=3)  # clamped inside the frame
        self.assertTrue(any(abs(k["t"] - 2.7) < 1e-6 and k["x"] == 0.6 for k in keys))
        self.assertEqual(max(k["zoom"] for k in keys), 2.4)  # focus zoom capped at max_zoom
        self.assertEqual(keys[-1]["zoom"], 1.0)
        sc = A.to_scene(keys, start=1.0, rate=2.0)
        self.assertEqual(sc[0]["t"], 0.0)                     # framing at the scene's first frame
        self.assertAlmostEqual(sc[1]["t"], (1.5 - 1.0) / 2, places=3)

    def test_plan_autozoom_render(self):
        from studio import render
        pl = P.build(PRJ, {"version": 1, "name": "az", "profile": "source", "audio": {"normalize": None},
                           "segments": [{"media": "screen", "start": 0.5, "end": 8.5, "autozoom": True}]})
        self.assertGreater(len(pl.segments[0].autozoom), 3)
        rep = render.render(PRJ, pl, encoder="libx264", preview=True)
        self.assertTrue(rep["pass"], rep)
        a, b = _gray_frames(Path(rep["output"]), [0.2, 2.5], 64, 36)
        src = _gray_frames(PRJ.media("screen").path, [0.7], 64, 36)[0]
        import numpy as np
        self.assertLess(np.abs(a.astype(int) - src).mean(), 12)       # not zoomed yet
        self.assertGreater(np.abs(b.astype(int) - a).mean(), 20)      # zoomed in at the click


class TestBrand(unittest.TestCase):
    def test_brand_kit_feeds_plans_and_compare(self):
        from studio import brand
        pr = Project.create("p8brand")
        ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=64x64", "-frames:v", "1",
                    str(pr.dir / "assets" / "logo.png")])
        path = brand.init(pr)
        data = json.loads(path.read_text(encoding="utf-8"))
        data["logo"] = "assets/logo.png"
        data["captions"]["highlight"] = "#FF3366"
        path.write_text(json.dumps(data), encoding="utf-8")
        with self.assertRaises(Exception):
            brand.init(pr)  # never overwrites
        clip = FX / "clip.mp4"
        pr.import_media(clip, media_id="clip")
        pl = P.build(pr, {"version": 1, "name": "b", "profile": "source", "segments": [{"media": "clip", "end": 2}],
                          "overlays": [{"type": "image", "file": "brand:logo"}]})
        self.assertTrue(str(pl.overlays[0]["file"]).endswith("logo.png"))
        self.assertAlmostEqual(brand.delta_e("#FFFFFF", "#FFFFFF"), 0)
        self.assertGreater(brand.delta_e("#FF0000", "#0000FF"), 100)
        rows = brand.compare(pr)
        self.assertIsInstance(rows, list)


class TestVoiceAndSfx(unittest.TestCase):
    def test_voice_presets(self):
        from studio import fx
        light, strong = fx.voice_params("light"), fx.voice_params({"preset": "strong", "deess": 0})
        self.assertLess(light.get("denoise", 0), strong["denoise"])
        chain = fx.voice_filters(strong)
        self.assertTrue(any(f.startswith("afftdn") for f in chain))
        self.assertFalse(any(f.startswith("deesser") for f in chain))
        with self.assertRaises(Exception):
            fx.voice_params("nope")

    def test_auto_sfx_on_joins(self):
        from studio import sfx
        pl = P.build(PRJ, {"version": 1, "name": "s", "profile": "source",
                           "audio": {"auto_sfx": {"transitions": "whoosh", "cuts": "click"}},
                           "segments": [{"media": "clip", "start": 0, "end": 3},
                                        {"media": "clip", "start": 5, "end": 8,
                                         "transition": {"type": "fade", "duration": 1}},
                                        {"media": "clip", "start": 10, "end": 12}]})
        fxs = pl.audio["sfx"]
        self.assertEqual([e["name"] for e in fxs], ["whoosh", "click"])
        # whoosh peaks on the transition midpoint (2.5 s), click on the cut (5.0 s)
        self.assertAlmostEqual(fxs[0]["at"] + sfx.peak("whoosh"), 2.5, places=2)
        self.assertAlmostEqual(fxs[1]["at"] + sfx.peak("click"), 5.0, places=2)
        self.assertTrue(Path(fxs[0]["path"]).is_file())

    def test_ring_effect_is_two_bursts(self):
        import numpy as np
        from studio import sfx
        path = sfx.ensure("ring")
        self.assertEqual(sfx.peak("ring"), 0.0)
        import subprocess
        raw = subprocess.run([ffmpeg.which("ffmpeg"), "-hide_banner", "-nostdin", "-loglevel", "error", "-i",
                              str(path), "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                             capture_output=True, check=True).stdout
        x = np.abs(np.frombuffer(raw, np.int16).astype(float))
        env = [x[i:i + 400].mean() for i in range(0, len(x) - 400, 400)]  # 50 ms windows
        self.assertGreater(len(env), 18)                 # about 1.2 s long
        self.assertGreater(env[3], 300)                  # first burst sounds
        self.assertLess(env[10], env[3] * 0.1)           # silent gap at ~0.5 s
        self.assertGreater(env[15], 300)                 # second burst at ~0.75 s


class TestThumbnailAndI18n(unittest.TestCase):
    def test_score_prefers_detail_over_black(self):
        import numpy as np
        from studio import thumbnail
        rng = np.random.default_rng(1)
        busy = rng.integers(40, 220, (90, 160, 3)).astype(np.uint8)
        black = np.zeros((90, 160, 3), np.uint8)
        self.assertGreater(thumbnail.score(busy)["score"], thumbnail.score(black)["score"] * 5)

    def test_candidates(self):
        from studio import thumbnail
        c = thumbnail.candidates(PRJ, PRJ.media("clip"), count=3, samples=8)
        self.assertEqual(len(c), 3)
        self.assertEqual([x["t"] for x in c], sorted(x["t"] for x in c))  # shown in time order
        self.assertTrue(all((PRJ.dir / x["file"]).is_file() for x in c))

    def test_i18n_extract_apply_check(self):
        from studio import i18n
        spec = {"width": 1080, "height": 1920, "scenes": [
            {"type": "title", "duration": 2, "title": "Salam dünya", "subtitle": "Yeni versiya"},
            {"type": "bullets", "duration": 3, "items": ["bir", "iki"]}]}
        keyed, strings = i18n.extract(spec, "az")
        self.assertEqual(keyed["scenes"][0]["title"], "@s1.title")
        strings["en"] = {**strings["az"], "s1.title": "Hello world", "s1.subtitle": "A brand new version, much longer"}
        en = i18n.apply(keyed, strings, "en")
        self.assertEqual(en["scenes"][0]["title"], "Hello world")
        self.assertEqual(en["scenes"][1]["items"], ["bir", "iki"])
        self.assertEqual(en["lang"], "en")
        self.assertTrue(any("longer" in x for x in i18n.check(strings)))
        del strings["en"]["s2.items"]
        with self.assertRaises(Exception):
            i18n.apply(keyed, strings, "en")

    def test_az_upper(self):
        from studio import subs
        self.assertEqual(subs.upper("illik hesabat", "az"), "İLLİK HESABAT")
        self.assertEqual(subs.guess_lang("Söhbətinin illik hesabatı"), "az")


class TestChecks(unittest.TestCase):
    def test_contrast_and_reading_speed(self):
        from studio import checks
        self.assertAlmostEqual(checks.contrast("#FFFFFF", "#000000"), 21, places=0)
        spec = {"width": 1080, "height": 1920, "theme": {"background": "#000000", "text": "#FFFFFF"},
                "scenes": [{"type": "title", "duration": 1, "title": "one two three four five six seven eight"},
                           {"type": "title", "duration": 4, "title": "short"}]}
        notes = checks.legibility_composition(spec)
        self.assertEqual(len(notes), 1)
        self.assertIn("scene 1", notes[0])

    def test_plan_safe_zones(self):
        from studio import checks
        pl = P.build(PRJ, {"version": 1, "name": "sz", "profile": "shorts",
                           "segments": [{"media": "clip", "end": 4}],
                           "overlays": [{"type": "text", "text": "Buy now", "position": "bottom", "margin": 0.04},
                                        {"type": "text", "text": "Centre", "position": "center"}]})
        notes = checks.safe_zones_plan(pl, "tiktok")
        self.assertEqual(len(notes), 1)
        self.assertIn("caption", notes[0])
        land = P.build(PRJ, {"version": 1, "name": "sz2", "profile": "source", "segments": [{"media": "clip", "end": 2}],
                             "overlays": [{"type": "text", "text": "Buy now", "position": "bottom"}]})
        self.assertEqual(checks.safe_zones_plan(land), [])

    def test_rhythm(self):
        from studio import checks
        r = checks.rhythm([2, 2, 2, 12, 2], beats=[2.0, 4.0, 6.03, 18.5])
        self.assertEqual(r["shots"], 5)
        self.assertEqual(r["cuts_on_beat"], "3/4")
        self.assertEqual(r["long_static"][0]["start"], 6.0)
        self.assertEqual(r["cuts_per_minute"], 12.0)

    def test_safezone_cli_and_review(self):
        clip = FX / "tall.mp4"
        ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=360x640:r=30:d=4",
                    "-c:v", "libx264", "-preset", "veryfast", str(clip)])
        PRJ.import_media(clip, media_id="tall")
        self.assertEqual(main(["safezone", "p8", "tall", "--platform", "reels", "--count", "3"]), 0)
        self.assertTrue(list((PRJ.dir / "analysis" / "frames").glob("*safezones_reels*.jpg")))
        from studio import review
        r = review.build(PRJ, PRJ.media("tall").path)
        self.assertIn("safezones", r["files"])
        self.assertEqual(r["rhythm"]["shots"], 1)


if __name__ == "__main__":
    unittest.main()
