// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/rand"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// The owner's walk, 2026-12-27: the core started again, and the next cast to a television was given
// cast 16, the id of the one it had received and let go before; the television's page took it for
// that one and left it unanswered.
func TestHub_AHubMadeAfterAnotherGivesNoIDTheFirstGave(t *testing.T) {
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 27, 8, 0, 0, 0, time.UTC))
	mayPlay := func(context.Context, int64, int64) bool { return true }
	logger := slog.New(slog.DiscardHandler)
	first := NewHub(fakeClock, rand.Reader, mayPlay, logger)
	given := map[int64]bool{}
	for range 50 {
		opened, err := first.Open(t.Context(), Person{UserID: 1, Name: "owner"}, 0)
		if err != nil {
			t.Fatal(err)
		}
		given[opened.SessionID] = true
	}
	fakeClock.Advance(time.Second) // the core started again a moment later
	second := NewHub(fakeClock, rand.Reader, mayPlay, logger)
	for range 50 {
		opened, err := second.Open(t.Context(), Person{UserID: 1, Name: "owner"}, 0)
		if err != nil {
			t.Fatal(err)
		}
		if given[opened.SessionID] {
			t.Fatalf("the second hub gave session %d, which the first gave too", opened.SessionID)
		}
	}
}
