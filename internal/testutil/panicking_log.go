// SPDX-License-Identifier: AGPL-3.0-or-later

package testutil

import (
	"context"
	"log/slog"
	"sync/atomic"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// PanickingOnce is a log handler that panics, once, at the first record whose slogx.EventKey is
// event, and hands every other record to Handler: how a test makes the work that logs event panic
// where it stands, on the goroutine it runs on, with no seam of the code's own, to show a guard
// (pkg/guard) catches the panic there. The panic's value is "a stray panic at <event>". Its
// WithAttrs and WithGroup keep the one panic, shared.
type PanickingOnce struct {
	slog.Handler
	event    string
	panicked *atomic.Bool
}

// NewPanickingOnce is a PanickingOnce at event, handing on to next.
func NewPanickingOnce(next slog.Handler, event string) PanickingOnce {
	return PanickingOnce{Handler: next, event: event, panicked: &atomic.Bool{}}
}

// Handle panics at the first record of the event, and hands on every other.
func (handler PanickingOnce) Handle(ctx context.Context, record slog.Record) error {
	isEvent := false
	record.Attrs(func(attr slog.Attr) bool {
		isEvent = attr.Key == slogx.EventKey && attr.Value.String() == handler.event
		return !isEvent
	})
	if isEvent && handler.panicked.CompareAndSwap(false, true) {
		panic("a stray panic at " + handler.event) //nolint:forbidigo // the panic the test is about
	}
	return handler.Handler.Handle(ctx, record)
}

// WithAttrs is the handler with attributes, sharing the one panic.
func (handler PanickingOnce) WithAttrs(attributes []slog.Attr) slog.Handler {
	handler.Handler = handler.Handler.WithAttrs(attributes)
	return handler
}

// WithGroup is the handler in a group, sharing the one panic.
func (handler PanickingOnce) WithGroup(name string) slog.Handler {
	handler.Handler = handler.Handler.WithGroup(name)
	return handler
}
