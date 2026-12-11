// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// panickingWatcher is a watcher whose changes panic the first time they are asked for.
type panickingWatcher struct {
	fakeWatcher
	asked *atomic.Bool
}

func (watcher panickingWatcher) Changes() <-chan nodeproto.Changed {
	if !watcher.asked.Swap(true) {
		panic("the watcher's changes")
	}
	return watcher.changes
}

// A session's task that panics is logged by name and ends the session, whose state it may have left
// half written, and the node says hello again for a new one: the node itself goes on.
func TestAgent_ASessionTaskThatPanicsEndsTheSessionAndTheNodeSaysHelloAgain(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	watcher := panickingWatcher{fakeWatcher: fakeWatcher{changes: make(chan nodeproto.Changed)}, asked: &atomic.Bool{}}
	logged := &testutil.Log{}
	_, tick := startAgentWithWorkers(t, socket, Workers{Scanner: fakeScanner{}, Watcher: watcher},
		func(node *Agent) { node.logger = slog.New(slog.NewTextHandler(logged, nil)) })
	testutil.Receive(t, core.helloHeard, "the first hello")
	logged.AwaitEvent(t, "panicRecovered", "work=nodePostChanges")
	logged.AwaitEvent(t, "coreLost", "panicked")
	tick <- time.Time{}
	testutil.Receive(t, core.helloHeard, "the hello for a new session")
}
