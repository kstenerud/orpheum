// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// workCommandTypes are the node commands that carry work a node answers with a result; a cancel, a
// reprioritizing and a hold-back carry none.
var workCommandTypes = []nodeproto.CommandType{
	nodeproto.CommandEncodeArtwork, nodeproto.CommandExtractSubtitle, nodeproto.CommandReadThrough,
	nodeproto.CommandMakeChunks, nodeproto.CommandList, nodeproto.CommandExamine, nodeproto.CommandHashWhole,
	nodeproto.CommandMakeSystemVideos, nodeproto.CommandFindRepeats, nodeproto.CommandMakeTrickplay,
}

// The kinds of node work whose result the built services record whether or not a job still waits for
// it: artwork, subtitles, read-throughs, trickplay, whole-file hashes, the system videos and a
// season's repeats. The other three, a run of chunks' end and a scan's listing and examining, are taken
// by their job alone, so one that comes for an attempt the core no longer holds is dropped (D3 of
// node-work-design-2026-12-07, awaiting the rest of its phase 1). This pins today's behaviour.
func TestBuild_WhichKindsOfNodeWorkRecordAResultNoJobWaitsFor(t *testing.T) {
	t.Parallel()
	parts := testParts(t)
	parts.Nodes, parts.NodeBytes = quietNodes{}, fakeNodeBytes{}
	services, err := Build(t.Context(), parts)
	if err != nil {
		t.Fatal(err)
	}
	recordedToday := []nodeproto.CommandType{
		nodeproto.CommandEncodeArtwork, nodeproto.CommandExtractSubtitle, nodeproto.CommandReadThrough,
		nodeproto.CommandMakeTrickplay, nodeproto.CommandHashWhole, nodeproto.CommandMakeSystemVideos,
		nodeproto.CommandFindRepeats,
	}
	for _, kind := range workCommandTypes {
		isRecordedToday := slices.Contains(recordedToday, kind)
		if isRecorded := services.Exchanges.RecordsResultsOf(kind); isRecorded != isRecordedToday {
			t.Errorf("%s's result is recorded whatever waits: %v; today %v (D3, awaiting phase 1)", kind,
				isRecorded, isRecordedToday)
		}
	}
}
