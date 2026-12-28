"""Shape checks of the call track scenes (remotion/src/components/CallTrack*.tsx): nested keys that a render
would crash on. Called by compose.validate; durations are checked there."""

from __future__ import annotations

REQUIRED = {
    "ctHook": ["lines"], "ctName": ["name"], "ctScreen": ["file", "title"], "ctSources": ["title", "sources", "result"],
    "ctHold": ["title", "tracks", "modes", "switches"], "ctBadge": ["title", "file", "left", "right", "badge"],
    "ctOutage": ["title", "title2", "pc", "server"], "ctWords": ["items"], "ctEnd": ["name"],
}
FILE_KEYS = {"ctHook": ["file"], "ctScreen": ["file"], "ctBadge": ["file"], "ctEnd": ["logo", "partnerLogo"]}
KINDS = {"screen", "mic", "system"}
KEEP = {"all", "screen", "audio", "none"}
LAYOUTS = {"side", "wide"}
OUTAGE_TAIL = 2.4  # seconds the waiting files need to leave (CtOutage in CallTrackDiagrams.tsx)
OUTAGE_LABELS = {"online", "offline", "recording", "queue", "sent"}
TEXT_KEYS = ("title", "title2", "eyebrow", "name", "tagline", "note", "left", "right", "pc", "server", "holdLabel",
             "label", "caption")


def _num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _text(v) -> bool:
    return isinstance(v, str) and bool(v)


def _texts(v, low: int, most: int) -> bool:
    return isinstance(v, list) and low <= len(v) <= most and all(_text(x) for x in v)


def _tracks(v, low: int, most: int) -> bool:
    return isinstance(v, list) and low <= len(v) <= most and all(
        isinstance(x, dict) and _text(x.get("label")) and _one_of(x.get("kind"), KINDS) for x in v)


def _one_of(v, allowed: set[str]) -> bool:
    return isinstance(v, str) and v in allowed


def _span(v) -> bool:
    return isinstance(v, dict) and _num(v.get("from")) and _num(v.get("to")) and v["from"] < v["to"]


def _check_strip(strip, where: str, errs: list[str]) -> None:
    if not isinstance(strip, dict) or not _tracks(strip.get("tracks"), 1, 4):
        errs.append(f"{where}: strip needs 1 to 4 'tracks' with a 'label' and a 'kind' ({', '.join(sorted(KINDS))})")
        return
    if not (_num(strip.get("from")) and _num(strip.get("to")) and strip["from"] <= strip["to"]):
        errs.append(f"{where}: strip 'from' and 'to' are call-clock seconds, from <= to")
    if strip.get("span") is not None and not (_num(strip["span"]) and strip["span"] >= 5):
        errs.append(f"{where}: strip 'span' (visible seconds) must be a number >= 5")
    if strip.get("end") is not None and not (_num(strip["end"]) and strip["end"] > 0):
        errs.append(f"{where}: strip 'end' must be a number > 0")
    hold = strip.get("hold")
    if hold is not None and not (_span(hold) and _one_of(hold.get("keep"), KEEP)):
        errs.append(f"{where}: strip 'hold' needs from < to and 'keep' ({', '.join(sorted(KEEP))})")
    if strip.get("offline") is not None and not _span(strip["offline"]):
        errs.append(f"{where}: strip 'offline' needs from < to")


def _check_badge(badge, where: str, errs: list[str]) -> None:
    if not (isinstance(badge, list) and badge and all(
            isinstance(b, dict) and _num(b.get("at")) and b["at"] >= 0 and _text(b.get("text"))
            and isinstance(b.get("hold", False), bool) for b in badge)):
        errs.append(f"{where}: badge must be a list of {{at, text, hold}} (scene seconds)")


def _check_recording(sc: dict, where: str, errs: list[str]) -> None:
    if "aspect" in sc and not (_num(sc["aspect"]) and 0.5 <= sc["aspect"] <= 2.4):
        errs.append(f"{where}: aspect (recording width / height) must be a number from 0.5 to 2.4")
    if sc.get("start") is not None and not (_num(sc["start"]) and sc["start"] >= 0):
        errs.append(f"{where}: 'start' must be a number >= 0")
    if sc.get("rate") is not None and not (_num(sc["rate"]) and sc["rate"] > 0):
        errs.append(f"{where}: 'rate' must be a number > 0")
    parts = sc.get("parts")
    if parts is not None and not (isinstance(parts, list) and parts and all(
            isinstance(p, dict) and _num(p.get("start")) and p["start"] >= 0 and _num(p.get("duration")) and p["duration"] > 0
            and (p.get("rate") is None or _num(p["rate"]) and p["rate"] > 0) for p in parts)):
        errs.append(f"{where}: parts must be a list of {{start, duration, rate}}")


def check(sc: dict, t: str, where: str, errs: list[str], width: int, height: int) -> None:
    if not (width >= height * 1.6 or height >= width * 1.6):
        errs.append(f"{where}: the ct* scenes are laid out for 16:9 and 9:16")
    for key in TEXT_KEYS:
        if sc.get(key) is not None and not isinstance(sc[key], str):
            errs.append(f"{where}: '{key}' must be text")
    if sc.get("emphasis") is not None and not _texts(sc["emphasis"], 0, 20):
        errs.append(f"{where}: 'emphasis' must be a list of non-empty strings")
    if sc.get("points") is not None and not _texts(sc["points"], 0, 4):
        errs.append(f"{where}: 'points' must list at most 4 lines")
    if sc.get("strip") is not None:
        _check_strip(sc["strip"], where, errs)
    if sc.get("badge") is not None:
        _check_badge(sc["badge"], where, errs)
    try:
        dur = float(sc.get("duration") or 0)
    except (TypeError, ValueError):
        dur = 0.0  # compose.validate reports it
    if t == "ctHook":
        if not _texts(sc.get("lines"), 2, 2):
            errs.append(f"{where}: 'lines' needs exactly 2 texts")
        if sc.get("switchAt") is not None and not (_num(sc["switchAt"]) and 0 < sc["switchAt"] < dur):
            errs.append(f"{where}: 'switchAt' must fall inside the scene")
    if t in ("ctHook", "ctScreen", "ctBadge"):
        _check_recording(sc, where, errs)
    if t == "ctScreen" and sc.get("layout") not in (None, *LAYOUTS):
        errs.append(f"{where}: layout must be side or wide")
    if t == "ctScreen" and sc.get("side") not in (None, "left", "right"):
        errs.append(f"{where}: side must be left or right")
    if t == "ctSources":
        if not _tracks(sc.get("sources"), 2, 5):
            errs.append(f"{where}: 'sources' needs 2 to 5 entries with a 'label' and a 'kind'")
        r = sc.get("result")
        if not (isinstance(r, dict) and _text(r.get("label")) and (r.get("sub") is None or isinstance(r["sub"], str))):
            errs.append(f"{where}: 'result' must be an object with a text 'label'")
    if t == "ctHold":
        if not _tracks(sc.get("tracks"), 1, 4):
            errs.append(f"{where}: 'tracks' needs 1 to 4 entries with a 'label' and a 'kind'")
        if not _texts(sc.get("switches"), 2, 2):
            errs.append(f"{where}: 'switches' needs 2 labels (screen, audio)")
        modes = sc.get("modes")
        if not (isinstance(modes, list) and 1 <= len(modes) <= 4 and all(
                isinstance(m, dict) and _text(m.get("label")) and _one_of(m.get("keep"), KEEP)
                and all(m.get(k) is None or isinstance(m[k], str) for k in ("sub", "badge")) for m in modes)):
            errs.append(f"{where}: 'modes' needs 1 to 4 entries with a 'label' and 'keep' ({', '.join(sorted(KEEP))})")
        elif dur < 1 + len(modes):
            errs.append(f"{where}: too short, needs at least 1 s per mode plus 1 s")
    if t == "ctOutage":
        off, back = sc.get("offAt", dur * 0.25), sc.get("backAt", dur * 0.65)
        if not (_num(off) and _num(back) and 0 < off <= back - 1 and back + OUTAGE_TAIL <= dur):
            errs.append(f"{where}: needs offAt > 0, backAt at least 1 s later and {OUTAGE_TAIL} s after it for the files to arrive")
        labels = sc.get("labels")
        if labels is not None and not (isinstance(labels, dict) and set(labels) <= OUTAGE_LABELS
                                       and all(isinstance(v, str) for v in labels.values())):
            errs.append(f"{where}: 'labels' takes text for {', '.join(sorted(OUTAGE_LABELS))}")
    if t == "ctWords" and not _texts(sc.get("items"), 1, 5):
        errs.append(f"{where}: 'items' needs 1 to 5 texts")
    if t == "ctWords" and dur < 1.5:
        errs.append(f"{where}: too short, needs at least 1.5 s")
