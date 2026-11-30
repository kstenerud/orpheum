// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// runChosenBy runs an agent whose hello says it chose its encoder by the card chosenBy, and returns
// what its Run ends with.
func runChosenBy(t *testing.T, socket, chosenBy string) <-chan error {
	t.Helper()
	now := clocktest.NewFake(time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC))
	hello := nodeproto.Hello{Name: "local", Capacity: testCapacity, Hardware: nodeproto.Hardware{NamedCard: chosenBy}}
	node := New(socket, hello, []*confine.MediaRoot{}, Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}},
		now, slog.New(slog.DiscardHandler))
	finished := make(chan error, 1)
	go func() { finished <- node.Run(t.Context(), make(chan time.Time)) }()
	return finished
}

// A hello's reply naming a card other than the one the node chose its encoder by ends the node's
// start, so it starts again choosing by it (D599 §2).
func TestAgent_AHellosReplyNamingAnotherCardEndsTheStart(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	core.mutex.Lock()
	core.namedCard = "/dev/dri/renderD129"
	core.mutex.Unlock()
	err := testutil.Receive(t, runChosenBy(t, socket, ""), "the node's run to end")
	var named CardNamedError
	if !errors.As(err, &named) || named.Card != "/dev/dri/renderD129" {
		t.Errorf("the run ended with %v; want the card the core named", err)
	}
}

// A poll's answer naming a card other than the one the node chose its encoder by ends the start too,
// Automatic included: an admin's change reaches a node that is running (D599 §2).
func TestAgent_APollsAnswerNamingAnotherCardEndsTheStart(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	core.mutex.Lock()
	core.namedCard = "/dev/dri/renderD129"
	core.mutex.Unlock()
	finished := runChosenBy(t, socket, "/dev/dri/renderD129")
	testutil.Receive(t, core.helloHeard, "the hello")
	core.mutex.Lock()
	core.namedCard = ""
	core.mutex.Unlock()
	core.commands <- nodeproto.Command{Work: nodeproto.Work{Type: nodeproto.CommandHoldBack}}
	err := testutil.Receive(t, finished, "the node's run to end")
	var named CardNamedError
	if !errors.As(err, &named) || named.Card != "" {
		t.Errorf("the run ended with %v; want Automatic, the card the core named", err)
	}
}
