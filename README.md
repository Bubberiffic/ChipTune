# ♪ ChipTune

A small chiptune music maker: an FL-Studio-style tool for making 8-bit music.
It runs offline on Windows, Linux and macOS, and all your songs stay on your computer.

Created by [Bubberiffic](https://www.youtube.com/@bubberiffic).

![The ChipTune piano roll with a melody](screenshots/piano-roll.png)

## Download

Get the latest version from the **[Releases page](https://github.com/Bubberiffic/ChipTune/releases/latest)**.

| System | File | How to run it |
|---|---|---|
| Windows 10/11 | `ChipTune-…-windows-x64.zip` | Unzip, then double-click `ChipTune.exe`. |
| Linux (64-bit) | `ChipTune-…-linux-x86_64.AppImage` | `chmod +x` it, then run it. No FUSE needed. |
| macOS 11+ | `ChipTune-…-macos-universal.zip` | Unzip, then drag `ChipTune.app` into Applications. |

The programs aren't signed, so the first launch needs one extra click:

- **Windows:** if "Windows protected your PC" appears, click **More info**, then **Run anyway**.
- **macOS:** when macOS refuses to open the app, click **Done**, then go to **System Settings > Privacy & Security**
  and click **Open Anyway** next to ChipTune. If macOS says the app "is damaged", run
  `xattr -dr com.apple.quarantine /Applications/ChipTune.app` once in Terminal.

## Features

### Channel rack and step sequencer
One row per instrument. Click or drag the 16 step buttons to program drums, and mute or solo any channel.

![The channel rack with a drum beat](screenshots/channel-rack.png)

### Piano roll
Draw, move and resize notes, edit velocity, select and copy, snap to a scale, and use FL-style **slide notes**
to bend notes that are already playing.

### Playlist
Arrange your patterns into a full song, then export it as a WAV file.

![The playlist with a song arrangement](screenshots/playlist.png)

### Sounds
- **8-bit basics:** 12.5% / 25% / 50% pulse waves, the NES 4-bit triangle, a drawable wavetable and chip arpeggios
- **Chip drums:** NES-style noise, pitch-swept kicks and toms
- **Preset packs:** the slow, echoey *Throne Room* set and the driven, dramatic *Battle King* set
- **Your own audio:** import WAV / MP3 / OGG / FLAC samples (with pitch detection), and **.sf2 / .dls soundfonts**
- **Folders:** soundfonts in your `Soundfonts` folder show up when you add an instrument, and you can group any
  sounds into folders of your own
- **Effects:** drive, bitcrusher, echo, tremolo, filters and a reverb hall
- **Tracker import:** open `.mod`, `.xm`, `.it` and FamiTracker `.ftm` songs as projects

### Skins
Pick a look under **EDIT > Preferences** (Ctrl+,). It only changes the look; your songs sound the same.

![The skin picker](screenshots/skins.png)

| Frutiger Aero Orange | Frutiger Aero Dark Green |
|---|---|
| ![ChipTune in the orange skin](screenshots/skin-1.png) | ![ChipTune in the dark green skin](screenshots/skin-2.png) |

## Where your files go

Your songs, exports, samples and soundfonts are saved in folders next to the program (`Projects`, `Exports`,
`Samples`, `Soundfonts`). On macOS, or if that folder is read-only, they go in `Documents/ChipTune` instead.
ChipTune autosaves every 90 seconds and keeps a backup of the previous version each time you save.

For the full guide (every tool, sound and keyboard shortcut), see [README.txt](README.txt).

## Building from source

ChipTune is written in Go with an HTML/JS interface. With Go 1.24 or newer:

```sh
# Windows
GOOS=windows go build -trimpath -ldflags "-H windowsgui -s -w" -o ChipTune.exe .

# Linux (AppImage)
CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags "-s -w" -o chiptune-linux .
go run ./tools/mkappimage -version 1.1.0 -bin chiptune-linux -o ChipTune-x86_64.AppImage

# macOS (universal .app)
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "-s -w" -o ct-mac-arm64 .
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o ct-mac-amd64 .
go run ./tools/mkmacapp -version 1.1.0 -out ChipTune-macos-universal.zip ct-mac-arm64 ct-mac-amd64
```

All three can be built from any of the three systems.
