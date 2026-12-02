"""Thin, logged wrappers around ffmpeg / ffprobe."""

from __future__ import annotations

import datetime as _dt
import json
import shutil
import subprocess
import sys
import threading
from pathlib import Path


class FFmpegError(RuntimeError):
    pass


def which(name: str) -> str:
    path = shutil.which(name)
    if not path:
        raise FFmpegError(f"'{name}' not found on PATH. See docs/INSTALLATION.md")
    return path


def _log(log: Path | None, cmd: list[str]) -> None:
    if log is None:
        return
    log.parent.mkdir(parents=True, exist_ok=True)
    stamp = _dt.datetime.now().isoformat(timespec="seconds")
    with log.open("a", encoding="utf-8") as f:
        f.write(f"[{stamp}] {subprocess.list2cmdline(cmd)}\n")


def _tail(text: str, n: int = 12) -> str:
    return "\n".join(text.strip().splitlines()[-n:])


def run(args: list[str], *, log: Path | None = None, check: bool = True) -> subprocess.CompletedProcess:
    cmd = [which(args[0]), *map(str, args[1:])]
    _log(log, cmd)
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if check and p.returncode != 0:
        raise FFmpegError(f"{args[0]} exited with {p.returncode}:\n{_tail(p.stderr)}")
    return p


def run_progress(args: list[str], *, duration: float | None, label: str, log: Path | None = None,
                 check: bool = True) -> subprocess.CompletedProcess:
    """Run ffmpeg, printing percentage progress to stderr. Returns stderr in the result."""
    cmd = [which(args[0]), "-progress", "pipe:1", "-nostats", *map(str, args[1:])]
    _log(log, cmd)
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                            encoding="utf-8", errors="replace")
    err_chunks: list[str] = []
    t = threading.Thread(target=lambda: err_chunks.extend(proc.stderr), daemon=True)
    t.start()
    last = -10
    for line in proc.stdout:
        if duration and line.startswith("out_time_us="):
            try:
                pct = int(int(line.split("=", 1)[1]) / 1e6 / duration * 100)
            except ValueError:
                continue
            if pct >= last + 10:
                last = pct - pct % 10
                print(f"  {label}: {min(pct, 100)}%", file=sys.stderr, flush=True)
    proc.wait()
    t.join()
    stderr = "".join(err_chunks)
    if check and proc.returncode != 0:
        raise FFmpegError(f"{args[0]} exited with {proc.returncode}:\n{_tail(stderr)}")
    return subprocess.CompletedProcess(cmd, proc.returncode, "", stderr)


def probe(path: Path) -> dict:
    p = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams",
             "-show_chapters", str(path)])
    return json.loads(p.stdout)


def version(name: str) -> str:
    try:
        out = run([name, "-version"]).stdout
        return out.splitlines()[0] if out else "unknown"
    except FFmpegError as e:
        return f"ERROR: {e}"
