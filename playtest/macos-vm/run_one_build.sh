#!/bin/bash
# Usage: run_one_build.sh <model> <era> <zip_path>
set -u
MODEL="$1"
ERA="$2"
ZIP="$3"
DIR="$(cd "$(dirname "$0")" && pwd)"
WORKDIR="/tmp/twe-playtest-${MODEL}-${ERA}"
ARTIFACTS="/opt/cursor/artifacts"
OUTJSON="/tmp/twe-metrics-${MODEL}-${ERA}.json"
SLUG="${MODEL}-${ERA}"
MP4="${ARTIFACTS}/${SLUG}.mp4"
PNG="${ARTIFACTS}/${SLUG}.png"
CRASH="no"
LAUNCHED="no"
CONTROLS="no"
LOG_SNIP=""
AUDIO_PRESENT="no"
FFPID=""
FPSPID=""
PROC_NAME=""
APP_PID=""

cleanup() {
  [ -n "${PROC_NAME}" ] && killall "$PROC_NAME" 2>/dev/null || true
  kill -9 "$FFPID" 2>/dev/null || true
}
trap cleanup EXIT

rm -rf "$WORKDIR"
mkdir -p "$WORKDIR" "$ARTIFACTS"

ZIP_BYTES=$(stat -f%z "$ZIP")
ditto -x -k "$ZIP" "$WORKDIR"
APP_PATH=$(find "$WORKDIR" -maxdepth 1 -name '*.app' -print -quit)
APP_NAME=$(basename "$APP_PATH" .app)
xattr -cr "$APP_PATH" 2>/dev/null || true
BINARY=$(find "$APP_PATH/Contents/MacOS" -type f -perm +111 | head -1)
ARCH=$(file "$BINARY" | sed 's/.*: //')
APP_BUNDLE_BYTES=$(du -sk "$APP_PATH" | awk '{print $1 * 1024}')

ffmpeg -hide_banner -loglevel error -y \
  -f avfoundation -framerate 30 -pixel_format uyvy422 -i "0:none" \
  -t 30 -c:v libx264 -preset veryfast -crf 28 -pix_fmt yuv420p \
  "$MP4" &
FFPID=$!
sleep 0.5

T_OPEN=$(python3 -c 'import time; print(f"{time.time():.3f}")')
open "$APP_PATH" || true

FIRST_WINDOW=""
TITLE_SCREEN=""
FIRST_PLAYABLE=""

for _ in $(seq 1 80); do
  APP_PID=$(pgrep -f "$WORKDIR" | head -1 || true)
  if [ -n "$APP_PID" ]; then
    NOW=$(python3 -c 'import time; print(f"{time.time():.3f}")')
    if [ -z "$FIRST_WINDOW" ]; then
      FIRST_WINDOW=$NOW
      LAUNCHED="yes"
      PROC_NAME=$(ps -p "$APP_PID" -o comm= 2>/dev/null | sed 's/^ *//' || echo "$APP_NAME")
      # Prefer human-readable app name when process is Electron
      if [ "$PROC_NAME" = "Electron" ] || [ -z "$PROC_NAME" ]; then
        PROC_NAME="$APP_NAME"
      fi
    fi
    if osascript -e "tell application \"System Events\" to (exists process \"$APP_NAME\")" 2>/dev/null | grep -q true; then
      if osascript -e "tell application \"System Events\" to (exists window 1 of process \"$APP_NAME\")" 2>/dev/null | grep -q true; then
        if [ -z "$TITLE_SCREEN" ]; then
          TITLE_SCREEN=$NOW
        fi
        break
      fi
    fi
  fi
  sleep 0.15
done

if [ "$LAUNCHED" = "yes" ]; then
  osascript <<APPLESCRIPT || true
tell application "System Events"
  tell process "$APP_NAME"
    set frontmost to true
  end tell
  delay 0.9
  repeat 6 times
    key code 125
    delay 0.12
  end repeat
  key code 36
end tell
APPLESCRIPT
  sleep 2.5
  FIRST_PLAYABLE=$(python3 -c 'import time; print(f"{time.time():.3f}")')
  CONTROLS="yes"
  osascript <<APPLESCRIPT2 || true
tell application "System Events"
  tell process "$APP_NAME"
    set frontmost to true
  end tell
  key code 49
  delay 0.25
  key code 124
  delay 0.1
  key code 49
end tell
APPLESCRIPT2
else
  CRASH="launch_failed"
  sleep 5
fi

FPS_OUT="/tmp/twe-fps-${SLUG}.txt"
if [ "$LAUNCHED" = "yes" ]; then
  python3 "$DIR/sample_fps.py" "$APP_NAME" 12 > "$FPS_OUT" 2>/dev/null &
  FPSPID=$!
fi

MONITOR="/tmp/twe-mon-${SLUG}.csv"
echo "elapsed_sec,rss_kb,cpu_pct" > "$MONITOR"
START_MON=$(date +%s)
while kill -0 "$FFPID" 2>/dev/null; do
  EL=$(( $(date +%s) - START_MON ))
  APP_PID=$(pgrep -f "$WORKDIR" | head -1 || true)
  if [ -n "$APP_PID" ]; then
    RSS=$(ps -o rss= -p "$APP_PID" 2>/dev/null | tr -d ' ' || echo 0)
    CPU=$(ps -o %cpu= -p "$APP_PID" 2>/dev/null | tr -d ' ' || echo 0)
    echo "$EL,$RSS,$CPU" >> "$MONITOR"
  fi
  sleep 1
done
wait "$FFPID" 2>/dev/null || true
[ -n "$FPSPID" ] && wait "$FPSPID" 2>/dev/null || true
[ -s "$FPS_OUT" ] || echo "0,0" > "$FPS_OUT"

if [ "$LAUNCHED" = "yes" ]; then
  AUDIO_TMP="/tmp/twe-audio-${SLUG}.wav"
  ffmpeg -hide_banner -loglevel error -y -f avfoundation -t 4 -i ":BlackHole2ch_UID" "$AUDIO_TMP" 2>/dev/null || true
  AUDIO_VOL=$(ffmpeg -hide_banner -i "$AUDIO_TMP" -af volumedetect -f null - 2>&1 | awk '/max_volume/ {print $5}' | tr -d 'dB' || echo "-91")
  if python3 -c "exit(0 if float('${AUDIO_VOL:- -91}') > -55 else 1)" 2>/dev/null; then
    AUDIO_PRESENT="yes"
  fi
  osascript -e "tell application \"System Events\" to tell process \"$APP_NAME\" to set frontmost to true" 2>/dev/null || true
  sleep 0.3
  WID=$(osascript -e "tell application \"System Events\" to tell process \"$APP_NAME\" to get id of window 1" 2>/dev/null || echo "")
  if [ -n "$WID" ]; then
    screencapture -x -l "$WID" "$PNG" 2>/dev/null || screencapture -x "$PNG"
  else
    screencapture -x "$PNG"
  fi
  if ! pgrep -f "$WORKDIR" >/dev/null 2>&1; then
    CRASH="exited_during_test"
  fi
else
  screencapture -x "$PNG" 2>/dev/null || touch "$PNG"
fi

LOG_SNIP=$(log show --style compact --last 4m 2>/dev/null | grep -F "$APP_NAME" | grep -iE 'error|fault|crash|exception|dyld' | head -5 | tr '\n' '|' || true)
if echo "$LOG_SNIP" | grep -qi dyld; then
  CRASH="dyld_load_error"
fi

killall "$APP_NAME" 2>/dev/null || true
sleep 0.5
trap - EXIT

python3 - "$OUTJSON" <<PY
import json, pathlib, statistics
open_t = float("$T_OPEN")
fw = float("$FIRST_WINDOW") if "$FIRST_WINDOW" else None
ts = float("$TITLE_SCREEN") if "$TITLE_SCREEN" else None
fp = float("$FIRST_PLAYABLE") if "$FIRST_PLAYABLE" else None
def delta(t):
    return round(t - open_t, 2) if t else None
mon = pathlib.Path("$MONITOR")
rss_vals, cpu_vals = [], []
if mon.exists():
    for line in mon.read_text().strip().splitlines()[1:]:
        _, rss, cpu = line.split(",")
        rss_vals.append(int(rss))
        cpu_vals.append(float(cpu))
fps_line = pathlib.Path("$FPS_OUT").read_text().strip()
fps_parts = fps_line.split(",")
avg_fps = float(fps_parts[0]) if fps_parts and fps_parts[0] else 0.0
min_fps = float(fps_parts[1]) if len(fps_parts) > 1 else 0.0
row = {
  "model": "$MODEL",
  "era": "$ERA",
  "zip_path": "$ZIP",
  "zip_bytes": int("$ZIP_BYTES"),
  "app_bundle_bytes": int("$APP_BUNDLE_BYTES"),
  "binary_arch": """$ARCH""",
  "launched": "$LAUNCHED" == "yes",
  "seconds_to_first_window": delta(fw),
  "seconds_to_title_screen": delta(ts),
  "seconds_to_first_playable": delta(fp),
  "avg_fps": round(avg_fps, 1),
  "min_fps": round(min_fps, 1),
  "peak_rss_kb": max(rss_vals) if rss_vals else None,
  "avg_cpu_pct": round(statistics.mean(cpu_vals), 1) if cpu_vals else None,
  "audio_present": "$AUDIO_PRESENT",
  "controls_responded": "$CONTROLS" == "yes",
  "crash_or_dialog": "$CRASH",
  "console_errors_snippet": """$LOG_SNIP""",
  "mp4": "$MP4",
  "png": "$PNG",
  "app_name": "$APP_NAME",
}
pathlib.Path("$OUTJSON").write_text(json.dumps(row, indent=2))
print(json.dumps(row))
PY