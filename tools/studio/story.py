"""Code, data and explainer scenes (remotion/src/components/Code.tsx, Data.tsx, Story.tsx): spec checks and
numbers from spreadsheets.

"data": "assets/calls.xlsx" | {"file": ..., "sheet": "2026", "series": "rows" | "columns"}
    dtRace / dtLines: a table with the periods in one direction and the names in the other; by default the
    direction whose headings look like dates or numbers becomes the periods.
    dtMap: two columns (area, value), an optional third one is the label.
"geo": a GeoJSON file of the project, or the name of a built-in map in templates/maps (e.g. "azerbaijan").
"""

from __future__ import annotations

import csv
import datetime as dt
import hashlib
import json
import math
import re
import shutil
import zipfile
from pathlib import Path

from .cinema import is_num as _num, one_of
from .project import ROOT, Project, StudioError

REQUIRED = {"cdEditor": ["code"], "cdShell": ["lines"], "dtRace": ["title", "periods", "series"],
            "dtLines": ["title", "periods", "series"], "dtMap": ["title", "geo", "values"], "exScene": ["actors"]}
MAPS = ROOT / "templates" / "maps"
POSES = {"stand", "talk", "phone", "think", "worry", "cheer", "point", "wave", "type"}
ICONS = {"phone", "missed", "clock", "alert", "check", "chart", "growth", "mail", "doc", "chat", "shield", "gear",
         "user", "money", "star", "heart"}
ACTOR_CHOICES = {"skin": {"light", "medium", "tan", "dark"}, "hair": {"short", "side", "long", "bun", "bald"},
                 "hairColor": {"black", "brown", "blond", "grey", "red"}, "outfit": {"casual", "suit"},
                 "enter": {"left", "right"}, "face": {"left", "right"}}
AMBIGUOUS = re.compile(r"^-?[1-9]\d{0,2}[.,]\d{3}$")
PERIOD = re.compile(r"^\s*(\d{1,4}([.,/-]\d{1,4}){0,2}|(q|r|rüb)?\s*[1-4iv]+\s*(q|rüb)?\w*\s*\d{0,4})\s*$", re.I)


# ----- tables -----------------------------------------------------------------------------------

def _cell(v):
    if isinstance(v, dt.datetime):
        v = v.date()
    if isinstance(v, dt.date):
        return v.strftime("%d.%m.%Y")
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v.strip() if isinstance(v, str) else v


def _to_number(v) -> float | None:
    """Numbers as people type them: 1 234,5 / 1.234,5 / 1,234.5 / 12%."""
    if _num(v):
        return float(v)
    if not isinstance(v, str):
        return None
    s = re.sub(r"[\s\u00a0%₼$€]|AZN", "", v)
    if AMBIGUOUS.match(s):
        return None  # 1,234 is a thousand to some and one and a bit to others
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    else:
        s = s.replace(",", ".")
    try:
        n = float(s)
    except ValueError:
        return None
    return n if math.isfinite(n) else None


def read_table(path: Path, sheet: str | None = None) -> list[list]:
    if path.suffix.lower() in (".xlsx", ".xlsm"):
        from openpyxl import load_workbook
        from openpyxl.utils.exceptions import InvalidFileException
        try:
            book = load_workbook(path, read_only=True, data_only=True)
        except (zipfile.BadZipFile, InvalidFileException, KeyError):
            raise StudioError(f"{path.name} is not a real Excel file; open it in Excel and save it as .xlsx") from None
        except PermissionError:
            raise StudioError(f"{path.name} cannot be read; close it in Excel and try again") from None
        try:
            if sheet and sheet not in book.sheetnames:
                raise StudioError(f"{path.name}: no sheet '{sheet}' (have: {', '.join(book.sheetnames)})")
            rows = [[_cell(c) for c in r] for r in (book[sheet] if sheet else book.worksheets[0]).iter_rows(values_only=True)]
        finally:
            book.close()
    elif path.suffix.lower() in (".csv", ".tsv", ".txt"):
        try:
            text = path.read_text(encoding="utf-8-sig")
        except UnicodeDecodeError:  # guessing the code page would garble names
            raise StudioError(f"{path.name} is not UTF-8; in Excel choose 'CSV UTF-8', or give the .xlsx itself") from None
        first = text.splitlines()[0] if text.strip() else ""
        mark = max("\t;,", key=first.count)
        rows = [[c.strip() for c in r] for r in csv.reader(text.splitlines(), delimiter=mark)]
    else:
        raise StudioError(f"{path.name}: data must be .xlsx, .csv or .tsv")
    rows = [r for r in rows if any(c not in (None, "") for c in r)]
    if len(rows) < 2:
        raise StudioError(f"{path.name}: the table needs a heading row and at least one row of data")
    width = max(i + 1 for r in rows for i, c in enumerate(r) if c not in (None, ""))
    return [(r + [None] * width)[:width] for r in rows]


def _values(cells: list, name: str, where: list[str]) -> list[float]:
    out = []
    for c, w in zip(cells, where):
        v = _to_number(c)
        if v is None:  # never guess a figure that will be shown to people
            why = ("empty cell" if c in (None, "") else f"{c!r} can be read in two ways; write it without the separator"
                   if isinstance(c, str) and AMBIGUOUS.match(c.strip()) else f"{c!r} is not a number")
            raise StudioError(f"'{name}' / '{w}': {why}")
        out.append(v)
    return out


def series_from(rows: list[list], direction: str | None = None) -> dict:
    head, side = [str(c) for c in rows[0][1:]], [str(r[0]) for r in rows[1:]]
    if direction is None:
        looks = lambda names: sum(bool(PERIOD.match(n)) for n in names) / max(1, len(names))  # noqa: E731
        direction = "rows" if looks(head) > looks(side) else "columns"
    if direction == "rows":
        return {"periods": head, "series": [{"name": n, "values": _values(r[1:], n, head)} for n, r in zip(side, rows[1:])]}
    return {"periods": side, "series": [{"name": n, "values": _values([r[i + 1] for r in rows[1:]], n, side)}
                                        for i, n in enumerate(head)]}


def load_data(project: Project, sc: dict) -> None:
    """Fills the scene's numbers from "data" and copies a built-in map into the project."""
    if sc.get("type") == "dtMap" and isinstance(sc.get("geo"), str) and not sc["geo"].lower().endswith((".json", ".geojson")):
        src = MAPS / f"{Path(sc['geo']).name}.geojson"
        if not src.is_file():
            raise StudioError(f"no built-in map '{sc['geo']}' (have: {', '.join(p.stem for p in sorted(MAPS.glob('*.geojson')))})")
        # the name carries the content: a corrected map must not lose against an older copy in the project
        dst = project.dir / "assets" / "maps" / f"{src.stem}-{hashlib.sha256(src.read_bytes()).hexdigest()[:8]}.geojson"
        if not dst.exists():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dst)
        sc["geo"] = dst.relative_to(project.dir).as_posix()
    spec = sc.pop("data", None)
    if spec is None:
        return
    spec = {"file": spec} if isinstance(spec, str) else spec
    if not isinstance(spec, dict):
        raise StudioError("'data' must be a file name or {file, sheet, series}")
    path = (project.dir / str(spec.get("file", ""))).resolve()
    if not path.is_relative_to(project.dir.resolve()) or not path.is_file():
        raise StudioError(f"data file not found in the project: {spec.get('file')}")
    rows = read_table(path, spec.get("sheet"))
    if len(rows[0]) < 2:
        raise StudioError(f"{path.name}: the table needs at least two columns (name, value)")
    if sc["type"] == "dtMap":
        sc["values"] = [{"name": str(r[0]), "value": _values([r[1]], str(r[0]), ["value"])[0],
                         **({"label": str(r[2])} if len(r) > 2 and r[2] else {})} for r in rows[1:]]
    else:
        sc.update(series_from(rows, spec.get("series")))


# ----- checks -----------------------------------------------------------------------------------

def _check_data(project: Project, sc: dict, t: str, where: str, errs: list[str]) -> None:
    if t == "dtMap":
        vals = sc.get("values")
        if not (isinstance(vals, list) and vals and all(isinstance(v, dict) and v.get("name") and _num(v.get("value")) for v in vals)):
            errs.append(f"{where}: 'values' must be a list of {{name, value}}")
            return
        path = project.dir / str(sc.get("geo"))
        if path.is_file():
            key = sc.get("nameKey", "name")
            try:
                areas = json.loads(path.read_text(encoding="utf-8"))["features"]
                names = {str((f.get("properties") or {}).get(key)) for f in areas}
            except (ValueError, KeyError, TypeError, AttributeError):
                errs.append(f"{where}: {sc['geo']} must be a GeoJSON FeatureCollection")
                return
            lost = [v["name"] for v in vals if v["name"] not in names]
            if lost:
                errs.append(f"{where}: not on the map: {', '.join(lost)}. Areas: {', '.join(sorted(names))}")
        return
    periods, series = sc.get("periods"), sc.get("series")
    if not (isinstance(periods, list) and isinstance(series, list) and series and len(periods) >= 2):
        errs.append(f"{where}: needs at least 2 periods and 1 series")
        return
    sc["periods"] = [str(p) for p in periods]
    for r in series:
        if not (isinstance(r, dict) and r.get("name") and isinstance(r.get("values"), list)
                and len(r["values"]) == len(periods) and all(_num(v) for v in r["values"])):
            errs.append(f"{where}: every series needs a name and one number per period ({len(periods)})")
            return
    if t == "dtRace" and any(v < 0 for r in series for v in r["values"]):
        errs.append(f"{where}: a race cannot show negative values")
    if t == "dtLines" and len(series) > 6:
        errs.append(f"{where}: more than 6 lines cannot be told apart")
    for c in sc.get("callouts") or []:
        if not (isinstance(c, dict) and isinstance(c.get("at"), int) and 0 <= c["at"] < len(periods)):
            errs.append(f"{where}: a callout's 'at' is the index of a period (0..{len(periods) - 1})")
        elif c.get("series") and c["series"] not in [r["name"] for r in series]:
            errs.append(f"{where}: callout series {c['series']!r} does not exist")


def _check_actors(sc: dict, where: str, errs: list[str]) -> None:
    actors = sc.get("actors")
    if not (isinstance(actors, list) and 1 <= len(actors) <= 5 and all(isinstance(a, dict) for a in actors)):
        errs.append(f"{where}: 'actors' must list 1 to 5 people")
        return
    for a in actors:
        keys = a.get("poses") or []
        if not (isinstance(keys, list) and all(isinstance(k, dict) and _num(k.get("at")) for k in keys)):
            errs.append(f"{where}: 'poses' needs entries {{at, pose}}")
            continue
        if any(not one_of(p, POSES) for p in [a.get("pose", "stand"), *(k.get("pose") for k in keys)]):
            errs.append(f"{where}: pose must be one of {', '.join(sorted(POSES))}")
        for key, allowed in ACTOR_CHOICES.items():
            if a.get(key) is not None and not one_of(a[key], allowed):
                errs.append(f"{where}: actor {key} must be one of {', '.join(sorted(allowed))}")
        if a.get("color") is not None and not re.fullmatch(r"#[0-9a-fA-F]{6}", str(a["color"])):
            errs.append(f"{where}: actor color must look like #22AA88")
        for line in a["say"] if isinstance(a.get("say"), list) else [a["say"]] if a.get("say") else []:
            if not (isinstance(line, dict) and _num(line.get("at")) and isinstance(line.get("text"), str) and line["text"]):
                errs.append(f"{where}: 'say' needs entries {{at, text}}")
    for ic in sc.get("icons") or []:
        if not (isinstance(ic, dict) and one_of(ic.get("icon"), ICONS) and _num(ic.get("x")) and _num(ic.get("y"))):
            errs.append(f"{where}: icons need 'icon' ({', '.join(sorted(ICONS))}), 'x' and 'y'")


def check(project: Project, sc: dict, t: str, where: str, errs: list[str]) -> None:
    for key in ("title", "subtitle", "source", "unit", "file"):
        if sc.get(key) is not None and not isinstance(sc[key], str):
            errs.append(f"{where}: '{key}' must be text")
    if t.startswith("dt"):
        _check_data(project, sc, t, where, errs)
    elif t == "exScene":
        _check_actors(sc, where, errs)
    elif t == "cdEditor":
        if isinstance(sc.get("code"), list):
            sc["code"] = "\n".join(str(x) for x in sc["code"])
        n = str(sc.get("code", "")).count("\n") + 1
        if n > 24:
            errs.append(f"{where}: {n} lines of code are too small to read (at most 24)")
        for f in sc.get("focus") or []:
            r = f.get("lines") if isinstance(f, dict) else None
            if not (isinstance(r, list) and len(r) == 2 and all(isinstance(x, int) for x in r) and 1 <= r[0] <= r[1] <= n):
                errs.append(f"{where}: focus needs 'lines': [first, last] between 1 and {n}")
    elif t == "cdShell":
        for line in sc.get("lines") or []:
            if not (isinstance(line, dict) and any(isinstance(line.get(k), str) for k in ("cmd", "out", "progress"))):
                errs.append(f"{where}: every line needs 'cmd', 'out' or 'progress' text")
