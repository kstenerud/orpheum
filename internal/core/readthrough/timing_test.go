// SPDX-License-Identifier: AGPL-3.0-or-later

package readthrough

import (
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// timing is one read the timings were told of.
type timing struct {
	nodeID, bytes int64
	took          time.Duration
}

// timings record what they are told.
type timings struct{ told []timing }

func (record *timings) ReadThroughFinished(nodeID, bytes int64, took time.Duration) {
	record.told = append(record.told, timing{nodeID: nodeID, bytes: bytes, took: took})
}

// A full read that ends tells the timings its file's bytes and how long it took from when its node
// said it ran; an index read, or one never said to run, tells nothing (D324 §6).
func TestTimeRead_AFullReadTellsItsBytesAndHowLongItRan(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	nodeID, libraryID := librarytest.NodeWithLibrary(t, database,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/m"})
	librarytest.File(t, database, librarytest.FileSpec{
		ID: 4, LibraryID: libraryID, NodeID: nodeID, Path: "/m/a.mkv", SizeBytes: 4000,
		PayloadHash: []byte{0x04}, Filing: "unidentified",
	})
	librarytest.Probe(t, database, librarytest.ProbeSpec{FileID: 4})
	now := clocktest.NewFake(time.Date(2026, 10, 21, 12, 0, 0, 0, time.UTC))
	record := &timings{}
	service := &Service{database: database, clock: now}
	service.TimeReadsBy(record)
	job := jobs.Job{ID: 9, Kind: jobs.KindReadThrough, Target: jobs.Target{FileID: 4}}
	read := func(isIndexOnly bool, runningSince time.Time) {
		command := &nodeproto.ReadThrough{LoudnessTracks: []nodeproto.LoudnessTrack{{StreamIndex: 1}}}
		if isIndexOnly {
			command.LoudnessTracks = nil
			command.VideoTimeline = &nodeproto.VideoTimelineAsk{IsFromIndexOnly: true}
		}
		service.timeRead(t.Context(), job, nodes.Attempt{
			NodeID: 1, Work: nodeproto.Work{Type: nodeproto.CommandReadThrough, ReadThrough: command},
			RunningSince: runningSince,
		})
	}
	read(true, now.Now().Add(-time.Second))
	read(false, time.Time{})
	read(false, now.Now().Add(-40*time.Second))
	if want := []timing{{nodeID: 1, bytes: 4000, took: 40 * time.Second}}; len(record.told) != 1 ||
		record.told[0] != want[0] {
		t.Errorf("the timings were told %+v; want %+v, the full read alone", record.told, want)
	}
}

// An index read's time is logged, from when its node said it ran, for whether playLadderWaitMs
// outlasts it; a full read's is not, and the timings are told it instead (D414 §5).
func TestTimeRead_AnIndexReadLogsHowLongItTook(t *testing.T) {
	t.Parallel()
	now := clocktest.NewFake(time.Date(2026, 11, 4, 12, 0, 0, 0, time.UTC))
	var logged strings.Builder
	service := &Service{clock: now, logger: slog.New(slog.NewTextHandler(&logged, nil))}
	job := jobs.Job{ID: 9, Kind: jobs.KindReadThrough, Target: jobs.Target{FileID: 4}}
	service.timeRead(t.Context(), job, nodes.Attempt{
		NodeID: 1, RunningSince: now.Now().Add(-1500 * time.Millisecond),
		Work: nodeproto.Work{Type: nodeproto.CommandReadThrough, ReadThrough: &nodeproto.ReadThrough{
			VideoTimeline: &nodeproto.VideoTimelineAsk{IsFromIndexOnly: true},
		}},
	})
	line := logged.String()
	for _, want := range []string{"keyframes were read from its index", "fileId=4", "nodeId=1", "tookMs=1500"} {
		if !strings.Contains(line, want) {
			t.Errorf("the log says %q; want it to hold %q", line, want)
		}
	}
	logged.Reset()
	service.timeRead(t.Context(), job, nodes.Attempt{
		NodeID: 1, RunningSince: now.Now().Add(-time.Second),
		Work: nodeproto.Work{Type: nodeproto.CommandReadThrough, ReadThrough: &nodeproto.ReadThrough{
			LoudnessTracks: []nodeproto.LoudnessTrack{{StreamIndex: 1}},
		}},
	})
	if logged.Len() != 0 {
		t.Errorf("a full read logged %q; want nothing", logged.String())
	}
}
