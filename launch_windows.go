//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"
)

func appDataDir() string {
	if d := os.Getenv("LOCALAPPDATA"); d != "" {
		return filepath.Join(d, "ChipTune")
	}
	return filepath.Join(os.TempDir(), "ChipTune")
}

func findBrowser() string {
	var edges, chromes []string
	for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		if b := os.Getenv(env); b != "" {
			edges = append(edges, filepath.Join(b, `Microsoft\Edge\Application\msedge.exe`))
			chromes = append(chromes, filepath.Join(b, `Google\Chrome\Application\chrome.exe`))
		}
	}
	for _, p := range append(edges, chromes...) {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	for _, n := range []string{"msedge.exe", "chrome.exe"} {
		if p, err := exec.LookPath(n); err == nil {
			return p
		}
	}
	return ""
}

func appArgs(url string) []string {
	return []string{
		"--app=" + url,
		"--user-data-dir=" + filepath.Join(dataDir, "window"),
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-background-timer-throttling",
		"--disable-renderer-backgrounding",
		"--disable-backgrounding-occluded-windows",
		"--autoplay-policy=no-user-gesture-required",
		"--window-size=1520,940",
	}
}

// launchAppWindow opens a dedicated app window and blocks until it closes.
// Returns false if the window could not be tracked (fallback to heartbeat).
func launchAppWindow(url string) bool {
	b := findBrowser()
	if b == "" {
		openDefault(url)
		return false
	}
	cmd := exec.Command(b, appArgs(url)...)
	start := time.Now()
	if err := cmd.Start(); err != nil {
		openDefault(url)
		return false
	}
	cmd.Wait()
	return time.Since(start) > 6*time.Second
}

func openWindow(url string) {
	if b := findBrowser(); b != "" {
		exec.Command(b, appArgs(url)...).Start()
		return
	}
	openDefault(url)
}

func openDefault(url string) {
	exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

func revealPath(p string, selectFile bool) error {
	cmd := exec.Command("explorer.exe")
	if selectFile {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe /select,"` + p + `"`}
	} else {
		cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe "` + p + `"`}
	}
	return cmd.Start()
}

func fatal(msg string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	mb := user32.NewProc("MessageBoxW")
	t, _ := syscall.UTF16PtrFromString("ChipTune")
	m, _ := syscall.UTF16PtrFromString(msg)
	mb.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10)
}
