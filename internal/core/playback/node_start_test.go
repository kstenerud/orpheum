// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// helloAt is a node that has not said hello since the core started until the clock reaches at, and
// is connected from then; silent instead of awaiting its hello when wasHeard.
type helloAt struct {
	clock    clock.Clock
	at       time.Time
	wasHeard bool
}

func (node helloAt) NodeConnection(context.Context, int64) (nodes.Connection, time.Time) {
	switch {
	case !node.clock.Now().Before(node.at):
		return nodes.Connected, node.at
	case node.wasHeard:
		return nodes.Silent, node.at.Add(-time.Hour)
	default:
		return nodes.AwaitingHello, time.Time{}
	}
}

// silentAfter answers nodeSilentAfterSeconds.
type silentAfter struct{ waitSettings }

func (silentAfter) Duration(_ context.Context, key settings.Key) (time.Duration, error) {
	if key != settings.NodeSilentAfterSeconds {
		return 0, errors.New("no such setting here")
	}
	return 30 * time.Second, nil
}

// A play asked for just after the core started, whose node has not said hello yet, waits for the
// hello and plays: a phone taking its film back from a cast two tenths of a second after a core's
// restart was refused nodeAway and stayed on its failure page while the node reconnected seven
// seconds later (the phase 3a walk, 2026-12-08). A node gone silent after it was heard, and one not
// heard within nodeSilentAfterSeconds of the start, are refused, as before.
func TestPlaceAwaitingItsNode_WaitsForANodesFirstHelloAfterTheCoresStartAlone(t *testing.T) {
	t.Parallel()
	for _, node := range []struct {
		name        string
		helloAfter  time.Duration
		wasHeard    bool
		wantRefused bool
		wantWaited  time.Duration
	}{
		{name: "hello seven seconds after the start", helloAfter: 7 * time.Second, wantWaited: 7 * time.Second},
		{name: "silent after it was heard", helloAfter: 7 * time.Second, wasHeard: true, wantRefused: true},
		{
			name: "no hello within the silent time", helloAfter: time.Minute, wantRefused: true,
			wantWaited: 30 * time.Second,
		},
	} {
		database := storetest.OpenMigrated(t)
		nodeID, libraryID := librarytest.NodeWithLibrary(t, database,
			librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/media"})
		librarytest.File(t, database, librarytest.FileSpec{
			ID: 2, LibraryID: libraryID, NodeID: nodeID, Path: "/media/Film.mkv", SizeBytes: 10,
			PayloadHash: []byte{0x0c, 0x0d}, Filing: "listed",
		})
		librarytest.Probe(t, database, librarytest.ProbeSpec{FileID: 2})
		fake := clocktest.NewFake(time.Date(2026, 12, 8, 19, 7, 12, 0, time.UTC))
		service := &Service{
			database: database, clock: fake, startedAt: fake.Now(), settings: silentAfter{},
			nodes: helloAt{clock: fake, at: fake.Now().Add(node.helloAfter), wasHeard: node.wasHeard},
		}
		holder := Holder{UserID: 1, Reach: auth.EveryLibrary()}
		file, err := library.PlayableFile(t.Context(), database.Read(), 2)
		if err != nil {
			t.Fatalf("%s: read the film: %v", node.name, err)
		}
		place, err := service.placeAwaitingItsNode(t.Context(), holder, file)
		unreadable, isUnreadable := errors.AsType[*library.UnreadableError](err)
		if isRefused := isUnreadable && unreadable.Reason == library.NodeAway; isRefused != node.wantRefused {
			t.Errorf("%s: %+v, %v; want refused nodeAway %t", node.name, place, err, node.wantRefused)
		}
		if waited := fake.Now().Sub(service.startedAt); waited < node.wantWaited ||
			waited > node.wantWaited+nodeHelloLookEvery {
			t.Errorf("%s: answered after %s; want %s", node.name, waited, node.wantWaited)
		}
	}
}
