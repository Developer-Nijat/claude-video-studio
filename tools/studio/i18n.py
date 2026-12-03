"""Language versions of one composition.

A composition can reference texts (and per-language files) by key: any JSON value "@key" is replaced by
strings[lang][key] from a strings file next to it:

  compositions/promo.json          {"i18n": "compositions/promo.strings.json", "scenes": [
                                      {"type": "pgHook", "title": "@hook.title", "emphasis": "@hook.em"},
                                      {"type": "device", "file": "@clip.home", ...}]}
  compositions/promo.strings.json  {"az": {"hook.title": "Söhbətin nə deyir?", "hook.em": ["nə"],
                                          "clip.home": "source/az-01-home.mp4"},
                                    "en": {...}}

`studio compose <p> promo --lang en` renders promo-en; `--lang all` renders every language.
`studio i18n <p> promo --extract az` turns an existing single-language spec into a keyed spec plus a strings
file (new files, nothing overwritten); `studio i18n <p> promo --check` lists missing keys and texts that
grew a lot in translation (they may not fit the layout).
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from .project import Project, StudioError

TEXT_KEYS = {"title", "subtitle", "text", "caption", "eyebrow", "note", "tagline", "cta", "label", "verdict",
             "chipsTitle", "role", "status", "lead", "disclaimer", "url", "tag", "badge"}
LIST_KEYS = {"chips", "emphasis", "captions", "handles", "items"}
_KEY = re.compile(r"^@[A-Za-z0-9_.-]+$")


def strings_path(project: Project, spec: dict, spec_path: Path) -> Path:
    ref = spec.get("i18n")
    if isinstance(ref, str):
        p = (project.dir / ref).resolve()
    else:
        p = spec_path.with_name(spec_path.stem + ".strings.json")
    if not p.is_file():
        raise StudioError(f"Strings file not found: {p}")
    return p


def load_strings(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        raise StudioError(f"{path.name} is not valid JSON: {e}") from None
    if not isinstance(data, dict) or not all(isinstance(v, dict) for v in data.values()):
        raise StudioError(f"{path.name} must map language -> {{key: value}}")
    return data


def apply(spec: dict, strings: dict, lang: str) -> dict:
    if lang not in strings:
        raise StudioError(f"No '{lang}' strings (have: {', '.join(strings)})")
    table = strings[lang]
    missing: list[str] = []

    def walk(v):
        if isinstance(v, str) and _KEY.match(v):
            k = v[1:]
            if k not in table:
                missing.append(k)
                return v
            return table[k]
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, dict):
            return {k: walk(x) for k, x in v.items()}
        return v

    out = walk({k: v for k, v in spec.items() if k != "i18n"})
    if missing:
        raise StudioError(f"'{lang}' is missing {len(missing)} key(s): {', '.join(sorted(set(missing)))}")
    out["lang"] = lang
    return out


def extract(spec: dict, lang: str) -> tuple[dict, dict]:
    """Keyed copy of a spec and its strings table for `lang`. Keys: s<scene>.<field>[.<n>]."""
    table: dict = {}

    def walk(v, path: str, key: str | None):
        if isinstance(v, str) and key in TEXT_KEYS and v.strip() and not _KEY.match(v):
            table[path] = v
            return "@" + path
        if isinstance(v, list) and key in LIST_KEYS and all(isinstance(x, str) for x in v):
            table[path] = v
            return "@" + path
        if isinstance(v, list):
            return [walk(x, f"{path}.{i + 1}", key) for i, x in enumerate(v)]
        if isinstance(v, dict):
            return {k: walk(x, f"{path}.{k}", k) for k, x in v.items()}
        return v

    new = dict(spec)
    new["scenes"] = [walk(sc, f"s{i + 1}", None) for i, sc in enumerate(spec.get("scenes") or [])]
    return new, {lang: table}


def check(strings: dict) -> list[str]:
    langs = list(strings)
    issues = []
    if not langs:
        return ["no languages"]
    keys = set().union(*(set(t) for t in strings.values()))
    for lang in langs:
        miss = sorted(keys - set(strings[lang]))
        if miss:
            issues.append(f"{lang}: missing {', '.join(miss)}")
    base = langs[0]
    for lang in langs[1:]:
        for k, v in strings[lang].items():
            a = strings[base].get(k)
            if isinstance(a, str) and isinstance(v, str) and len(a) >= 8 and len(v) > len(a) * 1.35:
                issues.append(f"{lang}: '{k}' is {len(v) / len(a):.1f}x longer than {base} ({len(v)} vs {len(a)} "
                              f"chars): check that it fits")
    return issues
