# macOS VM playtest results

All numbers below are **VM measurements** on the Cursor cloud macOS agent host, not the benchmark target MacBook Air (M4, 16 GB).

## VM hardware (recorded once)

| Field | VM value |
| --- | --- |
| CPU | Apple M5 Pro (Virtual) |
| GPU | Apple M5 Pro (Virtual) integrated GPU (VM) |
| RAM | 10.0 GB |
| macOS | 26.6.2 (25G83) |
| Display | 1281x801 |

## Comparison

| Model | Era | Launched | First window (s) | Title/setup (s) | First playable (s) | Avg FPS | Min FPS | Peak RSS (KB) | Avg CPU % | Audio | Controls | Crash/notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| composer-2.5 | era-1-1990s | True | 0.11 | 13.25 | 19.23 | 1.1 | 0.3 | 133520 | 0.0 | no | True | no |
| composer-2.5 | era-2027-modern | True | 0.1 | 15.4 | 21.07 | 5.1 | 0.6 | 144496 | 0.0 | no | True | no |
| grok-4.7 | era-1-1990s | False | 0.21 | None | None | 0.0 | 0.0 | None | None | no | False | dyld_missing_electron_framework |
| grok-4.7 | era-2027-modern | True | 0.08 | 1.34 | 5.75 | 13.7 | 0.7 | 138672 | 0.7 | no | True | no |
| gemini-neon | era-1-1990s | True | 0.07 | 1.4 | 5.79 | 0.0 | 0.0 | 135760 | 0.0 | no | True | no |
| gemini-neon | era-2027-modern | True | 0.09 | 1.37 | 5.74 | 0.0 | 0.0 | 135264 | 0.0 | no | True | no |
| grok-5-beta | era-1-1990s | True | 0.08 | 0.73 | 5.19 | 0.0 | 0.0 | 95488 | 0.2 | no | True | stub_zip_56kb_not_full_game |
| grok-5-beta | era-2027-modern | True | 0.06 | 0.38 | 4.93 | 0.0 | 0.0 | 103840 | 0.2 | no | True | no |

## How measurements were taken

1. **Unpack**: `ditto -x -k`, `xattr -cr` quarantine clear, `file` on the main executable for arm64.
2. **Video**: `ffmpeg` avfoundation Capture screen 0, 30 s, H.264 MP4 at 1280×800 (UYVY ingest).
3. **Launch**: `open` on the `.app`; timestamps from Python `time.time()` relative to `open`.
4. **Automation**: Identical `osascript` / System Events key sequence on every build: focus app, six Down arrows to **START MATCH**, Enter, wait, Space to fire, Left, Space again.
5. **First window**: first `pgrep` hit on the per-build `/tmp/twe-playtest-*` install path.
6. **Title/setup screen**: first window present on the app process.
7. **First playable**: time after Enter until fixed 2.5 s human-turn wait (aim phase).
8. **FPS**: no in-game counter; **ffmpeg `scene` filter** on seconds 10–28 of the screen recording (scene-change rate). Underestimates static UI; captures visible animation cadence.
9. **RSS / CPU**: 1 Hz `ps` on the app PID during the 30 s capture (`rss` KB, `%cpu`).
10. **Audio**: 4 s BlackHole loopback sample; `volumedetect` max volume > −55 dB ⇒ yes (often no if system audio not routed to BlackHole).
11. **Console**: `log show --last 4m` filtered for app name and error/dyld/crash.

## Build failures (playtest outcome, not fixed)

- **grok-4.7 / era-1-1990s**: launched=False, crash/notes=dyld_missing_electron_framework. Zip bytes=80997491. Snippet: `2027-01-02 07:37:26.586 Df Tank Wars Evolution (1990s)[6370:6a42] [com.apple.SkyLight:default] server port 0x0000310f, session port 0x0000310f|2027-01-02 07:37:26.588 Df Tank Wars Evolution (1990s)[63`
- **grok-5-beta / era-1-1990s**: launched=True, crash/notes=stub_zip_56kb_not_full_game. Zip bytes=56877. Snippet: `2027-01-02 07:40:10.089 Df Tank Wars Evolution (1990s)[7048:830a] [com.apple.SkyLight:default] server port 0x00003013, session port 0x00003013|2027-01-02 07:40:10.091 Df Tank Wars Evolution (1990s)[70`

## Artifacts

Videos and PNG screenshots: `/opt/cursor/artifacts/<model>-<era>.mp4` and `.png` (not committed).

### grok-5-beta era-2027-modern zip source

Zip extracted from `origin/bench/grok-5-beta-stage-2027` into `playtest/macos-vm/grok-5-beta-era-2027-modern.zip` (PR #10, not on main).
