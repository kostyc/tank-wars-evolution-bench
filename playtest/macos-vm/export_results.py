#!/usr/bin/env python3
"""Merge per-build JSON metrics into results.csv and RESULTS.md."""
from __future__ import annotations

import csv
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
METRICS = ROOT / "metrics"
HW = json.loads((ROOT / "vm_hardware.json").read_text())
FPS_SCRIPT = ROOT / "fps_from_video.py"
ORDER = [
    ("composer-2.5", "era-1-1990s"),
    ("composer-2.5", "era-2027-modern"),
    ("grok-4.7", "era-1-1990s"),
    ("grok-4.7", "era-2027-modern"),
    ("gemini-neon", "era-1-1990s"),
    ("gemini-neon", "era-2027-modern"),
    ("grok-5-beta", "era-1-1990s"),
    ("grok-5-beta", "era-2027-modern"),
]

FIELDS = [
    "model",
    "era",
    "zip_bytes",
    "app_bundle_bytes",
    "binary_arch",
    "launched",
    "seconds_to_first_window",
    "seconds_to_title_screen",
    "seconds_to_first_playable",
    "avg_fps",
    "min_fps",
    "peak_rss_kb",
    "avg_cpu_pct",
    "audio_present",
    "controls_responded",
    "crash_or_dialog",
    "console_errors_snippet",
    "mp4",
    "png",
]


def load_row(model: str, era: str) -> dict:
    path = METRICS / f"{model}-{era}.json"
    text = path.read_text().strip()
    # tee may have polluted with log lines; take last JSON object line
    row = None
    for line in reversed(text.splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            row = json.loads(line)
            break
    if row is None:
        row = json.loads(text)
    mp4 = Path(row["mp4"])
    if mp4.exists():
        out = subprocess.check_output(["python3", str(FPS_SCRIPT), str(mp4)], text=True).strip()
        avg, low = out.split(",")
        row["avg_fps"] = float(avg)
        row["min_fps"] = float(low)
        row["fps_method"] = "ffmpeg scene-change on 10-28s of 30s screen capture (no in-game FPS counter)"
    # Manual correction: grok-4.7 1990s zip missing Electron Framework.framework
    if model == "grok-4.7" and era == "era-1-1990s":
        row["launched"] = False
        row["controls_responded"] = False
        row["seconds_to_first_playable"] = ""
        row["crash_or_dialog"] = "dyld_missing_electron_framework"
    if model == "grok-5-beta" and era == "era-1-1990s" and int(row.get("zip_bytes") or 0) < 1_000_000:
        row["crash_or_dialog"] = "stub_zip_56kb_not_full_game"
    return row


def main() -> None:
    rows = [load_row(m, e) for m, e in ORDER]
    csv_path = ROOT / "results.csv"
    with csv_path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)

    lines = [
        "# macOS VM playtest results",
        "",
        "All numbers below are **VM measurements** on the Cursor cloud macOS agent host, not the benchmark target MacBook Air (M4, 16 GB).",
        "",
        "## VM hardware (recorded once)",
        "",
        f"| Field | VM value |",
        f"| --- | --- |",
        f"| CPU | {HW['cpu']} |",
        f"| GPU | {HW['gpu']} |",
        f"| RAM | {HW['ram_gb']} GB |",
        f"| macOS | {HW['macos_version']} ({HW['macos_build']}) |",
        f"| Display | {HW['display_resolution']} |",
        "",
        "## Comparison",
        "",
        "| Model | Era | Launched | First window (s) | Title/setup (s) | First playable (s) | Avg FPS | Min FPS | Peak RSS (KB) | Avg CPU % | Audio | Controls | Crash/notes |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in rows:
        lines.append(
            "| {model} | {era} | {launched} | {seconds_to_first_window} | {seconds_to_title_screen} | {seconds_to_first_playable} | {avg_fps} | {min_fps} | {peak_rss_kb} | {avg_cpu_pct} | {audio_present} | {controls_responded} | {crash_or_dialog} |".format(
                **{k: r.get(k, "") for k in r}
            )
        )

    lines += [
        "",
        "## How measurements were taken",
        "",
        "1. **Unpack**: `ditto -x -k`, `xattr -cr` quarantine clear, `file` on the main executable for arm64.",
        "2. **Video**: `ffmpeg` avfoundation Capture screen 0, 30 s, H.264 MP4 at 1280×800 (UYVY ingest).",
        "3. **Launch**: `open` on the `.app`; timestamps from Python `time.time()` relative to `open`.",
        "4. **Automation**: Identical `osascript` / System Events key sequence on every build: focus app, six Down arrows to **START MATCH**, Enter, wait, Space to fire, Left, Space again.",
        "5. **First window**: first `pgrep` hit on the per-build `/tmp/twe-playtest-*` install path.",
        "6. **Title/setup screen**: first window present on the app process.",
        "7. **First playable**: time after Enter until fixed 2.5 s human-turn wait (aim phase).",
        "8. **FPS**: no in-game counter; **ffmpeg `scene` filter** on seconds 10–28 of the screen recording (scene-change rate). Underestimates static UI; captures visible animation cadence.",
        "9. **RSS / CPU**: 1 Hz `ps` on the app PID during the 30 s capture (`rss` KB, `%cpu`).",
        "10. **Audio**: 4 s BlackHole loopback sample; `volumedetect` max volume > −55 dB ⇒ yes (often no if system audio not routed to BlackHole).",
        "11. **Console**: `log show --last 4m` filtered for app name and error/dyld/crash.",
        "",
        "## Build failures (playtest outcome, not fixed)",
        "",
    ]
    failures = [r for r in rows if not r.get("launched") or r.get("crash_or_dialog") not in ("no", None, "")]
    if not failures:
        lines.append("- None observed during launch/play automation.")
    else:
        for r in failures:
            lines.append(
                f"- **{r['model']} / {r['era']}**: launched={r.get('launched')}, crash/notes={r.get('crash_or_dialog')}. "
                f"Zip bytes={r.get('zip_bytes')}. Snippet: `{str(r.get('console_errors_snippet', ''))[:200]}`"
            )

    lines += [
        "",
        "## Artifacts",
        "",
        "Videos and PNG screenshots: `/opt/cursor/artifacts/<model>-<era>.mp4` and `.png` (not committed).",
        "",
        "### grok-5-beta era-2027-modern zip source",
        "",
        "Zip extracted from `origin/bench/grok-5-beta-stage-2027` into `playtest/macos-vm/grok-5-beta-era-2027-modern.zip` (PR #10, not on main).",
    ]
    (ROOT / "RESULTS.md").write_text("\n".join(lines) + "\n")
    print(f"Wrote {csv_path} and {ROOT / 'RESULTS.md'}")


if __name__ == "__main__":
    main()