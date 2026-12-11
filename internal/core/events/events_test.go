// SPDX-License-Identifier: AGPL-3.0-or-later

package events_test

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// ended is a sessions-ended value of person userID, the topic every test here tells.
func ended(userID int64) events.SessionsEnded {
	return events.SessionsEnded{UserID: userID, SessionKeys: []string{"key"}}
}

// quietBus is a bus telling its listeners in order, whose log no test reads.
func quietBus(order events.Order) *events.Bus {
	return events.New(slog.New(slog.DiscardHandler), order)
}

// Every listener has been told by the time Publish returns: nothing is told later, on another
// goroutine (D621 §2).
func TestTopic_TellsEveryListenerBeforePublishReturns(t *testing.T) {
	t.Parallel()
	bus := quietBus(events.InSubscriptionOrder)
	var told []int64
	subscribe(t, bus, func(_ context.Context, value events.SessionsEnded) { told = append(told, value.UserID) })
	subscribe(t, bus, func(_ context.Context, value events.SessionsEnded) { told = append(told, -value.UserID) })
	bus.Seal()
	bus.SessionsEnded.Publish(t.Context(), ended(7))
	if !slices.Equal(told, []int64{7, -7}) {
		t.Errorf("told %v by the time Publish returned; want both listeners told 7", told)
	}
}

// Once assembly is done, no listener may subscribe: the wiring stays in the one place (D621 §3).
func TestTopic_ASubscribeAfterSealIsRefused(t *testing.T) {
	t.Parallel()
	bus := quietBus(events.InSubscriptionOrder)
	subscribe(t, bus, func(context.Context, events.SessionsEnded) {}) // at assembly: fine
	bus.Seal()
	late := false
	err := bus.SessionsEnded.Subscribe(func(context.Context, events.SessionsEnded) { late = true })
	if !errors.Is(err, events.ErrSealed) {
		t.Errorf("a subscribe after Seal: %v; want ErrSealed", err)
	}
	bus.SessionsEnded.Publish(t.Context(), ended(8))
	if late {
		t.Error("a listener refused after Seal was told all the same")
	}
}

// subscribe subscribes listen at assembly, which fails the test if it is refused.
func subscribe(t *testing.T, bus *events.Bus, listen func(context.Context, events.SessionsEnded)) {
	t.Helper()
	if err := bus.SessionsEnded.Subscribe(listen); err != nil {
		t.Fatal(err)
	}
}

// A listener that publishes as it is told has its value told after the one under way, to every
// listener, never nested within it (D621 §6).
func TestTopic_APublishFromAListenerIsToldAfterNotWithin(t *testing.T) {
	t.Parallel()
	bus := quietBus(events.InSubscriptionOrder)
	var told []string
	subscribe(t, bus, func(ctx context.Context, value events.SessionsEnded) {
		told = append(told, "first heard "+strconv.FormatInt(value.UserID, 10))
		if value.UserID == 1 {
			bus.SessionsEnded.Publish(ctx, ended(2))
			told = append(told, "first published 2")
		}
	})
	subscribe(t, bus, func(_ context.Context, value events.SessionsEnded) {
		told = append(told, "second heard "+strconv.FormatInt(value.UserID, 10))
	})
	bus.Seal()
	bus.SessionsEnded.Publish(t.Context(), ended(1))
	want := []string{"first heard 1", "first published 2", "second heard 1", "first heard 2", "second heard 2"}
	if !slices.Equal(told, want) {
		t.Errorf("told in the order %q; want %q", told, want)
	}
	told = nil
	bus.SessionsEnded.Publish(t.Context(), ended(3)) // the delivery before it is done: a publish of its own
	if !slices.Equal(told, []string{"first heard 3", "second heard 3"}) {
		t.Errorf("a later publish told %q; want both listeners told 3", told)
	}
}

// Whichever order the listeners are told in, each is told every value once: no listener's outcome
// depends on the order (D621 §6).
func TestTopic_EveryListenerIsToldInEitherOrder(t *testing.T) {
	t.Parallel()
	for name, test := range map[string]struct {
		order events.Order
		want  []string
	}{
		"in subscription order": {events.InSubscriptionOrder, []string{"a", "b", "c"}},
		"in reverse order":      {events.InReverseOrder, []string{"c", "b", "a"}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			bus := quietBus(test.order)
			var told []string
			heard := map[string][]int64{}
			for _, listener := range []string{"a", "b", "c"} {
				subscribe(t, bus, func(_ context.Context, value events.SessionsEnded) {
					told = append(told, listener)
					heard[listener] = append(heard[listener], value.UserID)
				})
			}
			bus.Seal()
			bus.SessionsEnded.Publish(t.Context(), ended(4))
			if !slices.Equal(told, test.want) {
				t.Errorf("told in the order %q; want %q", told, test.want)
			}
			for _, listener := range []string{"a", "b", "c"} {
				if !slices.Equal(heard[listener], []int64{4}) {
					t.Errorf("listener %s heard %v; want 4 once", listener, heard[listener])
				}
			}
		})
	}
}

// A listener that panics fails alone: it is logged through the bus's logger, the listeners after it
// are told all the same, and the publisher goes on (D621 §6).
func TestTopic_APanickingListenerDoesNotStopTheOthers(t *testing.T) {
	t.Parallel()
	for name, order := range map[string]events.Order{
		"in subscription order": events.InSubscriptionOrder, "in reverse order": events.InReverseOrder,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			logged := &testutil.Log{}
			bus := events.New(slog.New(slog.NewTextHandler(logged, nil)), order)
			var told []string
			subscribe(t, bus, func(context.Context, events.SessionsEnded) { told = append(told, "before") })
			subscribe(t, bus, func(context.Context, events.SessionsEnded) { panic("the listener broke") })
			subscribe(t, bus, func(context.Context, events.SessionsEnded) { told = append(told, "after") })
			bus.Seal()
			bus.SessionsEnded.Publish(t.Context(), ended(5))
			slices.Sort(told)
			if !slices.Equal(told, []string{"after", "before"}) {
				t.Errorf("told %q; want both listeners that did not panic told", told)
			}
			line := testutil.LineWith(t, logged.String(), "eventListenerPanicked")
			if !strings.Contains(line, "the listener broke") || !strings.Contains(line, "SessionsEnded") ||
				!strings.Contains(line, "stack=") {
				t.Errorf("the panic was logged as %q; want its value, its topic and its stack", line)
			}
		})
	}
}

// A topic no one listens to, and a nil topic (a service made without a bus), tell no one and do not
// fail (D621 §3).
func TestTopic_ATopicWithNoListenerAndANilTopicTellNoOne(t *testing.T) {
	t.Parallel()
	bus := quietBus(events.InSubscriptionOrder)
	bus.Seal()
	bus.SessionsEnded.Publish(t.Context(), ended(6))
	var none *events.Topic[events.SessionsEnded]
	none.Publish(t.Context(), ended(6))
}
