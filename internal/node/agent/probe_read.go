// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"context"

	"github.com/kstenerud/orpheum/internal/node/disc"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// ProbeReader reads a video's probe again outside a scan (D868 §2): from the output ffprobe wrote of
// it, kept, or from the file, keeping that output: probe.Prober.
type ProbeReader interface {
	Reparse(ctx context.Context, output []byte) (nodeproto.Probe, bool, error)
	ProbeKeepingOutput(ctx context.Context, film execx.Film) (nodeproto.Probe, []byte, error)
}

// readProbeWork reads a video's probe again (nodeproto.CommandReadProbe), idle, as background work
// no one waits for (D868 §3).
func (agent *Agent) readProbeWork(
	ctx context.Context, nodeID int64, held attempt, command nodeproto.ReadProbe,
) heldWork {
	work := agent.answeringWork(ctx, nodeID, answeringJob{
		attempt: held, jobKind: "a probe read again", reading: agent.gateRootOf(command.Video.RootPath),
		stalledAnswer: probeReadStalled,
		makeAnswer: func(jobCtx context.Context) (nodeproto.Result, string) {
			return probeReadAnswer(agent.readProbe(jobCtx, command))
		},
	})
	work.isIdle = command.RunsIdle()
	return work
}

// probeReadStalled is the answer of a read of a probe stopped as stalled.
func probeReadStalled(stall nodeproto.Stall) nodeproto.Result {
	return nodeproto.Result{ProbeRead: &nodeproto.ProbeRead{Stall: &stall}}
}

// probeReadAnswer is a read of a probe as the result it answers, and what of it is logged.
func probeReadAnswer(answer nodeproto.ProbeRead) (nodeproto.Result, string) {
	return nodeproto.Result{ProbeRead: &answer}, answer.Refusal + answer.Failure + stallDetail(answer.Stall)
}

// readProbe reads the probe from the output it was sent, where that holds every run the probe asks
// now; otherwise it opens the video named, checked to be the one the core named (D100), and probes it,
// keeping ffprobe's output. A disc image's title is read again only by a scan, which reads the disc.
func (agent *Agent) readProbe(ctx context.Context, command nodeproto.ReadProbe) nodeproto.ProbeRead {
	reader := agent.workers.ProbeReader
	if reader == nil {
		return nodeproto.ProbeRead{Failure: "this node does not read probes again"}
	}
	if disc.IsImageName(string(command.Video.Path)) {
		return nodeproto.ProbeRead{Failure: "a disc image's probe is read again only by a scan"}
	}
	if len(command.Output) > 0 {
		probed, isWhole, err := reader.Reparse(ctx, command.Output)
		if err == nil && isWhole {
			return nodeproto.ProbeRead{Probe: &probed, Output: command.Output}
		}
		// Output that cannot be read, or that lacks a run, is replaced by the file's.
	}
	film, done, err := agent.openFilm(ctx, command.Video)
	if stall := stallOf(err); stall != nil {
		return nodeproto.ProbeRead{Stall: stall}
	}
	if err != nil {
		return nodeproto.ProbeRead{Refusal: err.Error(), RefusalCode: refusalCodeOf(err)}
	}
	defer done()
	probed, output, err := reader.ProbeKeepingOutput(ctx, film)
	if stall := stallOf(err); stall != nil {
		return nodeproto.ProbeRead{Stall: stall}
	}
	if err != nil {
		return nodeproto.ProbeRead{Failure: err.Error(), ReadMedia: true}
	}
	return nodeproto.ProbeRead{Probe: &probed, Output: output, ReadMedia: true}
}
