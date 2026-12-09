// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/prepared"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// steppedFFmpeg stands in for FFmpeg's segment muxer one step at a time, waiting after each until the
// run's trace has been told of it: it makes its first raw file empty, as the muxer opens it, then
// writes it, then lists it, then reports its progress.
type steppedFFmpeg struct {
	clock                   *clocktest.Fake
	opened, written, listed chan struct{}
	toldBeforeWritten       []string
	progressed              chan execx.Progress
	contents                []byte
}

func (fake *steppedFFmpeg) RunWatched(ctx context.Context, run execx.WatchedRun) (execx.Ran, error) {
	listPath := valueOf(run.Arguments, "-segment_list")
	raw := filepath.Join(filepath.Dir(listPath), "00010.mp4")
	if err := os.WriteFile(raw, nil, 0o600); err != nil {
		return execx.Ran{}, err
	}
	fake.awaitTold(ctx, fake.opened)
	if len(fake.written) > 0 || len(fake.listed) > 0 {
		fake.toldBeforeWritten = append(fake.toldBeforeWritten, "a milestone not yet reached")
	}
	if err := os.WriteFile(raw, fake.contents, 0o600); err != nil {
		return execx.Ran{}, err
	}
	fake.awaitTold(ctx, fake.written)
	if err := os.WriteFile(listPath, []byte("00010.mp4,0,10.010\n"), 0o600); err != nil {
		return execx.Ran{}, err
	}
	fake.awaitTold(ctx, fake.listed)
	run.Watch.OnProgress(execx.Progress{Position: time.Second, FrameCount: 24})
	return execx.Ran{}, nil
}

// awaitTold moves the clock on a look at a time until the trace has been told on told: the looks stop
// once they have seen all, so the wait for the next look ends when told is.
func (fake *steppedFFmpeg) awaitTold(ctx context.Context, told chan struct{}) {
	waitCtx, stop := context.WithCancel(ctx)
	defer stop()
	go func() {
		select {
		case <-told:
			stop()
		case <-waitCtx.Done():
		}
	}()
	for fake.clock.AwaitArmed(waitCtx, 1) {
		fake.clock.Advance(rawLookEvery)
	}
}

// A traced run says what it was asked, its progress, and, from looks at its raw directory, when
// FFmpeg made its first raw file, wrote into it and listed it, each once and in turn: the readings
// that say where a run's time to its first chunk goes (the owner, 2026-12-06).
func TestMake_TellsItsTraceWhatItWasAskedAndWhenItsOutputCame(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC))
	fake := &steppedFFmpeg{
		clock: clock, opened: make(chan struct{}, 1), written: make(chan struct{}, 1),
		listed: make(chan struct{}, 1), progressed: make(chan execx.Progress, 1),
		contents: rawOf(24000, fragmentOf(0, 240, 0)),
	}
	once := func(told chan struct{}) func() {
		return func() {
			select {
			case told <- struct{}{}:
			default:
				t.Error("a milestone was told twice")
			}
		}
	}
	var shapes []Shape
	ctx := WithTrace(t.Context(), Trace{
		Clock: clock, Shaped: func(shape Shape) { shapes = append(shapes, shape) },
		Progressed:   func(progress execx.Progress) { fake.progressed <- progress },
		OutputOpened: once(fake.opened), OutputWritten: once(fake.written), RawListed: once(fake.listed),
	})
	directory := t.TempDir()
	shelf := prepared.New(directory, prepared.Budget{MaxBytes: 1 << 30, DiskUsedLimitPercent: 100}, clock,
		slog.New(slog.DiscardHandler))
	maker := NewMaker(fake, shelf, directory, encode.Software(), nil, slog.New(slog.DiscardHandler))
	command := run(nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 300, Height: 96})
	command.BoundsMs = command.BoundsMs[:2]
	if _, _, err := maker.Make(ctx, execx.Film{Path: "/films/a.mp4"}, command, func(int) {}); err != nil {
		t.Fatal(err)
	}
	want := Shape{Encoder: encode.EncoderX264, Decoding: encode.DecodedOnCPU, SeekMs: 98_849, IsSeeking: true}
	if len(shapes) != 1 || shapes[0] != want {
		t.Errorf("the run said it was asked %+v; want %+v", shapes, want)
	}
	if len(fake.toldBeforeWritten) > 0 {
		t.Error("an empty raw file was told written, or listed")
	}
	select {
	case progress := <-fake.progressed:
		if progress.FrameCount != 24 {
			t.Errorf("the progress told is %+v; want FFmpeg's", progress)
		}
	default:
		t.Error("the run's progress was not told")
	}
}
