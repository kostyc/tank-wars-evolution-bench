#!/bin/bash
set -euo pipefail
ROOT="/agent/repos/tank-wars-evolution-bench"
DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DIR/metrics"
GROK2027_ZIP="$DIR/grok-5-beta-era-2027-modern.zip"
if [ ! -f "$GROK2027_ZIP" ]; then
  git -C "$ROOT" show origin/bench/grok-5-beta-stage-2027:grok-5-beta/era-2027-modern/dist-mac/TankWarsEvolution-2027-mac-arm64.zip > "$GROK2027_ZIP"
fi

BUILDS=(
  "composer-2.5|era-1-1990s|$ROOT/composer-2.5/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip"
  "composer-2.5|era-2027-modern|$ROOT/composer-2.5/era-2027-modern/dist-mac/TankWarsEvolution-2027-modern-mac-arm64.zip"
  "grok-4.7|era-1-1990s|$ROOT/grok-4.7/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip"
  "grok-4.7|era-2027-modern|$ROOT/grok-4.7/era-2027-modern/dist-mac/TankWarsEvolution-2027-mac-arm64.zip"
  "gemini-neon|era-1-1990s|$ROOT/gemini-neon/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip"
  "gemini-neon|era-2027-modern|$ROOT/gemini-neon/era-2027-modern/dist-mac/TankWarsEvolution-2027-mac-arm64.zip"
  "grok-5-beta|era-1-1990s|$ROOT/grok-5-beta/era-1-1990s/dist-mac/TankWarsEvolution-1990s-mac-arm64.zip"
  "grok-5-beta|era-2027-modern|$GROK2027_ZIP"
)

for entry in "${BUILDS[@]}"; do
  IFS='|' read -r model era zip <<< "$entry"
  echo "==== $model $era ===="
  if [ ! -f "$zip" ]; then
    echo "MISSING ZIP: $zip" >&2
    continue
  fi
  if "$DIR/run_one_build.sh" "$model" "$era" "$zip" | tee "$DIR/metrics/${model}-${era}.json"; then
    :
  else
    echo "{\"model\":\"$model\",\"era\":\"$era\",\"launched\":false,\"crash_or_dialog\":\"script_error\"}" >> "$DIR/metrics/${model}-${era}.json"
  fi
  killall "Tank Wars" 2>/dev/null || true
  killall Electron 2>/dev/null || true
  sleep 2
done