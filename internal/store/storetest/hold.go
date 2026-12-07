// SPDX-License-Identifier: AGPL-3.0-or-later

package storetest

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// HoldJob records job id, of kind at priority, assigned in cache.db as the queue's runner does with
// the answer a handler gave it (jobqueue.AssignTo): the job's row and who holds its work, written
// together (node-work-design-2026-12-07, phase 2). The cache's jobs are the test's: ids below id that
// no row has yet are filled with queued jobs of another kind, never claimed.
func HoldJob(tb testing.TB, cache *store.Cache, id int64, kind jobqueue.Kind, priority int64, answer error) {
	tb.Helper()
	holder, isHeld := jobqueue.HolderOf(answer)
	if !isHeld {
		tb.Fatalf("storetest.HoldJob: job %d was answered %v, not assigned to a holder", id, answer)
	}
	ctx := tb.Context()
	rows, err := cache.Read().ListJobs(ctx, cachegen.ListJobsParams{MaxRows: id})
	if err != nil {
		tb.Fatal(err)
	}
	filler := jobqueue.Kind("fetch_metadata")
	if kind == filler {
		filler = "read_through"
	}
	storage := cache.Jobs()
	for each := int64(len(rows)) + 1; each < id; each++ {
		enqueueJob(tb, storage, filler, store.JobTarget{ItemID: each}, 0)
	}
	enqueueJob(tb, storage, kind, store.JobTarget{ChunkStoreID: id}, priority)
	claimed, found, err := storage.Claim(ctx, jobqueue.Claim{Kind: kind, Now: holder.SentAt.Add(time.Hour)})
	if err != nil || !found || claimed.ID != id {
		tb.Fatalf("storetest.HoldJob: claimed job %d (%v, %v); want job %d, the cache's next", claimed.ID, found,
			err, id)
	}
	written, err := storage.Record(ctx, jobqueue.Outcome{
		ID: id, State: jobqueue.StateAssigned, At: holder.SentAt.Add(time.Hour), AttemptCount: 1, Holder: &holder,
	})
	if err != nil || !written {
		tb.Fatalf("storetest.HoldJob: job %d's assignment written %v, %v", id, written, err)
	}
}

// enqueueJob queues a job of kind for target at priority, runnable from the start.
func enqueueJob(tb testing.TB, storage *store.JobStorage, kind jobqueue.Kind, target store.JobTarget, priority int64) {
	tb.Helper()
	err := storage.Enqueue(tb.Context(), kind, target, func(jobqueue.Open[store.JobTarget]) (jobqueue.Change, error) {
		return jobqueue.Change{
			Action: jobqueue.ActionInsert, ArgsJSON: "{}", Priority: priority, Reason: "test",
			RunnableAt: time.Unix(0, 0), CreatedAt: time.Unix(0, 0),
		}, nil
	})
	if err != nil {
		tb.Fatal(err)
	}
}
