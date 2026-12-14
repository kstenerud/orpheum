// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// sqliteAutocheckpointPages is SQLite's own wal_autocheckpoint, which a database without a
// checkpointer of its own keeps: the commit that takes the write-ahead log past it checkpoints
// before it returns (D596).
const sqliteAutocheckpointPages = 1000

// checkpointEvery is how often a database's checkpointer copies the write-ahead log into the
// database file (D596 §2): often enough that the log stays near the 1000 pages SQLite's own
// checkpoint left it at under the server's ordinary writes, seldom enough that a burst of small
// writes shares one pair of disk syncs instead of each paying its own.
const checkpointEvery = 2 * time.Second

// SlowCheckpointAfter is how long a checkpoint may take before it is reported (D596 §3): a quarter
// of SlowWriteAfter, so the log shows the disk's syncs well before they would have made a write
// slow, had the write still run them.
const SlowCheckpointAfter = 250 * time.Millisecond

// truncateWaitMs is how long the stronger checkpoint waits for the writer and then for readers,
// in milliseconds, against every connection's busyTimeoutMs (D596 §2): while it waits for readers
// it holds SQLite's write lock, so the writer waits behind it, and no longer than a write may hold
// the writer before it is reported (SlowWriteAfter).
const truncateWaitMs = 1000

// truncateRetryAfter is how long the checkpointer leaves the stronger checkpoint alone after one
// that readers kept from finishing, so a reader that never leaves costs the writer a short wait
// once a minute rather than at every tick.
const truncateRetryAfter = time.Minute

// The checkpoint modes the checkpointer runs, as PRAGMA wal_checkpoint names them.
const (
	checkpointPassive  = "PASSIVE"
	checkpointTruncate = "TRUNCATE"
)

// SlowCheckpoint is a checkpoint that took longer than SlowCheckpointAfter, or failed: the database
// file's name, its mode (PASSIVE or TRUNCATE), how long it took, the pages the write-ahead log held
// as it ran and how many of them it could not copy into the database file, and, when it failed,
// why. A failure is reported once until a checkpoint succeeds again.
type SlowCheckpoint struct {
	File          string
	Mode          string
	Took          time.Duration
	WALPages      int64
	UncopiedPages int64
	Err           error
}

// checkpointRun is one checkpoint the checkpointer ran, as SQLite reported it: whether it was kept
// from finishing, the pages in the write-ahead log and the pages of them copied into the database
// file, how long it took, and, when it failed, why. A TRUNCATE that finished reports a log of none.
type checkpointRun struct {
	Mode        string
	IsBusy      bool
	WALPages    int64
	CopiedPages int64
	Took        time.Duration
	Err         error
}

// checkpointer is a database's own checkpointing, on a connection no write uses, so no write
// commits a checkpoint's disk syncs (D596). Every tick it runs a PASSIVE checkpoint, which takes
// no lock a writer or a reader waits on; when the log has passed truncateAfterPages, which a
// passive checkpoint cannot reset while readers keep reading it, a TRUNCATE.
type checkpointer struct {
	connection *sql.Conn
	clock      clock.Clock
	file       string
	// report is told each slow or failed checkpoint; nil tells no one.
	report func(SlowCheckpoint)
	// onCheckpoint is told each checkpoint run; nil, as production leaves it, tells no one.
	onCheckpoint       func(checkpointRun)
	truncateAfterPages int64
	stop               context.CancelFunc
	done               chan struct{}
	// lastFailure is the last checkpoint's failure, empty when it succeeded: a failure is reported
	// once until a checkpoint succeeds again.
	lastFailure string
	// truncateNotBefore is when the stronger checkpoint may next run, after one readers kept from
	// finishing; zero, it may run at once.
	truncateNotBefore time.Time
}

// startCheckpointer takes pool's one connection, lowers its busy wait to truncateWaitMs, and starts
// checkpointing on it every checkpointEvery until stopped. The options' truncateAfterPages, when
// zero, is the log that fills journal_size_limit at the file's page size.
func startCheckpointer(
	ctx context.Context, pool *sql.DB, file string, options OpenOptions,
) (*checkpointer, error) {
	connection, err := pool.Conn(ctx)
	if err != nil {
		return nil, fmt.Errorf("take the checkpointer's connection: %w", err)
	}
	truncateAfterPages := options.truncateAfterPages
	if truncateAfterPages == 0 {
		var pageSize int64
		if err := connection.QueryRowContext(ctx, "PRAGMA page_size").Scan(&pageSize); err != nil {
			return nil, errors.Join(fmt.Errorf("read the page size: %w", err), connection.Close())
		}
		truncateAfterPages = journalSizeLimitBytes / pageSize
	}
	if _, err := connection.ExecContext(ctx, fmt.Sprintf("PRAGMA busy_timeout = %d", truncateWaitMs)); err != nil {
		return nil, errors.Join(fmt.Errorf("set the checkpointer's busy wait: %w", err), connection.Close())
	}
	running, stop := context.WithCancel(context.WithoutCancel(ctx))
	checkpoints := &checkpointer{
		connection: connection, clock: options.Clock, file: file, report: options.OnSlowCheckpoint,
		onCheckpoint: options.onCheckpoint, truncateAfterPages: truncateAfterPages, stop: stop,
		done: make(chan struct{}),
	}
	// A checkpointer that panics ends, its done closed, and the store goes on: SQLite's own
	// checkpoints at commit keep the log from growing without end.
	guard.GoCall(func() error { checkpoints.run(running); return nil }, func(error) {})
	return checkpoints, nil
}

// stopAndWait stops the checkpointer, waiting for a checkpoint it is running to end, and gives its
// connection back; closed again, it does nothing more.
func (checkpoints *checkpointer) stopAndWait() error {
	checkpoints.stop()
	<-checkpoints.done
	if err := checkpoints.connection.Close(); err != nil && !errors.Is(err, sql.ErrConnDone) {
		return fmt.Errorf("close the checkpointer's connection: %w", err)
	}
	return nil
}

// run checkpoints at every tick until ctx ends.
func (checkpoints *checkpointer) run(ctx context.Context) {
	defer close(checkpoints.done)
	for {
		timer := checkpoints.clock.NewTimer(checkpointEvery)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C():
		}
		passive, isRun := checkpoints.checkpoint(ctx, checkpointPassive)
		if !isRun || passive.WALPages < checkpoints.truncateAfterPages {
			continue
		}
		if checkpoints.clock.Now().Before(checkpoints.truncateNotBefore) {
			continue
		}
		if truncated, isRun := checkpoints.checkpoint(ctx, checkpointTruncate); isRun && truncated.IsBusy {
			checkpoints.truncateNotBefore = checkpoints.clock.Now().Add(truncateRetryAfter)
		}
	}
}

// checkpoint runs one checkpoint in mode, reports it when it was slow or failed, and says whether
// it ran: one that failed did not.
func (checkpoints *checkpointer) checkpoint(ctx context.Context, mode string) (checkpointRun, bool) {
	began := checkpoints.clock.Now()
	var busy int
	result := checkpointRun{Mode: mode}
	err := checkpoints.connection.QueryRowContext(ctx, "PRAGMA wal_checkpoint("+mode+")").Scan(
		&busy, &result.WALPages, &result.CopiedPages)
	result.Took, result.IsBusy = checkpoints.clock.Now().Sub(began), busy != 0
	if ctx.Err() != nil {
		return result, false
	}
	if err != nil {
		err = fmt.Errorf("checkpoint %s: %w", mode, err)
		result.Err = err
	}
	// The report first: whoever onCheckpoint tells of the run then finds its report already made.
	checkpoints.reportIfSlowOrFailed(result)
	if checkpoints.onCheckpoint != nil {
		checkpoints.onCheckpoint(result)
	}
	return result, err == nil
}

// reportIfSlowOrFailed reports a checkpoint that took longer than SlowCheckpointAfter, and a
// failure unless the last checkpoint failed the same way.
func (checkpoints *checkpointer) reportIfSlowOrFailed(result checkpointRun) {
	if result.Err == nil {
		checkpoints.lastFailure = ""
	}
	if checkpoints.report == nil {
		return
	}
	if err := result.Err; err != nil {
		if err.Error() == checkpoints.lastFailure {
			return
		}
		checkpoints.lastFailure = err.Error()
		checkpoints.report(SlowCheckpoint{File: checkpoints.file, Mode: result.Mode, Took: result.Took, Err: err})
		return
	}
	if result.Took > SlowCheckpointAfter {
		checkpoints.report(SlowCheckpoint{
			File: checkpoints.file, Mode: result.Mode, Took: result.Took, WALPages: result.WALPages,
			UncopiedPages: result.WALPages - result.CopiedPages,
		})
	}
}
