// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// CallLimit is how many may be counted within a window.
type CallLimit struct {
	Most   int64
	Window time.Duration
}

// CallLimiter holds a caller that signs in to nothing to so many requests, and so many things asked
// in them, within their windows: an outside tool's asks for scans (D619). It counts as the sign-in
// limiter does, in the same bounded store of keys, and is safe for concurrent use.
type CallLimiter struct {
	limiter *failureLimiter
}

// NewCallLimiter returns a limiter counting by clockSource.
func NewCallLimiter(clockSource clock.Clock) *CallLimiter {
	return &CallLimiter{limiter: newFailureLimiter(clockSource)}
}

// Take counts a request from caller asking count things, when it fits both requests and things; when
// it does not, it counts nothing and says how long until it would, at least a second. A caller the
// store has no room for is refused for a window of requests.
func (calls *CallLimiter) Take(caller string, requests, things CallLimit, count int) (time.Duration, bool) {
	limiter := calls.limiter
	limiter.mutex.Lock()
	defer limiter.mutex.Unlock()
	limiter.sweep()
	requestKey, thingKey := "requests@"+caller, "things@"+caller
	if !limiter.hasRoomFor([]string{requestKey, thingKey}) {
		return requests.Window, false
	}
	now := limiter.clock.Now()
	wait := max(untilRoom(limiter.recent(requestKey, requests.Window), requests, 1, now),
		untilRoom(limiter.recent(thingKey, things.Window), things, count, now))
	if wait > 0 {
		return max(wait, time.Second), false
	}
	limiter.count(requestKey, requests.Window, limiter.recent(requestKey, requests.Window), now)
	kept := limiter.recent(thingKey, things.Window)
	for range count {
		limiter.count(thingKey, things.Window, kept, now)
		kept = limiter.failures[thingKey]
	}
	return 0, true
}

// untilRoom is how long until counted, the times still inside limit's window oldest first, leaves room
// for adding more: none when it does now, and limit's window when adding is more than it ever holds.
func untilRoom(counted []time.Time, limit CallLimit, adding int, now time.Time) time.Duration {
	over := int64(len(counted)) + int64(adding) - limit.Most
	switch {
	case over <= 0:
		return 0
	case int64(adding) > limit.Most:
		return limit.Window
	}
	return counted[over-1].Add(limit.Window).Sub(now)
}
