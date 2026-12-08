// ChipTune: a tiny chiptune DAW. This executable embeds the web UI, serves it on
// 127.0.0.1, stores projects/exports next to the exe, and opens an app window.
package main

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

const version = "1.0.0"
const preferredPort = 47822
const ext = ".chiptune"
const legacyExt = ".mmproj"

var (
	token        string
	projectsDir  string
	exportsDir   string
	dataDir      string
	settingsPath string
	samplesDir   string
	fontsDir     string

	lastBeat time.Time
	byeAt    time.Time
	beatMu   sync.Mutex
	everBeat bool
	quit     = make(chan struct{})
	quitOnce sync.Once
	badName  = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f]`)
)

func shutdown() { quitOnce.Do(func() { close(quit) }) }

func baseDir() string {
	exe, err := os.Executable()
	if r, err2 := filepath.EvalSymlinks(exe); err == nil && err2 == nil {
		exe = r
	}
	dir := filepath.Dir(exe)
	inMacApp := strings.HasSuffix(filepath.ToSlash(dir), ".app/Contents/MacOS") // keep songs out of the app bundle
	if err == nil && !inMacApp {
		test := filepath.Join(dir, ".mm_write_test")
		if f, err := os.Create(test); err == nil {
			f.Close()
			os.Remove(test)
			return dir
		}
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Documents", "ChipTune")
}

func cleanName(s string) (string, error) {
	s = strings.TrimSpace(badName.ReplaceAllString(s, ""))
	s = strings.Trim(s, ". ")
	if len(s) > 80 {
		s = s[:80]
	}
	if s == "" {
		return "", errors.New("empty name")
	}
	up := strings.ToUpper(s)
	for _, r := range []string{"CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "LPT1", "LPT2"} {
		if up == r {
			return "", errors.New("reserved name")
		}
	}
	return s, nil
}

func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func jsonOut(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

func authed(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		t := r.Header.Get("X-MM-Token")
		if t == "" {
			t = r.URL.Query().Get("t")
		}
		if t != token {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		h(w, r)
	}
}

type projInfo struct {
	Name     string `json:"name"`
	Modified int64  `json:"modified"`
	Size     int64  `json:"size"`
}

func handleProjects(w http.ResponseWriter, r *http.Request) {
	entries, _ := os.ReadDir(projectsDir)
	out := []projInfo{}
	seen := map[string]bool{}
	for _, e := range entries {
		lower := strings.ToLower(e.Name())
		if e.IsDir() || !(strings.HasSuffix(lower, ext) || strings.HasSuffix(lower, legacyExt)) {
			continue
		}
		base := strings.TrimSuffix(e.Name(), filepath.Ext(e.Name()))
		if seen[strings.ToLower(base)] {
			continue
		}
		seen[strings.ToLower(base)] = true
		info, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, projInfo{base, info.ModTime().UnixMilli(), info.Size()})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Modified > out[j].Modified })
	jsonOut(w, out)
}

func handleProject(w http.ResponseWriter, r *http.Request) {
	name, err := cleanName(r.URL.Query().Get("name"))
	if err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	path := filepath.Join(projectsDir, name+ext)
	switch r.Method {
	case http.MethodGet:
		b, err := os.ReadFile(path)
		if err != nil {
			b, err = os.ReadFile(filepath.Join(projectsDir, name+legacyExt))
		}
		if err != nil {
			http.Error(w, "not found", 404)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(b)
	case http.MethodPost:
		b, err := io.ReadAll(io.LimitReader(r.Body, 64<<20))
		if err != nil || !json.Valid(b) {
			http.Error(w, "invalid project data", 400)
			return
		}
		if !strings.HasPrefix(name, "_") {
			if old, err := os.ReadFile(path); err == nil {
				os.WriteFile(filepath.Join(projectsDir, "backups", name+".bak"+ext), old, 0o644)
			}
		}
		if err := writeAtomic(path, b); err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		jsonOut(w, map[string]string{"path": path})
	default:
		http.Error(w, "method", 405)
	}
}

func handleExport(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method", 405)
		return
	}
	name, err := cleanName(r.URL.Query().Get("name"))
	if err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 1<<30))
	if err != nil || len(b) < 44 || string(b[:4]) != "RIFF" {
		http.Error(w, "invalid wav", 400)
		return
	}
	path := filepath.Join(exportsDir, name+".wav")
	if err := writeAtomic(path, b); err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	jsonOut(w, map[string]string{"path": path})
}

// Links the UI may open in the user's default browser. Fixed list: the page can't ask for any other URL.
var outsideLinks = map[string]string{
	"youtube": "https://www.youtube.com/@bubberiffic",
}

func handleLink(w http.ResponseWriter, r *http.Request) {
	u, ok := outsideLinks[r.URL.Query().Get("to")]
	if !ok {
		http.Error(w, "unknown link", 400)
		return
	}
	openDefault(u)
	jsonOut(w, map[string]bool{"ok": true})
}

func handleReveal(w http.ResponseWriter, r *http.Request) {
	dir := projectsDir
	switch r.URL.Query().Get("what") {
	case "exports":
		dir = exportsDir
	case "samples":
		dir = samplesDir
	case "soundfonts":
		dir = fontsDir
	}
	target := dir
	if n := r.URL.Query().Get("name"); n != "" {
		base := strings.TrimSuffix(n, filepath.Ext(n))
		if c, err := cleanName(base); err == nil {
			p := filepath.Join(dir, c+filepath.Ext(n))
			if _, err := os.Stat(p); err == nil {
				target = p
			}
		}
	}
	if err := revealPath(target, target != dir); err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	jsonOut(w, map[string]bool{"ok": true})
}

var audioExt = map[string]string{
	".wav": "audio/wav", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".flac": "audio/flac",
	".m4a": "audio/mp4", ".aac": "audio/aac", ".webm": "audio/webm", ".opus": "audio/ogg",
}

var fontExt = map[string]string{".sf2": "application/octet-stream", ".dls": "application/octet-stream"}

// cleanAssetName validates "name.ext" for an asset folder.
func cleanAssetName(s string, exts map[string]string, kind string) (string, error) {
	ext := strings.ToLower(filepath.Ext(s))
	if _, ok := exts[ext]; !ok {
		return "", errors.New("unsupported " + kind + " type")
	}
	base, err := cleanName(strings.TrimSuffix(filepath.Base(s), filepath.Ext(s)))
	if err != nil {
		return "", err
	}
	return base + ext, nil
}

// assetHandlers serves a folder of files (Samples, Soundfonts): list, download, upload.
func assetHandlers(dir *string, exts map[string]string, kind string) (http.HandlerFunc, http.HandlerFunc) {
	list := func(w http.ResponseWriter, r *http.Request) {
		entries, _ := os.ReadDir(*dir)
		type info struct {
			Name     string `json:"name"`
			Size     int64  `json:"size"`
			Modified int64  `json:"modified"`
		}
		out := []info{}
		for _, e := range entries {
			if e.IsDir() {
				continue
			}
			if _, ok := exts[strings.ToLower(filepath.Ext(e.Name()))]; !ok {
				continue
			}
			if fi, err := e.Info(); err == nil {
				out = append(out, info{e.Name(), fi.Size(), fi.ModTime().UnixMilli()})
			}
		}
		sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
		jsonOut(w, out)
	}
	one := func(w http.ResponseWriter, r *http.Request) {
		name, err := cleanAssetName(r.URL.Query().Get("name"), exts, kind)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		path := filepath.Join(*dir, name)
		switch r.Method {
		case http.MethodGet:
			f, err := os.Open(path)
			if err != nil {
				http.Error(w, kind+" not found: "+name, 404)
				return
			}
			defer f.Close()
			w.Header().Set("Content-Type", exts[strings.ToLower(filepath.Ext(name))])
			io.Copy(w, f)
		case http.MethodPost:
			b, err := io.ReadAll(io.LimitReader(r.Body, 1<<30))
			if err != nil || len(b) < 16 {
				http.Error(w, "empty or unreadable file", 400)
				return
			}
			// same name + same bytes: reuse; same name + different bytes: "name (2).ext"
			ext := filepath.Ext(name)
			stem := strings.TrimSuffix(name, ext)
			for i := 2; ; i++ {
				if sameFile(path, b) || !fileExists(path) {
					break
				}
				name = fmt.Sprintf("%s (%d)%s", stem, i, ext)
				path = filepath.Join(*dir, name)
			}
			if err := writeAtomic(path, b); err != nil {
				http.Error(w, err.Error(), 500)
				return
			}
			jsonOut(w, map[string]string{"name": name, "path": path})
		default:
			http.Error(w, "method", 405)
		}
	}
	return list, one
}

func fileExists(p string) bool { _, err := os.Stat(p); return err == nil }

// sameFile reports whether the file at p has exactly the bytes b (size first, so big files are cheap to rule out).
func sameFile(p string, b []byte) bool {
	st, err := os.Stat(p)
	if err != nil || st.Size() != int64(len(b)) {
		return false
	}
	old, err := os.ReadFile(p)
	return err == nil && bytes.Equal(old, b)
}

func handleSettings(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		b, err := os.ReadFile(settingsPath)
		if err != nil || !json.Valid(b) {
			b = []byte("{}")
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(b)
	case http.MethodPost:
		b, err := io.ReadAll(io.LimitReader(r.Body, 64<<10))
		if err != nil || !json.Valid(b) {
			http.Error(w, "invalid settings", 400)
			return
		}
		if err := writeAtomic(settingsPath, b); err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	default:
		http.Error(w, "method", 405)
	}
}

func handleInfo(w http.ResponseWriter, r *http.Request) {
	// demos.js is optional: the GitHub (ChipTune) build leaves it out, the MusicMaker build includes it.
	_, err := fs.Stat(webFS, "web/js/demos.js")
	jsonOut(w, map[string]any{"version": version, "projects": projectsDir, "exports": exportsDir, "demos": err == nil})
}

func handleBeat(w http.ResponseWriter, r *http.Request) {
	beatMu.Lock()
	lastBeat = time.Now()
	everBeat = true
	byeAt = time.Time{}
	beatMu.Unlock()
	w.WriteHeader(204)
}

func handleBye(w http.ResponseWriter, r *http.Request) {
	beatMu.Lock()
	byeAt = time.Now()
	beatMu.Unlock()
	w.WriteHeader(204)
}

// watchdog: quit after the page says goodbye (and does not come back), or goes silent for a long time
func watchdog(longTimeout time.Duration) {
	t := time.NewTicker(time.Second)
	defer t.Stop()
	for {
		select {
		case <-quit:
			return
		case <-t.C:
			beatMu.Lock()
			bye, last, ever := byeAt, lastBeat, everBeat
			beatMu.Unlock()
			if !bye.IsZero() && time.Since(bye) > 5*time.Second {
				shutdown()
				return
			}
			if ever && longTimeout > 0 && time.Since(last) > longTimeout {
				shutdown()
				return
			}
		}
	}
}

func newToken() string {
	b := make([]byte, 16)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func alreadyRunning() (string, bool) {
	c := http.Client{Timeout: 800 * time.Millisecond}
	resp, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/api/ping", preferredPort))
	if err != nil {
		return "", false
	}
	defer resp.Body.Close()
	var v map[string]string
	if json.NewDecoder(resp.Body).Decode(&v) != nil || v["app"] != "chiptune" {
		return "", false
	}
	return v["url"], v["url"] != ""
}

func main() {
	base := baseDir()
	projectsDir = filepath.Join(base, "Projects")
	exportsDir = filepath.Join(base, "Exports")
	samplesDir = filepath.Join(base, "Samples")
	fontsDir = filepath.Join(base, "Soundfonts")
	dataDir = appDataDir()
	settingsPath = filepath.Join(base, "settings.json")
	for _, d := range []string{projectsDir, filepath.Join(projectsDir, "backups"), exportsDir, samplesDir, fontsDir, dataDir} {
		os.MkdirAll(d, 0o755)
	}

	if url, ok := alreadyRunning(); ok {
		openWindow(url) // second launch: just open another window on the running instance
		return
	}

	token = newToken()
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", preferredPort))
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			fatal("ChipTune could not start its local server:\n" + err.Error())
			return
		}
	}
	port := ln.Addr().(*net.TCPAddr).Port
	url := fmt.Sprintf("http://127.0.0.1:%d/?t=%s", port, token)

	sub, _ := fs.Sub(webFS, "web")
	files := http.FileServer(http.FS(sub))
	mux := http.NewServeMux()
	mux.HandleFunc("/api/ping", func(w http.ResponseWriter, r *http.Request) {
		jsonOut(w, map[string]string{"app": "chiptune", "url": url})
	})
	mux.HandleFunc("/api/info", authed(handleInfo))
	mux.HandleFunc("/api/projects", authed(handleProjects))
	mux.HandleFunc("/api/project", authed(handleProject))
	mux.HandleFunc("/api/export", authed(handleExport))
	mux.HandleFunc("/api/reveal", authed(handleReveal))
	mux.HandleFunc("/api/link", authed(handleLink))
	mux.HandleFunc("/api/heartbeat", authed(handleBeat))
	mux.HandleFunc("/api/bye", authed(handleBye))
	mux.HandleFunc("/api/settings", authed(handleSettings))
	sampleList, sampleOne := assetHandlers(&samplesDir, audioExt, "audio")
	fontList, fontOne := assetHandlers(&fontsDir, fontExt, "soundfont")
	mux.HandleFunc("/api/samples", authed(sampleList))
	mux.HandleFunc("/api/sample", authed(sampleOne))
	mux.HandleFunc("/api/soundfonts", authed(fontList))
	mux.HandleFunc("/api/soundfont", authed(fontOne))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		files.ServeHTTP(w, r)
	})
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	go srv.Serve(ln)

	if os.Getenv("MM_NO_WINDOW") != "" {
		fmt.Println(url)
		go watchdog(0)
		<-quit
		return
	}

	go func() {
		viaApp := launchAppWindow(url) // blocks while a dedicated app window is open
		if viaApp {
			shutdown()
		} else {
			watchdog(20 * time.Minute)
		}
	}()
	go watchdog(0)
	<-quit
	srv.Close()
}
