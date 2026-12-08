# ChipTune v1.0.0

An open-source chiptune music maker, a small FL-Studio-style tool for 8-bit music.
Created by: Bubberiffic (https://www.youtube.com/@bubberiffic)

## Downloads

| File | For |
|---|---|
| ChipTune-v1.0.0-windows-x64.zip | Windows 10/11 (64-bit). Unzip, then double-click ChipTune.exe. |
| ChipTune-v1.0.0-linux-x86_64.AppImage | Linux (64-bit). `chmod +x` it, then run it. No FUSE needed. |
| ChipTune-v1.0.0-macos-universal.zip | macOS 11+ (Apple Silicon and Intel). Unzip, then drag ChipTune.app into Applications. |
| ChipTune-v1.0.0-source.zip | Go + HTML/JS source code. |

Windows may show "Windows protected your PC" because the program is unsigned: click
"More info", then "Run anyway".

macOS will refuse to open the app the first time because it is not signed by an Apple developer:
click Done, then go to System Settings > Privacy & Security and click "Open Anyway" next to ChipTune.
If macOS says the app "is damaged", run `xattr -dr com.apple.quarantine /Applications/ChipTune.app`
once in Terminal. Your songs are saved in Documents/ChipTune.

## What's in this release
- Channel rack, piano roll (with FL-style slide notes), patterns and song playlist
- 8-bit pulse/triangle/wavetable/noise instruments, preset packs, sample and soundfont import
- WAV export, autosave and per-save backups
- Skins under EDIT > Preferences
- Windows, Linux and macOS builds

## Build info
- Built from commit fd94c5c ("Big Update") with Go 1.24.7
- Windows: `GOOS=windows go build -trimpath -ldflags "-H windowsgui -s -w"`
- Linux: `CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags "-s -w"`, packed with tools/mkappimage
- macOS: built later from the "Added macOS build" commit, which adds macOS support:
  `CGO_ENABLED=0 GOOS=darwin GOARCH=arm64|amd64 go build -trimpath -ldflags "-s -w"`,
  joined into one universal ChipTune.app with tools/mkmacapp
- SHA-256 checksums are in SHA256SUMS.txt
