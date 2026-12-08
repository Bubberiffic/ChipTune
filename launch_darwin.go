//go:build darwin

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// appDataDir holds the app window's browser profile: ~/Library/Application Support/ChipTune.
func appDataDir() string {
	if home, err := os.UserHomeDir(); err == nil {
		return filepath.Join(home, "Library", "Application Support", "ChipTune")
	}
	return filepath.Join(os.TempDir(), "ChipTune")
}

// findBrowser looks for a Chromium-based browser that can open ChipTune as its own app window
// (the macOS version of what Edge does on Windows).
func findBrowser() string {
	apps := []string{
		"Google Chrome.app/Contents/MacOS/Google Chrome",
		"Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
		"Brave Browser.app/Contents/MacOS/Brave Browser",
		"Chromium.app/Contents/MacOS/Chromium",
		"Vivaldi.app/Contents/MacOS/Vivaldi",
	}
	dirs := []string{"/Applications"}
	if home, err := os.UserHomeDir(); err == nil {
		dirs = append(dirs, filepath.Join(home, "Applications"))
	}
	for _, a := range apps {
		for _, d := range dirs {
			p := filepath.Join(d, a)
			if fi, err := os.Stat(p); err == nil && !fi.IsDir() {
				return p
			}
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
// Returns false if the window could not be tracked (then a heartbeat from the page keeps ChipTune alive).
func launchAppWindow(url string) bool {
	b := findBrowser()
	if b == "" {
		openDefault(url) // no Chromium-based browser: open a Safari (default browser) tab instead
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

func revealPath(p string, selectFile bool) error {
	if selectFile {
		return exec.Command("open", "-R", p).Start() // Finder window with the file selected
	}
	return exec.Command("open", p).Start()
}

func openDefault(url string) {
	if os.Getenv("MM_NO_WINDOW") != "" {
		fmt.Println("OPEN-LINK", url) // headless test runs: log instead of launching a browser
		return
	}
	exec.Command("open", url).Start()
}

// fatal shows an error dialog.
func fatal(msg string) {
	fmt.Fprintln(os.Stderr, msg)
	script := fmt.Sprintf("display dialog %q with title \"ChipTune\" buttons {\"OK\"} with icon stop", msg)
	exec.Command("osascript", "-e", script).Run()
}
