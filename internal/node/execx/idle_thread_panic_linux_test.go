// SPDX-License-Identifier: AGPL-3.0-or-later

package execx

import (
	"errors"
	"testing"

	"golang.org/x/sys/unix"

	"github.com/kstenerud/orpheum/pkg/guard"
)

// A start that panics on the idle thread answers its run with the panic, and the thread, which must
// never end, goes on starting the next.
func TestIdleThread_AStartThatPanicsFailsAloneAndTheThreadGoesOn(t *testing.T) {
	t.Parallel()
	var thread classThread
	var before, after int
	if err := thread.start(func() error { before = unix.Gettid(); return nil }); err != nil {
		t.Fatal(err)
	}
	panicked := (*guard.PanicError)(nil)
	if !errors.As(thread.start(func() error { panic("a start's own code") }), &panicked) {
		t.Error("a start that panicked was not answered with its panic")
	}
	if err := thread.start(func() error { after = unix.Gettid(); return nil }); err != nil {
		t.Fatal(err)
	}
	if before != after {
		t.Errorf("the start after a panic ran on thread %d; want the idle thread %d", after, before)
	}
}
