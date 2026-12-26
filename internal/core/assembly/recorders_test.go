// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// workCommandTypes are the node commands that carry work a node answers with a result; a cancel, a
// reprioritizing and a hold-back carry none.
var workCommandTypes = []nodeproto.CommandType{
	nodeproto.CommandEncodeArtwork, nodeproto.CommandExtractSubtitle, nodeproto.CommandReadThrough,
	nodeproto.CommandMakeChunks, nodeproto.CommandList, nodeproto.CommandExamine, nodeproto.CommandHashWhole,
	nodeproto.CommandMakeSystemVideos, nodeproto.CommandFindRepeats, nodeproto.CommandMakeTrickplay,
	nodeproto.CommandReadProbe, nodeproto.CommandSampleFields,
}

// notRecordedYet are the kinds of node work whose result is still taken by its job alone, so one that
// comes for an attempt the core no longer holds is dropped (node-work-design-2026-12-07 D3), each with
// why. None is now: a scan's listing and examining name their scan, and a run of chunks' end records
// the chunks it made.
var notRecordedYet = []struct {
	kind nodeproto.CommandType
	why  string
}{}

// Every kind of node work the built services give has its result recorded whether or not a job still
// waits for it (nodes.Recorder, D238 §2), but for the kinds named in notRecordedYet, each with why; a
// kind recorded since is struck from that list, so it never shrinks back.
func TestArch_EveryNodeCommandHasARecorder(t *testing.T) {
	t.Parallel()
	parts := testParts(t)
	parts.Nodes, parts.NodeBytes = quietNodes{}, fakeNodeBytes{}
	services, err := Build(t.Context(), parts)
	if err != nil {
		t.Fatal(err)
	}
	for _, kind := range workCommandTypes {
		why, isExcepted := "", false
		for _, excepted := range notRecordedYet {
			if excepted.kind == kind {
				why, isExcepted = excepted.why, true
			}
		}
		if isRecorded := services.Exchanges.RecordsResultsOf(kind); isRecorded == isExcepted {
			t.Errorf("%s's result is recorded whatever waits: %v; want %v (excepted: %q)", kind, isRecorded,
				!isExcepted, why)
		}
	}
}
