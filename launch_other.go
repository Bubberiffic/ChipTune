//go:build !windows && !darwin

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// appDataDir holds the app window's browser profile: ~/.local/share/ChipTune (or $XDG_DATA_HOME/ChipTune).
func appDataDir() string {
	if d := os.Getenv("XDG_DATA_HOME"); d != "" {
		return filepath.Join(d, "ChipTune")
	}
	if home, err := os.UserHomeDir(); err == nil {
		return filepath.Join(home, ".local", "share", "ChipTune")
	}
	return filepath.Join(os.TempDir(), "ChipTune")
}

// findBrowser looks for a Chromium-based browser that can open ChipTune as its own app window
// (the Linux version of what Edge does on Windows).
func findBrowser() string {
	for _, n := range []string{
		"google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
		"microsoft-edge", "microsoft-edge-stable", "brave-browser", "brave", "vivaldi", "vivaldi-stable",
	} {
		if p, err := exec.LookPath(n); err == nil {
			return p
		}
	}
	return ""
}

// windowProfile is where the app window keeps its browser profile. Snap-packaged browsers (Ubuntu's
// Chromium) can't use hidden folders in your home, so they get one inside their own snap folder.
func windowProfile(browser string) string {
	real, _ := filepath.EvalSymlinks(browser)
	for _, p := range []string{browser, real} {
		if strings.HasPrefix(p, "/snap/") {
			if home, err := os.UserHomeDir(); err == nil {
				name := filepath.Base(p)
				if parts := strings.Split(p, "/"); len(parts) > 2 && parts[2] != "bin" {
					name = parts[2]
				}
				return filepath.Join(home, "snap", name, "common", "chiptune-window")
			}
		}
	}
	return filepath.Join(dataDir, "window")
}

func appArgs(browser, url string) []string {
	return []string{
		"--app=" + url,
		"--user-data-dir=" + windowProfile(browser),
		"--class=ChipTune",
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
// Returns false if the window could not be tracked (then a heartbeat from the page keeps ChipTune alive).
func launchAppWindow(url string) bool {
	b := findBrowser()
	if b == "" {
		openDefault(url) // no Chromium-based browser: open a normal browser tab instead
		return false
	}
	cmd := exec.Command(b, appArgs(b, url)...)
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
		exec.Command(b, appArgs(b, url)...).Start()
		return
	}
	openDefault(url)
}

func revealPath(p string, selectFile bool) error {
	if selectFile {
		p = filepath.Dir(p)
	}
	return exec.Command("xdg-open", p).Start()
}

func openDefault(url string) {
	if os.Getenv("MM_NO_WINDOW") != "" {
		fmt.Println("OPEN-LINK", url) // headless test runs: log instead of launching a browser
		return
	}
	exec.Command("xdg-open", url).Start()
}

// fatal shows an error dialog when one of the usual desktop dialog tools is installed.
func fatal(msg string) {
	fmt.Fprintln(os.Stderr, msg)
	for _, c := range [][]string{
		{"zenity", "--error", "--title=ChipTune", "--text=" + msg},
		{"kdialog", "--title", "ChipTune", "--error", msg},
		{"notify-send", "ChipTune", msg},
	} {
		if p, err := exec.LookPath(c[0]); err == nil && exec.Command(p, c[1:]...).Run() == nil {
			return
		}
	}
}
