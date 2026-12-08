// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The serving core says which parts of cache.db it discarded at its start, in one line naming them
// (D646), and says nothing of a start that discarded none.
func TestOpenCache_LogsThePartsItDiscarded(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		t.Fatal(err)
	}
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))
	for range 2 {
		cache, openErr := openCache(t.Context(), config, directories, logger)
		if openErr != nil {
			t.Fatal(openErr)
		}
		if closeErr := cache.Close(); closeErr != nil {
			t.Fatal(closeErr)
		}
	}
	if strings.Contains(logged.String(), "cachePartsDiscarded") {
		t.Errorf("a new cache and its reopening logged a discard:\n%s", logged.String())
	}
	storetest.ExecRaw(t, directories.CacheDatabasePath(), "UPDATE cache_part SET version = 999 WHERE name = 'pictures'")
	cache, err := openCache(t.Context(), config, directories, logger)
	if err != nil {
		t.Fatal(err)
	}
	if err := cache.Close(); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(logged.String(), "logEvent=cachePartsDiscarded parts=[pictures]") {
		t.Errorf("the log does not name the pictures part discarded:\n%s", logged.String())
	}
}
