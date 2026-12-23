// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// batchedJobs keeps the jobs a sweep queues a batch at a time.
type batchedJobs struct{ requests []jobs.Request }

func (queued *batchedJobs) EnqueueBatch(_ context.Context, batch []jobs.Request) (int, error) {
	queued.requests = append(queued.requests, batch...)
	return len(batch), nil
}

// lookBench is the looks at pictures' pixels over a harness's library.
type lookBench struct {
	*harness
	cache   *store.Cache
	queued  *batchedJobs
	sent    *sentWork
	found   []int64
	samples *FieldSamples
}

func newLookBench(t *testing.T) *lookBench {
	t.Helper()
	bench := &lookBench{
		harness: newHarness(t), cache: storetest.OpenCache(t), queued: &batchedJobs{}, sent: &sentWork{},
	}
	bench.samples = NewFieldSamples(FieldSamplesParts{
		Database: bench.database, Jobs: &queuedJobs{}, Assigner: bench.sent, Nodes: &fakeNodes{id: bench.nodeID},
		Ingester: bench.ingester, Cache: bench.cache, Looks: bench.queued, Clock: bench.clock,
		Found:  func(_ context.Context, fileID int64) { bench.found = append(bench.found, fileID) },
		Logger: slog.New(slog.DiscardHandler),
	})
	return bench
}

// lookedFilm is a film of content, its picture coded as fields in fieldOrder ("" for progressive),
// 100 seconds long.
func lookedFilm(path, content, fieldOrder string) nodeproto.ScanRecord {
	record := observedRecord(path, content)
	record.Observed.Probe.Format.DurationMs = 100_000
	record.Observed.Probe.Streams[0].Video.FieldOrder = fieldOrder
	return record
}

// queuedFiles are the files of the looks the sweep queued.
func (bench *lookBench) queuedFiles() []int64 {
	bench.t.Helper()
	if _, err := bench.samples.QueueLooks(bench.t.Context()); err != nil {
		bench.t.Fatal(err)
	}
	var files []int64
	for _, request := range bench.queued.requests {
		if request.Kind != jobs.KindLookAtFields || request.Priority != jobs.PriorityBackground {
			bench.t.Fatalf("the sweep queued %+v; want looks at background priority", request)
		}
		files = append(files, request.FileID)
	}
	bench.queued.requests = nil
	return files
}

// lookAt runs the look at file's picture, and returns the command it gave the node.
func (bench *lookBench) lookAt(fileID int64) *nodeproto.SampleFields {
	bench.t.Helper()
	before := len(bench.sent.commands)
	job := jobs.Job{Kind: jobs.KindLookAtFields, Target: jobs.Target{FileID: fileID}}
	if err := bench.samples.HandleLookAtFields(bench.t.Context(), job); err != nil {
		bench.t.Fatal(err)
	}
	if len(bench.sent.commands) == before {
		return nil
	}
	return bench.sent.commands[len(bench.sent.commands)-1].SampleFields
}

// answer records the node's answer to the look command asked.
func (bench *lookBench) answer(command *nodeproto.SampleFields, answer nodeproto.FieldsSampled) {
	bench.t.Helper()
	err := bench.samples.Record(bench.t.Context(), bench.nodeID, nodeproto.Result{
		Work:          &nodeproto.Work{Type: nodeproto.CommandSampleFields, SampleFields: command},
		FieldsSampled: &answer,
	})
	if err != nil {
		bench.t.Fatal(err)
	}
}

// D721: the sweep queues a look at each picture coded progressive, never at one coded as fields; the
// look asks the node to look at the pixels along the film's length; a look that ended, whatever it
// found, is not queued again while the bytes stay, nor is one that found the picture woven, now kept
// interlaced; a refused one is.
func TestQueueLooks_LooksOnceAtEachPictureCodedProgressive(t *testing.T) {
	t.Parallel()
	bench := newLookBench(t)
	bench.scan([]nodeproto.ScanRecord{
		lookedFilm("Arkon.mkv", "arkon", ""),
		lookedFilm("b.mkv", "bellum", ""),
		lookedFilm("c.mkv", "coded", nodeproto.FieldOrderTopFirst),
	}, true)
	files := bench.liveFilesByPath()
	arkon, bellum := files[root+"/Arkon.mkv"].ID, files[root+"/b.mkv"].ID

	queued := bench.queuedFiles()
	if len(queued) != 2 || queued[0] != arkon || queued[1] != bellum {
		t.Fatalf("the sweep queued looks at %v; want the pictures coded progressive, %d and %d", queued, arkon, bellum)
	}
	arkonLook, bellumLook := bench.lookAt(arkon), bench.lookAt(bellum)
	if arkonLook == nil || !arkonLook.LooksAtPixels || arkonLook.DurationMs != 100_000 || arkonLook.PositionMs != 0 {
		t.Fatalf("the look sent %+v; want a look at the pixels of a 100 s film", arkonLook)
	}

	bench.answer(bellumLook, nodeproto.FieldsSampled{Refusal: "busy"})
	if queued := bench.queuedFiles(); len(queued) != 2 {
		t.Fatalf("after a refusal the sweep queued %v; want both again", queued)
	}
	bench.answer(arkonLook, nodeproto.FieldsSampled{})
	bench.answer(bellumLook, nodeproto.FieldsSampled{FieldOrder: nodeproto.FieldOrderBottomFirst})
	if queued := bench.queuedFiles(); len(queued) != 0 {
		t.Errorf("after both looks ended the sweep queued %v; want none", queued)
	}
	if len(bench.found) != 0 {
		t.Errorf("the plays were told of %v; want none: a look converts nothing (D721 §7)", bench.found)
	}

	bench.scan([]nodeproto.ScanRecord{
		lookedFilm("Arkon.mkv", "arkon, made again", ""),
		lookedFilm("b.mkv", "bellum", ""),
		lookedFilm("c.mkv", "coded", nodeproto.FieldOrderTopFirst),
	}, true)
	changed := bench.liveFilesByPath()[root+"/Arkon.mkv"].ID
	if queued := bench.queuedFiles(); len(queued) != 1 || queued[0] != changed {
		t.Errorf("after a file changed the sweep queued %v; want the changed one, %d", queued, changed)
	}
}

// D721 §7: a look that found the picture woven or telecined records it and converts nothing: the
// picture's field order stays as the probe read it, and its bytes are not looked at again.
func TestRecord_ALookThatFindsFieldsRecordsThemAndConvertsNothing(t *testing.T) {
	t.Parallel()
	bench := newLookBench(t)
	bench.scan([]nodeproto.ScanRecord{lookedFilm("Arkon.mkv", "arkon", "")}, true)
	fileID := bench.liveFilesByPath()[sampledFilm].ID

	look := bench.lookAt(fileID)
	bench.answer(look, nodeproto.FieldsSampled{FieldOrder: nodeproto.FieldOrderTopFirst, IsTelecined: true})
	if got := bench.fieldOrderKeptOf(); got != "" {
		t.Fatalf("the picture kept the field order %q; want none: a look converts nothing (D721 §7)", got)
	}
	if owed := bench.queuedFiles(); len(owed) != 0 {
		t.Errorf("bytes looked at once were queued to be looked at again: %v", owed)
	}
}

// A look at a file gone from its disk ends its job, rather than being tried again until it is a
// failure of unknown cause at ERROR (staging, 2026-12-14); a refusal of any other cause is still the
// job's to try again.
func TestSampleOutcome_AFileGoneEndsTheLook(t *testing.T) {
	t.Parallel()
	bench := newLookBench(t)
	job := jobs.Job{Kind: jobs.KindLookAtFields, Target: jobs.Target{FileID: 7}}
	outcome := func(answer nodeproto.FieldsSampled) error {
		return bench.samples.Assignee(nil).Answer(t.Context(), job, nodes.Attempt{NodeID: bench.nodeID},
			nodeproto.Result{FieldsSampled: &answer})
	}
	gone := nodeproto.FieldsSampled{Refusal: "open: no such file or directory", RefusalCode: nodeproto.RefusedGone}
	if err := outcome(gone); err != nil {
		t.Errorf("a look at a file gone answered %v; want its job ended", err)
	}
	if err := outcome(nodeproto.FieldsSampled{Refusal: "busy"}); err == nil {
		t.Error("a look refused as busy ended its job; want it tried again")
	}
}
