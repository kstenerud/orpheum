// SPDX-License-Identifier: AGPL-3.0-or-later

package slogx

import (
	"sync"
	"time"
)

// FailingSaidEvery is how often a lasting failure is said again: once a minute, with how many times
// it failed since, is a log a person reading it during an outage can follow, where a loop that
// ticks each second said it 60 times a minute (the audit of 2026-10-25, C12). It is no setting:
// it changes what the log says of a failure, never what the server does.
const FailingSaidEvery = time.Minute

// Failing is a loop's lasting failure, as its log says it: the first failure at once, then once each
// FailingSaidEvery, or its own SaidEvery, with how often it failed since it began, then its end. The
// loop logs with its own constant message; Failing says when, and with what attributes. Safe for
// concurrent use.
type Failing struct {
	// SaidEvery is how often the failure is said again, FailingSaidEvery when zero: a loop that
	// retries less often than that would say every retry, the same line each time (portmap's, each
	// 5 minutes; the logging drill of 2026-12-01). Set before the first failure.
	SaidEvery time.Duration
	mutex     sync.Mutex
	// since is when the failure began, zero while none is going on; saidAt is when it was last
	// said; failures is how many times it failed since it began, unsaid how many recurrences (Recur)
	// since one was last said.
	since, saidAt    time.Time
	failures, unsaid int
}

// Recur records at now a failure that has no end to say, a refusal of a request (D780 §3): the first
// is said at once, then one line at most each FailingSaidEvery, or its own SaidEvery, whoever's it
// is, and count is how many failures that line stands for since the last, itself among them.
func (failing *Failing) Recur(now time.Time) (isSaid bool, count int) {
	failing.mutex.Lock()
	defer failing.mutex.Unlock()
	failing.failures++
	failing.unsaid++
	saidEvery := failing.SaidEvery
	if saidEvery <= 0 {
		saidEvery = FailingSaidEvery
	}
	if !failing.since.IsZero() && now.Sub(failing.saidAt) < saidEvery {
		return false, 0
	}
	if failing.since.IsZero() {
		failing.since = now
	}
	failing.saidAt, count, failing.unsaid = now, failing.unsaid, 0
	return true, count
}

// Fail records a failure at now, and says whether the loop logs it, with the attributes that say
// how long it has lasted and how often it failed, for every failure but the first.
func (failing *Failing) Fail(now time.Time) (isSaid bool, attributes []any) {
	failing.mutex.Lock()
	defer failing.mutex.Unlock()
	failing.failures++
	if failing.since.IsZero() {
		failing.since, failing.saidAt = now, now
		return true, nil
	}
	saidEvery := failing.SaidEvery
	if saidEvery <= 0 {
		saidEvery = FailingSaidEvery
	}
	if now.Sub(failing.saidAt) < saidEvery {
		return false, nil
	}
	failing.saidAt = now
	return true, []any{"failingSince", failing.since, "failureCount", failing.failures}
}

// Succeed records a success at now, and says whether it ends a failure the loop logged, with the
// attributes that say how long it lasted and how often it failed.
func (failing *Failing) Succeed(now time.Time) (isEnded bool, attributes []any) {
	failing.mutex.Lock()
	defer failing.mutex.Unlock()
	if failing.since.IsZero() {
		return false, nil
	}
	attributes = []any{"failedForMs", now.Sub(failing.since).Milliseconds(), "failureCount", failing.failures}
	failing.since, failing.saidAt, failing.failures, failing.unsaid = time.Time{}, time.Time{}, 0, 0
	return true, attributes
}
