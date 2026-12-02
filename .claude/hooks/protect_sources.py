"""PreToolUse hook: block edits/deletes/moves of original media.

Protected: <studio>/input/** and <studio>/projects/*/source/**
Blocks Write/Edit into those paths, and shell commands that both mention a
protected path AND use a destructive verb or redirect. Reads stay allowed.
"""

import json
import re
import sys

PROTECTED = re.compile(r"(^|[\\/\s\"'])(projects[\\/][^\\/\s\"']+[\\/]source|input)[\\/]", re.I)
DESTRUCTIVE = re.compile(
    r"(\b(rm|del|erase|rmdir|rd|mv|move|ren|rename|unlink|truncate|shred|attrib|icacls|takeown)\b"
    r"|Remove-Item|Move-Item|Rename-Item|Clear-Content|Set-Content|Add-Content|Out-File|Set-ItemProperty"
    r"|\bsed\s+-i|>\s*[\"']?[^\s|&]*(source|input)[\\/])",
    re.I,
)


def deny(reason: str) -> None:
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason}}))
    sys.exit(0)


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except json.JSONDecodeError:
        return
    tool = data.get("tool_name", "")
    ti = data.get("tool_input", {}) or {}
    if tool in ("Write", "Edit", "MultiEdit", "NotebookEdit"):
        path = (ti.get("file_path") or ti.get("notebook_path") or "").replace("\\", "/")
        if PROTECTED.search("/" + path):
            deny(f"Video Studio safety: '{path}' is original source media (input/ or projects/*/source/). "
                 "Write results to the project's renders/, output/ or intermediates/ instead.")
    elif tool in ("Bash", "PowerShell"):
        cmd = ti.get("command", "")
        if PROTECTED.search(cmd) and DESTRUCTIVE.search(cmd):
            deny("Video Studio safety: this command would modify, move or delete original source media "
                 "(input/ or projects/*/source/). Use the studio CLI, which writes only to project output folders. "
                 "If the user explicitly wants this, ask them to run it themselves.")


if __name__ == "__main__":
    main()
