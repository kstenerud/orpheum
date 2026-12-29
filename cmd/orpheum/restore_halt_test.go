// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// signallingWriter keeps what is written and closes written at the first write.
type signallingWriter struct {
	once    sync.Once
	written chan struct{}
	mutex   sync.Mutex
	text    strings.Builder
}

func (writer *signallingWriter) Write(text []byte) (int, error) {
	writer.mutex.Lock()
	defer writer.mutex.Unlock()
	defer writer.once.Do(func() { close(writer.written) })
	return writer.text.Write(text)
}

func TestHaltForRestore_SaysWhyAndWaitsUntilStoppedWithoutExiting(t *testing.T) {
	t.Parallel()
	stopped := fmt.Errorf("%w: the rename back was refused", backup.ErrMustHalt)
	if !mustHalt(stopped) || mustHalt(errors.New("another failure")) || mustHalt(nil) {
		t.Fatal("mustHalt tells a restore's halt from other failures wrongly")
	}
	ctx, stop := context.WithCancel(t.Context())
	defer stop()
	stderr := &signallingWriter{written: make(chan struct{})}
	ended := make(chan int, 1)
	go func() { ended <- haltForRestore(ctx, stderr, stopped) }()
	testutil.Receive(t, stderr.written, "the halted start to say why")
	select {
	case status := <-ended:
		t.Fatalf("the halted start exited with %d before it was stopped", status)
	default:
	}
	stop()
	if status := testutil.Receive(t, ended, "the halted start to end once stopped"); status != exitFailure {
		t.Errorf("the halted start, stopped, exited with %d; want %d", status, exitFailure)
	}
	stderr.mutex.Lock()
	defer stderr.mutex.Unlock()
	if said := stderr.text.String(); !strings.Contains(said, "the rename back was refused") ||
		!strings.Contains(said, "restore/") {
		t.Errorf("the halted start said %q; want why, and where to look", said)
	}
}
