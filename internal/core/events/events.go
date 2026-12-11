// SPDX-License-Identifier: AGPL-3.0-or-later

package events

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sync"
	"sync/atomic"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// Order is the order a topic's listeners are told a value in. No listener may depend on it (D621
// §6): production tells them in the order they subscribed, and a test may tell them backwards to
// show that nothing does.
type Order int

const (
	// InSubscriptionOrder tells the listeners in the order they subscribed at assembly.
	InSubscriptionOrder Order = iota
	// InReverseOrder tells them backwards: a test's, to show no listener depends on the order.
	InReverseOrder
)

// Bus is the core's topics (D621 §1), one per fact, made at assembly. Its listeners subscribe there,
// before Seal, and only there (§3); a topic with none is legal.
type Bus struct {
	shared *shared
	// SessionsEnded is told each time sessions end, however they end: auth publishes it.
	SessionsEnded *Topic[SessionsEnded]
	// CastEnded is told each time a cast ends, however it ends: Watch Together's hub publishes it.
	CastEnded *Topic[CastEnded]
}

// shared is what every topic of one bus shares: the logger a panicking listener is reported by, the
// order listeners are told in, and whether subscribing is over.
type shared struct {
	logger   *slog.Logger
	order    Order
	isSealed atomic.Bool
}

// New is a bus with no listener yet, telling its listeners in order and reporting a listener's panic
// by logger.
func New(logger *slog.Logger, order Order) *Bus {
	shared := &shared{logger: logger, order: order}
	return &Bus{
		shared: shared, SessionsEnded: newTopic[SessionsEnded](shared), CastEnded: newTopic[CastEnded](shared),
	}
}

// Seal ends subscribing: assembly calls it once it has wired every listener, and a Subscribe after it
// panics, so the wiring stays in the one place a reader searches (D621 §3).
func (bus *Bus) Seal() {
	bus.shared.isSealed.Store(true)
}

// Topic is one fact a publisher tells its listeners of, its value T saying what happened in the
// publisher's terms and carrying no secret (D621 §1). A nil topic tells no one: a service made
// without a bus, a command's or a test's, publishes to nothing.
type Topic[T any] struct {
	shared *shared

	mutex     sync.Mutex
	listeners []func(context.Context, T) // guarded by mutex
}

// newTopic is a topic of the bus that shared belongs to, with no listener yet.
func newTopic[T any](shared *shared) *Topic[T] {
	return &Topic[T]{shared: shared}
}

// ErrSealed is a Subscribe after the bus was sealed: listeners subscribe at assembly alone (D621 §3).
var ErrSealed = errors.New("events: a listener subscribed after assembly")

// Subscribe has listen told each value published from now on. Once the bus is sealed it adds nothing
// and returns ErrSealed: listeners subscribe at assembly alone (D621 §3).
func (topic *Topic[T]) Subscribe(listen func(context.Context, T)) error {
	if topic.shared.isSealed.Load() {
		return fmt.Errorf("%w: %T", ErrSealed, topic)
	}
	topic.mutex.Lock()
	defer topic.mutex.Unlock()
	topic.listeners = append(topic.listeners, listen)
	return nil
}

// Publish tells each listener value, synchronously, before it returns (D621 §2). The publisher calls
// it after its change is committed and holding no lock of its own, so a listener may read what was
// written and take whatever lock it needs. A listener that publishes with the ctx it was given has its
// value queued and told after the one under way, never nested within it (§6); a listener that panics
// is logged, and the others are told all the same.
func (topic *Topic[T]) Publish(ctx context.Context, value T) {
	if topic == nil {
		return
	}
	if under, isUnder := ctx.Value(deliveryKey{}).(*delivery); isUnder && under.queue(func(ctx context.Context) {
		topic.tell(ctx, value)
	}) {
		return
	}
	under := &delivery{}
	ctx = context.WithValue(ctx, deliveryKey{}, under)
	topic.tell(ctx, value)
	for next := under.next(); next != nil; next = under.next() {
		next(ctx)
	}
}

// tell tells each listener value, in the bus's order, one's panic not stopping the next.
func (topic *Topic[T]) tell(ctx context.Context, value T) {
	topic.mutex.Lock()
	listeners := slices.Clone(topic.listeners)
	topic.mutex.Unlock()
	if topic.shared.order == InReverseOrder {
		slices.Reverse(listeners)
	}
	for _, listen := range listeners {
		topic.tellOne(ctx, listen, value)
	}
}

// tellOne tells one listener value, logging its panic, with its stack, as its own failure.
func (topic *Topic[T]) tellOne(ctx context.Context, listen func(context.Context, T), value T) {
	err := guard.Call(func() error { listen(ctx, value); return nil })
	if panicked, isPanic := guard.PanicOf(err); isPanic {
		topic.shared.logger.ErrorContext(ctx,
			"a listener failed as it was told what happened; the others were told all the same",
			panicked.LogFields(slogx.EventKey, "eventListenerPanicked", "topic", fmt.Sprintf("%T", value))...)
	}
}

// deliveryKey is the context key of the delivery under way, which a listener's own publishing joins.
type deliveryKey struct{}

// delivery is the publishing under way on one call's path: the values its listeners published, to be
// told after the one under way. Once it is done, a publish that still carries its context (a listener
// that kept it for later) is told at once, as a publish of its own.
type delivery struct {
	mutex  sync.Mutex
	queued []func(context.Context) // guarded by mutex
	isDone bool                    // guarded by mutex
}

// queue adds tell to what is told after the value under way, and says whether it did: false once the
// delivery is done.
func (under *delivery) queue(tell func(context.Context)) bool {
	under.mutex.Lock()
	defer under.mutex.Unlock()
	if under.isDone {
		return false
	}
	under.queued = append(under.queued, tell)
	return true
}

// next is the first value queued, taken from the queue, or nil once none is left, the delivery then
// done.
func (under *delivery) next() func(context.Context) {
	under.mutex.Lock()
	defer under.mutex.Unlock()
	if len(under.queued) == 0 {
		under.isDone = true
		return nil
	}
	first := under.queued[0]
	under.queued = under.queued[1:]
	return first
}
