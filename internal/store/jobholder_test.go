// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/jobqueue"
)

// assignTo records claimed job id assigned to the holder, and fails the test on a write that fails.
func (fixed jobStorageFixture) assignTo(id int64, holder jobqueue.Holder) {
	fixed.t.Helper()
	if _, err := fixed.recordAssigned(id, holder); err != nil {
		fixed.t.Fatal(err)
	}
}

// recordAssigned records claimed job id assigned to the holder, until an hour after the jobs start.
func (fixed jobStorageFixture) recordAssigned(id int64, holder jobqueue.Holder) (bool, error) {
	fixed.t.Helper()
	return fixed.jobs.Record(fixed.t.Context(), jobqueue.Outcome{
		ID: id, State: jobqueue.StateAssigned, At: jobStart.Add(time.Hour), AttemptCount: 1, Holder: &holder,
	})
}

// holderTokens are the attempt tokens cache.db keeps as holders, by job.
func (fixed jobStorageFixture) holderTokens() map[int64]string {
	fixed.t.Helper()
	rows, err := fixed.cache.Read().ListJobHolders(fixed.t.Context())
	if err != nil {
		fixed.t.Fatal(err)
	}
	tokens := map[int64]string{}
	for _, row := range rows {
		tokens[row.JobID] = row.AttemptToken
	}
	return tokens
}

// An assignment and its holder are written together or not at all (D2 of
// node-work-design-2026-12-07): one whose holder cannot be written, a token already given, leaves its
// job running, for its runner to give back, and keeps no holder of it; before, the holder was its own
// write ahead of the assignment, and a failure between the two left an attempt no job was assigned to.
func TestJobStorage_AnAssignmentWhoseHolderCannotBeWrittenLeavesNeither(t *testing.T) {
	t.Parallel()
	storage := newJobStorageFixture(t)
	storage.insert("make_chunks", JobTarget{ChunkStoreID: 7}, 0, jobStart)
	storage.insert("make_chunks", JobTarget{ChunkStoreID: 8}, 0, jobStart)
	first, _ := storage.claim("make_chunks", jobStart)
	second, _ := storage.claim("make_chunks", jobStart)
	storage.assignTo(first.ID, jobqueue.Holder{AttemptToken: "t1", NodeID: 1, WorkJSON: "{}"})
	again := jobqueue.Holder{AttemptToken: "t1", NodeID: 1, WorkJSON: "{}"}
	if _, err := storage.recordAssigned(second.ID, again); err == nil {
		t.Fatal("an assignment whose holder's token was already given was written; want it refused")
	}
	if row := storage.byID()[second.ID]; row.State != jobqueue.StateRunning || row.AssignedUntil != nil {
		t.Errorf("the job whose holder was refused is %+v; want it left running, not assigned", row)
	}
	if tokens := storage.holderTokens(); len(tokens) != 1 || tokens[first.ID] != "t1" {
		t.Errorf("cache.db keeps the holders %v; want the first job's alone", tokens)
	}
}

// A holder exists only while its job is assigned: each way a job leaves the state, its outcome taken,
// its time run out, a cancel of it or of its target's open jobs, lets its holder go in the same write.
// An assignment a cancel came before keeps none.
func TestJobStorage_AJobLeavingAssignedLetsItsHolderGo(t *testing.T) {
	t.Parallel()
	storage := newJobStorageFixture(t)
	ids := make([]int64, 4)
	for index := range ids {
		storage.insert("make_chunks", JobTarget{ChunkStoreID: int64(index + 1)}, 0, jobStart)
		row, _ := storage.claim("make_chunks", jobStart)
		ids[index] = row.ID
		storage.assignTo(row.ID, jobqueue.Holder{AttemptToken: "t" + string(rune('a'+index)), WorkJSON: "{}"})
	}
	if tokens := storage.holderTokens(); len(tokens) != len(ids) {
		t.Fatalf("cache.db keeps the holders %v; want one for each of the %d assigned jobs", tokens, len(ids))
	}
	ctx := t.Context()
	if _, found, err := storage.jobs.TakeAssigned(ctx, ids[0]); err != nil || !found {
		t.Fatalf("TakeAssigned = %v, %v", found, err)
	}
	if _, found, err := storage.jobs.TakeOverdueAssigned(ctx, "make_chunks", jobStart.Add(2*time.Hour)); err != nil ||
		!found {
		t.Fatalf("TakeOverdueAssigned = %v, %v", found, err)
	}
	if _, err := storage.jobs.Cancel(ctx, ids[2], jobStart); err != nil {
		t.Fatal(err)
	}
	if _, err := storage.jobs.CancelOpenOf(ctx, "make_chunks", JobTarget{ChunkStoreID: 4}, jobStart,
		func(jobqueue.Row[JobTarget]) bool { return true }); err != nil {
		t.Fatal(err)
	}
	if tokens := storage.holderTokens(); len(tokens) != 0 {
		t.Errorf("cache.db keeps the holders %v once no job is assigned; want none", tokens)
	}

	storage.insert("make_chunks", JobTarget{ChunkStoreID: 9}, 0, jobStart)
	late, _ := storage.claim("make_chunks", jobStart)
	if _, err := storage.jobs.Cancel(ctx, late.ID, jobStart); err != nil {
		t.Fatal(err)
	}
	written, err := storage.recordAssigned(late.ID, jobqueue.Holder{AttemptToken: "late", WorkJSON: "{}"})
	if err != nil || written {
		t.Errorf("assigning a cancelled job = %v, %v; want it not written", written, err)
	}
	if tokens := storage.holderTokens(); len(tokens) != 0 {
		t.Errorf("cache.db keeps the holders %v after a cancelled job's assignment; want none", tokens)
	}
}

// A cancelled job's mark is its row's (node-work-design-2026-12-07, phase 2): read from it while the
// row is kept, and no other job reads as cancelled.
func TestJobStorage_IsCancelledReadsTheJobsRow(t *testing.T) {
	t.Parallel()
	storage := newJobStorageFixture(t)
	storage.insert("make_chunks", JobTarget{ChunkStoreID: 7}, 0, jobStart)
	storage.insert("make_chunks", JobTarget{ChunkStoreID: 8}, 0, jobStart)
	cancelled, _ := storage.claim("make_chunks", jobStart)
	running, _ := storage.claim("make_chunks", jobStart)
	if _, err := storage.jobs.Cancel(t.Context(), cancelled.ID, jobStart); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[int64]bool{cancelled.ID: true, running.ID: false, 99: false} {
		if isCancelled, err := storage.jobs.IsCancelled(t.Context(), id); err != nil || isCancelled != want {
			t.Errorf("IsCancelled(%d) = %v, %v; want %v", id, isCancelled, err, want)
		}
	}
}

// holderWrite is a statement that writes job_holder.
var holderWrite = regexp.MustCompile(
	`(?i)\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM)\s+job_holder\b`)

// Who holds an assigned job's work is written by the queue alone, with the job's assignment in one
// transaction (D2 of node-work-design-2026-12-07): the one query that writes job_holder is
// InsertJobHolder, its one caller is JobStorage's Record (insertHolder), and no Go outside the
// generated queries writes the table; job_au lets a holder go as its job leaves assigned. A second
// writer, the node exchanges' own write ahead of the assignment, is how an attempt outlived its job.
func TestArch_OnlyTheQueueWritesWhoHoldsAJob(t *testing.T) {
	t.Parallel()
	queries, err := filepath.Glob(filepath.Join("cache", "queries", "*.sql"))
	if err != nil || len(queries) == 0 {
		t.Fatalf("no cache queries found: %v", err)
	}
	for _, path := range queries {
		for _, name := range queriesWritingHolders(t, path) {
			if name != "InsertJobHolder" {
				t.Errorf("%s's query %s writes job_holder; only InsertJobHolder may, from JobStorage.Record",
					path, name)
			}
		}
	}
	repository := os.DirFS(filepath.Join("..", ".."))
	if err := fs.WalkDir(repository, ".", goWritingNoHolder(t, repository)); err != nil {
		t.Fatal(err)
	}
}

// goWritingNoHolder walks the repository's Go, failing the test on each file outside the queue's
// that writes job_holder.
func goWritingNoHolder(t *testing.T, repository fs.FS) fs.WalkDirFunc {
	t.Helper()
	return func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			return skipUnlessOurs(path, entry.Name())
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		body, err := fs.ReadFile(repository, path)
		if err != nil {
			return fmt.Errorf("read %s: %w", path, err)
		}
		source := string(body)
		if strings.Contains(source, "InsertJobHolder") && path != "internal/store/jobs.go" {
			t.Errorf("%s writes who holds a job (InsertJobHolder); only JobStorage.Record may", path)
		}
		if holderWrite.MatchString(source) {
			t.Errorf("%s writes job_holder in its own SQL; only the queue's InsertJobHolder may", path)
		}
		return nil
	}
}

// queriesWritingHolders are the names of the queries in the .sql file at path that write job_holder.
func queriesWritingHolders(t *testing.T, path string) []string {
	t.Helper()
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, query := range strings.Split(string(body), "-- name: ")[1:] {
		if holderWrite.MatchString(query) {
			names = append(names, strings.Fields(query)[0])
		}
	}
	return names
}

// skipUnlessOurs skips a directory of no Go of the server's own: packages, generated queries and
// hidden directories.
func skipUnlessOurs(path, name string) error {
	if path != "." && (name == "node_modules" || name == "cachegen" || strings.HasPrefix(name, ".")) {
		return fs.SkipDir
	}
	return nil
}
