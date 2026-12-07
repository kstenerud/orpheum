// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// JobTarget is what a job in cache.db's job table works on: one column per kind of target
// (D227 §2), zero when unset. Which kind of job takes which is the caller's; the table holds at
// most one.
type JobTarget struct {
	ItemID            int64
	StreamID          int64
	FetchedSubtitleID int64
	FileID            int64
	ScanID            int64
	ScanBatchID       int64
	ChunkStoreID      int64
	// GroupID is a season, a group of an aired ordering in persistent.db: find_repeats' target (D101).
	GroupID int64
}

// JobStorage is the job queue's storage on cache.db's job table (D231 §2): the queue in
// internal/platform/jobqueue decides, and this reads and writes the rows.
type JobStorage struct {
	cache *Cache
}

// Compile-time proof that *JobStorage satisfies jobqueue.Storage.
var _ jobqueue.Storage[JobTarget] = (*JobStorage)(nil)

// Jobs is the job queue's storage on this cache.db.
func (cache *Cache) Jobs() *JobStorage { return &JobStorage{cache: cache} }

// Enqueue reads kind's open jobs for target and applies plan's change, in one write.
func (jobStorage *JobStorage) Enqueue(
	ctx context.Context, kind jobqueue.Kind, target JobTarget,
	plan func(open jobqueue.Open[JobTarget]) (jobqueue.Change, error),
) error {
	return jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		return enqueueIn(ctx, queries, kind, target, plan)
	})
}

// EnqueueBatch is Enqueue for each of several requests, all in one write.
func (jobStorage *JobStorage) EnqueueBatch(
	ctx context.Context, requested []jobqueue.Requested[JobTarget],
	plan func(index int, open jobqueue.Open[JobTarget]) (jobqueue.Change, error),
) error {
	return jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		for index, each := range requested {
			planOne := func(open jobqueue.Open[JobTarget]) (jobqueue.Change, error) { return plan(index, open) }
			err := enqueueIn(ctx, queries, each.Kind, each.Target, planOne)
			if err != nil {
				return err
			}
		}
		return nil
	})
}

// enqueueIn reads kind's open jobs for target, asks plan what to do with them, and applies its
// change, inside the caller's write.
func enqueueIn(
	ctx context.Context, queries *cachegen.Queries, kind jobqueue.Kind, target JobTarget,
	plan func(open jobqueue.Open[JobTarget]) (jobqueue.Change, error),
) error {
	rows, err := queries.ListOpenJobsOfTarget(ctx, openOfTargetParams(kind, target))
	if err != nil {
		return fmt.Errorf("list the open %s jobs for %+v: %w", kind, target, err)
	}
	var open jobqueue.Open[JobTarget]
	for _, row := range rows {
		converted := jobRow(row)
		if converted.State == jobqueue.StateQueued {
			open.Queued = &converted
		} else {
			open.Running = append(open.Running, converted) // running, or assigned, which counts as running
		}
	}
	change, err := plan(open)
	if err != nil {
		return err
	}
	if change.Action == jobqueue.ActionMerge && open.Queued != nil && isMergedAlready(*open.Queued, change) {
		return nil // a sweep asking again for what it queued: nothing to write (the audit of 2026-10-25, S4)
	}
	return applyChange(ctx, queries, kind, target, change)
}

// isMergedAlready is whether a merge into the queued job changes nothing it holds.
func isMergedAlready(queued jobqueue.Row[JobTarget], change jobqueue.Change) bool {
	return queued.ArgsJSON == change.ArgsJSON && queued.Priority == change.Priority &&
		queued.Reason == change.Reason && queued.RunnableAt.Equal(change.RunnableAt) &&
		queued.Destination == change.Destination
}

// openOfTargetParams are ListOpenJobsOfTarget's for kind's jobs on target.
func openOfTargetParams(kind jobqueue.Kind, target JobTarget) cachegen.ListOpenJobsOfTargetParams {
	columns := target.columns()
	return cachegen.ListOpenJobsOfTargetParams{
		Kind: string(kind), ItemID: columns.item, StreamID: columns.stream,
		FetchedSubtitleID: columns.fetchedSubtitle, FileID: columns.file,
		ScanID: columns.scan, ScanBatchID: columns.scanBatch, ChunkStoreID: columns.chunkStore, GroupID: columns.group,
	}
}

// applyChange writes an enqueue's change.
func applyChange(
	ctx context.Context, queries *cachegen.Queries, kind jobqueue.Kind, target JobTarget, change jobqueue.Change,
) error {
	switch change.Action {
	case jobqueue.ActionInsert:
		columns := target.columns()
		_, err := queries.InsertJob(ctx, cachegen.InsertJobParams{
			Kind: string(kind), ItemID: columns.item, StreamID: columns.stream,
			FetchedSubtitleID: columns.fetchedSubtitle, FileID: columns.file,
			ScanID: columns.scan, ScanBatchID: columns.scanBatch, ChunkStoreID: columns.chunkStore,
			GroupID:  columns.group,
			ArgsJSON: change.ArgsJSON,
			Priority: change.Priority, RunnableAt: change.RunnableAt.UnixMilli(), Reason: &change.Reason,
			Destination: destinationColumn(change.Destination), CreatedAt: change.CreatedAt.UnixMilli(),
		})
		if err != nil {
			return fmt.Errorf("queue a %s job: %w", kind, err)
		}
	case jobqueue.ActionMerge:
		merged, err := queries.MergeQueuedJob(ctx, cachegen.MergeQueuedJobParams{
			ArgsJSON: change.ArgsJSON, Priority: change.Priority, Reason: &change.Reason,
			RunnableAt: change.RunnableAt.UnixMilli(), Destination: destinationColumn(change.Destination),
			ID: change.MergeIntoID,
		})
		if err != nil {
			return fmt.Errorf("merge a request into job %d: %w", change.MergeIntoID, err)
		}
		if merged != 1 {
			return fmt.Errorf("merge a request into job %d: it is not queued", change.MergeIntoID)
		}
	case jobqueue.ActionDrop:
	}
	return nil
}

// insertHolder keeps who holds an assigned job's work, in its assignment's transaction, so the two
// are written together or not at all (D2 of node-work-design-2026-12-07); job_au lets it go once
// the job is no longer assigned. An assignment not written (a job cancelled meanwhile) keeps none.
// The one writer of job_holder (TestArch_OnlyTheQueueWritesWhoHoldsAJob).
func insertHolder(ctx context.Context, queries *cachegen.Queries, outcome jobqueue.Outcome, written int64) error {
	if written == 0 || outcome.Holder == nil {
		return nil
	}
	holder := outcome.Holder
	err := queries.InsertJobHolder(ctx, cachegen.InsertJobHolderParams{
		JobID: outcome.ID, AttemptToken: holder.AttemptToken, NodeID: holder.NodeID,
		NodeStartID: holder.NodeStartID, WorkJSON: holder.WorkJSON, SentAt: holder.SentAt.UnixMilli(),
	})
	if err != nil {
		return fmt.Errorf("keep who holds job %d: %w", outcome.ID, err)
	}
	return nil
}

// IsCancelled is whether job id was cancelled, read from its row.
func (jobStorage *JobStorage) IsCancelled(ctx context.Context, id int64) (bool, error) {
	isCancelled, err := jobStorage.cache.Read().IsJobCancelled(ctx, id)
	if err != nil {
		return false, fmt.Errorf("read whether job %d was cancelled: %w", id, err)
	}
	return isCancelled, nil
}

// Cancel cancels a queued, running or assigned job, and says whether one was open.
func (jobStorage *JobStorage) Cancel(ctx context.Context, id int64, at time.Time) (bool, error) {
	var cancelledCount int64
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		var cancelErr error
		cancelledCount, cancelErr = queries.CancelJob(ctx, cachegen.CancelJobParams{
			FinishedAt: new(at.UnixMilli()), ID: id,
		})
		if cancelErr != nil {
			return fmt.Errorf("mark it cancelled: %w", cancelErr)
		}
		return nil
	})
	if err != nil {
		return false, fmt.Errorf("cancel job %d: %w", id, err)
	}
	return cancelledCount > 0, nil
}

// CancelOpenOf cancels kind's open jobs on target that match says, in one write, reading only that
// target's by job_open_target, and returns their ids.
func (jobStorage *JobStorage) CancelOpenOf(
	ctx context.Context, kind jobqueue.Kind, target JobTarget, cancelledAt time.Time,
	match func(jobqueue.Row[JobTarget]) bool,
) ([]int64, error) {
	var cancelled []int64
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		cancelled = nil
		rows, err := queries.ListOpenJobsOfTarget(ctx, openOfTargetParams(kind, target))
		if err != nil {
			return fmt.Errorf("list the open %s jobs for %+v: %w", kind, target, err)
		}
		for _, row := range rows {
			if !match(jobRow(row)) {
				continue
			}
			count, cancelErr := queries.CancelJob(ctx, cachegen.CancelJobParams{
				FinishedAt: new(cancelledAt.UnixMilli()), ID: row.ID,
			})
			if cancelErr != nil {
				return fmt.Errorf("cancel job %d: %w", row.ID, cancelErr)
			}
			if count > 0 {
				cancelled = append(cancelled, row.ID)
			}
		}
		return nil
	})
	return cancelled, err
}

// KeepWanted moves on, to until, the time a person waits for kind's open jobs on target until.
func (jobStorage *JobStorage) KeepWanted(
	ctx context.Context, kind jobqueue.Kind, target JobTarget, until time.Time,
) error {
	return jobStorage.setWanted(ctx, kind, target, until, false)
}

// ReleaseWanted ends now the time a person waits for kind's open jobs on target.
func (jobStorage *JobStorage) ReleaseWanted(
	ctx context.Context, kind jobqueue.Kind, target JobTarget, now time.Time,
) error {
	return jobStorage.setWanted(ctx, kind, target, now.Add(-time.Millisecond), true)
}

// setWanted sets, to until, when a person stops waiting for kind's open jobs on target: no earlier
// than before, or, if isRelease, whatever was before, for a job anyone waited for.
func (jobStorage *JobStorage) setWanted(
	ctx context.Context, kind jobqueue.Kind, target JobTarget, until time.Time, isRelease bool,
) error {
	var release int64
	if isRelease {
		release = 1
	}
	return jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		columns := target.columns()
		return queries.SetJobWanted(ctx, cachegen.SetJobWantedParams{
			IsRelease: release, Until: until.UnixMilli(), Kind: string(kind),
			ItemID: columns.item, StreamID: columns.stream,
			FetchedSubtitleID: columns.fetchedSubtitle, FileID: columns.file, ScanID: columns.scan,
			ScanBatchID: columns.scanBatch, ChunkStoreID: columns.chunkStore, GroupID: columns.group,
		})
	})
}

// DemoteUnwanted gives every open job whose wanted time is before now the priority, and returns
// each, by its id and state.
func (jobStorage *JobStorage) DemoteUnwanted(
	ctx context.Context, now time.Time, priority int64,
) ([]jobqueue.Row[JobTarget], error) {
	var demoted []jobqueue.Row[JobTarget]
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		rows, err := queries.DemoteUnwantedJobs(ctx, cachegen.DemoteUnwantedJobsParams{
			Priority: priority, Now: now.UnixMilli(),
		})
		if err != nil {
			return fmt.Errorf("demote the jobs no one waits for: %w", err)
		}
		for _, row := range rows {
			demoted = append(demoted, jobqueue.Row[JobTarget]{
				ID: row.ID, State: jobqueue.State(row.State), Priority: priority,
			})
		}
		return nil
	})
	return demoted, err
}

// PruneFinished forgets the jobs that ended before a time.
func (jobStorage *JobStorage) PruneFinished(ctx context.Context, before time.Time) (int64, error) {
	var pruned int64
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		var deleteErr error
		pruned, deleteErr = queries.DeleteFinishedJobs(ctx, before.UnixMilli())
		if deleteErr != nil {
			return fmt.Errorf("delete the jobs that ended: %w", deleteErr)
		}
		return nil
	})
	return pruned, err
}

// Claim marks the next due job of the claim's kind running, counts its attempt, and returns it.
// A job the claim passes over (Claim.ProbedLast) is taken only when no other is due (D531 §1).
func (jobStorage *JobStorage) Claim(ctx context.Context, claim jobqueue.Claim) (jobqueue.Row[JobTarget], bool, error) {
	unclaimable, err := json.Marshal(append([]jobqueue.Destination{}, claim.Unclaimable...))
	if err != nil {
		return jobqueue.Row[JobTarget]{}, false, fmt.Errorf("claim: encode the parked destinations: %w", err)
	}
	passedOver, err := json.Marshal(append([]int64{}, claim.ProbedLast...))
	if err != nil {
		return jobqueue.Row[JobTarget]{}, false, fmt.Errorf("claim: encode the jobs passed over: %w", err)
	}
	next := cachegen.NextQueuedJobParams{
		Kind: string(claim.Kind), Now: claim.Now.UnixMilli(), UnclaimableJSON: string(unclaimable),
		PassedOverJSON: string(passedOver),
	}
	claimed, found, err := jobStorage.claimNext(ctx, claim.Kind, next)
	if err != nil || found || len(claim.ProbedLast) == 0 {
		return claimed, found, err
	}
	next.PassedOverJSON = "[]" // only a job passed over is due
	return jobStorage.claimNext(ctx, claim.Kind, next)
}

// claimNext marks the job the query names running, counts its attempt, and returns it.
func (jobStorage *JobStorage) claimNext(
	ctx context.Context, kind jobqueue.Kind, next cachegen.NextQueuedJobParams,
) (jobqueue.Row[JobTarget], bool, error) {
	var claimed jobqueue.Row[JobTarget]
	found := false
	// Read first: an idle runner asks every second, and takes the writer only when a job is due
	// (the audit of 2026-10-25, C6). The write looks again, since another may have claimed it.
	_, err := OrNotFound(jobStorage.cache.Read().NextQueuedJob(ctx, next))
	if errors.Is(err, ErrNotFound) {
		return claimed, false, nil
	}
	if err != nil {
		return claimed, false, fmt.Errorf("claim: find the next %s job: %w", kind, err)
	}
	err = jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		id, nextErr := OrNotFound(queries.NextQueuedJob(ctx, next))
		if errors.Is(nextErr, ErrNotFound) {
			return nil
		}
		if nextErr != nil {
			return fmt.Errorf("find the next %s job: %w", kind, nextErr)
		}
		row, startErr := queries.StartJob(ctx, id)
		if startErr != nil {
			return fmt.Errorf("start job %d: %w", id, startErr)
		}
		claimed, found = jobRow(row), true
		return nil
	})
	if err != nil {
		return jobqueue.Row[JobTarget]{}, false, fmt.Errorf("claim: %w", err)
	}
	return claimed, found, nil
}

// Record writes a claimed job's outcome, unless it was cancelled meanwhile, and says whether it
// wrote one (D540).
func (jobStorage *JobStorage) Record(ctx context.Context, outcome jobqueue.Outcome) (bool, error) {
	lastFailure := ptr.NilIfZero(outcome.LastFailure)
	lossesKept, lossesAdded := lossesColumns(outcome.Losses)
	var written int64
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		var err error
		switch outcome.State {
		case jobqueue.StateQueued:
			written, err = queries.DeferJob(ctx, cachegen.DeferJobParams{
				RunnableAt: outcome.At.UnixMilli(), LastFailure: lastFailure,
				WaitingOn: ptr.NilIfZero(outcome.WaitingOn), AttemptCount: outcome.AttemptCount,
				IsSnoozed: columnFlag(outcome.IsSnoozed), LastAttemptToolFailed: columnFlag(outcome.ToolFailed),
				Destination: destinationColumn(outcome.Destination), ID: outcome.ID,
				LossesKept: lossesKept, LossesAdded: lossesAdded,
			})
			if err != nil {
				return fmt.Errorf("return job %d to the queue: %w", outcome.ID, err)
			}
			return nil
		case jobqueue.StateDone, jobqueue.StateFailed:
			params := cachegen.FinishJobParams{
				State: string(outcome.State), LastFailure: lastFailure, AttemptCount: outcome.AttemptCount,
				FinishedAt: new(outcome.At.UnixMilli()), ID: outcome.ID,
				LossesKept: lossesKept, LossesAdded: lossesAdded,
			}
			if outcome.State == jobqueue.StateDone {
				params.ProgressFraction = new(1.0)
			}
			if written, err = queries.FinishJob(ctx, params); err != nil {
				return fmt.Errorf("finish job %d: %w", outcome.ID, err)
			}
			return nil
		case jobqueue.StateAssigned:
			written, err = queries.AssignJob(ctx, cachegen.AssignJobParams{
				AssignedUntil: new(outcome.At.UnixMilli()), AttemptCount: outcome.AttemptCount, ID: outcome.ID,
			})
			if err != nil {
				return fmt.Errorf("assign job %d: %w", outcome.ID, err)
			}
			return insertHolder(ctx, queries, outcome, written)
		case jobqueue.StateRunning, jobqueue.StateCancelled:
		}
		return fmt.Errorf("job %d: an outcome cannot leave it %s", outcome.ID, outcome.State)
	})
	return written > 0, err
}

// GiveBack returns a running job to the queue at runnableAt, keeping the attempt its claim
// counted, and says whether it was running (D540).
func (jobStorage *JobStorage) GiveBack(
	ctx context.Context, id int64, runnableAt time.Time, waiting string,
) (bool, error) {
	var givenBack int64
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		var err error
		givenBack, err = queries.GiveBackRunningJob(ctx, cachegen.GiveBackRunningJobParams{
			RunnableAt: runnableAt.UnixMilli(), WaitingOn: ptr.NilIfZero(waiting), ID: id,
		})
		if err != nil {
			return fmt.Errorf("give job %d back to the queue: %w", id, err)
		}
		return nil
	})
	return givenBack > 0, err
}

// RunningIDs are the jobs marked running, lowest id first.
func (jobStorage *JobStorage) RunningIDs(ctx context.Context) ([]int64, error) {
	ids, err := jobStorage.cache.Read().ListRunningJobIDs(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the running jobs: %w", err)
	}
	return ids, nil
}

// TakeAssigned returns an assigned job to running, and reports false when it is not assigned.
func (jobStorage *JobStorage) TakeAssigned(ctx context.Context, id int64) (jobqueue.Row[JobTarget], bool, error) {
	return jobStorage.take(ctx, "take assigned job", func(queries *cachegen.Queries) (cachegen.Job, error) {
		return queries.TakeAssignedJob(ctx, id)
	})
}

// TakeOverdueAssigned returns to running the assigned job of kind whose time ran out first, by now.
func (jobStorage *JobStorage) TakeOverdueAssigned(
	ctx context.Context, kind jobqueue.Kind, now time.Time,
) (jobqueue.Row[JobTarget], bool, error) {
	// Read first, as Claim does: a job's time running out is rare, and every idle tick asks.
	_, err := OrNotFound(jobStorage.cache.Read().NextOverdueAssignedJob(ctx, cachegen.NextOverdueAssignedJobParams{
		Kind: string(kind), Now: new(now.UnixMilli()),
	}))
	if errors.Is(err, ErrNotFound) {
		return jobqueue.Row[JobTarget]{}, false, nil
	}
	if err != nil {
		return jobqueue.Row[JobTarget]{}, false, fmt.Errorf("find an overdue assigned job: %w", err)
	}
	return jobStorage.take(ctx, "take an overdue assigned job", func(queries *cachegen.Queries) (cachegen.Job, error) {
		return queries.TakeOverdueAssignedJob(ctx, cachegen.TakeOverdueAssignedJobParams{
			Kind: string(kind), Now: new(now.UnixMilli()),
		})
	})
}

// take writes what update does to one job and returns the job, or false when it found none.
func (jobStorage *JobStorage) take(
	ctx context.Context, action string, update func(*cachegen.Queries) (cachegen.Job, error),
) (jobqueue.Row[JobTarget], bool, error) {
	var taken jobqueue.Row[JobTarget]
	found := false
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		row, updateErr := OrNotFound(update(queries))
		if errors.Is(updateErr, ErrNotFound) {
			return nil
		}
		if updateErr != nil {
			return updateErr
		}
		taken, found = jobRow(row), true
		return nil
	})
	if err != nil {
		return jobqueue.Row[JobTarget]{}, false, fmt.Errorf("%s: %w", action, err)
	}
	return taken, found, nil
}

// SetProgress records how far a job at work is: one running, or one given to a node.
func (jobStorage *JobStorage) SetProgress(ctx context.Context, id int64, fraction float64) error {
	return jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		return queries.SetJobProgress(ctx, cachegen.SetJobProgressParams{ProgressFraction: &fraction, ID: id})
	})
}

// RequeueRunning returns every running job to queued, each keeping its counted attempt.
func (jobStorage *JobStorage) RequeueRunning(ctx context.Context) (int64, error) {
	var count int64
	err := jobStorage.cache.Write(ctx, func(queries *cachegen.Queries) error {
		var requeueErr error
		count, requeueErr = queries.RequeueRunningJobs(ctx)
		if requeueErr != nil {
			return fmt.Errorf("requeue running jobs: %w", requeueErr)
		}
		return nil
	})
	return count, err
}

// List is the newest jobs before beforeID (0 for the newest), newest first, at most limit.
func (jobStorage *JobStorage) List(ctx context.Context, beforeID, limit int64) ([]jobqueue.Row[JobTarget], error) {
	rows, err := jobStorage.cache.Read().ListJobs(ctx, cachegen.ListJobsParams{BeforeID: beforeID, MaxRows: limit})
	if err != nil {
		return nil, fmt.Errorf("list jobs: %w", err)
	}
	listed := make([]jobqueue.Row[JobTarget], 0, len(rows))
	for _, row := range rows {
		listed = append(listed, jobRow(row))
	}
	return listed, nil
}

// Health is each kind's queued jobs, the oldest of them and its jobs failed since failedSince.
func (jobStorage *JobStorage) Health(ctx context.Context, failedSince time.Time) ([]jobqueue.KindHealth, error) {
	rows, err := jobStorage.cache.Read().CountJobsByKind(ctx, new(failedSince.UnixMilli()))
	if err != nil {
		return nil, fmt.Errorf("count the jobs by kind: %w", err)
	}
	health := make([]jobqueue.KindHealth, 0, len(rows))
	for _, row := range rows {
		kind := jobqueue.KindHealth{
			Kind: jobqueue.Kind(row.Kind), QueuedCount: row.QueuedCount, FailedCount: row.FailedCount,
		}
		if row.OldestQueuedAt != 0 {
			kind.OldestQueuedAt = time.UnixMilli(row.OldestQueuedAt)
		}
		health = append(health, kind)
	}
	return health, nil
}

// ListOpen is every queued, running and assigned job.
func (jobStorage *JobStorage) ListOpen(ctx context.Context) ([]jobqueue.Row[JobTarget], error) {
	rows, err := jobStorage.cache.Read().ListEveryOpenJob(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the open jobs: %w", err)
	}
	listed := make([]jobqueue.Row[JobTarget], 0, len(rows))
	for _, row := range rows {
		listed = append(listed, jobRow(row))
	}
	return listed, nil
}

// jobTargetColumns are a target as the job table holds it: NULL where unset.
type jobTargetColumns struct {
	item, stream, fetchedSubtitle, file, scan, scanBatch, chunkStore, group *int64
}

// columns are the target's columns.
func (target JobTarget) columns() jobTargetColumns {
	return jobTargetColumns{
		item:   ptr.NilIfZero(target.ItemID),
		stream: ptr.NilIfZero(target.StreamID), fetchedSubtitle: ptr.NilIfZero(target.FetchedSubtitleID),
		file: ptr.NilIfZero(target.FileID), scan: ptr.NilIfZero(target.ScanID),
		scanBatch: ptr.NilIfZero(target.ScanBatchID), chunkStore: ptr.NilIfZero(target.ChunkStoreID),
		group: ptr.NilIfZero(target.GroupID),
	}
}

// jobRow is a job table row as the queue reads it.
func jobRow(row cachegen.Job) jobqueue.Row[JobTarget] {
	converted := jobqueue.Row[JobTarget]{
		ID: row.ID, Kind: jobqueue.Kind(row.Kind), ArgsJSON: row.ArgsJSON, Priority: row.Priority,
		Target: JobTarget{
			ItemID:   ptr.ValueOrZero(row.ItemID),
			StreamID: ptr.ValueOrZero(row.StreamID), FetchedSubtitleID: ptr.ValueOrZero(row.FetchedSubtitleID),
			FileID: ptr.ValueOrZero(row.FileID), ScanID: ptr.ValueOrZero(row.ScanID),
			ScanBatchID: ptr.ValueOrZero(row.ScanBatchID), ChunkStoreID: ptr.ValueOrZero(row.ChunkStoreID),
			GroupID: ptr.ValueOrZero(row.GroupID),
		},
		State: jobqueue.State(row.State), Destination: jobqueue.Destination(ptr.ValueOrZero(row.Destination)),
		RunnableAt: time.UnixMilli(row.RunnableAt), IsSnoozed: row.IsSnoozed != 0,
		AttemptCount: row.AttemptCount, LastAttemptToolFailed: row.LastAttemptToolFailed != 0,
		ProgressFraction: row.ProgressFraction, Reason: ptr.ValueOrZero(row.Reason),
		LastFailure: ptr.ValueOrZero(row.LastFailure), WaitingOn: ptr.ValueOrZero(row.WaitingOn),
		CreatedAt: time.UnixMilli(row.CreatedAt), LossesInARow: row.LossesInARow,
	}
	if row.FinishedAt != nil {
		converted.FinishedAt = new(time.UnixMilli(*row.FinishedAt))
	}
	if row.AssignedUntil != nil {
		converted.AssignedUntil = new(time.UnixMilli(*row.AssignedUntil))
	}
	if row.WantedUntil != nil {
		converted.WantedUntil = new(time.UnixMilli(*row.WantedUntil))
	}
	return converted
}

// lossesColumns are what an outcome does to its job's losses_in_a_row, as the statements take it: the
// count kept times the old one (1) or set back (0), plus the one added (D640).
func lossesColumns(losses jobqueue.Losses) (kept, added int64) {
	switch losses {
	case jobqueue.LossesCounted:
		return 1, 1
	case jobqueue.LossesEnded:
		return 0, 0
	case jobqueue.LossesKept:
	}
	return 1, 0
}

// destinationColumn is a job's destination as its column holds it: NULL when it names none.
func destinationColumn(destination jobqueue.Destination) *string {
	return ptr.NilIfZero(string(destination))
}

// columnFlag is a boolean as a column holds it.
func columnFlag(value bool) int64 {
	if value {
		return 1
	}
	return 0
}
