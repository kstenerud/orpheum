// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// How a run its node's card refused an encode session, its sessions all open, is tried again
// (nodeproto.RefusedBusy, D667): its job waits, at no cost of an attempt, busyCardFirstWait after the
// first refusal of its store in a row, doubled for each after it up to busyCardLongestWait, so a card
// busy with other encodes is not asked again and again while its players wait; and once its store's
// runs have been refused for busyCardGivingUp, the store is evicted, as one too slow for its node's
// other runs is (D250 §6), its players told the server has no room to make it while it makes others,
// until a stall asks for it again. A card's sessions free as its other runs end, minutes apart.
const (
	busyCardFirstWait   = 2 * time.Second
	busyCardLongestWait = 16 * time.Second
	busyCardGivingUp    = 2 * time.Minute
)

// The log's keys for a store's folder and a run's first chunk, which several of the package's events
// carry.
const (
	logKeyStoreDir   = "storeDir"
	logKeyFirstChunk = "firstChunk"
)

// busyCard is a store's runs its node's card refused in a row: since the first, and how many.
type busyCard struct {
	since    time.Time
	refusals int
}

// wait is how long a run of a store whose runs the card refused this often in a row waits before its
// next try: busyCardFirstWait doubled for each refusal after the first, up to busyCardLongestWait.
func (busy busyCard) wait() time.Duration {
	wait := busyCardFirstWait
	for range busy.refusals - 1 {
		if wait >= busyCardLongestWait {
			break
		}
		wait *= 2
	}
	return min(wait, busyCardLongestWait)
}

// refusedBusy records that a run of the store at dir was refused at now by its node's busy card, and
// returns its store's refusals in a row with it.
func (tracker *runTracker) refusedBusy(dir string, now time.Time) busyCard {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	if known.busy.refusals == 0 {
		known.busy.since = now
	}
	known.busy.refusals++
	return known.busy
}

// notBusy ends the store's refusals in a row: a run of it ended some other way.
func (tracker *runTracker) notBusy(dir string) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	if known, found := tracker.storeByDir[dir]; found {
		known.busy = busyCard{}
	}
}

// waitOutBusyCard answers a run its node refused because its card's encode sessions are all open
// (nodeproto.RefusedBusy): never counted as FFmpeg failing at its chunk (recordFailure), so a busy
// card gives nothing up for good. Its job waits, at no cost of an attempt, the store's next wait
// (busyCard.wait), which its players' asks do not bring forward; past busyCardGivingUp its store is
// evicted and the job ends, its players told at their next ask (ErrNoRoomToMake). Each refusal is
// logged at info, the card being busy, not broken; the giving up is warned of, a player having been
// stopped (go.md §10).
func (service *Service) waitOutBusyCard(
	ctx context.Context, nodeID int64, command nodeproto.MakeChunks, refused error,
) error {
	now := service.clock.Now()
	busy := service.runs.refusedBusy(command.StoreDir, now)
	attributes := []any{
		"fileId", fileOfStore(command.StoreDir), "nodeId", nodeID, logKeyStoreDir, command.StoreDir,
		logKeyFirstChunk, command.FirstChunk, "refusals", busy.refusals, "busyMs", now.Sub(busy.since).Milliseconds(),
	}
	if now.Sub(busy.since) >= busyCardGivingUp {
		service.runs.evict(command.StoreDir, command.FirstChunk, now)
		service.logger.WarnContext(ctx, "a node's card stayed too busy to make a run of chunks; its players "+
			"are told it has no room to make it while it makes others, until a stall asks for it again",
			append(attributes, slogx.EventKey, "chunkRunCardBusyGivenUp")...)
		return jobs.MarkPermanent(refused)
	}
	wait := busy.wait()
	service.logger.InfoContext(ctx, "a node's card refused a run of chunks an encode session, its sessions "+
		"all open; the run is tried again after a wait",
		append(attributes, slogx.EventKey, "chunkRunCardBusy", "waitMs", wait.Milliseconds())...)
	return jobs.Snooze(refused, now.Add(wait))
}
