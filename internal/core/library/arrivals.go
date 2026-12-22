// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// scanStableInterval is how long a video never read must keep its size and modified time before it
// is first read (D669 §1): a copy writes to its file every moment, so a file unchanged for half a
// minute has, by every copy seen, been written whole, and the follow-up that reads it (Scans) comes
// at once after. One whose modified time is already that old, by the core's clock, is settled at its
// first listing; a node's clock behind the core's by more than this reads a file being written at
// once, as every scan did before.
const scanStableInterval = 30 * time.Second

// arrivalForgottenAfter is how long a listing's note of a video not yet settled is kept: a file
// deleted before it settled leaves its note, which no listing meets again.
const arrivalForgottenAfter = 24 * time.Hour

// arrivalKey is a listed video's place: its node, the root it was listed under and its path there,
// as the bytes reported.
type arrivalKey struct {
	nodeID int64
	root   string
	path   string
}

// arrival is a video not yet settled as a listing found it: its size and modified time, and when,
// by the core's clock, in Unix milliseconds.
type arrival struct {
	sizeBytes, modifiedAtMs, listedAtMs int64
}

// isSettled is whether a video never read, listed at key now, may be read (D669 §1): its modified
// time scanStableInterval old, or an earlier listing at least that long ago that found the same size
// and modified time. One not settled is noted as listed now, for a later listing to compare with.
// The ingester's mutex is held.
func (ingester *Ingester) isSettled(key arrivalKey, listed *nodeproto.Listed, nowMs int64) bool {
	interval := scanStableInterval.Milliseconds()
	earlier, isNoted := ingester.arrivals[key]
	isUnchanged := isNoted && earlier.sizeBytes == listed.SizeBytes && earlier.modifiedAtMs == listed.ModifiedAtMs
	if nowMs-listed.ModifiedAtMs >= interval || (isUnchanged && nowMs-earlier.listedAtMs >= interval) {
		delete(ingester.arrivals, key)
		return true
	}
	if !isUnchanged {
		ingester.arrivals[key] = arrival{
			sizeBytes: listed.SizeBytes, modifiedAtMs: listed.ModifiedAtMs, listedAtMs: nowMs,
		}
	}
	return false
}

// forgetOldArrivals forgets the notes of videos not settled made longer than arrivalForgottenAfter
// ago. The ingester's mutex is held.
func (ingester *Ingester) forgetOldArrivals(nowMs int64) {
	for key, noted := range ingester.arrivals {
		if nowMs-noted.listedAtMs > arrivalForgottenAfter.Milliseconds() {
			delete(ingester.arrivals, key)
		}
	}
}
