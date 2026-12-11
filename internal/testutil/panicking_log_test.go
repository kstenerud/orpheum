// SPDX-License-Identifier: AGPL-3.0-or-later

package testutil_test

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/testutil"
)

func TestPanickingOnce_PanicsAtTheFirstLineOfItsEventAloneAndLogsTheRest(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	logger := slog.New(testutil.NewPanickingOnce(slog.NewTextHandler(&logged, nil), "theEvent")).With("a", "b")
	logger.Info("before", slogx.EventKey, "another")
	func() {
		defer func() {
			if value := recover(); value != "a stray panic at theEvent" {
				t.Errorf("the first line of the event panicked with %v; want the stray panic", value)
			}
		}()
		logger.Info("the event", slogx.EventKey, "theEvent")
	}()
	logger.Info("the event again", slogx.EventKey, "theEvent")
	if got := logged.String(); !strings.Contains(got, "logEvent=another") ||
		strings.Count(got, "logEvent=theEvent") != 1 || !strings.Contains(got, "a=b") {
		t.Errorf("logged %q; want the other line and the event's second, each with the attributes", got)
	}
}
