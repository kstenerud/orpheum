// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"context"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/probe"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// FieldSampler samples a picture for interlaced fields at one place of its film, or looks at its
// pixels for fields woven into pictures coded progressive (D721): probe.Prober.
type FieldSampler interface {
	SampleFieldsAt(ctx context.Context, film execx.Film, streamIndex int, atMs int64) (string, error)
	LookAtFields(ctx context.Context, film execx.Film, streamIndex int, lengthMs int64) (nodeproto.FieldsSampled, error)
}

// sampleFieldsWork samples a video's picture for interlaced fields at the place a play that copies it
// dropped its frames (D676): the film opened as a run's is (openFilm), the node's prober's sampling at
// one place, and its finding or why there is none answered. A node with no sampler says so.
func (agent *Agent) sampleFieldsWork(
	ctx context.Context, nodeID int64, held attempt, command nodeproto.SampleFields,
) heldWork {
	work := agent.answeringWork(ctx, nodeID, answeringJob{
		attempt: held, jobKind: "a sample of a picture's fields", reading: agent.gateRootOf(command.Video.RootPath),
		stalledAnswer: func(stall nodeproto.Stall) nodeproto.Result {
			return nodeproto.Result{FieldsSampled: &nodeproto.FieldsSampled{Stall: &stall}}
		},
		makeAnswer: func(jobCtx context.Context) (nodeproto.Result, string) {
			answer := agent.sampleFields(jobCtx, command)
			return nodeproto.Result{FieldsSampled: &answer}, answer.Refusal + answer.Failure + stallDetail(answer.Stall)
		},
	})
	// A look at its pixels runs as the prober's look does; a sample at one place does not.
	work.isIdle = command.LooksAtPixels && probe.LookRunsIdle
	return work
}

// sampleFields opens the video named, checked to be the one the core named (D100), and samples its
// picture's fields at the place asked.
func (agent *Agent) sampleFields(ctx context.Context, command nodeproto.SampleFields) nodeproto.FieldsSampled {
	if agent.workers.FieldSampler == nil {
		return nodeproto.FieldsSampled{Failure: "this node does not sample pictures for fields"}
	}
	film, done, err := agent.openFilm(ctx, command.Video)
	if stall := stallOf(err); stall != nil {
		return nodeproto.FieldsSampled{Stall: stall}
	}
	if err != nil {
		return nodeproto.FieldsSampled{Refusal: err.Error(), RefusalCode: refusalCodeOf(err)}
	}
	defer done()
	if command.LooksAtPixels {
		looked, lookErr := agent.workers.FieldSampler.LookAtFields(ctx, film, command.StreamIndex, command.DurationMs)
		if stall := stallOf(lookErr); stall != nil {
			return nodeproto.FieldsSampled{Stall: stall}
		}
		if lookErr != nil {
			return nodeproto.FieldsSampled{Failure: lookErr.Error()}
		}
		return looked
	}
	fieldOrder, err := agent.workers.FieldSampler.SampleFieldsAt(ctx, film, command.StreamIndex, command.PositionMs)
	if err != nil {
		return nodeproto.FieldsSampled{Failure: err.Error()}
	}
	return nodeproto.FieldsSampled{FieldOrder: fieldOrder}
}
