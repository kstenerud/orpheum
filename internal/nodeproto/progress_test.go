// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import "testing"

// How far into its film a running read-through is, as FFmpeg says, over the film's length, is how far
// its progress says it is (D324 §6): a quarter of the way in is a quarter done, halfway half; a word
// with no position, or of a film of no known length, says none, and one at or past the end is all.
// The node says it of a running read alone, the one it measures.
func TestFractionReadAt_IsARunningReadsPositionOverItsFilmsLength(t *testing.T) {
	t.Parallel()
	known := ReadThrough{DurationMs: 40_000}
	if fraction := known.FractionReadAt(10_000); fraction == nil || *fraction != 0.25 {
		t.Errorf("10 s into a film of 40 s is %v done; want a quarter", fraction)
	}
	if fraction := known.FractionReadAt(20_000); fraction == nil || *fraction != 0.5 {
		t.Errorf("20 s into a film of 40 s is %v done; want half", fraction)
	}
	if fraction := known.FractionReadAt(40_000); fraction == nil || *fraction != 1 {
		t.Errorf("at a film's end is %v done; want all", fraction)
	}
	if fraction := known.FractionReadAt(-1); fraction != nil {
		t.Errorf("a position before the start is %v done; want none said", *fraction)
	}
	if fraction := known.FractionReadAt(0); fraction != nil {
		t.Errorf("no position is %v done; want none said", *fraction)
	}
	if fraction := known.FractionReadAt(50_000); fraction == nil || *fraction != 1 {
		t.Errorf("past a film's end is %v done; want all", fraction)
	}
	if fraction := (ReadThrough{}).FractionReadAt(10_000); fraction != nil {
		t.Errorf("a film of no known length is %v done; want none said", *fraction)
	}
}

// How far a run of chunks is, as its progress says, is the share of its chunks made: chunk 4 of a run
// of 3 to 5 is two thirds; a chunk past the run's last is all of it, and one before its first none.
// A run naming no chunk says none.
func TestFractionMadeThrough_IsTheShareOfARunsChunksMade(t *testing.T) {
	t.Parallel()
	run := MakeChunks{FirstChunk: 3, BoundsMs: []int64{6000, 8000, 10_000, 12_000}}
	if fraction := run.FractionMadeThrough(4); fraction == nil || *fraction < 0.66 || *fraction > 0.67 {
		t.Errorf("after chunk 4 of 3 to 5 the run is %v done; want two thirds", fraction)
	}
	if fraction := run.FractionMadeThrough(9); fraction == nil || *fraction != 1 {
		t.Errorf("a chunk past the run's last is %v done; want all", fraction)
	}
	if fraction := run.FractionMadeThrough(1); fraction == nil || *fraction != 0 {
		t.Errorf("a chunk before the run's first is %v done; want none", fraction)
	}
	unnamed := MakeChunks{FirstChunk: 3}
	if fraction := unnamed.FractionMadeThrough(4); fraction != nil {
		t.Errorf("a run naming no chunk is %v done; want none said", *fraction)
	}
}
