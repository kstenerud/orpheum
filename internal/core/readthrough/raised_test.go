// SPDX-License-Identifier: AGPL-3.0-or-later

package readthrough

import (
	"encoding/json"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A raise of the loudness recipe concerning one sound codec measures again only the files with a
// track of it (D649 §2): the sweep finds that file alone, its read-through asks its tracks' loudness,
// and what it measures is kept at the raised version beside the older one, which levelled the track
// until then (D649 §8); the file whose sound the raise does not concern is neither swept nor asked.
func TestLoudnessRecipe_ARaiseMeasuresAgainOnlyTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	ctx := t.Context()
	nodeID, libraryID := librarytest.NodeWithLibrary(t, database,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/m"})
	probes, hashOf := map[int64]nodeproto.Probe{}, map[int64][]byte{4: {0x04}, 5: {0x05}}
	for _, file := range []struct {
		id    int64
		codec string
	}{{4, "aac"}, {5, "ac3"}} {
		hash := hashOf[file.id]
		librarytest.File(t, database, librarytest.FileSpec{
			ID: file.id, LibraryID: libraryID, NodeID: nodeID, Path: "/m/" + file.codec + ".mkv", SizeBytes: 4000,
			PayloadHash: hash, Filing: "unidentified",
		})
		probes[file.id] = nodeproto.Probe{Streams: []nodeproto.ProbeStream{
			{StreamIndex: 1, Kind: "audio", Codec: file.codec, Audio: nodeproto.ProbeAudio{ChannelCount: 2}},
		}}
		probeJSON, err := json.Marshal(probes[file.id])
		if err != nil {
			t.Fatal(err)
		}
		librarytest.Probe(t, database, librarytest.ProbeSpec{FileID: file.id, ProbeJSON: string(probeJSON)})
		librarytest.Stream(t, database, librarytest.StreamSpec{
			BytesFile: file.id, StreamIndex: 1, Kind: "audio", Codec: file.codec, ChannelCount: 2,
		})
		storetest.ExecRaw(t, database.Path(), `INSERT INTO loudness (payload_hash, stream_index, measured_mix,
			recipe, integrated_lufs, range_lu, true_peak_dbtp, measured_at_ms)
			VALUES (X'0`+strconv.FormatInt(file.id, 10)+`', 1, 'stereo', `+strconv.Itoa(nodeproto.LoudnessRecipe)+
			`, -30, 5, -2, 1)`)
	}
	raised := nodeproto.LoudnessRecipe + 1
	set, err := raises.Set{}.Raised(raises.LoudnessRecipe, raises.Raise{
		Version: raised, Why: "a test's raise of one sound codec",
		Concerns: []raises.Concern{{Facts: map[string][]string{"sound.codec": {"ac3"}}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	now := clocktest.NewFake(time.Date(2026, 12, 8, 12, 0, 0, 0, time.UTC))
	service := NewService(Parts{
		Database: database, Clock: now, Raises: set,
		Exchanges: nodestest.NewExchanges(t, nodes.ExchangeParts{Clock: now}),
	})

	if swept, err := service.FilesToReadThrough(ctx); err != nil || !slices.Equal(swept, []int64{5}) {
		t.Fatalf("swept %v, %v; want file 5 alone, whose sound the raise concerns", swept, err)
	}
	for id, wantTracks := range map[int64]int{4: 0, 5: 1} {
		file := sqlcgen.GetPlayableFileRow{ID: id, NodeID: nodeID, PayloadHash: hashOf[id]}
		command, err := service.whatIsLacking(ctx, file, probes[id])
		if err != nil || len(command.LoudnessTracks) != wantTracks {
			t.Fatalf("file %d's read-through asks the loudness of %+v, %v; want %d tracks",
				id, command.LoudnessTracks, err, wantTracks)
		}
		if wantTracks == 0 {
			continue
		}
		answer := nodeproto.ReadThroughResult{Loudness: []nodeproto.TrackLoudness{
			{StreamIndex: 1, Stereo: nodeproto.Measurement{IntegratedLUFS: -20, RangeLU: 6}},
		}}
		if err := service.keep(ctx, file.PayloadHash, command, answer); err != nil {
			t.Fatal(err)
		}
	}

	if swept, err := service.FilesToReadThrough(ctx); err != nil || len(swept) != 0 {
		t.Errorf("after the read, swept %v, %v; want none", swept, err)
	}
	kept := storetest.QueryRaw(t, database.Path(),
		"SELECT hex(payload_hash) "+
			"|| ':' || recipe || ':' || integrated_lufs FROM loudness ORDER BY payload_hash, recipe")
	this := strconv.Itoa(nodeproto.LoudnessRecipe)
	want := []string{"04:" + this + ":-30.0", "05:" + this + ":-30.0", "05:" + strconv.Itoa(raised) + ":-20.0"}
	if !slices.Equal(kept, want) {
		t.Errorf("the measurements kept are %v; want %v, the raised one beside the older", kept, want)
	}
}
