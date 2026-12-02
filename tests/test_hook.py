"""Tests for the source-protection PreToolUse hook."""

import json
import subprocess
import sys
import unittest
from pathlib import Path

HOOK = Path(__file__).resolve().parents[1] / ".claude" / "hooks" / "protect_sources.py"


def decide(tool: str, **tool_input) -> str:
    payload = json.dumps({"tool_name": tool, "tool_input": tool_input})
    out = subprocess.run([sys.executable, str(HOOK)], input=payload, capture_output=True, text=True).stdout
    return "deny" if out.strip() else "allow"


class TestHook(unittest.TestCase):
    def test_denied(self):
        cases = [
            ("Write", {"file_path": r"C:\Users\me\video-studio\projects\demo\source\a.mp4"}),
            ("Edit", {"file_path": "C:/studio/input/videos/notes.txt"}),
            ("Bash", {"command": "rm projects/demo/source/clip.mp4"}),
            ("Bash", {"command": 'mv "C:/x/projects/p1/source/a.mp4" /tmp/'}),
            ("PowerShell", {"command": r"Remove-Item input\videos\x.mov"}),
            ("PowerShell", {"command": r"Move-Item .\projects\p\source\a.mp4 D:\\"}),
            ("Bash", {"command": "echo hi > input/videos/x.txt"}),
            ("Bash", {"command": "del projects\\p\\source\\a.mp4"}),
        ]
        for tool, ti in cases:
            with self.subTest(tool=tool, ti=ti):
                self.assertEqual(decide(tool, **ti), "deny")

    def test_allowed(self):
        cases = [
            ("Write", {"file_path": "C:/Users/me/video-studio/projects/demo/renders/a.txt"}),
            ("Edit", {"file_path": "tools/studio/input.py"}),
            ("Bash", {"command": "ffprobe input/videos/x.mov"}),
            ("Bash", {"command": "uv run studio import demo input/videos/x.mov"}),
            ("PowerShell", {"command": r"uv run studio analyze demo"}),
            ("Bash", {"command": "rm projects/demo/intermediates/tmp.mp4"}),
            ("Read", {"file_path": "projects/demo/source/a.mp4"}),
        ]
        for tool, ti in cases:
            with self.subTest(tool=tool, ti=ti):
                self.assertEqual(decide(tool, **ti), "allow")


if __name__ == "__main__":
    unittest.main()
