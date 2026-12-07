// SPDX-License-Identifier: AGPL-3.0-or-later

package subtitle

import (
	"context"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// An extraction says how far it is by FFmpeg's position through the film, over the film's length
// (node-work-design-2026-12-07 §3.6): thirty seconds into a minute's film is half done, whether one
// read makes one track or several. A film whose length is not known says nothing.
func TestExtract_MeasuresItselfByFFmpegsPositionThroughTheFilm(t *testing.T) {
	t.Parallel()
	fake := testutil.InstallFakeFFmpeg(t, testutil.FakeReply{
		Stdout: "the text", Progress: "out_time_us=30000000\nprogress=continue\n",
	})
	runner, err := execx.NewRunner(fake.Directory)
	if err != nil {
		t.Fatal(err)
	}
	extractor := NewExtractor(runner, 20<<20)
	for _, extraction := range []struct {
		streamIndexes []int
		length        time.Duration
		want          []float64
	}{
		{[]int{3}, time.Minute, []float64{0.5}},
		{[]int{2, 3}, time.Minute, []float64{0.5}},
		{[]int{3}, 0, nil},
	} {
		var mutex sync.Mutex
		var said []float64
		ctx := execx.WithMeasured(t.Context(), func(done, total int64) {
			mutex.Lock()
			defer mutex.Unlock()
			said = append(said, float64(done)/float64(total))
		})
		if _, err := extractor.ExtractTracks(ctx, execx.Film{Path: "/media/film.mkv"}, extraction.streamIndexes,
			extraction.length); err != nil {
			t.Fatal(err)
		}
		mutex.Lock()
		got := slices.Clone(said)
		mutex.Unlock()
		if !slices.Equal(got, extraction.want) {
			about := fmt.Sprintf("tracks %v of a film of %v", extraction.streamIndexes, extraction.length)
			t.Errorf("an extraction of %s said it had done %v of its whole; want %v", about, got, extraction.want)
		}
	}
}

// Each track read on its own is its share of the extraction: the second of two, halfway through its
// read, is three quarters done.
func TestExtract_EachTrackReadOnItsOwnIsItsShare(t *testing.T) {
	t.Parallel()
	var said []float64
	ctx := execx.WithMeasured(t.Context(), func(done, total int64) {
		said = append(said, float64(done)/float64(total))
	})
	runner := progressingRunner{position: 30 * time.Second}
	if _, err := NewExtractor(runner, 20<<20).extractEach(ctx, execx.Film{Path: "/media/film.mkv"}, []int{2, 3},
		time.Minute); err != nil {
		t.Fatal(err)
	}
	if want := []float64{0.25, 0.75}; !slices.Equal(said, want) {
		t.Errorf("two tracks each read on its own said %v; want %v", said, want)
	}
}

// progressingRunner says, of a run watched for its progress, that FFmpeg is at position, and
// answers with a text.
type progressingRunner struct{ position time.Duration }

func (runner progressingRunner) RunWatched(_ context.Context, run execx.WatchedRun) (execx.Ran, error) {
	if run.Watch.OnProgress != nil {
		run.Watch.OnProgress(execx.Progress{Position: runner.position})
	}
	return execx.Ran{Stdout: []byte("text")}, nil
}
