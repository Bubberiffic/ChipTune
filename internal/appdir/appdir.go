// Package appdir holds what the Linux AppImage and the macOS app are packed with: the desktop entry, the
// icon and the AppDir file list. The program and the packaging tools share it, so packing works on any OS.
package appdir

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"os"
)

const desktopEntry = `[Desktop Entry]
Type=Application
Name=ChipTune
GenericName=Music Maker
Comment=An open-source 8-bit music maker
Exec=chiptune
Icon=chiptune
Terminal=false
Categories=AudioVideo;Audio;
Keywords=music;chiptune;8-bit;synth;soundfont;piano roll;
StartupNotify=false
X-AppImage-Version=%s
`

// File is one file of the AppDir (Name uses forward slashes).
type File struct {
	Name string
	Data []byte
	Link string // symlink target, if this is a symlink
	Mode os.FileMode
}

// Files lists the AppDir: the program itself (a plain Linux build, without the AppImage marker), the desktop
// entry and icon at the top level and in the usual usr/share places, and AppRun.
func Files(prog []byte, version string) []File {
	icon := Icon(256)
	desktop := []byte(fmt.Sprintf(desktopEntry, version))
	return []File{
		{Name: "AppRun", Link: "usr/bin/chiptune"},
		{Name: "chiptune.desktop", Data: desktop, Mode: 0o644},
		{Name: "chiptune.png", Data: icon, Mode: 0o644},
		{Name: ".DirIcon", Link: "chiptune.png"},
		{Name: "usr/bin/chiptune", Data: prog, Mode: 0o755},
		{Name: "usr/share/applications/chiptune.desktop", Data: desktop, Mode: 0o644},
		{Name: "usr/share/icons/hicolor/256x256/apps/chiptune.png", Data: icon, Mode: 0o644},
	}
}

// Icon draws the ChipTune pixel music note (the same 8x8 design as the window's favicon) as a PNG.
func Icon(size int) []byte {
	note := []string{
		"........",
		"....###.",
		"....#.#.",
		"....#...",
		"....#...",
		"..###...",
		"..###...",
		"........",
	}
	bg, fg := color.RGBA{0, 0, 0, 255}, color.RGBA{0xff, 0xde, 0x00, 255}
	img := image.NewRGBA(image.Rect(0, 0, size, size))
	cell := size / 8
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			c := bg
			if cy, cx := y/cell, x/cell; cy < 8 && cx < 8 && note[cy][cx] == '#' {
				c = fg
			}
			img.SetRGBA(x, y, c)
		}
	}
	var b bytes.Buffer
	png.Encode(&b, img)
	return b.Bytes()
}
