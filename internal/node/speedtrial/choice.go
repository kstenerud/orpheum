// SPDX-License-Identifier: AGPL-3.0-or-later

package speedtrial

import (
	"context"
	"errors"
	"slices"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// MeasureForChoice is the measure a node chooses between two or more GPU encoders that work by
// (encode.ChooseEncoder, D663 §4): how fast each makes the whole pipeline, decode, scale and encode,
// as the trial of the H.264 8-bit 1080p kind at the lowest quality. Its clip is made once, by the
// node's own FFmpeg, into clipsDir, the speed trials' own, which then find it made; each encoding's
// run decodes on its card where a run of chunks would (encode.Encoding.DecodesOnGPU), on the CPU where
// that fails, with the node's kernel cache on NVENC, exactly as a speed trial does (try).
func MeasureForChoice(runner Runner, clipsDir string, nodeClock clock.Clock) encode.Measure {
	kind := choiceKind()
	return func(ctx context.Context, encoding encode.Encoding) (int, error) {
		trials := &Trials{config: Config{Runner: runner, Encoding: encoding, ClipsDir: clipsDir, Clock: nodeClock}}
		row, err := trials.try(ctx, kind, quality{kbps: lowestKbps, height: lowestHeight}, nodeproto.SpeedTrial{})
		if err != nil {
			return 0, err
		}
		if row.Failure != "" {
			return 0, errors.New(row.Failure)
		}
		return row.SpeedPercent, nil
	}
}

// choiceKind is the kind the choice measures by: H.264 at 8 bits and 1080p, the most usual film.
func choiceKind() Kind {
	kinds := Kinds()
	at := slices.IndexFunc(kinds, func(kind Kind) bool {
		return kind.Codec == codecH264 && kind.BitDepth == 8 && kind.Height == 1080
	})
	return kinds[at]
}
