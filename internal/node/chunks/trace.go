// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"time"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// Trace is told a run of chunks' milestones as they happen, so the node's log can say where the time
// to a run's first chunk went (the owner, 2026-12-06, "let's get better readings of this"). Nothing
// it is told changes what FFmpeg is asked. Each field may be nil, and each is told from another
// goroutine than Make's caller, never after Make has returned but for Run's film reads, which
// fdproxy may tell up to its drain wait later:
//
//   - Run, its FFmpeg's process starting and its film opened and read (execx.Trace).
//   - Shaped, at each FFmpeg run's start, what it was asked (Shape).
//   - Progressed, each progress FFmpeg reports: every takeEvery of its own clock, the first once its
//     output is opened.
//   - OutputOpened, OutputWritten and RawListed, the first time a look at the run's raw directory,
//     every rawLookEvery of Clock, sees a raw file made, a raw file holding bytes, and the run's list
//     naming a raw file FFmpeg has finished (a led-in run's lead-in, before its first chunk). With no
//     Clock the directory is not looked at.
type Trace struct {
	Run           execx.Trace
	Clock         clock.Clock
	Shaped        func(Shape)
	Progressed    func(execx.Progress)
	OutputOpened  func()
	OutputWritten func()
	RawListed     func()
}

// Shape is what one FFmpeg run of a run of chunks is asked, for readings of runs to be compared: for
// a quality, its encoder and where its picture is decoded; and where in the file it seeks to (-ss),
// if it seeks.
type Shape struct {
	Encoder   encode.Encoder
	Decoding  encode.Decoding
	SeekMs    int64
	IsSeeking bool
}

// rawLookEvery is how often a traced run's raw directory is looked at: a readdir of a few names.
const rawLookEvery = 10 * time.Millisecond

// traceKey is the context key a run's Trace travels under.
type traceKey struct{}

// WithTrace is ctx carrying trace, which a run of chunks made on it tells (Maker.Make), its FFmpeg's
// runs telling trace.Run.
func WithTrace(ctx context.Context, trace Trace) context.Context {
	return execx.WithTrace(context.WithValue(ctx, traceKey{}, trace), trace.Run)
}

// TraceOf is the Trace ctx carries, or an empty one.
func TraceOf(ctx context.Context) Trace {
	trace, _ := ctx.Value(traceKey{}).(Trace) //nolint:errcheck // a ctx carrying none traces nothing
	return trace
}

// shapeOf is what a run of command is asked by Arguments, with encoder, decoded as decoding says.
func shapeOf(command nodeproto.MakeChunks, encoder encode.Encoding, decoding encode.Decoding) Shape {
	shape := Shape{SeekMs: fileSeekMs(command), IsSeeking: isSeeking(command)}
	if command.Stream.Kind == nodeproto.StreamQuality {
		shape.Encoder, shape.Decoding = encoder.Encoder, decoding
	}
	return shape
}

// lookAtRaw looks at a traced run's raw directory, at once and then every rawLookEvery, until it has
// seen all trace asks of it or ended is closed, and returns a channel closed once it has stopped.
func lookAtRaw(trace Trace, rawPath string, ended <-chan struct{}) <-chan struct{} {
	stopped := make(chan struct{})
	if trace.Clock == nil || (trace.OutputOpened == nil && trace.OutputWritten == nil && trace.RawListed == nil) {
		close(stopped)
		return stopped
	}
	guard.GoCall(func() error {
		defer close(stopped)
		looks := rawLooks{trace: trace, rawPath: rawPath}
		timer := trace.Clock.NewTimer(rawLookEvery)
		defer timer.Stop()
		for !looks.look() {
			select {
			case <-ended:
				return nil
			case <-timer.C():
				timer.Reset(rawLookEvery)
			}
		}
		return nil
	}, func(error) {})
	return stopped
}

// rawLooks are the looks at a run's raw directory, and what they have seen.
type rawLooks struct {
	trace                         Trace
	rawPath                       string
	isOpened, isWritten, isListed bool
}

// look looks once, telling the trace what it sees the first time, and says whether all is seen.
func (looks *rawLooks) look() bool {
	entries, _ := os.ReadDir(looks.rawPath) //nolint:errcheck // a directory not readable yet shows nothing
	for _, entry := range entries {
		switch name := entry.Name(); {
		case name == rawListName && !looks.isListed:
			listed, err := os.ReadFile(filepath.Join(looks.rawPath, name)) //nolint:gosec // the run's own list
			if err == nil && bytes.IndexByte(listed, '\n') >= 0 {
				looks.isListed = true
				tell(looks.trace.RawListed)
			}
		case rawNamePattern.MatchString(name):
			if !looks.isOpened {
				looks.isOpened = true
				tell(looks.trace.OutputOpened)
			}
			if info, err := entry.Info(); !looks.isWritten && err == nil && info.Size() > 0 {
				looks.isWritten = true
				tell(looks.trace.OutputWritten)
			}
		}
	}
	return looks.isOpened && looks.isWritten && looks.isListed
}

// tell calls milestone, if it is set.
func tell(milestone func()) {
	if milestone != nil {
		milestone()
	}
}
