// SPDX-License-Identifier: AGPL-3.0-or-later

package subtitles

import (
	"errors"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A fetched subtitle's conversion is waited for ConversionMaxSilence, five minutes, and no longer:
// one its node converts a nanosecond short of it is kept and given, and one its node is silent on
// for the whole of it is nodes.ErrNodeSilent (D224 §5).
func TestFetch_ItsConversionIsWaitedForFiveMinutesAndNoLonger(t *testing.T) {
	t.Parallel()
	if ConversionMaxSilence != 5*time.Minute {
		t.Errorf("ConversionMaxSilence is %v; want 5m", ConversionMaxSilence)
	}
	t.Run("converted just short of it", func(t *testing.T) {
		t.Parallel()
		bench, done, convert := startUnconvertedFetch(t)
		bench.clock.Advance(ConversionMaxSilence - time.Nanosecond)
		convert()
		if err := testutil.Receive(t, done, "the fetch's answer"); err != nil {
			t.Errorf("a conversion a nanosecond short of the limit: %v; want it kept and given", err)
		}
	})
	t.Run("silent for the whole of it", func(t *testing.T) {
		t.Parallel()
		bench, done, _ := startUnconvertedFetch(t)
		bench.clock.Advance(ConversionMaxSilence)
		if err := testutil.Receive(t, done, "the fetch's answer"); !errors.Is(err, nodes.ErrNodeSilent) {
			t.Errorf("a conversion its node was silent on for the limit: %v; want ErrNodeSilent", err)
		}
	})
}

// startUnconvertedFetch starts a fetch, at the server's silence limit, whose conversion its node has
// not run yet, and waits until its limit is set: done is its answer, and convert runs the conversion.
func startUnconvertedFetch(t *testing.T) (*fetchBench, <-chan error, func()) {
	t.Helper()
	bench := newFetchBench(t)
	bench.service.maxSilence = ConversionMaxSilence
	bench.node.answer = func(nodeproto.ExtractSubtitle) nodeproto.SubtitleText {
		return nodeproto.SubtitleText{ASS: []byte("[Script Info]"), VTT: []byte("WEBVTT")}
	}
	run := bench.queue.onEnqueue
	requests := make(chan jobs.Request, 1)
	bench.queue.onEnqueue = func(request jobs.Request) {
		if request.Kind == jobs.KindConvertFetchedSubtitle {
			requests <- request
		}
	}
	done := make(chan error, 1)
	go func() {
		_, err := bench.fetch(t)
		done <- err
	}()
	// The silence limit is the only timer: the clock moves only once the fetch has set it.
	armed := make(chan bool, 1)
	go func() { armed <- bench.clock.AwaitArmed(t.Context(), 1) }()
	if !testutil.Receive(t, armed, "the fetch's silence limit") {
		t.Fatal("the fetch set no silence limit")
	}
	convert := func() { run(testutil.Receive(t, requests, "the conversion's request")) }
	return bench, done, convert
}
