// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store"
)

// RecordListing keeps a node's listing of a root whether or not a job still waits for it
// (nodes.Recorder, node-work-design-2026-12-07 D3): by the scan its work names (nodeproto.List.Scan),
// and only while that scan is in progress on the node that answers, started when the work says, not
// another of its id in a cache.db discarded since. Its job, if one still waits, then finds it taken.
// A refusal, a stall or no listing says nothing of the root, and is its job's to judge (answerOutcome).
func (scans *Scans) RecordListing(ctx context.Context, nodeID int64, result nodeproto.Result) error {
	if result.Work == nil || result.Work.List == nil {
		return fmt.Errorf("a listing's result names no listing: %w", nodes.ErrMalformedResult)
	}
	command, listing := result.Work.List, result.Listing
	if listing == nil || listing.Refusal != "" || listing.Stall != nil {
		return nil
	}
	isInProgress, err := scans.isInProgress(ctx, nodeID, command.Scan)
	if err != nil || !isInProgress {
		return err
	}
	return scans.takeListing(ctx, command.Scan.ID, listing.Records)
}

// RecordExamined keeps what a node read of a scan's batch whether or not a job still waits for it, as
// RecordListing keeps a listing: by the batch and the scan its work names (nodeproto.Examine), and
// only while that batch is the scan's and the scan is in progress on the node that answers.
func (scans *Scans) RecordExamined(ctx context.Context, nodeID int64, result nodeproto.Result) error {
	if result.Work == nil || result.Work.Examine == nil {
		return fmt.Errorf("an examining's result names no examining: %w", nodes.ErrMalformedResult)
	}
	command, examined := result.Work.Examine, result.Examined
	if examined == nil || examined.Refusal != "" || examined.Stall != nil {
		return nil
	}
	batch, err := store.OrNotFound(scans.cache.Read().GetScanBatch(ctx, command.BatchID))
	if errors.Is(err, store.ErrNotFound) || (err == nil && batch.ScanID != command.Scan.ID) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read scan batch %d: %w", command.BatchID, err)
	}
	isInProgress, err := scans.isInProgress(ctx, nodeID, command.Scan)
	if err != nil || !isInProgress {
		return err
	}
	return scans.takeExamined(ctx, command.BatchID, examined.Records)
}

// isInProgress is whether the scan named is in progress, of a root of nodeID's, started when it says.
func (scans *Scans) isInProgress(ctx context.Context, nodeID int64, named nodeproto.ScanOf) (bool, error) {
	scan, err := store.OrNotFound(scans.cache.Read().GetScan(ctx, named.ID))
	if errors.Is(err, store.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read scan %d: %w", named.ID, err)
	}
	return scan.NodeID == nodeID && scan.StartedAt == named.StartedAtMs, nil
}
