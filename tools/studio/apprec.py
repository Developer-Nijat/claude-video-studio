"""App screen recording on Android devices / emulators (adb) and iOS simulators (xcrun simctl, macOS only).

`studio record-app <p> --name s01 [--package dev.aliyev.x] [--script scenes/s01.py | --seconds 15]`
  1. prepares the device: SystemUI demo mode (clock 12:00, full battery and signal, no notifications),
     rotation locked to portrait (auto-rotate restored afterwards), optional app locale, app launch;
  2. records with screenrecord (20 Mbps, 180 s chunks joined automatically) while the optional scenario
     script drives the app (tap / tap_text / swipe / type / back / wait); every tap is logged;
  3. pulls the file, converts the variable frame rate capture to constant 30 fps (screenrecord MP4s are VFR:
     splices and Remotion seeks misbehave on them), writes intermediates/recordings/<name>.mp4 (never
     overwrites: _v2, _v3...) and <name>.events.json (taps as clicks, for `autozoom` / "autoCam"),
     deletes the device copy and restores the device settings, also on errors.

Scenario script: a Python file defining `def scenario(dev): ...` (dev = Device below). All adb arguments are
passed as a list from Python, so Git Bash path rewriting (/sdcard -> C:/Program Files/Git/sdcard) never happens.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

from . import ffmpeg
from .project import Project, StudioError

MAX_CHUNK = 180  # screenrecord's hard limit per file


def adb_path() -> str:
    exe = shutil.which("adb")
    if not exe:
        raise StudioError("adb not found on PATH (Android SDK platform-tools)")
    return exe


def devices() -> list[dict]:
    out = []
    if shutil.which("adb"):
        p = subprocess.run([adb_path(), "devices", "-l"], capture_output=True, text=True)
        for ln in p.stdout.splitlines()[1:]:
            parts = ln.split()
            if len(parts) >= 2 and parts[1] == "device":
                info = dict(x.split(":", 1) for x in parts[2:] if ":" in x)
                out.append({"platform": "android", "serial": parts[0], "model": info.get("model", ""),
                            "emulator": parts[0].startswith("emulator-")})
    if sys.platform == "darwin" and shutil.which("xcrun"):
        p = subprocess.run(["xcrun", "simctl", "list", "devices", "booted", "-j"], capture_output=True, text=True)
        try:
            for runtime, devs in json.loads(p.stdout).get("devices", {}).items():
                for d in devs:
                    if d.get("state") == "Booted":
                        out.append({"platform": "ios", "serial": d["udid"], "model": d["name"], "emulator": True})
        except json.JSONDecodeError:
            pass
    return out


class Device:
    """Thin adb wrapper used by scenario scripts. Coordinates are device pixels."""

    def __init__(self, serial: str):
        self.serial = serial
        self.events: list[dict] = []
        self.t0: float | None = None
        self.size = self._size()

    # -- low level
    def adb(self, *args: str, check: bool = True, text: bool = True, timeout: float = 60) -> subprocess.CompletedProcess:
        p = subprocess.run([adb_path(), "-s", self.serial, *args], capture_output=True, text=text, timeout=timeout)
        if check and p.returncode != 0:
            err = p.stderr if text else p.stderr.decode(errors="replace")
            raise StudioError(f"adb {' '.join(args[:3])}... failed: {str(err).strip()[:300]}")
        return p

    def sh(self, cmd: str, check: bool = True) -> str:
        return self.adb("shell", cmd, check=check).stdout

    def _size(self) -> tuple[int, int]:
        m = re.findall(r"(\d+)x(\d+)", self.sh("wm size"))
        if not m:
            raise StudioError("Cannot read the device screen size")
        w, h = map(int, m[-1])  # override size if set, else physical
        return w, h

    def _log(self, kind: str, x: float, y: float, **kw) -> None:
        if self.t0 is not None:
            self.events.append({"type": kind, "t": round(time.time() - self.t0, 3),
                                "x": round(x / self.size[0], 4), "y": round(y / self.size[1], 4), **kw})

    # -- actions for scenarios
    def wait(self, seconds: float) -> None:
        time.sleep(seconds)

    def _px(self, x: float, y: float) -> tuple[float, float]:
        """Coordinates in pixels; values within 0..1 are fractions of the screen."""
        w, h = self.size
        return (x * w if 0 <= x <= 1 else x), (y * h if 0 <= y <= 1 else y)

    def tap(self, x: float, y: float, hold_ms: int = 80) -> None:
        x, y = self._px(x, y)
        self._log("click", x, y)
        # a swipe in place: some apps (maps, games) miss instant taps
        self.sh(f"input swipe {int(x)} {int(y)} {int(x)} {int(y)} {hold_ms}")

    def swipe(self, x1: float, y1: float, x2: float, y2: float, ms: int = 400) -> None:
        (x1, y1), (x2, y2) = self._px(x1, y1), self._px(x2, y2)
        self._log("scroll", x1, y1, dx=round((x2 - x1) / self.size[0], 4), dy=round((y2 - y1) / self.size[1], 4),
                  dur=ms / 1000)
        self.sh(f"input swipe {int(x1)} {int(y1)} {int(x2)} {int(y2)} {ms}")

    def scroll(self, dy: float = -0.4, ms: int = 450) -> None:
        """dy as a fraction of the screen height (negative = content moves up)."""
        w, h = self.size
        self.swipe(w / 2, h * 0.6, w / 2, h * 0.6 + dy * h, ms)

    def type(self, text: str) -> None:
        self.sh("input text " + text.replace(" ", "%s").replace("'", "\\'"))

    def back(self) -> None:
        self.sh("input keyevent KEYCODE_BACK")

    def nodes(self) -> list[dict]:
        for _ in range(3):
            self.sh("uiautomator dump /sdcard/studio_ui.xml", check=False)
            raw = self.adb("exec-out", "cat", "/sdcard/studio_ui.xml", check=False).stdout
            if raw.strip().startswith("<?xml"):
                break
            time.sleep(0.5)
        else:
            return []
        out = []
        for n in ET.fromstring(raw).iter("node"):
            b = re.findall(r"\d+", n.get("bounds", ""))
            if len(b) == 4:
                x1, y1, x2, y2 = map(int, b)
                out.append({"text": n.get("text", ""), "desc": n.get("content-desc", ""), "id": n.get("resource-id", ""),
                            "x": (x1 + x2) / 2, "y": (y1 + y2) / 2, "w": x2 - x1, "h": y2 - y1})
        return out

    def find(self, text: str, timeout: float = 10) -> dict:
        end = time.time() + timeout
        want = text.lower()
        while time.time() < end:
            for n in self.nodes():
                if want in (n["text"].lower(), n["desc"].lower()) or (want in n["text"].lower() and len(want) > 3):
                    return n
            time.sleep(0.4)
        raise StudioError(f"'{text}' not found on screen")

    def tap_text(self, text: str, timeout: float = 10) -> None:
        n = self.find(text, timeout)
        self.tap(n["x"], n["y"])

    def mark(self, text: str, seconds: float = 1.8) -> None:
        """Ask the auto camera to frame an element (like the web recorder's mark())."""
        n = self.find(text)
        if self.t0 is not None:
            self.events.append({"type": "focus", "t": round(time.time() - self.t0, 3), "x": round(n["x"] / self.size[0], 4),
                                "y": round(n["y"] / self.size[1], 4), "w": round(n["w"] / self.size[0], 4),
                                "h": round(n["h"] / self.size[1], 4), "dur": seconds, "label": text})
        time.sleep(seconds)

    # -- device state
    def prepare(self, *, demo: bool = True, package: str | None = None, locale: str | None = None) -> dict:
        state = {"rotation": self.sh("settings get system accelerometer_rotation", check=False).strip()}
        self.sh("settings put system accelerometer_rotation 0")
        self.sh("settings put system user_rotation 0")
        if demo:
            self.sh("settings put global sysui_demo_allowed 1")
            for cmd in ("enter", "clock -e hhmm 1200", "battery -e level 100 -e plugged false",
                        "network -e wifi show -e level 4 -e mobile show -e datatype none -e level 4",
                        "notifications -e visible false"):
                verb, *rest = cmd.split(" ", 1)
                self.sh(f"am broadcast -a com.android.systemui.demo -e command {verb} {rest[0] if rest else ''}",
                        check=False)
        if package and locale:
            self.sh(f"cmd locale set-app-locales {package} --locales {locale}", check=False)
        if package:
            self.sh(f"monkey -p {package} -c android.intent.category.LAUNCHER 1", check=False)
            time.sleep(2.0)
        state["demo"] = demo
        return state

    def restore(self, state: dict) -> None:
        if state.get("demo"):
            self.sh("am broadcast -a com.android.systemui.demo -e command exit", check=False)
        if state.get("rotation") in ("0", "1"):
            self.sh(f"settings put system accelerometer_rotation {state['rotation']}", check=False)

    def foreground(self) -> str:
        out = self.sh("dumpsys activity activities", check=False)
        m = re.search(r"topResumedActivity.*? ([\w.]+)/", out) or re.search(r"mResumedActivity.*? ([\w.]+)/", out)
        return m.group(1) if m else ""


def _run_scenario(dev: Device, script: Path | None, seconds: float | None) -> None:
    if script:
        ns: dict = {"__file__": str(script), "__name__": "studio_scenario"}
        code = compile(script.read_text(encoding="utf-8-sig"), str(script), "exec")
        exec(code, ns)  # noqa: S102 - the user's own scenario file, like tools/web-recorder scenes
        if "scenario" not in ns:
            raise StudioError(f"{script.name} must define scenario(dev)")
        ns["scenario"](dev)
    if seconds:
        time.sleep(seconds)


def record_android(project: Project, name: str, *, serial: str | None = None, package: str | None = None,
                   locale: str | None = None, script: Path | None = None, seconds: float | None = None,
                   demo: bool = True, bitrate: int = 20_000_000, size: str | None = None, fps: int = 30) -> dict:
    devs = [d for d in devices() if d["platform"] == "android"]
    if serial:
        devs = [d for d in devs if d["serial"] == serial]
    if not devs:
        raise StudioError("No Android device / emulator connected (adb devices)" + (f" with serial {serial}" if serial else ""))
    if len(devs) > 1:
        raise StudioError("Several devices connected: pass --serial (" + ", ".join(d["serial"] for d in devs) + ")")
    if not script and not seconds:
        raise StudioError("Give --script (scenario) and/or --seconds")
    dev = Device(devs[0]["serial"])
    state = dev.prepare(demo=demo, package=package, locale=locale)
    if package and dev.foreground() != package:
        dev.restore(state)
        raise StudioError(f"{package} is not in the foreground (found '{dev.foreground()}'); not recording another app")
    rec_dir = project.dir / "intermediates" / "recordings"
    rec_dir.mkdir(parents=True, exist_ok=True)
    chunks: list[str] = []
    starts: list[float] = []  # wall-clock start of each chunk
    procs: list[subprocess.Popen] = []
    stop = {"flag": False, "at": 0.0}

    def start_chunk() -> None:
        dev_file = f"/sdcard/studio_{name}_{len(chunks)}.mp4"
        args = [adb_path(), "-s", dev.serial, "shell", "screenrecord", "--bit-rate", str(bitrate),
                "--time-limit", str(MAX_CHUNK), *(["--size", size] if size else []), dev_file]
        procs.append(subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        chunks.append(dev_file)
        starts.append(time.time())

    import threading

    def chunker() -> None:  # screenrecord stops after 180 s: start the next file right away
        started = time.time()
        while not stop["flag"]:
            if procs and procs[-1].poll() is not None and not stop["flag"]:
                if time.time() - started < MAX_CHUNK - 10:
                    return  # it ended early: an error, not the time limit; do not loop
                start_chunk()
                started = time.time()
            time.sleep(0.2)

    try:
        start_chunk()
        time.sleep(0.6)  # screenrecord start-up
        dev.t0 = starts[0] = time.time()  # video time 0 (first frame) ~ after start-up
        th = threading.Thread(target=chunker, daemon=True)
        th.start()
        _run_scenario(dev, script, seconds)
        time.sleep(0.8)
    finally:
        stop["flag"] = True
        stop["at"] = time.time()
        dev.sh("pkill -2 -x screenrecord", check=False)  # SIGINT: screenrecord finalizes the MP4
        for p in procs:
            try:
                p.wait(timeout=15)
            except subprocess.TimeoutExpired:
                p.kill()
        time.sleep(1.0)
        dev.restore(state)
    raws, cfrs = [], []
    try:
        # screenrecord writes a frame only when the screen changes (variable frame rate): a static stretch,
        # above all at the end, would be lost. Each chunk becomes constant fps and is padded with its last
        # frame up to the wall-clock time it really covered, then the chunks are joined.
        for k, dev_file in enumerate(chunks):
            raw = project.out_path("intermediates/recordings", f"{name}_raw{k}.mp4")
            dev.adb("pull", dev_file, str(raw), timeout=300)
            dev.sh(f"rm -f {dev_file}", check=False)
            raws.append(raw)
            wall = (starts[k + 1] if k + 1 < len(starts) else stop["at"]) - starts[k]
            cfr = project.out_path("intermediates/recordings", f"{name}_cfr{k}.mp4")
            ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-i", str(raw), "-map", "0:v:0",
                        "-vf", f"fps={fps},tpad=stop_mode=clone:stop_duration={wall + 1:.2f},format=yuv420p",
                        "-t", f"{max(0.5, wall):.3f}", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-an",
                        str(cfr)], log=project.log)
            cfrs.append(cfr)
        out = project.out_path("intermediates/recordings", f"{name}.mp4")
        lst = project.out_path("intermediates", f"{name}_chunks.txt")
        lst.write_text("".join(f"file '{r.as_posix()}'\n" for r in cfrs), encoding="utf-8")
        ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-f", "concat", "-safe", "0",
                    "-i", str(lst), "-c", "copy", "-movflags", "+faststart", str(out)], log=project.log)
        lst.unlink(missing_ok=True)
    finally:
        for r in raws + cfrs:
            r.unlink(missing_ok=True)  # our own temporary files
    meta = json.loads(ffmpeg.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=width,height",
                                  "-of", "json", str(out)]).stdout)
    ev = {"video": out.name, "width": meta["streams"][0]["width"], "height": meta["streams"][0]["height"],
          "duration": round(float(meta["format"]["duration"]), 3), "device": devs[0]["model"] or dev.serial,
          "events": dev.events}
    ev_path = out.with_suffix(".events.json")
    ev_path.write_text(json.dumps(ev, indent=1), encoding="utf-8")
    project.record("record-app", output=str(out.relative_to(project.dir)), device=dev.serial,
                   duration=ev["duration"], taps=len(dev.events))
    return {"output": out, "events": ev_path, "duration": ev["duration"], "taps": len(dev.events),
            "size": f"{ev['width']}x{ev['height']}"}


def record_ios(project: Project, name: str, *, udid: str = "booted", seconds: float = 10, fps: int = 30) -> dict:
    """iOS simulator (macOS): clean status bar, record for `seconds`, convert to constant fps."""
    if sys.platform != "darwin" or not shutil.which("xcrun"):
        raise StudioError("iOS recording needs macOS with Xcode (xcrun simctl)")
    subprocess.run(["xcrun", "simctl", "status_bar", udid, "override", "--time", "9:41", "--batteryState", "charged",
                    "--batteryLevel", "100", "--wifiBars", "3", "--cellularBars", "4"], check=False)
    raw = project.out_path("intermediates/recordings", f"{name}_raw.mov")
    p = subprocess.Popen(["xcrun", "simctl", "io", udid, "recordVideo", "--codec", "h264", "--force", str(raw)])
    try:
        time.sleep(seconds)
    finally:
        p.send_signal(2)
        p.wait(timeout=20)
        subprocess.run(["xcrun", "simctl", "status_bar", udid, "clear"], check=False)
    out = project.out_path("intermediates/recordings", f"{name}.mp4")
    ffmpeg.run(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "error", "-i", str(raw), "-vf",
                f"fps={fps},format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-an", str(out)],
               log=project.log)
    raw.unlink(missing_ok=True)
    project.record("record-app", output=str(out.relative_to(project.dir)), device=udid, duration=seconds)
    return {"output": out, "events": None, "duration": seconds, "taps": 0, "size": ""}
