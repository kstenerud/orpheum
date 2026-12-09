// SPDX-License-Identifier: AGPL-3.0-or-later

package speedtrial

import (
	"context"
	"slices"
	"sync"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// choiceHeight is the height of the kinds the choice measures by: 1080p, the most usual film's.
const choiceHeight = 1080

// MeasureForChoice is the measure a node chooses between two or more GPU encoders that work by
// (encode.ChooseEncoder, D663 §4): how fast each makes the whole pipeline, decode, scale and encode,
// as the trial of a kind at 1080p at its top quality, where a card's work shows, the lowest being
// mostly the run's start, and where it was decoded. A kind's clip is made once, by the node's own
// FFmpeg, into clipsDir, the speed trials' own, which then find it made; each encoding's run decodes
// on its card where a run of chunks would (encode.Encoding.DecodesOnGPU), on the CPU where that fails,
// with the node's kernel cache on NVENC, exactly as a speed trial does (try). A kind whose clip this
// FFmpeg has no encoder to make is not tried, as the trials do not try it.
func MeasureForChoice(runner Runner, clipsDir string, nodeClock clock.Clock) encode.Measure {
	listed := &listedOnce{runner: runner}
	return func(ctx context.Context, encoding encode.Encoding, filmKind encode.FilmKind) encode.KindMeasure {
		measure := encode.KindMeasure{FilmKind: filmKind}
		kind, isKnown := choiceKind(filmKind)
		if !isKnown {
			measure.Failure = "no speed trial is of this kind"
			return measure
		}
		encoders, err := listed.encoders(ctx)
		if err != nil {
			measure.Failure = err.Error()
			return measure
		}
		if !encoders[kind.Encoder] {
			measure.NotTried = notTriedWithout(kind)
			return measure
		}
		trials := &Trials{config: Config{Runner: runner, Encoding: encoding, ClipsDir: clipsDir, Clock: nodeClock}}
		row, err := trials.try(ctx, kind, kind.qualities()[0], nodeproto.SpeedTrial{})
		switch {
		case err != nil:
			measure.Failure = err.Error()
		case row.Failure != "":
			measure.Failure = row.Failure
		default:
			measure.SpeedPercent, measure.Decoding = row.SpeedPercent, encode.Decoding(row.DecodedOn)
		}
		return measure
	}
}

// choiceKind is the speed trials' kind of filmKind at 1080p, and whether there is one.
func choiceKind(filmKind encode.FilmKind) (Kind, bool) {
	kinds := Kinds()
	at := slices.IndexFunc(kinds, func(kind Kind) bool {
		return kind.Codec == filmKind.Codec && kind.BitDepth == filmKind.BitDepth && kind.Height == choiceHeight
	})
	if at < 0 {
		return Kind{}, false
	}
	return kinds[at], true
}

// notTriedWithout says a kind is not tried where this FFmpeg has no encoder to make its clip with.
func notTriedWithout(kind Kind) string {
	return "this FFmpeg has no " + kind.Encoder + " encoder to make the clip with"
}

// listedOnce is FFmpeg's encoders, listed at the first measure that asks and kept for the rest.
type listedOnce struct {
	runner Runner

	mutex  sync.Mutex
	listed map[string]bool
}

// encoders are FFmpeg's encoders by name, listed once (Trials.encoders).
func (once *listedOnce) encoders(ctx context.Context) (map[string]bool, error) {
	once.mutex.Lock()
	defer once.mutex.Unlock()
	if once.listed != nil {
		return once.listed, nil
	}
	trials := &Trials{config: Config{Runner: once.runner}}
	listed, err := trials.encoders(ctx)
	if err != nil {
		return nil, err
	}
	once.listed = listed
	return listed, nil
}
