// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"encoding/hex"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// LookQueue queues the looks a sweep finds owed, a batch to a write: jobs.Queue.
type LookQueue interface {
	EnqueueBatch(ctx context.Context, batch []jobs.Request) (int, error)
}

// fileIDsPerLookRead is how many file ids the sweep for looks owed reads at a time: an internal read
// size, as trickplay's sweep reads (trickplay's fileIDsPerSweepRead). Any value gives the same answer.
const fileIDsPerLookRead = 1000

// The findings a look keeps (cache.db's field_look.finding).
const (
	lookFoundProgressive = "progressive"
	lookFoundWoven       = "woven"
	lookFoundTelecined   = "telecined"
)

// QueueLooks queues a look at the pixels (D721) of every live video whose main picture is not already
// interlaced and whose bytes were never looked at, at background priority, behind every cheaper pass
// in the queue's order, as trickplay's sweep queues, and returns how many it queued. A file under a
// root or disk that is unavailable waits for it; a file whose kept probe cannot be read is left out.
func (samples *FieldSamples) QueueLooks(ctx context.Context) (int, error) {
	lastFileID, err := samples.parts.Database.Read().GetMaxFileID(ctx)
	if err != nil {
		return 0, fmt.Errorf("read the last file id: %w", err)
	}
	var requests []jobs.Request
	for after := int64(0); after < lastFileID; after += fileIDsPerLookRead {
		owed, owedErr := samples.looksOwedAmong(ctx, after, after+fileIDsPerLookRead)
		if owedErr != nil {
			return 0, owedErr
		}
		for _, fileID := range owed {
			requests = append(requests, jobs.Request{
				Kind: jobs.KindLookAtFields, Target: jobs.Target{FileID: fileID}, Priority: jobs.PriorityBackground,
				Reason: "is its picture interlaced, though coded progressive? (D721)",
			})
		}
	}
	queued, err := samples.parts.Looks.EnqueueBatch(ctx, requests)
	if err != nil {
		return queued, fmt.Errorf("queue the looks at pictures' fields: %w", err)
	}
	return queued, nil
}

// looksOwedAmong are the files QueueLooks queues among the ids past after and up to through.
func (samples *FieldSamples) looksOwedAmong(ctx context.Context, after, through int64) ([]int64, error) {
	queries := samples.parts.Database.Read()
	rows, err := queries.ListVideosForTrickplay(ctx, sqlcgen.ListVideosForTrickplayParams{
		AfterID: after, ThroughID: through,
	})
	if err != nil {
		return nil, fmt.Errorf("list the videos to look at: %w", err)
	}
	unavailability := NewUnavailability(queries)
	var owed []int64
	for _, row := range rows {
		probe, probeErr := DecodeProbe(row.ProbeJSON)
		if probeErr != nil {
			samples.parts.Logger.WarnContext(ctx, "a file's picture is not looked at: its probe cannot be read",
				slogx.EventKey, "fieldLookProbeUnread", "fileId", row.ID, "err", probeErr)
			continue
		}
		if picture, hasPicture := raises.MainPicture(probe); !hasPicture || picture.Video.IsInterlaced() {
			continue
		}
		isEnded, endedErr := samples.parts.Cache.Read().IsFieldLookEnded(ctx, row.PayloadHash)
		if endedErr != nil {
			return nil, fmt.Errorf("read whether file %d was looked at: %w", row.ID, endedErr)
		}
		if isEnded {
			continue
		}
		_, isUnavailable, underErr := unavailability.Under(ctx, row.NodeID, row.ReportedPathRaw)
		if underErr != nil {
			return nil, underErr
		}
		if !isUnavailable {
			owed = append(owed, row.ID)
		}
	}
	return owed, nil
}

// HandleLookAtFields runs one look at the pixels (jobs.KindLookAtFields): the node that holds the
// file, at the place its row is, looks at its main picture along the film. A picture already
// interlaced, found so since the look was queued, ends the job unlooked; a file gone, or no picture,
// ends it too.
func (samples *FieldSamples) HandleLookAtFields(ctx context.Context, job jobs.Job) error {
	picture, err := samples.pictureOf(ctx, job)
	if err != nil {
		return err
	}
	if picture.stream.Video.IsInterlaced() {
		return nil
	}
	return samples.assignSample(ctx, job, picture, nodeproto.SampleFields{
		StreamIndex: picture.stream.StreamIndex, LooksAtPixels: true, LengthMs: picture.probe.Format.DurationMs,
	})
}

// recordLook keeps what a look at the pixels found, or why it could not look, by the bytes looked at,
// so they are not looked at again (D721); fields found become the picture's field order, as a play's
// sample's do (D676 §5), and the plays that copy it are told.
func (samples *FieldSamples) recordLook(
	ctx context.Context, nodeID int64, answer nodeproto.FieldsSampled, command nodeproto.SampleFields,
) error {
	fileID := command.Video.FileID
	payloadHash, err := hex.DecodeString(command.Video.PayloadHash)
	if err != nil {
		return fmt.Errorf("file %d's looked-at payload %q is not hex: %w", fileID, command.Video.PayloadHash,
			nodes.ErrMalformedResult)
	}
	look := cachegen.RecordFieldLookParams{
		PayloadHash: payloadHash, VideoStreamIndex: int64(command.StreamIndex),
		LookedAt: samples.parts.Clock.Now().UnixMilli(),
	}
	finding := lookFoundProgressive
	switch {
	case answer.Failure != "":
		look.Failure = &answer.Failure
	case answer.IsTelecined:
		finding = lookFoundTelecined
	case answer.FieldOrder != "":
		finding = lookFoundWoven
	}
	if look.Failure == nil {
		look.Finding = &finding
	}
	logger := samples.parts.Logger.With("fileId", fileID)
	if look.Finding != nil && finding != lookFoundProgressive {
		isKept, keepErr := samples.parts.Ingester.RecordFieldsFound(ctx, nodeID, fileID, payloadHash,
			command.StreamIndex, answer.FieldOrder)
		if keepErr != nil {
			return fmt.Errorf("keep the fields found in file %d: %w", fileID, keepErr)
		}
		logger.InfoContext(ctx, "a film's picture coded progressive was found interlaced; it is converted now",
			slogx.EventKey, "wovenFieldsFound", "finding", finding, "fieldOrder", answer.FieldOrder, "isKept", isKept)
		if isKept && samples.parts.Found != nil {
			defer samples.parts.Found(ctx, fileID)
		}
	} else if look.Failure != nil {
		logger.InfoContext(ctx, "a film's picture could not be looked at for woven fields",
			slogx.EventKey, "fieldLookFailed", "failure", answer.Failure)
	}
	if err := samples.parts.Cache.Write(ctx, func(queries *cachegen.Queries) error {
		return queries.RecordFieldLook(ctx, look)
	}); err != nil {
		return fmt.Errorf("keep that file %d was looked at: %w", fileID, err)
	}
	return nil
}
