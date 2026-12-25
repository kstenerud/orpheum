// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/localtime"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A start that raises an argon2id cost an older release let an admin set below the floor says so in
// the log, naming the setting and both values, so the admin learns why their choice changed (D861 §1).
func TestSeededSettings_ARaisedArgon2CostIsWarnedOfInTheLog(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	database := storetest.OpenMigrated(t)
	quiet := slog.New(slog.DiscardHandler)
	first, err := seededSettings(ctx, database, localtime.Zone{}, quiet)
	if err != nil {
		t.Fatal(err)
	}
	settingstest.Set(t, first, settings.Argon2Iterations, "2")
	// As a database looks whose admin an older release let lower the cost.
	storetest.ExecRaw(t, database.Path(), "UPDATE setting SET value_json = '1' WHERE key = 'argon2Iterations'")
	var logged bytes.Buffer
	if _, err := seededSettings(ctx, database, localtime.Zone{},
		slog.New(slog.NewTextHandler(&logged, nil))); err != nil {
		t.Fatal(err)
	}
	line := lineOf(logged.String(), "settingRaisedToFloor")
	for _, want := range []string{"level=WARN", "key=argon2Iterations", "was=1", "now=2"} {
		if !strings.Contains(line, want) {
			t.Errorf("the start logged %q for the raised cost; want it to hold %q", line, want)
		}
	}
}

// lineOf is the first line of text holding event, or "" when none does.
func lineOf(text, event string) string {
	for line := range strings.Lines(text) {
		if strings.Contains(line, event) {
			return line
		}
	}
	return ""
}
