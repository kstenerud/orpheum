// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"cmp"
	"slices"
	"sync"
	"time"
)

// How the outside tools' requests for scans become attention (D619 §6): a caller refused for its
// limit shows for an hour after, and one whose last scanUnmatchedInARow requests that named paths
// matched no library folder shows until one matches, or for a week after its last. At most
// scanCallersHeld callers are remembered, the longest quiet forgotten first, kept in memory alone
// (D168).
const (
	scanLimitedShownFor   = time.Hour
	scanUnmatchedInARow   = 3
	scanUnmatchedShownFor = 7 * 24 * time.Hour
	scanCallersHeld       = 100
)

// scanAsks is what the outside tools' requests for scans said, by calling address: what Needs
// attention says of them. Safe for concurrent use; its zero value is ready.
type scanAsks struct {
	mutex   sync.Mutex
	callers map[string]*scanCaller
}

// scanCaller is one address's requests for scans: when it was last refused for its limit, how many
// requests naming paths in a row matched no library folder, and when it last asked.
type scanCaller struct {
	limitedAt      time.Time
	unmatchedInRow int
	lastAt         time.Time
}

// limited is caller refused for its limit at now.
func (asks *scanAsks) limited(caller string, now time.Time) {
	asks.mutex.Lock()
	defer asks.mutex.Unlock()
	held := asks.callerOf(caller, now)
	held.limitedAt = now
}

// answered is caller's request naming paths taken at now, whether a library folder held any of them.
func (asks *scanAsks) answered(caller string, isHeld bool, now time.Time) {
	asks.mutex.Lock()
	defer asks.mutex.Unlock()
	held := asks.callerOf(caller, now)
	if isHeld {
		held.unmatchedInRow = 0
	} else {
		held.unmatchedInRow++
	}
}

// callerOf is caller's record, made when there is none, forgetting the longest quiet past
// scanCallersHeld, and marked as asking at now. The caller holds the mutex.
func (asks *scanAsks) callerOf(caller string, now time.Time) *scanCaller {
	if asks.callers == nil {
		asks.callers = map[string]*scanCaller{}
	}
	held, isHeld := asks.callers[caller]
	if !isHeld {
		if len(asks.callers) >= scanCallersHeld {
			quietest := ""
			for each, record := range asks.callers {
				if quietest == "" || record.lastAt.Before(asks.callers[quietest].lastAt) {
					quietest = each
				}
			}
			delete(asks.callers, quietest)
		}
		held = &scanCaller{}
		asks.callers[caller] = held
	}
	held.lastAt = now
	return held
}

// attention is Library setup's items for the outside tools at now (D619 §6): each caller refused for
// its limit within the hour, since when, and each whose requests in a row matched no library folder.
// The address is each item's name.
func (asks *scanAsks) attention(now time.Time) attentionPage {
	asks.mutex.Lock()
	defer asks.mutex.Unlock()
	var page attentionPage
	for caller, record := range asks.callers {
		if !record.limitedAt.IsZero() && now.Sub(record.limitedAt) < scanLimitedShownFor {
			page = append(page, AttentionItemBody{
				Kind: attentionScansLimited, IsProblem: true, Name: caller,
				ProblemBeganAtMs: record.limitedAt.UnixMilli(),
			})
		}
		if record.unmatchedInRow >= scanUnmatchedInARow && now.Sub(record.lastAt) < scanUnmatchedShownFor {
			page = append(page, AttentionItemBody{Kind: attentionScansUnmatched, IsProblem: true, Name: caller})
		}
	}
	slices.SortFunc(page, func(a, b AttentionItemBody) int {
		return cmp.Or(cmp.Compare(a.Kind, b.Kind), cmp.Compare(a.Name, b.Name))
	})
	return page
}
