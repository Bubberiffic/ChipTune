//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

func appDataDir() string { return filepath.Join(os.TempDir(), "ChipTune") }

func launchAppWindow(url string) bool {
	fmt.Println("Open:", url)
	exec.Command("xdg-open", url).Start()
	return false
}

func openWindow(url string) { fmt.Println("Already running:", url) }

func revealPath(p string, selectFile bool) error {
	if selectFile {
		p = filepath.Dir(p)
	}
	return exec.Command("xdg-open", p).Start()
}

func fatal(msg string) { fmt.Fprintln(os.Stderr, msg) }
