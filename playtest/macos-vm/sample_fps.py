#!/usr/bin/env python3
"""Estimate rendered FPS by hashing periodic window screenshots (no in-game FPS counter)."""
import hashlib
import subprocess
import sys
import time

def window_id(process_name: str) -> str | None:
    script = f'''
    tell application "System Events"
      if exists process "{process_name}" then
        if exists window 1 of process "{process_name}" then
          return id of window 1 of process "{process_name}"
        end if
      end if
    end tell
    '''
    try:
        out = subprocess.check_output(["osascript", "-e", script], text=True).strip()
        return out if out else None
    except subprocess.CalledProcessError:
        return None


def capture_hash(wid: str) -> bytes | None:
    path = f"/tmp/twe-fps-frame-{wid}.png"
    try:
        subprocess.run(
            ["screencapture", "-x", "-l", wid, path],
            check=True,
            capture_output=True,
            timeout=2,
        )
        data = open(path, "rb").read()
        # Downsample hash: every 4k bytes
        return hashlib.md5(data[::4096]).digest()
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, OSError):
        return None


def main() -> None:
    if len(sys.argv) < 3:
        print("0,0")
        return
    proc = sys.argv[1]
    duration = float(sys.argv[2])
    wid = window_id(proc)
    if not wid:
        print("0,0")
        return
    subprocess.run(["osascript", "-e", f'tell application "{proc}" to activate'], check=False)
    interval = 1.0 / 60.0
    samples: list[float] = []
    window_start = time.time()
    prev_hash: bytes | None = None
    frame_times: list[float] = []
    last_change = time.time()
    end = time.time() + duration
    while time.time() < end:
        h = capture_hash(wid)
        now = time.time()
        if h is not None and prev_hash is not None and h != prev_hash:
            frame_times.append(now - last_change)
            last_change = now
        if h is not None:
            prev_hash = h
        time.sleep(interval)
    if not frame_times:
        print("0,0")
        return
    fps_samples = [1.0 / dt for dt in frame_times if dt > 0.001]
    if not fps_samples:
        print("0,0")
        return
    avg = sum(fps_samples) / len(fps_samples)
    low = min(fps_samples)
    print(f"{avg:.1f},{low:.1f}")


if __name__ == "__main__":
    main()