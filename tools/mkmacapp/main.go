// mkmacapp packs the two macOS builds of ChipTune (Apple Silicon and Intel) into one universal
// ChipTune.app and zips it. It runs on any OS, so the Mac release can be made on Windows:
//
//	CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "-s -w" -o ct-mac-arm64 .
//	CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o ct-mac-amd64 .
//	go run ./tools/mkmacapp -version 1.0.0 -out ChipTune-v1.0.0-macos-universal.zip ct-mac-arm64 ct-mac-amd64
//
// The zip stores Unix file modes, so the app's executable stays executable when macOS unzips it.
// The app is not signed by a developer, so macOS asks once before opening it (see README.txt).
package main

import (
	"archive/zip"
	"bytes"
	"debug/macho"
	"encoding/binary"
	"flag"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io/fs"
	"os"
	"time"
)

func main() {
	version := flag.String("version", "1.0.0", "version shown in Finder's Get Info")
	out := flag.String("out", "ChipTune-macos-universal.zip", "zip to write")
	flag.Parse()
	if flag.NArg() == 0 {
		fmt.Fprintln(os.Stderr, "usage: mkmacapp [-version v] [-out file.zip] darwin-binary...")
		os.Exit(2)
	}
	bin, err := universal(flag.Args())
	if err == nil {
		err = writeZip(*out, *version, bin)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "mkmacapp:", err)
		os.Exit(1)
	}
	fmt.Println("wrote", *out)
}

// universal joins Mach-O binaries for different CPUs into one fat (universal) binary.
// Each slice is copied unchanged, so the signature the Go linker gives each one stays valid.
func universal(files []string) ([]byte, error) {
	const align = 1 << 14 // 16 KiB: the page size of Apple Silicon, also fine for Intel
	type slice struct {
		cpu, sub uint32
		data     []byte
	}
	var slices []slice
	for _, f := range files {
		data, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		m, err := macho.NewFile(bytes.NewReader(data))
		if err != nil {
			return nil, fmt.Errorf("%s: not a macOS binary: %w", f, err)
		}
		if m.Type != macho.TypeExec {
			return nil, fmt.Errorf("%s: not an executable", f)
		}
		slices = append(slices, slice{uint32(m.Cpu), m.SubCpu, data})
	}
	if len(slices) == 1 {
		return slices[0].data, nil
	}
	var b bytes.Buffer
	be := func(v uint32) { binary.Write(&b, binary.BigEndian, v) }
	be(0xcafebabe)
	be(uint32(len(slices)))
	off := uint32(align)
	for _, s := range slices {
		be(s.cpu)
		be(s.sub)
		be(off)
		be(uint32(len(s.data)))
		be(14) // alignment as a power of two
		off += (uint32(len(s.data)) + align - 1) / align * align
	}
	for _, s := range slices {
		b.Write(make([]byte, (align-b.Len()%align)%align))
		b.Write(s.data)
	}
	return b.Bytes(), nil
}

func infoPlist(version string) []byte {
	return []byte(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key><string>en</string>
	<key>CFBundleExecutable</key><string>ChipTune</string>
	<key>CFBundleIconFile</key><string>ChipTune</string>
	<key>CFBundleIdentifier</key><string>io.github.bubberiffic.chiptune</string>
	<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
	<key>CFBundleName</key><string>ChipTune</string>
	<key>CFBundleDisplayName</key><string>ChipTune</string>
	<key>CFBundlePackageType</key><string>APPL</string>
	<key>CFBundleShortVersionString</key><string>` + version + `</string>
	<key>CFBundleVersion</key><string>` + version + `</string>
	<key>LSApplicationCategoryType</key><string>public.app-category.music</string>
	<key>LSMinimumSystemVersion</key><string>11.0</string>
	<key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`)
}

// icns builds a macOS icon file from PNGs of the ChipTune pixel note.
func icns() []byte {
	var body bytes.Buffer
	for _, e := range []struct {
		typ  string
		size int
	}{{"ic07", 128}, {"ic08", 256}, {"ic09", 512}, {"ic10", 1024}} {
		p := appIcon(e.size)
		body.WriteString(e.typ)
		binary.Write(&body, binary.BigEndian, uint32(8+len(p)))
		body.Write(p)
	}
	var b bytes.Buffer
	b.WriteString("icns")
	binary.Write(&b, binary.BigEndian, uint32(8+body.Len()))
	b.Write(body.Bytes())
	return b.Bytes()
}

// appIcon draws the ChipTune pixel music note (the same 8x8 design as the window's favicon) as a PNG.
// Keep in step with appIcon in appimage_linux.go.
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

func writeZip(out, version string, bin []byte) error {
	f, err := os.Create(out)
	if err != nil {
		return err
	}
	defer f.Close()
	z := zip.NewWriter(f)
	when := time.Now()
	add := func(name string, mode fs.FileMode, data []byte) error {
		h := &zip.FileHeader{Name: name, Method: zip.Deflate, Modified: when}
		if mode.IsDir() {
			h.Method = zip.Store
		}
		h.SetMode(mode)
		w, err := z.CreateHeader(h)
		if err == nil && data != nil {
			_, err = w.Write(data)
		}
		return err
	}
	for _, e := range []struct {
		name string
		mode fs.FileMode
		data []byte
	}{
		{"ChipTune.app/", fs.ModeDir | 0o755, nil},
		{"ChipTune.app/Contents/", fs.ModeDir | 0o755, nil},
		{"ChipTune.app/Contents/Info.plist", 0o644, infoPlist(version)},
		{"ChipTune.app/Contents/PkgInfo", 0o644, []byte("APPL????")},
		{"ChipTune.app/Contents/MacOS/", fs.ModeDir | 0o755, nil},
		{"ChipTune.app/Contents/MacOS/ChipTune", 0o755, bin},
		{"ChipTune.app/Contents/Resources/", fs.ModeDir | 0o755, nil},
		{"ChipTune.app/Contents/Resources/ChipTune.icns", 0o644, icns()},
	} {
		if err := add(e.name, e.mode, e.data); err != nil {
			return err
		}
	}
	if err := z.Close(); err != nil {
		return err
	}
	return f.Close()
}
