// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"bytes"
	"cmp"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
)

// ProbeReadsParts is what reading a file's probe again outside a scan needs: the queue its sweeps
// fill, the node that holds the file, and the ingest that keeps what it read.
type ProbeReadsParts struct {
	Database *store.Database
	// Queue takes the reads the sweeps find owed.
	Queue    LookQueue
	Assigner Assigner
	Nodes    NodeConnections
	Ingester *Ingester
	Logger   *slog.Logger
}

// ProbeReads reads a file's probe again on the node that holds it, outside a scan (D868 §2, §3): from
// the output ffprobe wrote of it, kept, which the core sends with the ask, or, where none is kept or
// it lacks a run the probe asks now, from the file. What it reads is kept as a scan's probe is.
type ProbeReads struct {
	parts ProbeReadsParts
}

// NewProbeReads returns the reads of probes outside a scan.
func NewProbeReads(parts ProbeReadsParts) *ProbeReads {
	return &ProbeReads{parts: parts}
}

// HandleReadProbe runs one read of a probe (jobs.KindReadProbe): the node that holds the file, at the
// place its row is, reads its probe again, sent the output kept of it. A file gone, or a disc image's
// title, whose probe only a scan reads, ends the job.
func (reads *ProbeReads) HandleReadProbe(ctx context.Context, job jobs.Job) error {
	queries := reads.parts.Database.Read()
	file, err := store.OrNotFound(queries.GetFileToHashWhole(ctx, job.FileID))
	if errors.Is(err, store.ErrNotFound) {
		return jobs.MarkPermanent(fmt.Errorf("file %d: %w", job.FileID, ErrNoFile))
	}
	if err != nil {
		return fmt.Errorf("read file %d: %w", job.FileID, err)
	}
	if isDisc, discErr := reads.isDiscTitle(ctx, file.ID); discErr != nil || isDisc {
		return jobs.MarkPermanent(cmp.Or(discErr, fmt.Errorf("file %d is a disc's title: a scan reads its probe",
			file.ID)))
	}
	located := Located{
		Subject: fmt.Sprintf("file %d", file.ID), NodeID: file.NodeID, FileID: file.ID,
		ReportedPathRaw: file.ReportedPathRaw, PayloadHash: file.PayloadHash,
	}
	if parked := ParkIfUnavailable(ctx, queries, reads.parts.Nodes, job, located); parked != nil {
		return parked
	}
	named, err := BytesFileOf(ctx, queries, located)
	if err != nil {
		return jobs.MarkPermanent(err)
	}
	kept, err := queries.GetFileProbeOutput(ctx, file.ID)
	if err != nil {
		return fmt.Errorf("read file %d's probe's output: %w", file.ID, err)
	}
	command := nodeproto.ReadProbe{Video: named}
	if len(kept) > 0 {
		command.Output = kept[0]
	}
	return reads.parts.Assigner.Assign(ctx, file.NodeID, job, nodeproto.Command{Work: nodeproto.Work{
		Type: nodeproto.CommandReadProbe, ReadProbe: &command,
	}})
}

// isDiscTitle is whether a file's kept probe is of a disc image's title, whose probe is read from the
// disc, which only a scan reads.
func (reads *ProbeReads) isDiscTitle(ctx context.Context, fileID int64) (bool, error) {
	probeJSON, err := reads.parts.Database.Read().GetFileProbeJSON(ctx, fileID)
	if err != nil {
		return false, fmt.Errorf("file %d's probe: %w", fileID, err)
	}
	probe, err := DecodeProbe(probeJSON)
	if err != nil {
		return false, err
	}
	return probe.Format.Disc != nil, nil
}

// Assignee is how a read of a probe given to a node is resolved: a refusal or a stall is the job's to
// try again, but for a file gone, which ends it; a probe read, or the failure that is the read's, was
// kept before the job heard of it (Record), and ends the job.
func (reads *ProbeReads) Assignee(runner nodes.Resolver) nodes.Assignee {
	return nodes.Assignee{
		Runner: runner, Answer: reads.readOutcome,
		Unanswered: func(_ context.Context, job jobs.Job, _ nodes.Attempt, err error) error {
			return nodes.UnansweredOutcome(job, err, nil)
		},
	}
}

// readOutcome is what a node's answer to a read of a probe makes of its job. A file gone from its
// disk ends the job, said below ERROR, as a field sample's does: its next scan says it is gone.
func (reads *ProbeReads) readOutcome(
	ctx context.Context, job jobs.Job, attempt nodes.Attempt, result nodeproto.Result,
) error {
	about := fmt.Sprintf("reading file %d's probe again", job.FileID)
	switch answer := result.ProbeRead; {
	case answer == nil:
		return fmt.Errorf("node %d answered %s with something other than a probe", attempt.NodeID, about)
	case answer.RefusalCode == nodeproto.RefusedGone:
		reads.parts.Logger.InfoContext(ctx, "a file's probe was not read again: the file is gone",
			slogx.EventKey, "probeReadFileGone", "fileId", job.FileID)
	case answer.Refusal != "":
		return nodes.RefusalError(attempt.NodeID, about, answer.Refusal, answer.RefusalCode)
	case answer.Stall != nil:
		return nodes.StallOutcome(job, nodes.StallError(attempt.NodeID, about, *answer.Stall), jobs.StalledTwice, nil)
	}
	return nil // a file gone, or a read kept by Record whether or not a job still waited for it
}

// Record keeps a probe read again (nodes.Recorder), whether or not a job still waits for it, as a
// scan keeps one, with the output it was read from (Ingester.RecordProbeRead). A read that failed is
// logged and keeps nothing; a refusal or a stall says nothing of the file.
func (reads *ProbeReads) Record(ctx context.Context, nodeID int64, result nodeproto.Result) error {
	answer, command := result.ProbeRead, result.Work.ReadProbe
	if answer == nil || command == nil {
		return fmt.Errorf("a probe read again carries no answer, or names no file: %w", nodes.ErrMalformedResult)
	}
	if answer.Refusal != "" || answer.Stall != nil {
		return nil
	}
	fileID := command.Video.FileID
	if answer.Failure != "" || answer.Probe == nil {
		reads.parts.Logger.WarnContext(ctx, "a file's probe could not be read again", slogx.EventKey,
			"probeReadFailed", "fileId", fileID, "readMedia", answer.ReadMedia, "failure", answer.Failure)
		return nil
	}
	payloadHash, err := hex.DecodeString(command.Video.PayloadHash)
	if err != nil {
		return fmt.Errorf("file %d's payload %q is not hex: %w", fileID, command.Video.PayloadHash,
			nodes.ErrMalformedResult)
	}
	isKept, err := reads.parts.Ingester.RecordProbeRead(ctx, nodeID, fileID, payloadHash, *answer.Probe,
		answer.Output)
	if err != nil {
		return fmt.Errorf("keep file %d's probe read again: %w", fileID, err)
	}
	reads.parts.Logger.InfoContext(ctx, "a file's probe was read again", slogx.EventKey, "probeReadAgain",
		"fileId", fileID, "readMedia", answer.ReadMedia, "isKept", isKept, "outputBytes", len(answer.Output))
	return nil
}

// RecordProbeRead keeps a probe read again outside a scan (D868 §2) as a scan keeps one read again
// (keepProbe): what its changed facts touch is thrown out, a picture found interlaced is not lowered,
// and the output it was read from is kept beside it, with the streams it names. It keeps nothing of a
// file gone, or whose payload is no longer the one read, and says whether it kept the probe.
func (ingester *Ingester) RecordProbeRead(
	ctx context.Context, nodeID, fileID int64, payloadHash []byte, probe nodeproto.Probe, output []byte,
) (bool, error) {
	probeJSON, err := json.Marshal(probe)
	if err != nil {
		return false, fmt.Errorf("write file %d's probe: %w", fileID, err)
	}
	isKept := false
	err = ingester.write(ctx, scanKey{nodeID: nodeID}, func(batch *ingestBatch) error {
		file, readErr := store.OrNotFound(batch.queries.GetFileToHashWhole(ctx, fileID))
		if errors.Is(readErr, store.ErrNotFound) {
			return nil
		}
		if readErr != nil {
			return fmt.Errorf("read file %d: %w", fileID, readErr)
		}
		if !bytes.Equal(file.PayloadHash, payloadHash) {
			return nil // changed since it was read: its next scan reads it
		}
		read := observation{
			path: fmt.Sprintf("file %d", fileID), hash: payloadHash, probeJSON: string(probeJSON),
			observed: &nodeproto.Observed{Probe: probe, ProbeOutput: output},
		}
		if keepErr := batch.keepProbe(ctx, nil, fileID, read, true); keepErr != nil {
			return keepErr
		}
		isKept = true
		return batch.syncStreams(ctx, fileID, read.observed.Probe)
	})
	return isKept, err
}
