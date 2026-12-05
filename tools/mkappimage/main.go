// mkappimage builds ChipTune-x86_64.AppImage from a Linux build of ChipTune, using only the Go
// standard library (no appimagetool, mksquashfs or FUSE needed):
//
//	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o chiptune-linux .
//	go run ./tools/mkappimage -bin chiptune-linux -o ChipTune-x86_64.AppImage
//
// The AppImage is the program itself (it is its own AppImage runtime, see appimage_linux.go) with the
// "AI\x02" AppImage marker at byte 8 and a gzip-compressed SquashFS 4.0 image appended. The image holds
// the AppDir that `chiptune-linux --appimage-extract` writes. The output is byte-for-byte reproducible.
package main

import (
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

func main() {
	bin := flag.String("bin", "chiptune-linux", "Linux build of ChipTune (static, amd64)")
	out := flag.String("o", "ChipTune-x86_64.AppImage", "AppImage to write")
	mtime := flag.Uint("mtime", 1735689600, "timestamp stored for every file (fixed so builds are reproducible)")
	flag.Parse()
	if err := build(*bin, *out, uint32(*mtime)); err != nil {
		fmt.Fprintln(os.Stderr, "mkappimage:", err)
		os.Exit(1)
	}
}

func build(bin, out string, mtime uint32) error {
	binAbs, err := filepath.Abs(bin)
	if err != nil {
		return err
	}
	tmp, err := os.MkdirTemp("", "mkappimage")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	cmd := exec.Command(binAbs, "--appimage-extract")
	cmd.Dir, cmd.Stderr = tmp, os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("%s --appimage-extract: %w", bin, err)
	}
	root, err := readTree(filepath.Join(tmp, "squashfs-root"), "")
	if err != nil {
		return err
	}
	img, err := squash(root, mtime)
	if err != nil {
		return err
	}
	runtime, err := os.ReadFile(binAbs)
	if err != nil {
		return err
	}
	size, err := elfSize(runtime)
	if err != nil {
		return err
	}
	if size != int64(len(runtime)) {
		return fmt.Errorf("%s has %d bytes after its ELF data; use a fresh build", bin, int64(len(runtime))-size)
	}
	if !bytes.Equal(runtime[8:11], []byte{0, 0, 0}) {
		return fmt.Errorf("%s already carries an AppImage marker; pass the plain Linux build", bin)
	}
	copy(runtime[8:11], "AI\x02") // AppImage type 2 marker (ELF e_ident padding bytes)
	f, err := os.OpenFile(out, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	if _, err := f.Write(runtime); err == nil {
		_, err = f.Write(img)
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	os.Chmod(out, 0o755)
	fmt.Printf("%s: %d bytes (runtime %d + squashfs %d at offset %d)\n", out, len(runtime)+len(img), len(runtime), len(img), len(runtime))
	return nil
}

// elfSize mirrors libappimage: the later of the section header table end and the last section's end.
func elfSize(b []byte) (int64, error) {
	if len(b) < 64 || string(b[:4]) != "\x7fELF" || b[4] != 2 || b[5] != 1 {
		return 0, fmt.Errorf("not a 64-bit little-endian ELF file")
	}
	le := binary.LittleEndian
	shoff, shentsize, shnum := le.Uint64(b[0x28:]), uint64(le.Uint16(b[0x3A:])), uint64(le.Uint16(b[0x3C:]))
	end := shoff + shentsize*shnum
	if shnum > 0 {
		sh := shoff + (shnum-1)*shentsize
		if sh+0x28 > uint64(len(b)) {
			return 0, fmt.Errorf("truncated ELF section headers")
		}
		if e := le.Uint64(b[sh+0x18:]) + le.Uint64(b[sh+0x20:]); e > end {
			end = e
		}
	}
	return int64(end), nil
}

// ---------------------------------------------------------------- the AppDir tree

type node struct {
	name     string
	dir      bool
	link     string
	data     []byte
	perm     uint16
	children []*node

	ino    uint32
	parent *node
	ref    uint64 // inode reference: metadata block start << 16 | offset in block
}

func readTree(p, name string) (*node, error) {
	st, err := os.Lstat(p)
	if err != nil {
		return nil, err
	}
	n := &node{name: name, perm: uint16(st.Mode().Perm())}
	switch {
	case st.Mode()&os.ModeSymlink != 0:
		n.link, err = os.Readlink(p)
		n.perm = 0o777
	case st.IsDir():
		n.dir = true
		var ents []os.DirEntry
		if ents, err = os.ReadDir(p); err != nil {
			return nil, err
		}
		for _, e := range ents {
			c, err := readTree(filepath.Join(p, e.Name()), e.Name())
			if err != nil {
				return nil, err
			}
			c.parent = n
			n.children = append(n.children, c)
		}
		sort.Slice(n.children, func(i, j int) bool { return n.children[i].name < n.children[j].name })
	case st.Mode().IsRegular():
		n.data, err = os.ReadFile(p)
	default:
		err = fmt.Errorf("%s: unsupported file type", p)
	}
	return n, err
}

// ---------------------------------------------------------------- SquashFS 4.0 writer

const (
	blockSize   = 128 * 1024
	blockLog    = 17
	metaSize    = 8192
	invalid64   = ^uint64(0)
	noFragment  = ^uint32(0)
	flagNoFrags = 0x0010
	flagNoXattr = 0x0200
	typeDir     = 1
	typeFile    = 2
	typeSymlink = 3
)

func compress(b []byte) []byte {
	var z bytes.Buffer
	w, _ := zlib.NewWriterLevel(&z, zlib.BestCompression)
	w.Write(b)
	w.Close()
	return z.Bytes()
}

// metaWriter writes a metadata table: 8 KiB blocks, each zlib-compressed when that is smaller,
// behind a 2-byte header. ref() gives the position of the next byte as (block start << 16 | offset).
type metaWriter struct {
	out bytes.Buffer // finished blocks
	cur []byte       // block being filled
}

func (m *metaWriter) ref() uint64 { return uint64(m.out.Len())<<16 | uint64(len(m.cur)) }
func (m *metaWriter) write(b []byte) {
	for len(b) > 0 {
		n := min(metaSize-len(m.cur), len(b))
		m.cur = append(m.cur, b[:n]...)
		b = b[n:]
		if len(m.cur) == metaSize {
			m.flush()
		}
	}
}
func (m *metaWriter) flush() {
	if len(m.cur) == 0 {
		return
	}
	c := compress(m.cur)
	hdr := uint16(len(c))
	if len(c) >= len(m.cur) {
		c, hdr = m.cur, uint16(len(m.cur))|0x8000 // stored uncompressed
	}
	binary.Write(&m.out, binary.LittleEndian, hdr)
	m.out.Write(c)
	m.cur = nil
}
func (m *metaWriter) bytes() []byte { m.flush(); return m.out.Bytes() }

type squasher struct {
	img     bytes.Buffer // whole image; superblock first
	inodes  metaWriter
	dirs    metaWriter
	mtime   uint32
	nInodes uint32
	starts  map[*node]uint32 // data start of each file
	sizes   map[*node][]uint32
}

func squash(root *node, mtime uint32) ([]byte, error) {
	s := &squasher{mtime: mtime, starts: map[*node]uint32{}, sizes: map[*node][]uint32{}}
	s.img.Write(make([]byte, 96)) // superblock, filled in at the end
	// file data, in tree order
	var data func(n *node)
	data = func(n *node) {
		if n.dir {
			for _, c := range n.children {
				data(c)
			}
			return
		}
		if n.link != "" {
			return
		}
		s.starts[n] = uint32(s.img.Len())
		for off := 0; off < len(n.data); off += blockSize {
			chunk := n.data[off:min(off+blockSize, len(n.data))]
			c := compress(chunk)
			size := uint32(len(c))
			if len(c) >= len(chunk) {
				c, size = chunk, uint32(len(chunk))|1<<24 // stored uncompressed
			}
			s.img.Write(c)
			s.sizes[n] = append(s.sizes[n], size)
		}
	}
	data(root)
	if s.img.Len() > 1<<32-1 {
		return nil, fmt.Errorf("image too large")
	}
	// inode numbers: children before parents, so the root is last
	var number func(n *node)
	number = func(n *node) {
		for _, c := range n.children {
			number(c)
		}
		s.nInodes++
		n.ino = s.nInodes
	}
	number(root)
	// inodes and directory listings, children first so every reference is known when it is written
	if err := s.writeNode(root); err != nil {
		return nil, err
	}

	le := binary.LittleEndian
	inodeStart := uint64(s.img.Len())
	s.img.Write(s.inodes.bytes())
	dirStart := uint64(s.img.Len())
	s.img.Write(s.dirs.bytes())
	fragStart := uint64(s.img.Len()) // no fragment table (every file ends in a short block instead)
	var ids metaWriter
	ids.write([]byte{0, 0, 0, 0}) // one id: 0 (root), used for every file's owner and group
	idBlock := uint64(s.img.Len())
	s.img.Write(ids.bytes())
	idTable := uint64(s.img.Len())
	binary.Write(&s.img, le, idBlock)
	used := uint64(s.img.Len())
	if pad := (4096 - s.img.Len()%4096) % 4096; pad > 0 {
		s.img.Write(make([]byte, pad))
	}

	sb := s.img.Bytes()[:96]
	le.PutUint32(sb[0:], 0x73717368) // "hsqs"
	le.PutUint32(sb[4:], s.nInodes)
	le.PutUint32(sb[8:], mtime)
	le.PutUint32(sb[12:], blockSize)
	le.PutUint32(sb[16:], 0)        // fragment entries
	le.PutUint16(sb[20:], 1)        // compression: gzip (zlib)
	le.PutUint16(sb[22:], blockLog) //
	le.PutUint16(sb[24:], flagNoFrags|flagNoXattr)
	le.PutUint16(sb[26:], 1) // id count
	le.PutUint16(sb[28:], 4) // version 4.0
	le.PutUint16(sb[30:], 0)
	le.PutUint64(sb[32:], root.ref)
	le.PutUint64(sb[40:], used)
	le.PutUint64(sb[48:], idTable)
	le.PutUint64(sb[56:], invalid64) // xattr table
	le.PutUint64(sb[64:], inodeStart)
	le.PutUint64(sb[72:], dirStart)
	le.PutUint64(sb[80:], fragStart)
	le.PutUint64(sb[88:], invalid64) // export table
	return s.img.Bytes(), nil
}

func (s *squasher) header(b *bytes.Buffer, typ uint16, n *node) {
	le := binary.LittleEndian
	binary.Write(b, le, typ)
	binary.Write(b, le, n.perm)
	binary.Write(b, le, uint16(0)) // uid index
	binary.Write(b, le, uint16(0)) // gid index
	binary.Write(b, le, s.mtime)
	binary.Write(b, le, n.ino)
}

func basicType(n *node) uint16 {
	switch {
	case n.dir:
		return typeDir
	case n.link != "":
		return typeSymlink
	}
	return typeFile
}

func (s *squasher) writeNode(n *node) error {
	le := binary.LittleEndian
	var b bytes.Buffer
	switch {
	case n.dir:
		for _, c := range n.children {
			if err := s.writeNode(c); err != nil {
				return err
			}
		}
		// directory listing: runs of entries that share an inode metadata block (max 256 per run)
		listRef := s.dirs.ref()
		var list bytes.Buffer
		for i := 0; i < len(n.children); {
			first := n.children[i]
			j := i
			for j < len(n.children) && j-i < 256 && n.children[j].ref>>16 == first.ref>>16 &&
				int64(n.children[j].ino)-int64(first.ino) >= -32768 && int64(n.children[j].ino)-int64(first.ino) <= 32767 {
				j++
			}
			binary.Write(&list, le, uint32(j-i-1))
			binary.Write(&list, le, uint32(first.ref>>16))
			binary.Write(&list, le, first.ino)
			for _, c := range n.children[i:j] {
				if len(c.name) == 0 || len(c.name) > 256 || strings.Contains(c.name, "/") {
					return fmt.Errorf("bad file name %q", c.name)
				}
				binary.Write(&list, le, uint16(c.ref&0xffff))
				binary.Write(&list, le, int16(int64(c.ino)-int64(first.ino)))
				binary.Write(&list, le, basicType(c))
				binary.Write(&list, le, uint16(len(c.name)-1))
				list.WriteString(c.name)
			}
			i = j
		}
		if list.Len()+3 > 0xffff {
			return fmt.Errorf("directory %q too large", n.name)
		}
		s.dirs.write(list.Bytes())
		subdirs := 0
		for _, c := range n.children {
			if c.dir {
				subdirs++
			}
		}
		parent := s.nInodes + 1 // the root's parent, by convention
		if n.parent != nil {
			parent = n.parent.ino
		}
		s.header(&b, typeDir, n)
		binary.Write(&b, le, uint32(listRef>>16))  // listing's block in the directory table
		binary.Write(&b, le, uint32(2+subdirs))    // link count
		binary.Write(&b, le, uint16(list.Len()+3)) // listing size + 3
		binary.Write(&b, le, uint16(listRef&0xffff))
		binary.Write(&b, le, parent)
	case n.link != "":
		s.header(&b, typeSymlink, n)
		binary.Write(&b, le, uint32(1))
		binary.Write(&b, le, uint32(len(n.link)))
		b.WriteString(n.link)
	default:
		if len(n.data) > 1<<32-1 {
			return fmt.Errorf("%s too large", n.name)
		}
		s.header(&b, typeFile, n)
		binary.Write(&b, le, s.starts[n])
		binary.Write(&b, le, noFragment)
		binary.Write(&b, le, uint32(0))
		binary.Write(&b, le, uint32(len(n.data)))
		for _, sz := range s.sizes[n] {
			binary.Write(&b, le, sz)
		}
	}
	n.ref = s.inodes.ref()
	s.inodes.write(b.Bytes())
	return nil
}
