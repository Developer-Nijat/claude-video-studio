"""Phase 3 tests: subtitles, remapping, silence cutting, transcription (en/ru via Windows TTS).
Run: uv run python -m unittest tests.test_phase3 -v
Transcription tests need Windows SAPI voices and the cached Whisper model; they are skipped otherwise.
"""

import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

TMP = tempfile.mkdtemp(prefix="studio_p3_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from make_fixture import make  # noqa: E402

from studio import ops, qc, render, subs, transcribe  # noqa: E402
from studio import plan as P  # noqa: E402
from studio.plan import Segment  # noqa: E402
from studio.project import Project  # noqa: E402
from studio import profiles  # noqa: E402

FX = Path(TMP) / "_fx" / "a.mp4"
HAS_SAPI = os.name == "nt" and shutil.which("powershell") is not None


def setUpModule():
    global PRJ
    make(FX, 640, 360)
    PRJ = Project.create("p3")
    PRJ.import_media(FX, media_id="a")


def W(word, a, b):
    return {"word": word, "start": a, "end": b}


class TestSubs(unittest.TestCase):
    def test_wrap_balanced(self):
        t = subs.wrap("Azərbaycan Bələdçisi şəhər kənd göl çay dağ", 28)
        self.assertEqual(t.count("\n"), 1)
        self.assertTrue(all(len(x) <= 28 for x in t.split("\n")))

    def test_cues_split_on_pause_and_sentence(self):
        words = [W(" Hello", 0, 0.4), W(" world.", 0.45, 0.9), W(" Next", 2.0, 2.3), W(" one", 2.35, 2.6)]
        cues = subs.cues_from_words(words, max_chars=84, max_line=42)
        self.assertEqual([c.text for c in cues], ["Hello world.", "Next one"])
        self.assertEqual(cues[1].start, 2.0)

    def test_min_duration_extended(self):
        cues = subs.cues_from_words([W(" Hi", 1.0, 1.2), W(" there", 5.0, 5.5)])
        self.assertGreaterEqual(cues[0].end - cues[0].start, 0.8 - 1e-9)

    def test_check_flags_problems(self):
        cues = [subs.Cue(0, 0.5, "x" * 60), subs.Cue(0.4, 9, "ok")]
        issues = " ".join(subs.check(cues))
        self.assertIn("reading speed", issues)
        self.assertIn("overlaps", issues)
        self.assertIn("on screen", issues)

    def test_roundtrip_srt_vtt(self):
        cues = [subs.Cue(1.0, 2.5, "Salam, dünya!\nƏla"), subs.Cue(3, 4, "Привет")]
        for ext in ("srt", "vtt"):
            path = subs.save(cues, PRJ.out_path("subtitles", f"rt.{ext}"))
            back = subs.load_cues(path)
            self.assertEqual([(c.start, c.end, c.text) for c in back], [(c.start, c.end, c.text) for c in cues])

    def test_remap_cuts_speed_transition(self):
        segs = [Segment("a", Path("x"), 0, 4), Segment("a", Path("x"), 6, 10, speed=2.0),
                Segment("a", Path("x"), 10, 12, transition={"type": "fade", "duration": 0.5})]
        cues = [subs.Cue(1, 3, "in first"), subs.Cue(4.2, 5.8, "removed"), subs.Cue(3.5, 7, "spans cut"),
                subs.Cue(8, 9, "sped up"), subs.Cue(10.5, 11.5, "after fade")]
        out = {c.text: (round(c.start, 3), round(c.end, 3)) for c in subs.remap(cues, segs, "a")}
        self.assertEqual(out["in first"], (1, 3))
        self.assertNotIn("removed", out)
        self.assertEqual(out["sped up"], (5.0, 5.5))          # 4 + (8-6)/2 .. 4 + (9-6)/2
        self.assertEqual(out["after fade"], (5.5 + 0.5, 5.5 + 1.5))  # block 3 starts at 4+2-0.5
        # cue spanning a cut: part before (3.5-4 -> 3.5-4) and after (6-7 -> 4-4.5)
        self.assertIn("spans cut", out)


class TestSilenceCut(unittest.TestCase):
    def test_silencedetect_mode(self):
        keep, st = ops.silence_keep_ranges(PRJ, PRJ.media("a"), noise_db=-35, min_silence=0.5, pad=0.1)
        self.assertEqual(len(keep), 2)
        self.assertAlmostEqual(keep[0][1], 3.1, delta=0.05)   # silence 3.0-5.5 minus 0.1 pad
        self.assertAlmostEqual(keep[1][0], 5.4, delta=0.05)
        self.assertAlmostEqual(st["removed"], 2.3, delta=0.1)

    def test_merge_ranges(self):
        self.assertEqual(ops.merge_ranges([(0, 1), (1.2, 2), (4, 5)], 0.5), [(0, 2), (4, 5)])

    def test_segments_snap_to_frames(self):
        pl = P.build(PRJ, {"profile": "source", "segments": [{"media": "a", "start": 0.0, "end": 1.01},
                                                             {"media": "a", "start": 2.0, "end": 3.017}]})
        for s in pl.segments:
            frames = s.out_duration * pl.fps
            self.assertAlmostEqual(frames, round(frames), places=4)


@unittest.skipUnless(HAS_SAPI, "needs Windows SAPI text-to-speech")
class TestTranscription(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from make_speech import make as make_speech
        for lang in ("en", "ru"):
            PRJ.import_media(make_speech(lang, Path(TMP) / "_fx" / f"speech_{lang}.mp4"), media_id=f"sp-{lang}")

    def test_english(self):
        r = transcribe.transcribe(PRJ, PRJ.media("sp-en"), language=None)
        self.assertEqual(r["detected_language"], "en")
        text = " ".join(s["text"] for s in r["segments"]).lower()
        for w in ("welcome", "video studio", "baku", "capital", "azerbaijan"):
            self.assertIn(w, text)
        words = [w for s in r["segments"] for w in s["words"]]
        self.assertTrue(all(w["end"] >= w["start"] for w in words))
        baku = next(w for w in words if "baku" in w["word"].lower())
        self.assertGreater(baku["start"], 8.0)  # third sentence, after two 1.8 s pauses

    def test_russian_with_glossary_and_burn(self):
        (PRJ.dir / "subtitles" / "glossary.json").write_text('{"видеостудию": "ВидеоСтудию"}', encoding="utf-8")
        r = transcribe.transcribe(PRJ, PRJ.media("sp-ru"), language="ru")
        text = " ".join(s["text"] for s in r["segments"])
        self.assertIn("ВидеоСтудию", text)  # glossary applied
        self.assertIn("Баку", text)
        (PRJ.dir / "subtitles" / "glossary.json").unlink()
        cues = subs.cues_from_transcript(r)
        srt = subs.save(cues, PRJ.out_path("subtitles", "sp-ru.ru.srt"))
        keep, _ = ops.silence_keep_ranges(PRJ, PRJ.media("sp-ru"), speech=True, language="ru", min_silence=0.4)
        self.assertEqual(len(keep), 3)
        data = ops.base_plan("ru-tight", "source", [ops.seg(PRJ.media("sp-ru"), a, b) for a, b in keep])
        data["subtitles"] = {"file": str(srt), "media": "sp-ru", "burn": True, "embed": True, "language": "rus"}
        pl = P.build(PRJ, data)
        rep = render.render(PRJ, pl, encoder=profiles.resolve_encoder(pl.profile, None))
        self.assertTrue(rep["pass"], qc.format_report(rep))
        self.assertLess(rep["metadata"]["duration"], 12)
        self.assertTrue(Path(rep["subtitles_sidecar"]).exists())
        side = subs.load_cues(Path(rep["subtitles_sidecar"]))
        self.assertEqual(len(side), len(cues))
        self.assertLess(side[-1].end, rep["metadata"]["duration"] + 0.01)


if __name__ == "__main__":
    unittest.main()
