# ChipTune v1.1.0

An open-source chiptune music maker, a small FL-Studio-style tool for 8-bit music.
Created by: Bubberiffic (https://www.youtube.com/@bubberiffic)

## Downloads

| File | For |
|---|---|
| ChipTune-v1.1.0-windows-x64.zip | Windows 10/11 (64-bit). Unzip, then double-click ChipTune.exe. |
| ChipTune-v1.1.0-linux-x86_64.AppImage | Linux (64-bit). `chmod +x` it, then run it. No FUSE needed. |
| ChipTune-v1.1.0-macos-universal.zip | macOS 11+ (Apple Silicon and Intel). Unzip, then drag ChipTune.app into Applications. |
| ChipTune-v1.1.0-source.zip | Go + HTML/JS source code. |

Windows may show "Windows protected your PC" because the program is unsigned: click
"More info", then "Run anyway".

macOS will refuse to open the app the first time because it is not signed by an Apple developer:
click Done, then go to System Settings > Privacy & Security and click "Open Anyway" next to ChipTune.
If macOS says the app "is damaged", run `xattr -dr com.apple.quarantine /Applications/ChipTune.app`
once in Terminal. Your songs are saved in Documents/ChipTune.

## What's new
- **Instrument folders:** + ADD now shows instruments in folders you can open and close, with a search box.
  Make your own with + NEW FOLDER, then drag instruments in or use MOVE TO. Your folders can mix built-in
  sounds and soundfont presets, and ChipTune remembers them.
- **Soundfonts when adding an instrument:** every .sf2 / .dls file in your Soundfonts folder is now a folder in
  that list, so you can hear its presets and add them directly.

Your songs and settings from v1.0.0 keep working. To update, replace the old program with the new one and leave
your Projects, Samples and Soundfonts folders where they are.

## Build info
- Built from the "Added instrument folders" commit with Go 1.24.7
- Windows: `GOOS=windows go build -trimpath -ldflags "-H windowsgui -s -w"`
- Linux: `CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags "-s -w"`, packed with tools/mkappimage
- macOS: `CGO_ENABLED=0 GOOS=darwin GOARCH=arm64|amd64 go build -trimpath -ldflags "-s -w"`,
  joined into one universal ChipTune.app with tools/mkmacapp
- SHA-256 checksums are in SHA256SUMS.txt
