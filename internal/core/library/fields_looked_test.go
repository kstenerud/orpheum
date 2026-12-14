// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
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
	if arkonLook == nil || !arkonLook.LooksAtPixels || arkonLook.LengthMs != 100_000 || arkonLook.AtMs != 0 {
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
	if len(bench.found) != 1 || bench.found[0] != bellum {
		t.Errorf("the plays were told of %v; want the woven film, %d", bench.found, bellum)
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

// D721: a look that found the picture woven or telecined keeps the field order it found, so the film
// converts as an interlaced one does (D645); a picture found interlaced since its look was queued is
// not looked at.
func TestRecord_ALookThatFindsFieldsKeepsThemAsThePicturesFieldOrder(t *testing.T) {
	t.Parallel()
	bench := newLookBench(t)
	bench.scan([]nodeproto.ScanRecord{lookedFilm("Arkon.mkv", "arkon", "")}, true)
	fileID := bench.liveFilesByPath()[sampledFilm].ID

	look := bench.lookAt(fileID)
	bench.answer(look, nodeproto.FieldsSampled{FieldOrder: nodeproto.FieldOrderTopFirst, IsTelecined: true})
	if got := bench.fieldOrderKeptOf(); got != nodeproto.FieldOrderTopFirst {
		t.Fatalf("the picture kept the field order %q; want the one the look found, %q", got,
			nodeproto.FieldOrderTopFirst)
	}
	if again := bench.lookAt(fileID); again != nil {
		t.Errorf("a picture now interlaced was looked at again: %+v", again)
	}
}
