// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"log/slog"
	"path/filepath"
	"testing"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A household's own discovery keeps its recent log, every line whatever its level, in the two files
// of the "log" folder in its state directory, as the core and the node do (D609), so its core's
// problem report has its lines from before a restart too (proposals-2026-12-02 E3d).
func TestOwnDiscovery_KeepsItsRecentLogInItsStateDirectory(t *testing.T) {
	t.Parallel()
	config := discoveryConfig{stateDir: t.TempDir(), logFormat: slogx.FormatJSON, logLevel: slog.LevelWarn}
	kept, err := config.openLog(&bytes.Buffer{})
	if err != nil {
		t.Fatal(err)
	}
	if kept.recent == nil {
		t.Fatal("the discovery keeps no recent log")
	}
	kept.logger.DebugContext(t.Context(), "a line below the written level", slogx.EventKey, "testLine")
	if err = kept.closeRecent(); err != nil {
		t.Fatal(err)
	}
	fromFiles := slogx.NewRecent(slogx.ProcessRecentLimits())
	newest, _, err := fromFiles.KeepRecentFiles(filepath.Join(config.stateDir, recentLogFolderName))
	if err != nil || newest.IsZero() {
		t.Fatalf("the discovery's recent log files hold no line (newest %v): %v", newest, err)
	}
}
