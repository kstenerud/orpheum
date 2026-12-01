// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"slices"
	"testing"
)

// excusedNote is a chunked player's note of a chunk a long task of taskMs excused, as busyText in
// web/packages/player/src/abr-busy.ts builds it.
func excusedNote(taskMs string) string {
	return "excused a chunk of 4 on its way (131072 B in 2000 ms), the page busy: a long task of " + taskMs + " ms"
}

// A playback's notes are all listed at info but the chunks a long task excused after its first, which
// are held for debug and counted with the longest task, over every report of the playback: one Fire
// TV playback logged 302 notes, most of them those (the owner, 2026-12-01).
func TestSortLinkNotes_ListsOneExcusedChunkAPlaybackAndCountsTheRest(t *testing.T) {
	t.Parallel()
	const sample = "sample 3 812345B 1203ms fb340ms exp900 lo1500"
	var tally longTaskTally
	first := sortLinkNotes(&tally, []string{excusedNote("812"), sample, excusedNote("90")})
	if !slices.Equal(first.Listed, []string{excusedNote("812"), sample}) ||
		!slices.Equal(first.Held, []string{excusedNote("90")}) {
		t.Errorf("the first report's notes sorted %+v; want the first excused chunk and the sample listed", first)
	}
	cut := "excused a chunk of 4 on its way (131072 B in 2000 ms), the page busy: a long task of 1" // cut short
	second := sortLinkNotes(&tally, []string{excusedNote("2040"), "gave up a chunk of 3, stuck", cut})
	if !slices.Equal(second.Listed, []string{"gave up a chunk of 3, stuck"}) || len(second.Held) != 2 {
		t.Errorf("the next report's notes sorted %+v; want only the given-up chunk listed", second)
	}
	if tally != (longTaskTally{excused: 4, longestTaskMs: 2040}) {
		t.Errorf("the tally = %+v; want 4 excused, the longest task 2040 ms", tally)
	}
}
