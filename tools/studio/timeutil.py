"""Timestamp parsing and formatting."""

import re

_HMS = re.compile(r"^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$")


def parse_time(value: str | float | int) -> float:
    """Parse '62.5', '62.5s', '1:02.5', '00:01:02.500' into seconds."""
    if isinstance(value, (int, float)):
        return float(value)
    s = value.strip().lower().rstrip("s")
    m = _HMS.match(s)
    if m:
        h, mi, sec = m.groups()
        return int(h or 0) * 3600 + int(mi) * 60 + float(sec)
    try:
        return float(s)
    except ValueError:
        raise ValueError(f"Invalid timestamp: {value!r}") from None


def fmt_ts(seconds: float) -> str:
    """00:01:02.500"""
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"


def fmt_short(seconds: float) -> str:
    """1:02.5 style label for thumbnails."""
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    base = f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"
    return f"{base}.{ms // 100}"


def fmt_file(seconds: float) -> str:
    """File-name safe: 00h01m02s500"""
    return fmt_ts(seconds).replace(":", "h", 1).replace(":", "m", 1).replace(".", "s")
