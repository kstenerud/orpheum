// SPDX-License-Identifier: AGPL-3.0-or-later

package ownrelay

import (
	"errors"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// logged is whether log holds a line of event.
func logged(log nodeproto.RecentLog, event string) bool {
	return slices.ContainsFunc(log.Lines, func(line nodeproto.LogLine) bool {
		return slices.ContainsFunc(line.Fields, func(field nodeproto.LogField) bool {
			return field.Key == slogx.EventKey && field.Value == event
		})
	})
}

// A paired core reads its own relay's recent log, its proof of the paired secret what the relay
// checks; a core with no relay paired has none to read (proposals-2026-12-02 E3d).
func TestService_ReadsThePairedRelaysRecentLog(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	kept := newMemory()
	service := serviceFor(t, started, kept)
	if _, err := service.RecentLog(t.Context()); !errors.Is(err, ErrNoRelay) {
		t.Fatalf("an unpaired core read its relay's log with %v; want ErrNoRelay", err)
	}
	pairService(t, service, started)
	log, err := service.RecentLog(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if !logged(log, "relayPaired") {
		t.Fatalf("the relay's recent log is %+v; want its pairing among its lines", log.Lines)
	}
}

// A core asks only the relay whose key it pinned: another at the paired address is refused in the
// handshake, before the core sends its proof, and logs no ask.
func TestService_AsksOnlyThePinnedRelayForItsLog(t *testing.T) {
	t.Parallel()
	started := startHousehold(t)
	service := serviceFor(t, started, newMemory())
	pairService(t, service, started)
	other := startHousehold(t)
	service.mutex.Lock()
	moved := *service.paired
	moved.Address = other.relay.TLSAddress().String()
	service.paired = &moved
	service.mutex.Unlock()
	if _, err := service.RecentLog(t.Context()); !errors.Is(err, errNotPinned) {
		t.Fatalf("another relay's log was read with %v; want refused as not the pinned relay", err)
	}
	var otherLog nodeproto.RecentLog
	otherLog.Read(other.recent, other.clock.Now())
	if logged(otherLog, "relayLogRefused") {
		t.Fatal("the core sent another relay its ask")
	}
}
