"""Speech test clips via Windows SAPI text-to-speech (no downloads). Windows only.

Each clip: sentences separated by known pauses, muxed onto a test pattern video.
"""

import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPTS = {
    "en": ("Microsoft Zira Desktop", [
        "Welcome to the local video studio.",
        "This clip tests speech recognition and subtitles.",
        "Baku is the capital of Azerbaijan.",
    ]),
    "ru": ("Microsoft Irina Desktop", [
        "Добро пожаловать в видеостудию.",
        "Это проверка распознавания речи.",
        "Баку является столицей Азербайджана.",
    ]),
}
PAUSE_MS = 1800


def make(lang: str, out: Path) -> Path:
    voice, sentences = SCRIPTS[lang]
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        wav = Path(td) / "speech.wav"
        ssml_body = f'<break time="{PAUSE_MS}ms"/>'.join(sentences)
        ps = (
            "Add-Type -AssemblyName System.Speech;"
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;"
            f"$s.SelectVoice('{voice}'); $s.Rate = 0;"
            f"$s.SetOutputToWaveFile('{wav}');"
            "$x = [IO.File]::ReadAllText($env:SSML_FILE, [Text.Encoding]::UTF8);"
            "$s.SpeakSsml($x); $s.Dispose()"
        )
        ssml = Path(td) / "t.ssml"
        ssml.write_text(
            f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="{"en-US" if lang == "en" else "ru-RU"}">'
            f'<break time="1000ms"/>{ssml_body}<break time="1500ms"/></speak>', encoding="utf-8")
        import os
        env = dict(os.environ, SSML_FILE=str(ssml))
        subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True, env=env)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav),
                        "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30", "-map", "1:v", "-map", "0:a",
                        "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-ar", "48000",
                        str(out)], check=True)
    return out


if __name__ == "__main__":
    lang = sys.argv[1] if len(sys.argv) > 1 else "en"
    print(make(lang, Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent / "fixtures" / f"speech_{lang}.mp4"))
