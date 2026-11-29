// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"slices"
	"time"
)

// leaderReportsKeptFor is how long a playing leader's report places its group (D587 §2): 15 s, the
// last three of the reports a leader sends every 5 s (the web SDK's leaderStateEveryMs). A report
// only ever reaches the server late, never early, beyond half its leader's least round trip, so of
// the reports kept the one that puts the group furthest on is the best placed (D587 §2), as NTP's
// clock filter keeps the sample of its last eight with the least delay. Three are enough that one
// report delayed on a loaded machine is outweighed by the next, and few enough that a leader that
// truly fell behind, with no stall said, is followed within 15 s.
const leaderReportsKeptFor = 15 * time.Second

// groupStepsAtLeast is how far the leader's reports must move the group before they move it at all
// (D587 §3): 20 ms, a seventh of the 150 ms a follower leaves alone (D261 §1), so a report's noise
// never moves where the group is, and a misplacing worth a follower's nudge always does.
const groupStepsAtLeast = 20 * time.Millisecond

// leaderReports are the reports of one leader on one of its group's timelines: a timeline changed
// (any announce: a play, a seek, a film put on, a rate) or another device leading starts them anew.
type leaderReports struct {
	leaderID int64
	seq      int64
	kept     []leaderReport
}

// leaderReport is where a playing leader's report placed it (reportedPosition), and when.
type leaderReport struct {
	at       time.Time
	position time.Duration
}

// startLeaderReports places the group at position, from's report now, and keeps that report as the
// first of a timeline's (D587 §2): the group starts playing from it, or its leader caught up to it.
func (current *session) startLeaderReports(now time.Time, from *device, position time.Duration) {
	current.group.position, current.group.at = position, now
	current.leaderReports = leaderReports{
		leaderID: from.id, seq: current.group.seq, kept: []leaderReport{{at: now, position: position}},
	}
}

// placeByLeader takes from's report, its player playing at position now, while its group plays
// (D587 §2, §3): the group is placed where the report kept that puts it furthest on says it is, once
// that is at least groupStepsAtLeast from where it was. It answers how far that is from where the
// group was, and whether the group moved.
func (current *session) placeByLeader(now time.Time, from *device, position time.Duration) (time.Duration, bool) {
	reports := &current.leaderReports
	if reports.leaderID != from.id || reports.seq != current.group.seq {
		*reports = leaderReports{leaderID: from.id, seq: current.group.seq}
	}
	reports.kept = slices.DeleteFunc(reports.kept, func(each leaderReport) bool {
		return now.Sub(each.at) >= leaderReportsKeptFor
	})
	reports.kept = append(reports.kept, leaderReport{at: now, position: position})
	best := position
	for _, each := range reports.kept {
		best = max(best, each.position+time.Duration(float64(now.Sub(each.at))*current.group.rate))
	}
	step := best - current.positionAt(now)
	if step < groupStepsAtLeast && step > -groupStepsAtLeast {
		return step, false
	}
	current.group.position, current.group.at = best, now
	return step, true
}
