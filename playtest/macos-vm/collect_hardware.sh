#!/bin/bash
OUT="/agent/repos/tank-wars-evolution-bench/playtest/macos-vm/vm_hardware.json"
CPU=$(sysctl -n machdep.cpu.brand_string)
RAM_GB=$(sysctl -n hw.memsize | awk '{printf "%.1f", $1/1024/1024/1024}')
SW=$(sw_vers -productVersion)
BUILD=$(sw_vers -buildVersion)
RES=$(osascript -e 'tell application "Finder" to get bounds of window of desktop' | tr ',' 'x' | awk '{print $3-$1+1 "x" $4-$2+1}')
GPU="Apple M5 Pro (Virtual) integrated GPU (VM)"
python3 - "$OUT" <<PY
import json
data = {
  "label": "macOS cloud VM (not target MacBook Air M4 16GB)",
  "cpu": """$CPU""",
  "gpu": """$GPU""",
  "ram_gb": float("$RAM_GB"),
  "macos_version": "$SW",
  "macos_build": "$BUILD",
  "display_resolution": "$RES",
}
open("$OUT","w").write(json.dumps(data, indent=2))
print(json.dumps(data, indent=2))
PY