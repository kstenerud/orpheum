// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"context"
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// lingeringChunkMaker, its run stopped, says so and then lingers until released, as an FFmpeg run
// still writing its last output does.
type lingeringChunkMaker struct {
	fakeChunkMaker
	started, stopping, release chan struct{}
	returned                   *atomic.Bool
}

func (maker lingeringChunkMaker) Make(
	ctx context.Context, _ execx.Film, command nodeproto.MakeChunks, onChunk func(n int),
) (int, encode.Decoding, error) {
	onChunk(command.FirstChunk)
	close(maker.started)
	<-ctx.Done()
	close(maker.stopping)
	select { // bounded, so a node that never waits does not hang the test
	case <-maker.release:
	case <-time.After(testutil.ReceiveLimit):
	}
	maker.returned.Store(true)
	return command.FirstChunk, "", ctx.Err()
}

// A node told to stop ends only once its runs have: one still writing as its caller removes what
// it wrote into failed the caller's cleanup (cmd/orpheum's TempDir, "directory not empty").
func TestAgent_RunEndsOnlyAfterItsRunsHaveEnded(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	maker := lingeringChunkMaker{
		started: make(chan struct{}), stopping: make(chan struct{}), release: make(chan struct{}),
		returned: &atomic.Bool{},
	}
	root := nodetest.OpenMediaRoot(t, t.TempDir())
	node := New(socket, nodeproto.Hello{Name: "local", Capacity: testCapacity}, []*confine.MediaRoot{root},
		Workers{Scanner: fakeScanner{}, ChunkMaker: maker},
		clocktest.NewFake(time.Date(2026, 9, 24, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	finished := make(chan error, 1)
	go func() { finished <- node.Run(ctx, make(chan time.Time)) }()
	core.sendRun(9, chunkableFilm(t, root), "3/chunks-picture/0123456789abcdef")
	testutil.Receive(t, maker.started, "the run to start")
	cancel()
	testutil.Receive(t, maker.stopping, "the run to be stopped")
	select {
	case err := <-finished:
		t.Fatalf("the node's run ended (%v) while its run of chunks still went on", err)
	case <-time.After(50 * time.Millisecond):
	}
	close(maker.release)
	if err := testutil.Receive(t, finished, "the node's run to end"); err != nil {
		t.Errorf("the node's run ended with %v, want nil", err)
	}
	if !maker.returned.Load() {
		t.Error("the node's run ended before its run of chunks returned")
	}
}
