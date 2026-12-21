// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"sync"
	"time"
)

// linkWait is how long after a locate by a hash no live link holds every locate from the same
// address is answered notFound, unchecked, a live link's hash too (D778 §1): a client never sends a
// wrong hash, so one is already suspect, and the answer says nothing of which it was.
const linkWait = 5 * time.Second

// linkWaitsMost is how many addresses the waits remember; past it, with none of them past its wait,
// an address the table has no room for waits too, so many addresses fill no table.
const linkWaitsMost = 10000

// linkWaits is when each address, by prefixOf (an IPv4 address or an IPv6 /64; D778 §2), last located
// by a hash no live link holds. It holds no request open. A copy of orpheum-connect's linkWaits, itself
// a copy of auth.LinkFailures' wait without the core's count, which this public tree cannot import
// (the look-alike watch list).
type linkWaits struct {
	mutex sync.Mutex
	// Guarded by mutex: the time each address's wait ends.
	until map[string]time.Time
}

func newLinkWaits() *linkWaits {
	return &linkWaits{until: map[string]time.Time{}}
}

// isWaiting is whether source located by a wrong hash less than linkWait before now, or the table
// has no room for it.
func (waits *linkWaits) isWaiting(source string, now time.Time) bool {
	key := linkWaitKey(source)
	waits.mutex.Lock()
	defer waits.mutex.Unlock()
	if ends, isHeld := waits.until[key]; isHeld {
		if now.Before(ends) {
			return true
		}
		delete(waits.until, key)
	}
	return !waits.hasRoomLocked(now)
}

// fail starts source's wait at now.
func (waits *linkWaits) fail(source string, now time.Time) {
	key := linkWaitKey(source)
	waits.mutex.Lock()
	defer waits.mutex.Unlock()
	if _, isHeld := waits.until[key]; isHeld || waits.hasRoomLocked(now) {
		waits.until[key] = now.Add(linkWait)
	}
}

// hasRoomLocked is whether the table can hold one more address, forgetting those whose wait ended
// when it is full. The caller holds the mutex.
func (waits *linkWaits) hasRoomLocked(now time.Time) bool {
	if len(waits.until) < linkWaitsMost {
		return true
	}
	for key, ends := range waits.until {
		if !now.Before(ends) {
			delete(waits.until, key)
		}
	}
	return len(waits.until) < linkWaitsMost
}

// linkWaitKey is source's network, or source itself where it is no address.
func linkWaitKey(source string) string {
	if prefix := prefixOf(source); prefix != "" {
		return prefix
	}
	return source
}
