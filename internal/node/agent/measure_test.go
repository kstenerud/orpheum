// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"context"
	"fmt"
	"math/rand/v2"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// measures records each fraction a run said it had done, in order (execx.WithMeasured).
type measures struct {
	mutex     sync.Mutex
	fractions []float64
}

func (said *measures) measured(done, total int64) {
	said.mutex.Lock()
	defer said.mutex.Unlock()
	said.fractions = append(said.fractions, float64(done)/float64(total))
}

func (said *measures) all() []float64 {
	said.mutex.Lock()
	defer said.mutex.Unlock()
	return slices.Clone(said.fractions)
}

// on is ctx carrying the hook that records into said, as the work list's run context carries one.
func (said *measures) on(ctx context.Context) context.Context {
	return execx.WithMeasured(ctx, said.measured)
}

// wantMeasured checks that a run said the fractions want, in order.
func (said *measures) wantMeasured(t *testing.T, kind string, want []float64) {
	t.Helper()
	if got := said.all(); !slices.Equal(got, want) {
		t.Errorf("%s said it had done %v of its whole; want %v", kind, got, want)
	}
}

// startMeasuredAgent starts an agent over workers and returns it with its fake core and its root.
func startMeasuredAgent(t *testing.T, workers Workers) (*Agent, *fakeCore, string) {
	t.Helper()
	core, socket := startFakeCore(t)
	var started *Agent
	root, _ := startAgentWithWorkers(t, socket, workers, func(node *Agent) { started = node })
	return started, core, root.Path()
}

// A whole-file read measures how far it is by the bytes it has read of the file's size
// (node-work-design-2026-12-07 §3.6).
func TestAgent_AWholeFileReadMeasuresItselfByTheBytesItHasRead(t *testing.T) {
	t.Parallel()
	node, core, root := startMeasuredAgent(t, Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}})
	contents := make([]byte, wholeHashReadBytes*5/2)
	if err := os.WriteFile(filepath.Join(root, "film.mkv"), contents, 0o600); err != nil {
		t.Fatal(err)
	}
	command := nodeproto.HashWhole{File: nodeproto.BytesFile{
		RootPath: root, Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, string(contents)),
	}}
	said := &measures{}
	node.hashWholeWork(t.Context(), 1, attempt{jobID: 3, token: "whole"}, command).run(said.on(t.Context()))
	testutil.Receive(t, core.wholeHashes, "the whole-file read's answer")
	said.wantMeasured(t, "a whole-file read", []float64{0.4, 0.8, 1, 1})
}

// A batch of artwork measures how far it is by the images it has re-encoded, which a running
// attempt's progress says at each status tick.
func TestAgent_ABatchOfArtworkSaysAtATickTheImagesItHasDone(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	artworker := blockingArtworker{holding: make(chan struct{}, 1), stopped: make(chan struct{}, 1)}
	_, tick := startAgentWithWorkers(t, socket, Workers{Scanner: fakeScanner{}, Artworker: artworker})
	image := func(source string) nodeproto.Artwork {
		return nodeproto.Artwork{
			SourceImage: []byte(source), Shape: nodeproto.ShapePortrait,
			SizeNames: []nodeproto.ArtSizeName{nodeproto.PortraitS},
		}
	}
	core.commands <- nodeproto.Command{CommandSeq: 1, JobID: 1, Work: nodeproto.Work{
		Type: nodeproto.CommandEncodeArtwork, EncodeArtwork: &nodeproto.ArtworkBatch{
			Images: []nodeproto.Artwork{image("poster"), image("hold")},
		},
	}}
	testutil.Receive(t, artworker.holding, "the second image's re-encode starting")
	if running := nextProgress(t, core); running.State != nodeproto.ProgressRunning || running.Fraction != nil {
		t.Fatalf("the first word = %+v, want the batch running, measured by nothing yet", running)
	}
	tick <- time.Time{}
	progress := nextProgress(t, core)
	if progress.JobID != 1 || progress.State != nodeproto.ProgressRunning || progress.Fraction == nil ||
		*progress.Fraction != 0.5 {
		t.Errorf("at the tick the core heard %+v, want job 1 running, half its images done", progress)
	}
}

// A run of trickplay measures how far it is by its sheets, those the core held before it counted
// among them, of the sheets its film's duration gives.
func TestAgent_ARunOfTrickplayMeasuresItselfByItsSheets(t *testing.T) {
	t.Parallel()
	fake := &fakeTrickplayer{sheets: 4}
	node, core, root := startMeasuredAgent(t,
		Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}, Trickplayer: fake})
	command := trickplayCommand(t, root, "film", []int{1})
	command.MakeTrickplay.SheetCount = 4
	said := &measures{}
	held := attempt{jobID: command.JobID, token: command.AttemptToken}
	node.trickplayWork(t.Context(), 1, held, *command.MakeTrickplay).run(said.on(t.Context()))
	testutil.Receive(t, core.trickplays, "the run's end")
	said.wantMeasured(t, "a run of trickplay", []float64{0.5, 0.75, 1})
}

// A search for a season's repeats measures how far it is by the videos it has fingerprinted.
func TestAgent_ASearchForRepeatsMeasuresItselfByItsVideos(t *testing.T) {
	t.Parallel()
	random := rand.New(rand.NewPCG(7, 8)) //nolint:gosec // test data, not a secret
	fake := &fakeFingerprinter{}
	for range 4 {
		fake.prints = append(fake.prints, pointsAt(random, 50, nil, 0))
	}
	node, core, root := startMeasuredAgent(t,
		Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}, SoundFingerprinter: fake})
	var videos []nodeproto.RepeatVideo
	for index, name := range []string{"first.mkv", "second.mkv"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(name), 0o600); err != nil {
			t.Fatal(err)
		}
		videos = append(videos, nodeproto.RepeatVideo{
			FileID: int64(100 + index),
			Video: nodeproto.BytesFile{
				RootPath: root, Path: []byte(name), PayloadHash: nodetest.PayloadHashHex(t, name),
			},
			AudioStreamIndex: 1, DurationMs: 1_200_000,
		})
	}
	command := nodeproto.FindRepeats{Videos: videos, OpeningMs: 600_000, ClosingMs: 360_000}
	said := &measures{}
	node.findRepeatsWork(t.Context(), 1, attempt{jobID: 4, token: "repeats"}, command).run(said.on(t.Context()))
	testutil.Receive(t, core.repeats, "the season's repeats")
	said.wantMeasured(t, "a search for repeats", []float64{0, 0.5})
}

// A subtitle extraction from a video measures how far it is through the video's length, as the core
// gave it (node-work-design-2026-12-07 §3.6); one whose length is not known says nothing.
func TestAgent_ASubtitleExtractionMeasuresItselfThroughItsVideosLength(t *testing.T) {
	t.Parallel()
	node, core, root := startMeasuredAgent(t, Workers{Subtitler: fakeSubtitler{}})
	if err := os.WriteFile(filepath.Join(root, "film.mkv"), []byte("a film"), 0o600); err != nil {
		t.Fatal(err)
	}
	video := nodeproto.BytesFile{
		RootPath: root, Path: []byte("film.mkv"), PayloadHash: nodetest.PayloadHashHex(t, "a film"),
	}
	for _, extraction := range []struct {
		durationMs int64
		want       []float64
	}{{60_000, []float64{0.5}}, {0, nil}} {
		said := &measures{}
		command := nodeproto.ExtractSubtitle{Video: &video, StreamIndexes: []int{2}, DurationMs: extraction.durationMs}
		node.subtitleWork(t.Context(), 1, attempt{jobID: 6, token: "subtitle"}, command).run(said.on(t.Context()))
		receiveSubtitle(t, core)
		said.wantMeasured(t, fmt.Sprintf("an extraction of a %d ms video", extraction.durationMs), extraction.want)
	}
}

// An examining measures how far it is by the files it has examined.
func TestAgent_AnExaminingMeasuresItselfByItsFiles(t *testing.T) {
	t.Parallel()
	node, core, root := startMeasuredAgent(t, Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}})
	var files []nodeproto.ExamineFile
	for _, name := range []string{"first.mkv", "second.mkv"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(name), 0o600); err != nil {
			t.Fatal(err)
		}
		files = append(files, nodeproto.ExamineFile{Path: nodeproto.Path{Text: name}, Kind: nodeproto.ExamineVideo})
	}
	said := &measures{}
	command := nodeproto.Examine{RootPath: root, Files: files}
	node.examineWork(t.Context(), 1, attempt{jobID: 5, token: "examine"}, command).run(said.on(t.Context()))
	testutil.Receive(t, core.scans, "the examining")
	said.wantMeasured(t, "an examining", []float64{0, 0.5, 1})
}
