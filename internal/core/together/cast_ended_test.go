// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"crypto/rand"
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// A listener told a cast ended may call the hub, by the context it was told by, and end another: the
// hub publishes with its lock let go, so the call takes it without deadlock, and the second end is
// told once the first's telling is done, queued and not nested within it (D621 §6, step 2).
func TestCastEnded_AListenerEndingAnotherCastHasItsEndToldAfterTheOneUnderWay(t *testing.T) {
	t.Parallel()
	quiet := slog.New(slog.DiscardHandler)
	hub := NewHub(clocktest.NewFake(time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)), rand.Reader,
		func(context.Context, int64, int64) bool { return true }, quiet)
	bus := events.New(quiet, events.InSubscriptionOrder)
	owner := Person{UserID: 1, Name: "owner"}
	hub.TellsCastsEndedTo(bus.CastEnded)
	first, err := hub.OpenCast(t.Context(), owner, "", castingFrom(owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	second, err := hub.OpenCast(t.Context(), owner, "", castingFrom(owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	var told []string
	if err = bus.CastEnded.Subscribe(func(ctx context.Context, ended events.CastEnded) {
		told = append(told, "told "+ended.Reason)
		if ended.CastID == first.CastID {
			if failed := hub.EndCast(ctx, second.CastID, 1, CastTakenBack); failed != nil {
				t.Errorf("the listener's end of the second cast: %v", failed)
			}
			told = append(told, "the second ended")
		}
	}); err != nil {
		t.Fatal(err)
	}
	bus.Seal()
	done := make(chan error, 1)
	go func() { done <- hub.EndCast(t.Context(), first.CastID, 1, CastStopped) }()
	select {
	case err = <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the hub deadlocked as a listener told of a cast's end called it")
	}
	want := []string{"told " + CastStopped, "the second ended", "told " + CastTakenBack}
	if !slices.Equal(told, want) {
		t.Errorf("the listener was told %q; want %q, the second end queued after the first", told, want)
	}
}
