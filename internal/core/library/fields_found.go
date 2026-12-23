// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// FieldSamplesParts is what the field samples of playing films need: the queue a play's ask joins,
// the node that holds the file, the ingest that keeps a finding, and whom a finding is told to.
type FieldSamplesParts struct {
	Database *store.Database
	Jobs     ScanJobs
	Assigner Assigner
	Nodes    NodeConnections
	Ingester *Ingester
	// Found is told of each file whose picture a sample found interlaced, once the finding is kept:
	// the plays that copy its picture move to its twin (D676 §6). Nil tells no one.
	Found func(ctx context.Context, fileID int64)
	// Cache keeps which bytes' pictures were looked at for woven fields, and what was found (D721).
	Cache *store.Cache
	// Looks queues the looks at the pixels the sweep finds owed (QueueLooks).
	Looks  LookQueue
	Clock  clock.Clock
	Logger *slog.Logger
}

// FieldSamples samples, on the node that holds it, the picture of a film a play that copies it
// dropped frames of, for interlaced fields at the place it dropped them (D676 §3–§5).
type FieldSamples struct {
	parts FieldSamplesParts
}

// NewFieldSamples returns the field samples of playing films.
func NewFieldSamples(parts FieldSamplesParts) *FieldSamples {
	return &FieldSamples{parts: parts}
}

// fieldSampleArgs is a field sample's job's arguments: the place in the film, in its own time from
// its start, that the play stood at.
type fieldSampleArgs struct {
	PositionMs int64 `json:"positionMs"`
}

// UnmarshalJSON reads a field sample's arguments as they are written, or as a core before this one
// queued them, the place as atMs (D783 §7): a job queued before an upgrade still samples where it
// asked. The older reading goes after one release.
func (args *fieldSampleArgs) UnmarshalJSON(data []byte) error {
	type written fieldSampleArgs
	var read struct {
		written
		// Older name: read once from a file written before D783 §7; it goes after one release.
		AtMs *int64 `json:"atMs"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a field sample's arguments: %w", err)
	}
	if read.AtMs != nil && read.PositionMs == 0 {
		read.PositionMs = *read.AtMs
	}
	*args = fieldSampleArgs(read.written)
	return nil
}

// Ask queues a sample of a file's picture at atMs, at a play's priority: the asks of several plays of
// one file meet in the one job open for it (D676 §3).
func (samples *FieldSamples) Ask(ctx context.Context, fileID, atMs int64) error {
	args, err := json.Marshal(fieldSampleArgs{PositionMs: max(atMs, 0)})
	if err != nil {
		return fmt.Errorf("write a field sample's place: %w", err)
	}
	_, err = samples.parts.Jobs.Enqueue(ctx, jobs.Request{
		Kind: jobs.KindSampleFields, Target: jobs.Target{FileID: fileID}, ArgsJSON: string(args),
		Priority: jobs.PriorityPlayNow,
		Reason:   "a play that copies its picture dropped frames: is it interlaced where it plays? (D676)",
	})
	if err != nil {
		return fmt.Errorf("queue a field sample of file %d: %w", fileID, err)
	}
	return nil
}

// HandleSampleFields runs one field sample (jobs.KindSampleFields): the node that holds the file, at
// the place its row is, samples its main picture at the place asked. A file gone, or no picture, ends
// the job.
func (samples *FieldSamples) HandleSampleFields(ctx context.Context, job jobs.Job) error {
	var args fieldSampleArgs
	if err := strictjson.Unmarshal([]byte(job.ArgsJSON), &args); err != nil {
		return jobs.MarkPermanent(fmt.Errorf("a field sample's arguments %q: %w", job.ArgsJSON, err))
	}
	picture, err := samples.pictureOf(ctx, job)
	if err != nil {
		return err
	}
	return samples.assignSample(ctx, job, picture, nodeproto.SampleFields{
		StreamIndex: picture.stream.StreamIndex, PositionMs: args.PositionMs,
	})
}

// sampledPicture is the file a field sample or a look is of, as its row and its kept probe say, and
// the main picture in it.
type sampledPicture struct {
	file   sqlcgen.GetFileToHashWholeRow
	probe  nodeproto.Probe
	stream nodeproto.ProbeStream
}

// pictureOf reads the file a sample's or a look's job is of, and its main picture. A file gone, or
// no picture, ends the job.
func (samples *FieldSamples) pictureOf(ctx context.Context, job jobs.Job) (sampledPicture, error) {
	queries := samples.parts.Database.Read()
	file, err := store.OrNotFound(queries.GetFileToHashWhole(ctx, job.FileID))
	if errors.Is(err, store.ErrNotFound) {
		return sampledPicture{}, jobs.MarkPermanent(fmt.Errorf("file %d: %w", job.FileID, ErrNoFile))
	}
	if err != nil {
		return sampledPicture{}, fmt.Errorf("read file %d: %w", job.FileID, err)
	}
	probeJSON, err := queries.GetFileProbeJSON(ctx, file.ID)
	if err != nil {
		return sampledPicture{}, jobs.MarkPermanent(fmt.Errorf("file %d's probe: %w", file.ID, err))
	}
	probe, err := DecodeProbe(probeJSON)
	if err != nil {
		return sampledPicture{}, jobs.MarkPermanent(err)
	}
	stream, hasPicture := raises.MainPicture(probe)
	if !hasPicture {
		return sampledPicture{}, jobs.MarkPermanent(fmt.Errorf("file %d has no picture to sample", file.ID))
	}
	return sampledPicture{file: file, probe: probe, stream: stream}, nil
}

// assignSample gives the sample or the look to the node that holds the picture's file, at the place
// its row is, once its root and disk are there.
func (samples *FieldSamples) assignSample(
	ctx context.Context, job jobs.Job, picture sampledPicture, command nodeproto.SampleFields,
) error {
	queries := samples.parts.Database.Read()
	file := picture.file
	located := Located{
		Subject: fmt.Sprintf("file %d", file.ID), NodeID: file.NodeID, FileID: file.ID,
		ReportedPathRaw: file.ReportedPathRaw, PayloadHash: file.PayloadHash,
	}
	if parked := ParkIfUnavailable(ctx, queries, samples.parts.Nodes, job, located); parked != nil {
		return parked
	}
	named, err := BytesFileOf(ctx, queries, located)
	if err != nil {
		return jobs.MarkPermanent(err)
	}
	command.Video = named
	return samples.parts.Assigner.Assign(ctx, file.NodeID, job, nodeproto.Command{Work: nodeproto.Work{
		Type: nodeproto.CommandSampleFields, SampleFields: &command,
	}})
}

// Assignee is how a field sample given to a node is resolved: a refusal or a stall is the job's to
// try again, but for a file gone, which ends it; a finding, or the failure that is the sample's, was
// kept before the job heard of it (Record), and ends the job.
func (samples *FieldSamples) Assignee(runner nodes.Resolver) nodes.Assignee {
	return nodes.Assignee{
		Runner: runner, Answer: samples.sampleOutcome,
		Unanswered: func(_ context.Context, job jobs.Job, _ nodes.Attempt, err error) error {
			return nodes.UnansweredOutcome(job, err, nil)
		},
	}
}

// sampleOutcome is what a node's answer to a field sample makes of its job. A file gone from its
// disk ends the job, said below ERROR: there is nothing of it to look at, and trying again until the
// attempts ran out made it a failure of unknown cause at ERROR (staging, 2026-12-14, files whose rows
// waited on their root's withheld removals). Nothing is kept of it by its bytes, which a file moved
// keeps: while its row stands, a later sweep may queue it again (D721).
func (samples *FieldSamples) sampleOutcome(
	ctx context.Context, job jobs.Job, attempt nodes.Attempt, result nodeproto.Result,
) error {
	about := fmt.Sprintf("sampling file %d's picture for fields", job.FileID)
	answer := result.FieldsSampled
	if answer == nil {
		return fmt.Errorf("node %d answered %s with something other than a sample", attempt.NodeID, about)
	}
	if answer.RefusalCode == nodeproto.RefusedGone {
		samples.parts.Logger.InfoContext(ctx, "a file's picture was not sampled for fields: the file is gone",
			slogx.EventKey, "fieldSampleFileGone", "fileId", job.FileID, "kind", job.Kind)
		return nil
	}
	if answer.Refusal != "" {
		return nodes.RefusalError(attempt.NodeID, about, answer.Refusal, answer.RefusalCode)
	}
	if answer.Stall != nil {
		return nodes.StallOutcome(job, nodes.StallError(attempt.NodeID, about, *answer.Stall), jobs.StalledTwice, nil)
	}
	return nil // kept by Record, whether or not a job still waited for it
}

// Record keeps what a field sample found (nodes.Recorder), whether or not a job still waits for it:
// fields found become the picture's field order, kept until the file changes, and the plays that copy
// it are told (Found); none found, or a sample that failed, is logged and keeps nothing (D676 §5, §7).
// A refusal or a stall says nothing of the picture.
func (samples *FieldSamples) Record(ctx context.Context, nodeID int64, result nodeproto.Result) error {
	answer, command := result.FieldsSampled, result.Work.SampleFields
	if answer == nil || command == nil {
		return fmt.Errorf("a field sample's result carries no sample, or names none: %w",
			nodes.ErrMalformedResult)
	}
	if answer.Refusal != "" || answer.Stall != nil {
		return nil
	}
	if command.LooksAtPixels {
		return samples.recordLook(ctx, *answer, *command)
	}
	fileID := command.Video.FileID
	logger := samples.parts.Logger.With("fileId", fileID, "positionMs", command.PositionMs)
	if answer.Failure != "" || answer.FieldOrder == "" {
		logger.InfoContext(ctx, "a playing film's picture was sampled for fields, and none were found",
			slogx.EventKey, "noFieldsFoundWhilePlaying", "failure", answer.Failure)
		return nil
	}
	payloadHash, err := hex.DecodeString(command.Video.PayloadHash)
	if err != nil {
		return fmt.Errorf("file %d's sampled payload %q is not hex: %w", fileID, command.Video.PayloadHash,
			nodes.ErrMalformedResult)
	}
	isKept, err := samples.parts.Ingester.RecordFieldsFound(ctx, nodeID, fileID, payloadHash,
		command.StreamIndex, answer.FieldOrder)
	if err != nil {
		return fmt.Errorf("keep the fields found in file %d: %w", fileID, err)
	}
	logger.InfoContext(ctx, "a playing film's picture was found interlaced; it is converted from now on",
		slogx.EventKey, "fieldsFoundWhilePlaying", "fieldOrder", answer.FieldOrder, "isKept", isKept)
	if isKept && samples.parts.Found != nil {
		samples.parts.Found(ctx, fileID)
	}
	return nil
}
