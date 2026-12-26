// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// QueueProbeOutputs is the slow pass at idle that keeps the output ffprobe wrote of each file probed
// before it was kept (D868 §3): it queues, in the background, a read of the probe of each live video,
// not a disc's title, that has none kept, at a place a library covers whose disk is not away, once
// whatever its places; the node reads it idle, never while anything plays (nodeproto.Work.RunsIdle).
// It says how many it queued; a read already queued is not queued again.
func (reads *ProbeReads) QueueProbeOutputs(ctx context.Context) (int, error) {
	queries := reads.parts.Database.Read()
	lastFileID, err := queries.GetMaxFileID(ctx)
	if err != nil {
		return 0, fmt.Errorf("read the last file id: %w", err)
	}
	unavailability := NewUnavailability(queries)
	var requests []jobs.Request
	isQueued := map[int64]bool{}
	for after := int64(0); after < lastFileID; after += fileIDsPerLookRead {
		rows, listErr := queries.ListVideosWithoutProbeOutput(ctx, sqlcgen.ListVideosWithoutProbeOutputParams{
			AfterID: after, ThroughID: after + fileIDsPerLookRead,
		})
		if listErr != nil {
			return 0, fmt.Errorf("list the videos keeping no probe output: %w", listErr)
		}
		for _, row := range rows {
			if isQueued[row.ID] {
				continue
			}
			_, isUnavailable, underErr := unavailability.Under(ctx, row.NodeID, row.ReportedPathRaw)
			if underErr != nil {
				return 0, underErr
			}
			if isUnavailable {
				continue
			}
			isQueued[row.ID] = true
			requests = append(requests, jobs.Request{
				Kind: jobs.KindReadProbe, Target: jobs.Target{FileID: row.ID}, Priority: jobs.PriorityBackground,
				Reason: "it keeps no output ffprobe wrote of it (D868 §3)",
			})
		}
	}
	queued, err := reads.parts.Queue.EnqueueBatch(ctx, requests)
	if err != nil {
		return queued, fmt.Errorf("queue the reads of probes keeping no output: %w", err)
	}
	return queued, nil
}
