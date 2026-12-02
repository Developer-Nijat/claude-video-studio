"""Download media from a URL with yt-dlp and import it into a project (read-only source copy).

Use only for content you have the right to use (your own uploads, licensed / Creative Commons footage).
The URL, extractor, title and uploader are stored with the media entry so the origin stays traceable.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from .analyze import metadata
from .project import Media, Project, StudioError, slug


def _format(max_height: int | None, audio_only: bool) -> str:
    if audio_only:
        return "bestaudio/best"
    h = f"[height<={max_height}]" if max_height else ""
    # prefer H.264/AAC in MP4 (no re-encode needed for most edits), fall back to anything
    return (f"bv*{h}[vcodec^=avc1]+ba[acodec^=mp4a]/bv*{h}+ba/b{h}/bv*+ba/b")


def fetch(project: Project, url: str, *, media_id: str | None = None, max_height: int | None = 1080,
          audio_only: bool = False, allow_playlist: bool = False) -> tuple[Media, dict]:
    import yt_dlp

    tmp = project.out_dir("intermediates", "download")
    info: dict = {}

    def hook(d):
        if d.get("status") == "downloading" and d.get("_percent_str"):
            pct = d["_percent_str"].strip()
            if pct.endswith("0.0%") or pct == "100.0%":
                print(f"  downloading: {pct}", file=sys.stderr, flush=True)

    opts = {
        "outtmpl": str(tmp / "%(title).80B [%(id)s].%(ext)s"),
        "format": _format(max_height, audio_only),
        "merge_output_format": None if audio_only else "mp4",
        "noplaylist": not allow_playlist,
        "quiet": True, "no_warnings": True, "noprogress": True,
        "progress_hooks": [hook],
        "restrictfilenames": True,
        "windowsfilenames": True,
    }
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
            if info.get("_type") == "playlist":
                raise StudioError("URL is a playlist; pass --playlist to allow it (one media per entry)")
        files = sorted(p for p in tmp.iterdir() if p.is_file() and not p.name.endswith((".part", ".ytdl")))
        if not files:
            raise StudioError("Download produced no file")
        src = max(files, key=lambda p: p.stat().st_size)
        mid = media_id or slug(info.get("title") or src.stem)[:40]
        m = project.import_media(src, media_id=mid)  # copy into source/ (read-only)
    except yt_dlp.utils.DownloadError as e:
        raise StudioError(f"Download failed: {str(e).replace('ERROR: ', '')[:300]}") from None
    finally:
        shutil.rmtree(tmp, ignore_errors=True)  # our own temporary download folder

    origin = {"url": url, "webpage_url": info.get("webpage_url"), "extractor": info.get("extractor_key"),
              "title": info.get("title"), "uploader": info.get("uploader"), "license": info.get("license"),
              "duration": info.get("duration")}
    data = project.manifest()
    for entry in data["media"]:
        if entry["id"] == m.id:
            entry["origin"] = {k: v for k, v in origin.items() if v is not None}
            entry["original"] = url
    project._save(data)
    project.record("fetch", media=m.id, url=url)
    metadata(project, m)
    return m, origin


def summary(origin: dict) -> str:
    return json.dumps(origin, ensure_ascii=False)
