//go:build linux

package main

// AppImage support.
//
// ChipTune-x86_64.AppImage is this same static binary with a squashfs image appended to it (built by
// tools/mkappimage). The binary is its own AppImage runtime: it needs nothing from the image to run, so
// the AppImage starts directly, without FUSE. The image holds what desktop-integration tools read
// (ChipTune.desktop, the icon, AppRun), and the usual runtime options are supported:
//
//	--appimage-extract [pattern]   write the AppDir to ./squashfs-root (mkappimage builds the image from this)
//	--appimage-offset              print where the squashfs image starts
//	--appimage-version, --appimage-help

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func init() {
	if len(os.Args) > 1 && strings.HasPrefix(os.Args[1], "--appimage-") {
		os.Exit(appImageCommand(os.Args[1], os.Args[2:]))
	}
}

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

func appImageCommand(cmd string, args []string) int {
	switch cmd {
	case "--appimage-extract":
		pattern := ""
		if len(args) > 0 {
			pattern = args[0]
		}
		if err := extractAppDir("squashfs-root", pattern); err != nil {
			fmt.Fprintln(os.Stderr, "ChipTune:", err)
			return 1
		}
		return 0
	case "--appimage-offset":
		exe, err := os.Executable()
		if err == nil {
			var n int64
			if n, err = elfSize(exe); err == nil {
				fmt.Println(n)
				return 0
			}
		}
		fmt.Fprintln(os.Stderr, "ChipTune:", err)
		return 1
	case "--appimage-version":
		fmt.Println("ChipTune " + version + " (self-contained AppImage runtime, no FUSE needed)")
		return 0
	case "--appimage-help":
		fmt.Print(`ChipTune AppImage options:
  --appimage-extract [pattern]  Extract the AppDir into ./squashfs-root
  --appimage-offset             Print the offset of the squashfs image
  --appimage-version            Print version information
  --appimage-help               Show this help
`)
		return 0
	}
	fmt.Fprintf(os.Stderr, "ChipTune: %s is not supported by this AppImage (it runs without mounting). Try --appimage-help.\n", cmd)
	return 1
}

// elfSize is where an appended AppImage payload starts: the end of the section header table or of the
// last section, whichever is later (the same rule libappimage and the official runtime use).
func elfSize(file string) (int64, error) {
	f, err := os.Open(file)
	if err != nil {
		return 0, err
	}
	defer f.Close()
	h := make([]byte, 64)
	if _, err := io.ReadFull(f, h); err != nil {
		return 0, err
	}
	if string(h[:4]) != "\x7fELF" || h[4] != 2 || h[5] != 1 {
		return 0, fmt.Errorf("%s is not a 64-bit little-endian ELF file", file)
	}
	le := binary.LittleEndian
	shoff, shentsize, shnum := le.Uint64(h[0x28:]), uint64(le.Uint16(h[0x3A:])), uint64(le.Uint16(h[0x3C:]))
	end := shoff + shentsize*shnum
	if shnum > 0 {
		sh := make([]byte, 64)
		if _, err := f.ReadAt(sh, int64(shoff+(shnum-1)*shentsize)); err != nil {
			return 0, err
		}
		if e := le.Uint64(sh[0x18:]) + le.Uint64(sh[0x20:]); e > end {
			end = e
		}
	}
	return int64(end), nil
}

// appDirFiles lists the AppDir: the program itself (the ELF part of this file, without the AppImage
// marker), the desktop entry and icon at the top level and in the usual usr/share places, and AppRun.
type appDirFile struct {
	name string
	data []byte
	link string // symlink target, if this is a symlink
	mode os.FileMode
}

func appDirFiles() ([]appDirFile, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	n, err := elfSize(exe)
	if err != nil {
		return nil, err
	}
	f, err := os.Open(exe)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	prog := make([]byte, n)
	if _, err := io.ReadFull(f, prog); err != nil {
		return nil, err
	}
	copy(prog[8:11], []byte{0, 0, 0}) // drop the "AI\x02" AppImage marker: the copy inside is a plain program
	icon := appIcon(256)
	desktop := []byte(fmt.Sprintf(desktopEntry, version))
	return []appDirFile{
		{name: "AppRun", link: "usr/bin/chiptune"},
		{name: "chiptune.desktop", data: desktop, mode: 0o644},
		{name: "chiptune.png", data: icon, mode: 0o644},
		{name: ".DirIcon", link: "chiptune.png"},
		{name: "usr/bin/chiptune", data: prog, mode: 0o755},
		{name: "usr/share/applications/chiptune.desktop", data: desktop, mode: 0o644},
		{name: "usr/share/icons/hicolor/256x256/apps/chiptune.png", data: icon, mode: 0o644},
	}, nil
}

func extractAppDir(dest, pattern string) error {
	files, err := appDirFiles()
	if err != nil {
		return err
	}
	for _, af := range files {
		if pattern != "" {
			if ok, _ := path.Match(pattern, af.name); !ok && !strings.HasPrefix(af.name, strings.TrimSuffix(pattern, "*")) {
				continue
			}
		}
		p := filepath.Join(dest, filepath.FromSlash(af.name))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			return err
		}
		os.Remove(p)
		if af.link != "" {
			err = os.Symlink(af.link, p)
		} else {
			err = os.WriteFile(p, af.data, af.mode)
			if err == nil {
				err = os.Chmod(p, af.mode)
			}
		}
		if err != nil {
			return err
		}
		fmt.Println(filepath.ToSlash(p))
	}
	return nil
}

// appIcon draws the ChipTune pixel music note (the same 8x8 design as the window's favicon) as a PNG.
func appIcon(size int) []byte {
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
