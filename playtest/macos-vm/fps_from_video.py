#!/usr/bin/env python3
"""Estimate average/min FPS from screen recording via scene-change timestamps."""
import re
import subprocess
import sys


def measure(mp4: str, start_s: float = 10.0, end_s: float = 28.0) -> tuple[float, float]:
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-ss",
        str(start_s),
        "-to",
        str(end_s),
        "-i",
        mp4,
        "-vf",
        "select='gt(scene,0.004)',metadata=print",
        "-an",
        "-f",
        "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    text = proc.stderr
    times: list[float] = []
    for line in text.splitlines():
        m = re.search(r"pts_time:([0-9.]+)", line)
        if m:
            times.append(float(m.group(1)) + start_s)
    if len(times) < 3:
        return 0.0, 0.0
    deltas = [times[i] - times[i - 1] for i in range(1, len(times)) if times[i] > times[i - 1]]
    if not deltas:
        return 0.0, 0.0
    fps_samples = [1.0 / d for d in deltas if d > 0.001]
    if not fps_samples:
        return 0.0, 0.0
    avg = sum(fps_samples) / len(fps_samples)
    return avg, min(fps_samples)


if __name__ == "__main__":
    path = sys.argv[1]
    a, m = measure(path)
    print(f"{a:.1f},{m:.1f}")