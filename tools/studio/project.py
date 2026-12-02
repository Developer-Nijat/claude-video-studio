"""Project directories, media registry and output-path safety.

Safety rules enforced here (see docs/ARCHITECTURE.md):
- Source media is never written: imported copies are marked read-only, referenced files are never touched.
- Every generated file must live inside the project folder, outside source/.
- Existing files are never overwritten: a free versioned name (_v2, _v3, ...) is chosen instead.
"""

from __future__ import annotations

import datetime as _dt
import json
import os
import re
import shutil
import stat
from dataclasses import dataclass
from pathlib import Path

from . import __version__

ROOT = Path(__file__).resolve().parents[2]
PROJECTS_DIR = Path(os.environ.get("STUDIO_PROJECTS_DIR", ROOT / "projects")).resolve()
INPUT_DIR = ROOT / "input"

SUBDIRS = [
    "source",
    "analysis/metadata", "analysis/scenes", "analysis/audio", "analysis/frames",
    "analysis/contact-sheets", "analysis/transcripts",
    "assets", "subtitles", "edit-plans", "intermediates", "renders", "output", "logs",
]
_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")


class StudioError(RuntimeError):
    pass


def _now() -> str:
    return _dt.datetime.now().isoformat(timespec="seconds")


def slug(text: str) -> str:
    s = re.sub(r"[^A-Za-z0-9._-]+", "-", text).strip("-._").lower()
    return s[:48] or "media"


def is_within(path: Path, parent: Path) -> bool:
    try:
        path.resolve().relative_to(parent.resolve())
        return True
    except ValueError:
        return False


def unique_path(path: Path) -> Path:
    """Return `path` if free, else path_v2, path_v3, ... Never returns an existing file."""
    if not path.exists():
        return path
    stem = re.sub(r"_v\d+$", "", path.stem)
    n = 2
    while True:
        cand = path.with_name(f"{stem}_v{n}{path.suffix}")
        if not cand.exists():
            return cand
        n += 1


@dataclass
class Media:
    id: str
    file: str
    path: Path
    mode: str  # "copy" | "reference"

    @property
    def stem(self) -> str:
        return self.id


class Project:
    def __init__(self, name: str):
        if not _NAME_RE.match(name):
            raise StudioError(f"Invalid project name {name!r}: use letters, digits, '.', '_' or '-'")
        self.name = name
        self.dir = PROJECTS_DIR / name
        self.manifest_path = self.dir / "project.json"

    # ---------- lifecycle ----------
    @classmethod
    def create(cls, name: str, description: str = "") -> "Project":
        p = cls(name)
        if p.dir.exists():
            raise StudioError(f"Project '{name}' already exists at {p.dir}")
        for sub in SUBDIRS:
            (p.dir / sub).mkdir(parents=True, exist_ok=True)
        p._save({"name": name, "description": description, "created": _now(),
                 "studio_version": __version__, "media": [], "history": []})
        return p

    @classmethod
    def open(cls, name: str) -> "Project":
        p = cls(name)
        if not p.manifest_path.exists():
            raise StudioError(f"Project '{name}' not found in {PROJECTS_DIR}. Create it with: studio new {name}")
        for sub in SUBDIRS:  # tolerate projects created by older versions
            (p.dir / sub).mkdir(parents=True, exist_ok=True)
        return p

    @staticmethod
    def list_all() -> list[str]:
        if not PROJECTS_DIR.exists():
            return []
        return sorted(d.name for d in PROJECTS_DIR.iterdir() if (d / "project.json").exists())

    # ---------- manifest ----------
    def manifest(self) -> dict:
        return json.loads(self.manifest_path.read_text(encoding="utf-8-sig"))

    def _save(self, data: dict) -> None:
        tmp = self.manifest_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.manifest_path)

    def record(self, action: str, **details) -> None:
        data = self.manifest()
        data.setdefault("history", []).append({"time": _now(), "action": action, **details})
        self._save(data)

    @property
    def log(self) -> Path:
        return self.dir / "logs" / "commands.log"

    # ---------- media ----------
    def media_list(self) -> list[Media]:
        out = []
        for m in self.manifest().get("media", []):
            path = Path(m["path"])
            if not path.is_absolute():
                path = self.dir / path
            out.append(Media(m["id"], m["file"], path, m["mode"]))
        return out

    def media(self, ref: str | None) -> Media:
        items = self.media_list()
        if not items:
            raise StudioError(f"Project '{self.name}' has no media. Use: studio import {self.name} <file>")
        if ref is None:
            if len(items) == 1:
                return items[0]
            raise StudioError("Project has several media files; specify one of: " + ", ".join(m.id for m in items))
        for m in items:
            if ref in (m.id, m.file, Path(m.file).stem):
                return m
        raise StudioError(f"No media '{ref}' in project. Available: " + ", ".join(m.id for m in items))

    def import_media(self, src: Path, *, reference: bool = False, media_id: str | None = None) -> Media:
        src = src.expanduser().resolve()
        if not src.is_file():
            raise StudioError(f"Not a file: {src}")
        data = self.manifest()
        ids = {m["id"] for m in data["media"]}
        for m in data["media"]:
            if m.get("original") == str(src):
                raise StudioError(f"Already imported as '{m['id']}'")
        base = slug(media_id or src.stem)
        mid, n = base, 2
        while mid in ids:
            mid, n = f"{base}-{n}", n + 1
        if reference:
            rel_path, mode = str(src), "reference"
        else:
            dst = unique_path(self.dir / "source" / f"{mid}{src.suffix.lower()}")
            shutil.copy2(src, dst)
            os.chmod(dst, stat.S_IREAD | stat.S_IRGRP | stat.S_IROTH)  # read-only copy
            rel_path, mode = dst.relative_to(self.dir).as_posix(), "copy"
        st = src.stat()
        entry = {"id": mid, "file": src.name, "path": rel_path, "mode": mode, "original": str(src),
                 "size_bytes": st.st_size, "imported": _now()}
        data["media"].append(entry)
        self._save(data)
        self.record("import", media=mid, mode=mode, original=str(src))
        return self.media(mid)

    # ---------- output safety ----------
    def protected_paths(self) -> list[Path]:
        return [m.path.resolve() for m in self.media_list()]

    def out_path(self, subdir: str, filename: str) -> Path:
        """Return a safe, non-existing output path inside the project (never in source/)."""
        target = (self.dir / subdir / filename).resolve()
        self.assert_safe_output(target)
        target.parent.mkdir(parents=True, exist_ok=True)
        return unique_path(target)

    def out_dir(self, subdir: str, name: str) -> Path:
        """Create and return a fresh directory (name, name_v2, ...) inside the project."""
        target = (self.dir / subdir / name).resolve()
        self.assert_safe_output(target)
        cand, n = target, 2
        while cand.exists():
            cand, n = target.with_name(f"{target.name}_v{n}"), n + 1
        cand.mkdir(parents=True)
        return cand

    def assert_safe_output(self, target: Path) -> None:
        target = target.resolve()
        if not is_within(target, self.dir):
            raise StudioError(f"Refusing to write outside the project folder: {target}")
        if is_within(target, self.dir / "source") or is_within(target, INPUT_DIR):
            raise StudioError(f"Refusing to write into protected source location: {target}")
        if target in self.protected_paths():
            raise StudioError(f"Refusing to overwrite source media: {target}")
