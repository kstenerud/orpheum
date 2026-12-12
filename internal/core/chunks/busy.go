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
// first refusal of its store in a row, doubled for each after it, so a card busy with other encodes
// is not asked again and again while its players wait; and once its store's runs have been refused
// for busyCardGivingUp, the tries at 0, 2 and 6 s, the store is given up: its players are told the
// server has no room to make it while it makes others, as a store too slow for its node's other runs
// is (D250 §6), and step to another quality, which a busy card's node makes on its processors (D663
// note a). The person waits 6 s, not two minutes (D682 §1). The store is offered again
// busyCardOfferedAgainAfter later, or sooner when a stall asks for it, its waits afresh (D682 §2): a
// card's sessions free as its other runs end.
const (
	busyCardFirstWait         = 2 * time.Second
	busyCardGivingUp          = 6 * time.Second
	busyCardOfferedAgainAfter = time.Minute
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
// next try: busyCardFirstWait doubled for each refusal after the first. Giving up at busyCardGivingUp
// bounds it: 2 s, then 4 s, the third refusal giving the store up.
func (busy busyCard) wait() time.Duration {
	wait := busyCardFirstWait
	for range busy.refusals - 1 {
		wait *= 2
	}
	return wait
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

// giveUpBusy forgets the run of the store at dir from first, its node's card having refused its runs
// for busyCardGivingUp at now, and refuses the store's players (isEvicted) until it is offered again
// busyCardOfferedAgainAfter from now (D682 §2). Its refusals in a row end, so a try once it is offered
// again waits afresh from busyCardFirstWait.
func (tracker *runTracker) giveUpBusy(dir string, first int, now time.Time) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	tracker.cancelLocked(known, first)
	known.busyCardOffersAgainAt, known.busy = now.Add(busyCardOfferedAgainAfter), busyCard{}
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
// (busyCard.wait), which its players' asks do not bring forward; at busyCardGivingUp its store is
// given up (giveUpBusy) and the job ends, its players told at their next ask (ErrNoRoomToMake) until
// the store is offered again. Each refusal is logged at info, the card being busy, not broken; the
// giving up is warned of, a player having been stopped (go.md §10).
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
		service.runs.giveUpBusy(command.StoreDir, command.FirstChunk, now)
		service.logger.WarnContext(ctx, "a node's card stayed too busy to make a run of chunks; its players "+
			"are told it has no room to make it while it makes others, until it is offered again a minute "+
			"later or a stall asks for it",
			append(attributes, slogx.EventKey, "chunkRunCardBusyGivenUp",
				"offeredAgainAt", now.Add(busyCardOfferedAgainAfter))...)
		return jobs.MarkPermanent(refused)
	}
	wait := busy.wait()
	service.logger.InfoContext(ctx, "a node's card refused a run of chunks an encode session, its sessions "+
		"all open; the run is tried again after a wait",
		append(attributes, slogx.EventKey, "chunkRunCardBusy", "waitMs", wait.Milliseconds())...)
	return jobs.Snooze(refused, now.Add(wait))
}
