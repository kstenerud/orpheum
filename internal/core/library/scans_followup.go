// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// followUpFirstAfter is how long after a scan that left something for later its follow-up is due
// (D669): the interval a video never read must stay unchanged (scanStableInterval), so one written
// whole by the scan's end is settled by its follow-up.
const followUpFirstAfter = scanStableInterval

// followUpMostTries is how many follow-ups in a row, none reading anything, a root is given before
// they stop: each comes twice as long after the last, 30 s, then 1, 2, 4, 8, 16, 32 and 64 minutes,
// about two hours in all, so a file written for ever is not scanned for ever. The root's own
// schedule, a watcher's notice or a person's Scan button reads it after (D669).
const followUpMostTries = 8

// followUp is the scan a root is owed because one left something for later: of what, when it is
// due, how many came before it, and whether it is asked for and not yet ended.
type followUp struct {
	scope   string
	dueAt   time.Time
	tries   int
	isAsked bool
}

// noteFollowUp settles what a root's ended scan leaves owed: a follow-up when its listing left a
// video for later, a file it knows failed while read (D669 §2) or a directory that changed while
// listed (D669 §3), due followUpFirstAfter after the
// last doubled for each try in a row that read nothing; none once a scan covering the one owed
// leaves nothing (D669). The mutex is held.
func (scans *Scans) noteFollowUp(ctx context.Context, scan cachegen.Scan, ended ScanEnded) {
	root, scope := ScanRoot{NodeID: scan.NodeID, RootPath: scan.RootPath}, cleanScope(scan.ScopePath)
	owed, isOwed := scans.followUps[root]
	if ended.LeftForLaterCount == 0 && ended.ReadFailedCount == 0 && ended.ChangedPlaceCount == 0 {
		if isOwed && widerScope(scope, owed.scope) == scope {
			delete(scans.followUps, root)
		}
		return
	}
	if isOwed {
		scope = widerScope(scope, owed.scope)
	}
	tries := owed.tries
	if scan.ExaminedCount > int64(ended.ReadFailedCount) {
		// It read what had settled: the copy goes on, and its next file is read as soon. A read
		// that failed again read nothing, so a file that never reads is not scanned for ever.
		tries = 0
	}
	if tries >= followUpMostTries {
		delete(scans.followUps, root)
		scans.logger.InfoContext(ctx, "a scan's follow-ups stopped: a file in it is still being written; "+
			"its next scan reads it",
			slogx.EventKey, "scanFollowUpsStopped", "nodeId", scan.NodeID,
			"rootId", scans.rootID(ctx, scan.NodeID, scan.RootPath), "tries", tries)
		return
	}
	dueAt := scans.clock.Now().Add(followUpFirstAfter << tries)
	scans.followUps[root] = followUp{scope: scope, dueAt: dueAt, tries: tries + 1}
	scans.logger.DebugContext(ctx, "a scan left files that may still be being written; a follow-up reads them",
		slogx.EventKey, "scanFollowUpOwed", "nodeId", scan.NodeID,
		"rootId", scans.rootID(ctx, scan.NodeID, scan.RootPath), "scopePath", scope,
		"leftForLaterCount", ended.LeftForLaterCount, "readFailedCount", ended.ReadFailedCount,
		"changedPlaceCount", ended.ChangedPlaceCount, "tries", tries+1)
}

// RequestFollowUps asks for each follow-up that is due (noteFollowUp), and says how many it asked
// for: the sweep that runs it is how a scan that left something for later is followed up by itself,
// a watched folder's or not (D669).
func (scans *Scans) RequestFollowUps(ctx context.Context) (int, error) {
	scans.mutex.Lock()
	defer scans.mutex.Unlock()
	now := scans.clock.Now()
	var due []ScanRoot
	for root, owed := range scans.followUps {
		if !owed.isAsked && !now.Before(owed.dueAt) {
			due = append(due, root)
		}
	}
	for _, root := range due {
		owed := scans.followUps[root]
		owed.isAsked = true
		scans.followUps[root] = owed
		err := scans.request(ctx, scanAsk{
			nodeID: root.NodeID, root: root.RootPath, scope: owed.scope, priority: jobs.PriorityBackground,
		})
		if err != nil {
			return 0, err
		}
	}
	return len(due), nil
}
