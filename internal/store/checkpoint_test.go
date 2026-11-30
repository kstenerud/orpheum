// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// fillerPages is how many pages fillTheLog writes: past SQLite's own 1000-page checkpoint.
const fillerPages = 1200

// checkpointed is a database with its own checkpointer on a fake clock, and what it saw.
type checkpointed struct {
	database *Database
	path     string
	now      *clocktest.Fake
	runs     chan checkpointRun
	slow     chan SlowCheckpoint
}

// openWithCheckpointer opens a database whose checkpointer runs on now, told every checkpoint it
// runs and every slow one.
func openWithCheckpointer(t *testing.T, options OpenOptions, now *clocktest.Fake) *checkpointed {
	t.Helper()
	opened := &checkpointed{
		path: filepath.Join(t.TempDir(), "persistent.db"), now: now,
		runs: make(chan checkpointRun, 16), slow: make(chan SlowCheckpoint, 16),
	}
	if options.Clock == nil {
		options.Clock = now // a test that times its checkpoints names a clock of its own on now
	}
	options.onCheckpoint = func(run checkpointRun) { opened.runs <- run }
	options.OnSlowCheckpoint = func(slow SlowCheckpoint) { opened.slow <- slow }
	database, err := Open(t.Context(), opened.path, options)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() {
		if err := database.Close(); err != nil {
			t.Errorf("Close: %v", err)
		}
	})
	opened.database = database
	return opened
}

// fakeNow is a fake clock at a fixed moment.
func fakeNow() *clocktest.Fake {
	return clocktest.NewFake(time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC))
}

// fillTheLog writes fillerPages pages in one write transaction on the writer, as any write does.
func (opened *checkpointed) fillTheLog(t *testing.T) {
	t.Helper()
	err := opened.database.transact(t.Context(), func(transaction *sql.Tx) error {
		_, err := transaction.ExecContext(t.Context(), `CREATE TABLE IF NOT EXISTS filler (data BLOB);
			INSERT INTO filler SELECT randomblob(3500) FROM (
				WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?) SELECT i FROM n)`,
			fillerPages)
		if err != nil {
			return fmt.Errorf("write the filler: %w", err)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("fill the log: %v", err)
	}
}

// databasePages is how many pages the database file itself holds: what checkpoints have copied in.
func (opened *checkpointed) databasePages(t *testing.T) int64 {
	t.Helper()
	info, err := os.Stat(opened.path)
	if err != nil {
		t.Fatal(err)
	}
	return info.Size() / 4096
}

// logBytes is the write-ahead log file's size, or -1 when there is none.
func (opened *checkpointed) logBytes(t *testing.T) int64 {
	t.Helper()
	info, err := os.Stat(opened.path + "-wal")
	if errors.Is(err, os.ErrNotExist) {
		return -1
	}
	if err != nil {
		t.Fatal(err)
	}
	return info.Size()
}

// tick waits for the checkpointer's timer, moves the clock past it and returns the checkpoint it
// ran.
func (opened *checkpointed) tick(t *testing.T) checkpointRun {
	t.Helper()
	if !opened.now.AwaitArmed(t.Context(), 1) {
		t.Fatal("the checkpointer armed no timer")
	}
	opened.now.Advance(checkpointEvery)
	return opened.next(t)
}

// next is the next checkpoint the checkpointer ran.
func (opened *checkpointed) next(t *testing.T) checkpointRun {
	t.Helper()
	select {
	case run := <-opened.runs:
		return run
	case <-t.Context().Done():
		t.Fatal("the checkpointer ran no checkpoint")
		return checkpointRun{}
	}
}

// autocheckpoints are the wal_autocheckpoint each of database's connections reads: the writer's, a
// reader's, the maintenance connection's and, when it has one, the checkpointer's.
func autocheckpoints(t *testing.T, database *Database) []int {
	t.Helper()
	connections := []interface {
		QueryRowContext(ctx context.Context, query string, arguments ...any) *sql.Row
	}{database.writer, database.readers, database.maintenance}
	if database.checkpoints != nil {
		// The checkpointer holds its pool's one connection.
		connections = append(connections, database.checkpoints.connection)
	}
	read := make([]int, 0, len(connections))
	for _, connection := range connections {
		var autocheckpoint int
		err := connection.QueryRowContext(t.Context(), "PRAGMA wal_autocheckpoint").Scan(&autocheckpoint)
		if err != nil {
			t.Fatal(err)
		}
		read = append(read, autocheckpoint)
	}
	return read
}

// Every connection of a database with its own checkpointer, the checkpointer's own too, leaves
// SQLite's checkpoint out of its commits; one with no clock keeps SQLite's 1000 pages, and Open
// refuses a connection at anything but what was asked (D596 §1).
func TestOpen_LeavesSQLitesCheckpointOutOfEveryCommitWhereItsCheckpointerRuns(t *testing.T) {
	t.Parallel()
	for _, hasClock := range []bool{true, false} {
		options := testOpenOptions()
		want := sqliteAutocheckpointPages
		if hasClock {
			options.Clock, want = fakeNow(), 0
		}
		database, err := Open(t.Context(), filepath.Join(t.TempDir(), "persistent.db"), options)
		if err != nil {
			t.Fatalf("Open(clock %v): %v", hasClock, err)
		}
		if hasClock != (database.checkpointerPool != nil) {
			t.Errorf("clock %v: the checkpointer's connection is %v", hasClock, database.checkpointerPool)
		}
		for index, autocheckpoint := range autocheckpoints(t, database) {
			if autocheckpoint != want {
				t.Errorf("clock %v: pool %d's wal_autocheckpoint is %d, want %d", hasClock, index, autocheckpoint, want)
			}
		}
		if err := database.Close(); err != nil {
			t.Error(err)
		}
	}
	plain, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "plain.db")+"?"+connectionPragmas)
	if err != nil {
		t.Fatal(err)
	}
	err = verifyAutocheckpoint(t.Context(), plain, 0)
	if closeErr := plain.Close(); closeErr != nil {
		t.Error(closeErr)
	}
	if err == nil || !strings.Contains(err.Error(), "wal_autocheckpoint") {
		t.Errorf("verifyAutocheckpoint(SQLite's own, want none) = %v, want a wal_autocheckpoint refusal", err)
	}
}

// A write that takes the log past SQLite's 1000 pages copies nothing into the database file as it
// commits: the checkpoint and its disk syncs wait for the checkpointer (D596 §1).
func TestWrite_PastAThousandPagesLeavesTheCheckpointToTheCheckpointer(t *testing.T) {
	t.Parallel()
	opened := openWithCheckpointer(t, testOpenOptions(), fakeNow())
	opened.fillTheLog(t)
	opened.fillTheLog(t)
	if pages := opened.databasePages(t); pages >= sqliteAutocheckpointPages {
		t.Errorf("the database file holds %d pages after writes of %d; want the log's pages still in the log",
			pages, 2*fillerPages)
	}
	if logged := opened.logBytes(t); logged < 2*fillerPages*4096 {
		t.Errorf("the log holds %d bytes after writes of %d pages; want it to keep growing until the tick",
			logged, 2*fillerPages)
	}
}

// At its tick the checkpointer copies the log into the database file with a PASSIVE checkpoint,
// and runs nothing stronger while the log is under its bound; a quick checkpoint is not reported
// (D596 §2–3).
func TestCheckpointer_CopiesTheLogIntoTheDatabaseOnItsTick(t *testing.T) {
	t.Parallel()
	opened := openWithCheckpointer(t, testOpenOptions(), fakeNow())
	opened.fillTheLog(t)
	run := opened.tick(t)
	if run.Mode != checkpointPassive || run.Err != nil || run.IsBusy || run.WALPages < fillerPages ||
		run.CopiedPages != run.WALPages {
		t.Errorf("the tick's checkpoint = %+v, want a PASSIVE one that copied all of %d pages or more", run,
			fillerPages)
	}
	if pages := opened.databasePages(t); pages < fillerPages {
		t.Errorf("the database file holds %d pages after the tick, want at least %d", pages, fillerPages)
	}
	if !opened.now.AwaitArmed(t.Context(), 1) {
		t.Fatal("the checkpointer armed no next timer")
	}
	select {
	case stronger := <-opened.runs:
		t.Errorf("a log of %d pages, under the bound, was checkpointed again: %+v", run.WALPages, stronger)
	default:
	}
	select {
	case slow := <-opened.slow:
		t.Errorf("a checkpoint that took no time was reported: %+v", slow)
	default:
	}
}

// A log past the bound, which a passive checkpoint cannot reset while readers keep reading it, is
// truncated after the passive checkpoint at the same tick (D596 §2).
func TestCheckpointer_TruncatesALogPastItsBound(t *testing.T) {
	t.Parallel()
	options := testOpenOptions()
	options.truncateAfterPages = fillerPages / 2
	opened := openWithCheckpointer(t, options, fakeNow())
	opened.fillTheLog(t)
	if passive := opened.tick(t); passive.Mode != checkpointPassive {
		t.Fatalf("the tick's first checkpoint = %+v, want a PASSIVE one", passive)
	}
	truncated := opened.next(t)
	if truncated.Mode != checkpointTruncate || truncated.Err != nil || truncated.IsBusy || truncated.WALPages != 0 {
		t.Errorf("the second checkpoint = %+v, want a TRUNCATE that left the log empty", truncated)
	}
	if logged := opened.logBytes(t); logged != 0 {
		t.Errorf("the log file holds %d bytes after the truncate, want 0", logged)
	}
}

// steppingClock is a fake clock whose time moves on by step each time it is read: each checkpoint
// takes step.
type steppingClock struct {
	*clocktest.Fake
	step  time.Duration
	mutex sync.Mutex
	reads time.Duration
}

// Now is the fake's time, moved on by step at each read.
func (clock *steppingClock) Now() time.Time {
	clock.mutex.Lock()
	defer clock.mutex.Unlock()
	clock.reads += clock.step
	return clock.Fake.Now().Add(clock.reads)
}

// A checkpoint that takes longer than SlowCheckpointAfter is reported with the file, its mode, how
// long it took, and the log's pages as it ran and left uncopied (D596 §3).
func TestCheckpointer_ReportsACheckpointThatTookLong(t *testing.T) {
	t.Parallel()
	now := fakeNow()
	options := testOpenOptions()
	options.Clock = &steppingClock{Fake: now, step: SlowCheckpointAfter + time.Millisecond}
	opened := openWithCheckpointer(t, options, now)
	opened.fillTheLog(t)
	opened.tick(t)
	select {
	case slow := <-opened.slow:
		if slow.File != "persistent.db" || slow.Mode != checkpointPassive || slow.Took <= SlowCheckpointAfter ||
			slow.WALPages < fillerPages || slow.UncopiedPages != 0 || slow.Err != nil {
			t.Errorf("the slow checkpoint reported = %+v, want persistent.db's PASSIVE, past %v, of %d pages",
				slow, SlowCheckpointAfter, fillerPages)
		}
	default:
		t.Error("a checkpoint past SlowCheckpointAfter was not reported")
	}
}

// Close stops the checkpointer before it closes the connections, and the last connection's close
// still copies the log whole into the database file and removes it, as SQLite does (D596 §4).
func TestClose_StopsTheCheckpointerAndTheLastCloseStillCheckpoints(t *testing.T) {
	t.Parallel()
	opened := openWithCheckpointer(t, testOpenOptions(), fakeNow())
	opened.fillTheLog(t)
	if !opened.now.AwaitArmed(t.Context(), 1) {
		t.Fatal("the checkpointer armed no timer")
	}
	if err := opened.database.Close(); err != nil {
		t.Fatal(err)
	}
	select {
	case <-opened.database.checkpoints.done:
	default:
		t.Error("Close returned with the checkpointer still running")
	}
	if logged := opened.logBytes(t); logged != -1 {
		t.Errorf("the log file is still there after Close, %d bytes; want it checkpointed and removed", logged)
	}
	if pages := opened.databasePages(t); pages < fillerPages {
		t.Errorf("the database file holds %d pages after Close, want at least %d", pages, fillerPages)
	}
	if err := opened.database.checkpoints.stopAndWait(); err != nil {
		t.Errorf("the checkpointer closed again = %v, want nil", err)
	}
}
