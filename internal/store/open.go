// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"time"

	// The pure-Go SQLite driver registers itself as "sqlite" (D31).
	_ "modernc.org/sqlite"

	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/querytally"
	"github.com/kstenerud/orpheum/internal/platform/waiting"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// busyTimeoutMs is how long a connection waits for SQLite's lock before failing: checkpoints,
// VACUUM INTO, a migration or a backup run beside a live server (standards/sql.md §8).
const busyTimeoutMs = 15000

// The pragmas every connection gets, in the pure-Go driver's DSN form, so the pool applies them
// to each connection it opens rather than to whichever one ran an Exec (standards/sql.md §7).
// A test's are unsyncedPragmas (OpenOptions.SkipsDiskSyncs): the same, but synchronous OFF. A
// database with a checkpointer of its own (OpenOptions.Clock) adds noAutocheckpoint.
const (
	pragmasButSynchronous = "_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)" +
		"&_pragma=busy_timeout(15000)&_pragma=temp_store(MEMORY)&_pragma=cache_size(-16384)" +
		"&_pragma=journal_size_limit(67108864)"
	connectionPragmas = pragmasButSynchronous + "&_pragma=synchronous(NORMAL)"
	unsyncedPragmas   = pragmasButSynchronous + "&_pragma=synchronous(OFF)"
	writerOptions     = "&_txlock=immediate"
	readerOptions     = "&_pragma=query_only(1)"
	noAutocheckpoint  = "&_pragma=wal_autocheckpoint(0)"
)

// PRAGMA synchronous's values for OFF and NORMAL.
const (
	synchronousOff    = 0
	synchronousNormal = 1
)

// cacheSizeKiB is each connection's page cache, in KiB (PRAGMA cache_size takes a negative number
// for KiB): 16 MiB, against SQLite's default of about 2 MiB, which made every pass over a library
// re-read its pages (D303, DL16; PocketBase uses 32 MiB, practitioners 32 to 200). A connection's
// cache fills only as it reads, so an idle reader costs nothing.
const cacheSizeKiB = 16384

// journalSizeLimitBytes is how large the write-ahead log file is left after a checkpoint: without
// a limit it stays at the largest it ever grew (D303, DL16; 64 MiB, as Rails sets it).
const journalSizeLimitBytes = 64 << 20

// tempStoreMemory is PRAGMA temp_store's value for MEMORY. SQLite's temporary files would
// otherwise go wherever TMPDIR points, which is configuration nobody gave us (D204).
const tempStoreMemory = 2

// ErrNotFound is returned by One when a query that returns one row found none.
var ErrNotFound = errors.New("not found")

// Database is one SQLite file with exactly one write connection and a pool of read-only
// connections (standards/sql.md §8). Reads use Read; every write goes through Write.
type Database struct {
	path    string
	writer  *sql.DB
	readers *sql.DB
	// maintenance is one connection that may write but is not the writer: VACUUM INTO, which a
	// query_only reader refuses, reads a snapshot through it while writes go on (D303, the
	// independent audit's S7).
	maintenance *sql.DB
	// checkpointerPool is the one connection the checkpointer runs on, and checkpoints the
	// checkpointer; both nil when the options named no clock, and SQLite checkpoints inside the
	// commits instead (D596).
	checkpointerPool *sql.DB
	checkpoints      *checkpointer
	// gate hands the writer to one write at a time, people's before background work.
	gate writerGate
	// slowWrites says each write that waited for the writer or held it past SlowWriteAfter; none
	// when its options named no clock or no listener.
	slowWrites slowWrites
	// onReaderWrite is told each write a reading request makes; nil tells no one.
	onReaderWrite func(file, caller string)
	// isClosed is whether Close has been called.
	isClosed atomic.Bool
	// commits counts the write transactions committed since the database opened (Commits).
	commits atomic.Int64
	// onKeep is told each statement a write prepares and keeps (keptStatements); nil, as Open
	// leaves it, tells no one. The store's tests set it to see the statements kept.
	onKeep func(query string, statement *sql.Stmt)
}

// OpenOptions are the choices Open needs from the config file: they are known before the
// database opens, so they cannot be settings (D200). None has a default here.
type OpenOptions struct {
	// MinimumReaders is the smallest reader pool; a machine with more CPUs gets one per CPU.
	MinimumReaders int
	// Clock and OnSlowWrite, both set, are told each write that waited for the one writer, or held
	// it, longer than SlowWriteAfter: a request that writes waits behind it, and the log names it
	// (the owner's production NAS, 2026-10-15: /me took 12 s and removing a device 27 s). Either nil
	// times nothing.
	Clock       clock.Clock
	OnSlowWrite func(SlowWrite)
	// Clock, set, also runs the database's own checkpointer, and every connection then leaves
	// SQLite's checkpoint out of its commits (wal_autocheckpoint 0); OnSlowCheckpoint, set, is told
	// each checkpoint that took longer than SlowCheckpointAfter, or failed (D596). Clock nil, as a
	// command that opens the database and closes it soon does, leaves checkpointing to SQLite.
	OnSlowCheckpoint func(SlowCheckpoint)
	// OnReaderWrite, set, is told each write made under a request that only reads
	// (waiting.ForAReader), with the database file's name and the function outside the store that
	// wrote: reading never writes (D303, DL10).
	OnReaderWrite func(file, caller string)
	// SkipsDiskSyncs, set, opens every connection with synchronous OFF rather than NORMAL, and Open
	// checks for OFF: SQLite then never syncs the disk, neither at the first commit into a new
	// write-ahead log nor at the checkpoint the last connection's close runs, about 16 ms of wall
	// together for a database that wrote (test-weight.md §35). It is a test's choice: a test's file
	// outlives no power cut. Unset, as production leaves it, is NORMAL.
	SkipsDiskSyncs bool
	// onCheckpoint, set, is told each checkpoint the checkpointer runs; truncateAfterPages, set, is
	// the log past which it truncates, in place of journal_size_limit's pages. The store's tests set
	// them.
	onCheckpoint       func(checkpointRun)
	truncateAfterPages int64
}

// pragmas are the options' connection pragmas, in the DSN's form, the synchronous they set, and the
// wal_autocheckpoint: none where the database's own checkpointer runs, SQLite's own otherwise.
func (options OpenOptions) pragmas() (dsn string, synchronous, autocheckpoint int) {
	dsn, synchronous, autocheckpoint = connectionPragmas, synchronousNormal, sqliteAutocheckpointPages
	if options.SkipsDiskSyncs {
		dsn, synchronous = unsyncedPragmas, synchronousOff
	}
	if options.Clock != nil {
		dsn, autocheckpoint = dsn+noAutocheckpoint, 0
	}
	return dsn, synchronous, autocheckpoint
}

// SlowWriteAfter is how long a write may wait for the writer, or hold it, before it is reported.
const SlowWriteAfter = time.Second

// SlowWrite is a write that waited for the writer, or held it, past SlowWriteAfter: the database
// file's name, the function outside the store that wrote, the one that held the writer when it
// asked (when it waited long; D303, DL17), and both times.
type SlowWrite struct {
	File   string
	Caller string
	Behind string
	Waited time.Duration
	Held   time.Duration
}

// slowWrites is a database's timing of its writes, from its options.
type slowWrites struct {
	file   string
	clock  clock.Clock
	report func(SlowWrite)
}

// isOn is whether writes are timed.
func (writes slowWrites) isOn() bool { return writes.clock != nil && writes.report != nil }

// callerOutsideTheStore is the first function that called into the store, for a slow write's report.
func callerOutsideTheStore() string {
	frames := make([]uintptr, 16)
	found := runtime.CallersFrames(frames[:runtime.Callers(3, frames)])
	for {
		frame, more := found.Next()
		if !strings.Contains(frame.Function, "/internal/store.") || !more {
			return frame.Function
		}
	}
}

// open opens a database file that must carry applicationID or be empty.
func open(ctx context.Context, path string, options OpenOptions, applicationID int64) (*Database, error) {
	if options.MinimumReaders < 1 {
		return nil, fmt.Errorf("open database %q: the reader pool minimum is %d; it must be at least 1",
			path, options.MinimumReaders)
	}
	if strings.Contains(path, "?") {
		// The driver splits the DSN at '?', so such a path would open a different file
		// (backup-restore.md, from Navidrome).
		return nil, fmt.Errorf("open database %q: a path may not contain '?'", path)
	}
	pragmas, synchronous, autocheckpoint := options.pragmas()
	writer, err := sql.Open("sqlite", path+"?"+pragmas+writerOptions)
	if err != nil {
		return nil, fmt.Errorf("open database %q for writing: %w", path, err)
	}
	writer.SetMaxOpenConns(1)
	readers, err := sql.Open("sqlite", path+"?"+pragmas+readerOptions)
	if err != nil {
		return nil, errors.Join(fmt.Errorf("open database %q for reading: %w", path, err), writer.Close())
	}
	readerCount := max(options.MinimumReaders, runtime.NumCPU())
	readers.SetMaxOpenConns(readerCount)
	// Every reader stays open once made: database/sql keeps 2 idle by default, and a connection
	// closed past them takes its parsed schema and its page cache with it (audit 2026-10-25, S1).
	readers.SetMaxIdleConns(readerCount)
	maintenance, err := sql.Open("sqlite", path+"?"+pragmas)
	if err != nil {
		return nil, errors.Join(fmt.Errorf("open database %q for maintenance: %w", path, err), readers.Close(),
			writer.Close())
	}
	maintenance.SetMaxOpenConns(1)
	database := &Database{
		path: path, writer: writer, readers: readers, maintenance: maintenance,
		slowWrites:    slowWrites{file: filepath.Base(path), clock: options.Clock, report: options.OnSlowWrite},
		onReaderWrite: options.OnReaderWrite,
	}
	if options.Clock != nil {
		if database.checkpointerPool, err = sql.Open("sqlite", path+"?"+pragmas); err != nil {
			return nil, errors.Join(fmt.Errorf("open database %q for checkpoints: %w", path, err), database.Close())
		}
		database.checkpointerPool.SetMaxOpenConns(1)
	}
	if err = database.verify(ctx, synchronous, autocheckpoint, applicationID); err != nil {
		return nil, errors.Join(explainOpenFailure(err), database.Close())
	}
	if database.checkpointerPool != nil {
		database.checkpoints, err = startCheckpointer(ctx, database.checkpointerPool, filepath.Base(path), options)
		if err != nil {
			return nil, errors.Join(fmt.Errorf("database %q: %w", path, err), database.Close())
		}
	}
	return database, nil
}

// sharedMemoryRefusedAdvice says, to the person who chose the data folder, what a refused shared memory
// map means and what to do; the core logs it and /api/v1/health gives it as its reason.
const sharedMemoryRefusedAdvice = "the data folder's filesystem refuses the shared memory map the database needs, " +
	"as a mergerfs pool mounted cache.files=off does; put the data folder (PATH_TO_APPDATA) on one disk, " +
	"or mount the pool with cache.files=partial"

// explainOpenFailure is err, wrapped and led by plain words when its cause is one the person
// installing can fix: a filesystem refusing the shared memory map (the walkthrough install on
// OpenMediaVault 7, 2026-11-20, W1). Any other err is returned as it is.
func explainOpenFailure(err error) error {
	if isSharedMemoryRefused(err) {
		return fmt.Errorf("%s: %w", sharedMemoryRefusedAdvice, err)
	}
	return err
}

// Path is the database file's path.
func (database *Database) Path() string {
	return database.path
}

// Close stops the checkpointer, then closes the reader pool, the writer, the maintenance connection
// and the checkpointer's. The last connection to close checkpoints the log whole and removes it, as
// SQLite always does (D596 §4).
func (database *Database) Close() error {
	database.isClosed.Store(true)
	var stopped, closedCheckpointer error
	if database.checkpoints != nil {
		stopped = database.checkpoints.stopAndWait()
	}
	if database.checkpointerPool != nil {
		closedCheckpointer = database.checkpointerPool.Close()
	}
	return errors.Join(stopped, database.readers.Close(), database.maintenance.Close(), database.writer.Close(),
		closedCheckpointer)
}

// ErrClosed is returned by a check of a database already closed.
var ErrClosed = errors.New("the database is closed")

// Read returns the generated queries over the read-only pool. SQLite itself refuses a write
// through it (query_only).
func (database *Database) Read() *sqlcgen.Queries {
	return sqlcgen.New(tallying{inner: database.readers})
}

// ReadTx runs read in one read transaction on the reader pool: every query in it sees the database
// as one commit left it, whatever commits meanwhile (D303, M2). A page or a decision built from
// more than one query reads through it; Read's queries each see the latest commit.
func (database *Database) ReadTx(ctx context.Context, read func(queries *sqlcgen.Queries) error) error {
	return readTransaction(ctx, database.readers, func(transaction *sql.Tx) error {
		return read(sqlcgen.New(tallying{inner: transaction}))
	})
}

// readTransaction runs read in one read-only transaction on pool, which ends when read returns. A
// read that panics is rolled back before the panic goes on, as a write's change is
// (transactHolding): left open, the transaction held its reader, and its snapshot kept every
// checkpoint from truncating the WAL, until its context ended, which the core's never does.
func readTransaction(ctx context.Context, pool *sql.DB, read func(transaction *sql.Tx) error) error {
	transaction, err := pool.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return fmt.Errorf("begin read transaction: %w", err)
	}
	isDone := false
	defer func() {
		if !isDone {
			_ = transaction.Rollback() //nolint:errcheck // the panic going on is the failure to report
		}
	}()
	err = read(transaction)
	isDone = true
	if err != nil {
		return errors.Join(err, transaction.Rollback())
	}
	if err := transaction.Commit(); err != nil {
		return fmt.Errorf("end read transaction: %w", err)
	}
	return nil
}

// Write runs change in one write transaction, which begins IMMEDIATE on the single writer and
// commits only if change returns nil. Each statement it runs that returns no rows is prepared once
// and kept until it ends (keptStatements).
func (database *Database) Write(ctx context.Context, change func(queries *sqlcgen.Queries) error) error {
	return database.transact(ctx, func(transaction *sql.Tx) error {
		return database.keepingStatements(transaction, func(connection tallying) error {
			return change(sqlcgen.New(connection))
		})
	})
}

// transact runs change in one IMMEDIATE transaction on the single writer, which it takes through
// the writer gate: a person's write before background work (D303, DL11).
func (database *Database) transact(ctx context.Context, change func(transaction *sql.Tx) error) error {
	if tally := querytally.Of(ctx); tally != nil {
		tally.CountWrite()
	}
	if database.onReaderWrite != nil && waiting.IsAReader(ctx) {
		database.onReaderWrite(database.slowWrites.file, callerOutsideTheStore())
	}
	if !database.slowWrites.isOn() {
		if err := database.gate.acquire(ctx, waiting.IsAPerson(ctx), ""); err != nil {
			return err
		}
		defer database.gate.release()
		return database.transactHolding(ctx, change)
	}
	writes := database.slowWrites
	caller, behind := callerOutsideTheStore(), database.gate.heldBy()
	asked := writes.clock.Now()
	if err := database.gate.acquire(ctx, waiting.IsAPerson(ctx), caller); err != nil {
		return err
	}
	begun := writes.clock.Now()
	defer func() {
		database.gate.release()
		done := writes.clock.Now()
		waited, held := begun.Sub(asked), done.Sub(begun)
		if waited <= SlowWriteAfter {
			behind = ""
		}
		if waited > SlowWriteAfter || held > SlowWriteAfter {
			writes.report(SlowWrite{File: writes.file, Caller: caller, Behind: behind, Waited: waited, Held: held})
		}
	}()
	return database.transactHolding(ctx, change)
}

// transactHolding is transact once the gate has handed this write the writer. A change that panics
// is rolled back before the panic goes on: the writer is the database's one connection, and a
// transaction left open on it would hold every later write waiting until its context ended, where
// net/http recovers a handler's panic and the server runs on.
func (database *Database) transactHolding(ctx context.Context, change func(transaction *sql.Tx) error) error {
	transaction, err := database.writer.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin write transaction: %w", err)
	}
	isDone := false
	defer func() {
		if !isDone {
			// The change's panic goes on and says what went wrong; database/sql ends the
			// transaction and releases its connection whether or not the rollback succeeds.
			_ = transaction.Rollback() //nolint:errcheck // the panic going on is the failure to report
		}
	}()
	err = change(transaction)
	isDone = true
	if err != nil {
		return errors.Join(err, transaction.Rollback())
	}
	if err := transaction.Commit(); err != nil {
		return fmt.Errorf("commit write transaction: %w", err)
	}
	database.commits.Add(1)
	return nil
}

// DataVersion is SQLite's data_version read on the writer: it moves when a connection other than the
// writer commits, a command beside the running server or a person at sqlite3, and never at the
// writer's own commits (D893 §1). It is read on the writer, through the gate as a background write,
// because the count is the connection's own: read on any other, the server's own writes would move
// it. The writer is one connection kept open, so each read compares with the last; were it ever
// replaced, the new one's count moves once, which only reads again what needed no reading.
func (database *Database) DataVersion(ctx context.Context) (int64, error) {
	if err := database.gate.acquire(ctx, false, "dataVersion"); err != nil {
		return 0, err
	}
	defer database.gate.release()
	var version int64
	if err := database.writer.QueryRowContext(ctx, "PRAGMA data_version").Scan(&version); err != nil {
		return 0, fmt.Errorf("read data_version: %w", err)
	}
	return version, nil
}

// Commits is how many write transactions have committed since the database opened. Read inside a
// write, which holds the one writer, it is exact: a work that read the database and writes in
// batches knows by it, in each batch, whether anyone else wrote since (D303, M1; D304 §2).
func (database *Database) Commits() int64 {
	return database.commits.Load()
}

// OrNotFound turns a generated query's "no rows" into ErrNotFound, so callers outside the store can
// test for absence without importing database/sql.
func OrNotFound[Row any](row Row, err error) (Row, error) {
	if errors.Is(err, sql.ErrNoRows) {
		return row, ErrNotFound
	}
	return row, err
}

// verify reads back every pragma on every pool, synchronous as wantSynchronous and
// wal_autocheckpoint as wantAutocheckpoint, and checks the application_id.
func (database *Database) verify(
	ctx context.Context, wantSynchronous, wantAutocheckpoint int, wantApplicationID int64,
) error {
	for _, pool := range database.pools() {
		if err := verifyPragmas(ctx, pool, wantSynchronous); err != nil {
			return fmt.Errorf("database %q: %w", database.path, err)
		}
		if err := verifyAutocheckpoint(ctx, pool, wantAutocheckpoint); err != nil {
			return fmt.Errorf("database %q: %w", database.path, err)
		}
	}
	isEmpty, applicationID, err := database.emptinessAndApplicationID(ctx)
	if err != nil {
		return err
	}
	if applicationID != wantApplicationID && !isEmpty {
		return fmt.Errorf("database %q: %w (found %d)", database.path, ErrNotOurs, applicationID)
	}
	return nil
}

// pools are the database's pools: the writer, the readers, the maintenance connection and, when it
// has one, the checkpointer's.
func (database *Database) pools() []*sql.DB {
	pools := []*sql.DB{database.writer, database.readers, database.maintenance}
	if database.checkpointerPool != nil {
		pools = append(pools, database.checkpointerPool)
	}
	return pools
}

// verifyAutocheckpoint refuses a connection whose wal_autocheckpoint is not want: none where the
// database checkpoints on its own, so no commit runs a checkpoint's disk syncs (D596 §1).
func verifyAutocheckpoint(ctx context.Context, pool *sql.DB, want int) error {
	var autocheckpoint int
	if err := pool.QueryRowContext(ctx, "PRAGMA wal_autocheckpoint").Scan(&autocheckpoint); err != nil {
		return fmt.Errorf("read PRAGMA wal_autocheckpoint: %w", err)
	}
	if autocheckpoint != want {
		return fmt.Errorf("wal_autocheckpoint is %d, want %d", autocheckpoint, want)
	}
	return nil
}

// verifyPragmas refuses a connection whose pragmas are not the ones the DSN asked for, its
// synchronous wantSynchronous (NORMAL, or a test's OFF).
func verifyPragmas(ctx context.Context, pool *sql.DB, wantSynchronous int) error {
	var journalMode string
	var synchronous, foreignKeys, busyTimeout, tempStore, cacheSize, journalSizeLimit int
	checks := []struct {
		pragma string
		value  any
	}{
		{"PRAGMA journal_mode", &journalMode},
		{"PRAGMA synchronous", &synchronous},
		{"PRAGMA foreign_keys", &foreignKeys},
		{"PRAGMA busy_timeout", &busyTimeout},
		{"PRAGMA temp_store", &tempStore},
		{"PRAGMA cache_size", &cacheSize},
		{"PRAGMA journal_size_limit", &journalSizeLimit},
	}
	for _, check := range checks {
		if err := pool.QueryRowContext(ctx, check.pragma).Scan(check.value); err != nil {
			return fmt.Errorf("read %s: %w", check.pragma, err)
		}
	}
	switch {
	case journalMode != "wal":
		return fmt.Errorf("journal_mode is %q, want wal", journalMode)
	case synchronous != wantSynchronous:
		return fmt.Errorf("synchronous is %d, want %d", synchronous, wantSynchronous)
	case foreignKeys != 1:
		return fmt.Errorf("foreign_keys is %d, want 1", foreignKeys)
	case busyTimeout != busyTimeoutMs:
		return fmt.Errorf("busy_timeout is %d, want %d", busyTimeout, busyTimeoutMs)
	case tempStore != tempStoreMemory:
		return fmt.Errorf("temp_store is %d, want %d (MEMORY)", tempStore, tempStoreMemory)
	case cacheSize != -cacheSizeKiB:
		return fmt.Errorf("cache_size is %d, want %d (KiB)", cacheSize, -cacheSizeKiB)
	case journalSizeLimit != journalSizeLimitBytes:
		return fmt.Errorf("journal_size_limit is %d, want %d", journalSizeLimit, journalSizeLimitBytes)
	}
	return nil
}

// emptinessAndApplicationID reports whether the file has no schema at all, and its application_id.
func (database *Database) emptinessAndApplicationID(
	ctx context.Context,
) (isEmpty bool, applicationID int64, err error) {
	var schemaObjectCount int64
	const countObjects = "SELECT count(*) FROM sqlite_schema"
	if err := database.readers.QueryRowContext(ctx, countObjects).Scan(&schemaObjectCount); err != nil {
		return false, 0, fmt.Errorf("database %q: count schema objects: %w", database.path, err)
	}
	if err := database.readers.QueryRowContext(ctx, "PRAGMA application_id").Scan(&applicationID); err != nil {
		return false, 0, fmt.Errorf("database %q: read application_id: %w", database.path, err)
	}
	return schemaObjectCount == 0, applicationID, nil
}

// RowsChanged is how many rows the writer has changed since it opened, what triggers wrote
// included (SQLite's total_changes): how a test sees that a write changed nothing (D303, DL9).
func (database *Database) RowsChanged(ctx context.Context) (int64, error) {
	var changed int64
	if err := database.writer.QueryRowContext(ctx, "SELECT total_changes()").Scan(&changed); err != nil {
		return 0, fmt.Errorf("count the rows the writer changed: %w", err)
	}
	return changed, nil
}
