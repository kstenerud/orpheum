// SPDX-License-Identifier: AGPL-3.0-or-later

package diskwatch_test

import (
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// An operation that panics answers its caller with the panic, and its root is not left stuck: the
// next operation on it runs.
func TestGate_AnOperationThatPanicsAnswersItsPanicAndLeavesItsRootOpen(t *testing.T) {
	t.Parallel()
	gate := diskwatch.NewGate(clocktest.NewFake(time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)))
	operation := diskwatch.Operation{Root: "/m", Path: "/m/a.mkv", Window: time.Minute}
	_, err := diskwatch.Run(t.Context(), gate, operation,
		func() (string, error) { panic("an operation's own code") }, func(string) {})
	panicked := (*guard.PanicError)(nil)
	if !errors.As(err, &panicked) {
		t.Errorf("an operation that panicked answered %v; want its panic", err)
	}
	if value, err := diskwatch.Run(t.Context(), gate, operation,
		func() (string, error) { return "opened", nil }, func(string) {}); err != nil || value != "opened" {
		t.Errorf("the next operation on the root = %q, %v; want it run", value, err)
	}
}
