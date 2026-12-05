// Package vite reads the built UI's Vite manifest.
package vite

import (
	"encoding/json"
	"os"
	"path/filepath"
)

type Entry struct {
	File string   `json:"file"`
	CSS  []string `json:"css"`
}

// MainEntry returns the src/main.jsx entry of the UI installed at root/ops/ui.
func MainEntry(root string) (Entry, bool) {
	data, err := os.ReadFile(filepath.Join(root, "ops", "ui", ".vite", "manifest.json"))
	if err != nil {
		return Entry{}, false
	}
	var manifest map[string]*Entry
	if json.Unmarshal(data, &manifest) != nil || manifest["src/main.jsx"] == nil {
		return Entry{}, false
	}
	return *manifest["src/main.jsx"], true
}
