// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// arming is a fake clock that says each time a timer is made: Run makes one after each test, so
// each arming is a test ended and the loop waiting again.
type arming struct {
	*clocktest.Fake

	armed chan time.Duration
}

func (fake arming) NewTimer(wait time.Duration) clock.Timer {
	timer := fake.Fake.NewTimer(wait)
	fake.armed <- wait
	return timer
}

// awaitArming waits for Run to end a test and wait again, and checks it waits a minute.
func awaitArming(t *testing.T, fake arming) {
	t.Helper()
	select {
	case wait := <-fake.armed:
		if wait != testEvery {
			t.Fatalf("Run waits %v between tests; want %v", wait, testEvery)
		}
	case <-t.Context().Done():
		t.Fatal("Run did not test again")
	}
}

// Run tests the relay at once after a pairing, with no time passing, and again each minute: a relay
// that stops answering is left out at the next minute's test.
func TestService_RunTestsAtOnceAfterAPairingAndEachMinute(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	fake := arming{Fake: clocktest.NewFake(started.clock.Now()), armed: make(chan time.Duration, 1)}
	kept := newMemory()
	service, err := New(t.Context(), Parts{
		Files: kept, Secrets: kept, Rates: kept, Clock: fake, Logger: slog.New(slog.DiscardHandler),
		CoreID: coreID, TURNPort: turnPortOf(t, started.relay),
	})
	if err != nil {
		t.Fatal(err)
	}
	service.testWithin = time.Second
	go service.Run(t.Context())
	awaitArming(t, fake)

	pairedAt := fake.Now()
	pairService(t, service, started)
	awaitArming(t, fake)
	if standing := service.Standing(); standing.Test != TestPassed || !standing.TestedAt.Equal(pairedAt) {
		t.Fatalf("after a pairing, with no time passed: %+v; want a passed test at once", standing)
	}

	if err = started.relay.Close(); err != nil {
		t.Fatal(err)
	}
	fake.Advance(testEvery - time.Second)
	if standing := service.Standing(); standing.Test != TestPassed {
		t.Fatalf("before the minute: %+v; want the last test standing", standing)
	}
	fake.Advance(time.Second)
	awaitArming(t, fake)
	if standing := service.Standing(); standing.Test != TestFailed ||
		!standing.TestedAt.Equal(pairedAt.Add(testEvery)) {
		t.Fatalf("at the minute, the relay closed: %+v; want a failed test", standing)
	}
	if len(service.ForClients(t.Context())) != 0 {
		t.Fatal("a relay that failed the minute's test was handed out")
	}
}

// Unpairing forgets the relay: it is handed out no more, its state file is gone, and a restarted
// core finds no relay.
func TestService_UnpairForgetsTheRelay(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	kept := newMemory()
	service := serviceFor(t, started, kept)
	pairService(t, service, started)
	service.Test(t.Context())
	if len(service.ForClients(t.Context())) != 1 {
		t.Fatal("a passing relay was not handed out")
	}

	if err := service.Unpair(t.Context()); err != nil {
		t.Fatal(err)
	}
	if standing := service.Standing(); standing.IsPaired || standing.Address != "" {
		t.Fatalf("after unpairing: %+v; want no relay", standing)
	}
	if clients, core := service.ForClients(t.Context()), service.ForCore(t.Context()); len(clients)+len(core) != 0 {
		t.Fatalf("an unpaired relay was handed out: %v, %v", clients, core)
	}
	kept.mutex.Lock()
	_, isKept := kept.files[StateFileName]
	kept.mutex.Unlock()
	if isKept {
		t.Fatal("the state file outlived the unpairing")
	}
	if standing := serviceFor(t, started, kept).Standing(); standing.IsPaired {
		t.Fatalf("a restarted core after unpairing: %+v; want no relay", standing)
	}
}
