// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/clientnet"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// LinkFailureWindow is the hour the core's count of wrong link secrets covers, which the System page
// shows (D778 §2).
const LinkFailureWindow = time.Hour

// LinkWait is how long after a wrong secret for a link every request for one from the same address is
// answered as wrong, unchecked (D778 §1).
const LinkWait = 5 * time.Second

// LinkFailures keeps the wrong secrets given for a link where the core reads one: per address
// (clientnet.Of, an IPv4 address or an IPv6 /64) the time of the last, which makes the address wait
// LinkWait, and at the core a count over LinkFailureWindow for the System page (D778 §1, §2). Nothing
// is limited by the core's count. It holds no request open, and is safe for concurrent use.
type LinkFailures struct {
	addresses *failureLimiter
	clock     clock.Clock
	mutex     sync.Mutex
	// Guarded by mutex: the core's wrong secrets, counted by the minute they came in, so a flood of
	// them costs a fixed sixty counts, not a time each.
	minutes [linkFailureMinutes]minuteCount
}

// linkFailureMinutes is the minutes of LinkFailureWindow the core's count is kept in.
const linkFailureMinutes = int(LinkFailureWindow / time.Minute)

// minuteCount is the wrong secrets that came in one minute, named by its Unix minute.
type minuteCount struct {
	minute int64
	count  int64
}

// NewLinkFailures returns a count by clockSource, with none.
func NewLinkFailures(clockSource clock.Clock) *LinkFailures {
	return &LinkFailures{addresses: newFailureLimiter(clockSource), clock: clockSource}
}

// IsWaiting is whether address, the client's, gave a wrong secret less than LinkWait ago, so that its
// request is answered as wrong without its secret being read; an address the count has no room for
// waits too (failureLimiter.hasRoomFor).
func (failures *LinkFailures) IsWaiting(address string) bool {
	return failures.addresses.isLimited(1, LinkWait, linkFailureKey(address))
}

// Fail counts a wrong secret from address, the client's: the address waits LinkWait from now, and the
// core's count gains one. A request answered while its address waits is not one: it was not read.
func (failures *LinkFailures) Fail(address string) {
	failures.countAtTheCore()
	failures.addresses.recordFailure(LinkWait, linkFailureKey(address))
}

// linkFailureKey is the limiter's key for address's network.
func linkFailureKey(address string) string {
	return "link@" + clientnet.Of(address)
}

// AtTheCore is how many wrong secrets for links the core was given in the last hour, from anywhere:
// the System page shows it (D778 §2).
func (failures *LinkFailures) AtTheCore() int64 {
	failures.mutex.Lock()
	defer failures.mutex.Unlock()
	return failures.sumSince(failures.clock.Now())
}

// countAtTheCore counts a wrong secret at the core.
func (failures *LinkFailures) countAtTheCore() {
	failures.mutex.Lock()
	defer failures.mutex.Unlock()
	minute := failures.clock.Now().Unix() / int64(time.Minute/time.Second)
	slot := &failures.minutes[minute%int64(linkFailureMinutes)]
	if slot.minute != minute {
		*slot = minuteCount{minute: minute}
	}
	slot.count++
}

// sumSince is the core's count in the hour before now: the minutes after the one an hour ago. The
// caller holds the mutex.
func (failures *LinkFailures) sumSince(now time.Time) int64 {
	minute := now.Unix() / int64(time.Minute/time.Second)
	var sum int64
	for _, slot := range failures.minutes {
		if slot.minute > minute-int64(linkFailureMinutes) {
			sum += slot.count
		}
	}
	return sum
}
