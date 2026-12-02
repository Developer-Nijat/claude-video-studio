"""Generate a deterministic 10 s test clip with known scene cuts, black and silence.

Timeline (video):  0-3 testsrc2 | 3-4.5 black | 4.5-7.5 smptebars | 7.5-10 rgbtestsrc
Timeline (audio):  0-3 tone     | 3-5.5 silence                    | 5.5-10 tone
Expected: cuts near 3.0, 4.5, 7.5; black 3.0-4.5; silence 3.0-5.5.
"""

import subprocess
import sys
from pathlib import Path


def make(out: Path, w: int = 1280, h: int = 720) -> Path:
    out.parent.mkdir(parents=True, exist_ok=True)
    s = f"{w}x{h}"
    fc = ("[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,format=yuv420p[v]")
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
           "-f", "lavfi", "-i", f"testsrc2=s={s}:r=30:d=3",
           "-f", "lavfi", "-i", f"color=c=black:s={s}:r=30:d=1.5",
           "-f", "lavfi", "-i", f"smptebars=s={s}:r=30:d=3",
           "-f", "lavfi", "-i", f"rgbtestsrc=s={s}:r=30:d=2.5",
           "-f", "lavfi", "-i", "aevalsrc=if(between(t\\,3\\,5.5)\\,0\\,0.3*sin(2*PI*440*t)):s=48000:d=10",
           "-filter_complex", fc, "-map", "[v]", "-map", "4:a",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "128k",
           "-shortest", str(out)]
    subprocess.run(cmd, check=True)
    return out


if __name__ == "__main__":
    print(make(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "fixtures" / "sample.mp4"))
