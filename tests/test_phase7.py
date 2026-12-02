"""Phase 7 tests: single-decoder groups (memory fix) keep exact A/V sync through many cuts; frame-grid
regression; GPU-decode eligibility; transcription coverage guard; status command.
Run: uv run python -m unittest tests.test_phase7 -v
"""

import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

TMP = tempfile.mkdtemp(prefix="studio_p7_")
os.environ["STUDIO_PROJECTS_DIR"] = TMP
sys.path.insert(0, str(Path(__file__).parent))

from studio import ffmpeg, qc, render  # noqa: E402
from studio import plan as P  # noqa: E402
from studio.cli import main  # noqa: E402
from studio.project import Project  # noqa: E402

FX = Path(TMP) / "_fx"


def setUpModule():
    """Sync fixture: the picture flashes white exactly while a 1 kHz beep sounds (0.2 s every 0.7 s)."""
    global PRJ
    FX.mkdir(parents=True, exist_ok=True)
    src = FX / "flash.mp4"
    ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error",
                "-f", "lavfi", "-i", "color=c=black:s=320x180:r=30:d=40",
                "-f", "lavfi", "-i", "aevalsrc=0.5*sin(2*PI*1000*t)*lt(mod(t\\,0.7)\\,0.2):s=48000:d=40",
                "-filter_complex", "[0:v]geq=lum='if(lt(mod(T\\,0.7)\\,0.2)\\,235\\,16)':cb=128:cr=128[v]",
                "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                "-c:a", "pcm_s16le", str(src.with_suffix(".mov"))])
    PRJ = Project.create("p7")
    PRJ.import_media(src.with_suffix(".mov"), media_id="flash")


def av_mismatch(path: Path) -> tuple[float, int]:
    """Fraction of frames where 'picture is white' disagrees with 'beep is audible', and the best lag (frames)."""
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-vf", "scale=8:8,format=gray",
                          "-f", "rawvideo", "-"], capture_output=True, check=True).stdout
    vis = np.frombuffer(raw, np.uint8).reshape(-1, 64).mean(axis=1) > 120
    pcm = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", "48000",
                          "-f", "s16le", "-"], capture_output=True, check=True).stdout
    a = np.abs(np.frombuffer(pcm, np.int16).astype(np.float32))
    n = min(len(vis), len(a) // 1600)
    aud = np.array([a[k * 1600:(k + 1) * 1600].mean() > 2000 for k in range(n)])
    vis = vis[:n]
    best = min(range(-3, 4), key=lambda lag: np.mean(np.roll(vis, lag)[5:-5] != aud[5:-5]))
    return float(np.mean(vis[5:-5] != aud[5:-5])), best


class TestGroups(unittest.TestCase):
    def test_grouping_rules(self):
        segs = [{"media": "flash", "start": i * 1.3 + 0.137, "end": i * 1.3 + 0.137 + 0.9} for i in range(6)]
        pl = P.build(PRJ, {"version": 1, "profile": "source", "segments": segs})
        self.assertEqual(render.groups_of(pl.segments), [[0, 1, 2, 3, 4, 5]])
        segs[3]["speed"] = 2
        pl = P.build(PRJ, {"version": 1, "profile": "source", "segments": segs})
        self.assertEqual(render.groups_of(pl.segments), [[0], [1], [2], [3], [4], [5]])  # runs < 4 stay single
        segs[3].pop("speed")
        segs.append({"media": "flash", "start": 0.0, "end": 1.0})  # goes backwards in time: new run
        pl = P.build(PRJ, {"version": 1, "profile": "source", "segments": segs})
        self.assertEqual(render.groups_of(pl.segments)[0], [0, 1, 2, 3, 4, 5])

    def test_many_offgrid_cuts_stay_in_sync(self):
        # 40 cuts at positions that are NOT on the frame grid, all from one source -> single-decoder group
        segs = [{"media": "flash", "start": round(0.137 + i * 0.93, 3), "end": round(0.137 + i * 0.93 + 0.61, 3)}
                for i in range(40)]
        pl = P.build(PRJ, {"version": 1, "name": "sync", "profile": "source", "segments": segs})
        self.assertEqual(len(render.groups_of(pl.segments)), 1)
        rep = render.render(PRJ, pl, encoder="libx264")
        self.assertTrue(rep["pass"], qc.format_report(rep))  # includes constant frame timing, exact duration
        self.assertEqual(av_mismatch(PRJ.media("flash").path)[1], 0)  # the source itself is in sync
        mismatch, lag = av_mismatch(Path(rep["output"]))
        self.assertEqual(lag, 0, "audio and picture are offset")  # regression: was 1 frame (video early)
        self.assertLess(mismatch, 0.03, f"{mismatch:.1%} of frames out of sync")

    def test_per_segment_path_also_in_sync(self):
        segs = [{"media": "flash", "start": 0.137, "end": 3.0}, {"media": "flash", "start": 5.31, "end": 9.0},
                {"media": "flash", "start": 12.07, "end": 15.0, "speed": 1.0}]
        rep = render.render(PRJ, P.build(PRJ, {"version": 1, "name": "sync3", "profile": "source", "segments": segs}),
                            encoder="libx264")
        mismatch, lag = av_mismatch(Path(rep["output"]))
        self.assertEqual(lag, 0)
        self.assertLess(mismatch, 0.03)


class TestMisc(unittest.TestCase):
    def test_hw_decode_only_for_heavy_sources(self):
        pl = P.build(PRJ, {"version": 1, "profile": "source", "segments": [{"media": "flash", "end": 2}]})
        s = pl.segments[0]
        self.assertEqual(render._hw(s, True), [])          # 180p source: CPU decode
        s.src_height = 2160
        self.assertEqual(render._hw(s, True), ["-hwaccel", "cuda"])
        self.assertEqual(render._hw(s, False), [])

    def test_coverage_counts_union_not_sum(self):
        from unittest import mock
        from studio import transcribe
        audio = np.zeros(10 * 16000, np.float32)
        speech = [{"start": 1 * 16000, "end": 9 * 16000}]  # VAD says: speech from 1 s to 9 s (8 s)
        dense = [{"words": [{"start": 1 + k * 0.1, "end": 1 + k * 0.1 + 0.25} for k in range(30)]}]  # ~1-4.3 s
        with mock.patch("faster_whisper.vad.get_speech_timestamps", return_value=speech):
            cov = transcribe.speech_coverage(audio, dense, 0.0)
            full = transcribe.speech_coverage(audio, [{"words": [{"start": 1, "end": 9}]}], 0.0)
        self.assertAlmostEqual(cov, 3.55 / 8, delta=0.05)  # the bug summed overlapping padded words: ~100%
        self.assertAlmostEqual(full, 1.0, delta=0.01)

    def test_pyscenedetect_engines(self):
        sys.path.insert(0, str(Path(__file__).parent))
        from make_fixture import make
        from studio import analyze
        make(FX / "cuts.mp4", 640, 360)  # known cuts at 3.0, 4.5, 7.5 s
        m = PRJ.import_media(FX / "cuts.mp4", media_id="cuts")
        for engine in ("content", "adaptive"):
            with self.subTest(engine=engine):
                d = analyze.detect(PRJ, m, want=("scenes",), engine=engine)
                cuts = [c["time"] for c in d["cuts"]]
                for expected in (3.0, 4.5, 7.5):
                    self.assertTrue(any(abs(c - expected) < 0.1 for c in cuts), f"{engine}: {expected} not in {cuts}")
                self.assertEqual(d["params"]["scene_engine"], engine)

    def test_fetch_from_local_http(self):
        """yt-dlp generic extractor against a local HTTP server: no external network needed."""
        import functools
        import http.server
        import json
        import threading
        sys.path.insert(0, str(Path(__file__).parent))
        from make_fixture import make
        from studio import fetch
        web = FX / "web"
        make(web / "clip.mp4", 320, 180)
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(web))
        handler.log_message = lambda *a, **k: None
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{srv.server_address[1]}/clip.mp4"
            m, origin = fetch.fetch(PRJ, url, media_id="web-clip")
        finally:
            srv.shutdown()
        self.assertEqual(m.mode, "copy")
        self.assertTrue(m.path.exists() and str(m.path).startswith(str(PRJ.dir / "source")))
        self.assertFalse(os.access(m.path, os.W_OK))  # read-only source copy
        entry = next(e for e in PRJ.manifest()["media"] if e["id"] == "web-clip")
        self.assertEqual(entry["origin"]["url"], url)
        self.assertFalse((PRJ.dir / "intermediates" / "download").exists())  # temp folder cleaned
        meta = json.loads((PRJ.dir / "analysis" / "metadata" / "web-clip.json").read_text(encoding="utf-8"))
        self.assertAlmostEqual(meta["summary"]["duration"], 10, delta=0.2)

    def test_cleanup_look_and_loop(self):
        """cleanup removes a burned-in white box (with soften), look darkens corners, looping overlay persists."""
        from studio import plan as P2
        src = FX / "logo_src.mp4"
        ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=6",
                    "-f", "lavfi", "-i", "sine=f=440:d=6", "-vf",
                    "drawbox=x=100:y=100:w=60:h=30:color=white:t=fill", "-c:v", "libx264", "-c:a", "aac", str(src)])
        PRJ.import_media(src, media_id="logo")
        loop = FX / "dot.mov"  # 1 s transparent clip with a white square, looped over 6 s
        ffmpeg.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black@0:s=640x360:r=30:d=1",
                    "-vf", "format=yuva444p10le,drawbox=x=600:y=10:w=30:h=30:color=white:t=fill",
                    "-c:v", "prores_ks", "-profile:v", "4444", str(loop)])
        assets = PRJ.dir / "assets"
        (assets / "dot.mov").write_bytes(loop.read_bytes())
        base = {"version": 1, "profile": "source", "segments": [{"media": "logo", "start": 1, "end": 6}]}

        def grab(rep, t):
            raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(t), "-i", rep["output"], "-frames:v", "1",
                                  "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
            return np.frombuffer(raw, np.uint8).reshape(360, 640, 3).astype(np.float32)

        plain = render.render(PRJ, P2.build(PRJ, {**base, "name": "plain"}), encoder="libx264")
        clean = render.render(PRJ, P2.build(PRJ, {**base, "name": "clean", "cleanup": [
            {"media": "logo", "x": 96, "y": 96, "w": 68, "h": 38, "soften": 6}],
            "look": {"vignette": 1.0, "grain": 0.3, "fade": 0.5},
            "overlays": [{"type": "video", "file": "assets/dot.mov", "loop": True, "start": 0}]}), encoder="libx264")
        self.assertTrue(clean["pass"], qc.format_report(clean))
        a, b = grab(plain, 3.0), grab(clean, 3.0)
        self.assertGreater(a[105:125, 110:150].mean(), 230)        # burned-in box present without cleanup
        self.assertLess(b[105:125, 110:150].mean(), 200)           # removed
        self.assertLess(b[:40, :40].mean(), a[:40, :40].mean() - 8)  # vignette darkens corners
        looped = render.render(PRJ, P2.build(PRJ, {**base, "name": "looped", "overlays": [
            {"type": "video", "file": "assets/dot.mov", "loop": True, "start": 0}]}), encoder="libx264")
        for t in (0.5, 4.5):  # 1 s overlay clip still visible late in the 5 s output -> it loops
            self.assertGreater(grab(looped, t)[15:35, 605:625].mean(), 200)
            self.assertLess(grab(plain, t)[15:35, 605:625].mean(), 200)

    def test_status_command(self):
        self.assertEqual(main(["status"]), 0)
        self.assertEqual(main(["status", "p7"]), 0)


if __name__ == "__main__":
    unittest.main()
