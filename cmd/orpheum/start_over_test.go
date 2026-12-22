// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/waiting"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A database below the baseline is refused by default, and with database.when_unmigratable =
// "start_over", staging's, it is set aside in the backups directory, named by when, and the core
// starts with an empty one, saying so (D249 §4).
func TestOpenAndMigrateOrStartOver_SetsAsideADatabaseItCannotBringForwardOnlyWhenTold(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		t.Fatal(err)
	}
	database, err := openAndMigrate(t.Context(), config, directories, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err = database.Close(); err != nil {
		t.Fatal(err)
	}
	steps, err := store.Steps()
	if err != nil {
		t.Fatal(err)
	}
	belowBaseline := "PRAGMA user_version = " + strconv.Itoa(steps[0].Version-1)
	storetest.ExecRaw(t, directories.PersistentDatabasePath(), belowBaseline)
	now := clocktest.NewFake(time.Date(2026, 10, 6, 12, 30, 0, 0, time.UTC))
	var logged bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logged, nil))

	config.Database.WhenUnmigratable = whenRefuse
	_, err = openAndMigrateOrStartOver(t.Context(), config, directories, now, nil, logger)
	if !errors.Is(err, store.ErrBeforeBaseline) {
		t.Fatalf("refusing, a database below the baseline opened with %v; want ErrBeforeBaseline", err)
	}

	config.Database.WhenUnmigratable = whenStartOver
	database, err = openAndMigrateOrStartOver(t.Context(), config, directories, now, nil, logger)
	if err != nil {
		t.Fatalf("starting over: %v", err)
	}
	defer func() {
		if closeErr := database.Close(); closeErr != nil {
			t.Error(closeErr)
		}
	}()
	state, err := database.State(t.Context())
	if err != nil || state.Version != steps[len(steps)-1].Version {
		t.Errorf("the new database is at schema %d (%v); want %d", state.Version, err, steps[len(steps)-1].Version)
	}
	aside := filepath.Join(directories.BackupDirectory(), "persistent-set-aside-20261006T123000Z.db")
	if _, statErr := os.Stat(aside); statErr != nil {
		t.Errorf("the old database is not at %s: %v", aside, statErr)
	}
	// The key names a path, not an instant (D783).
	if !strings.Contains(logged.String(), "level=WARN") || !strings.Contains(logged.String(), "setAsidePath="+aside) {
		t.Errorf("the log does not warn, under setAsidePath, where the old database went:\n%s", logged.String())
	}
}

// The database the serving core opens logs a write that held the writer over a second, naming who
// wrote and for how long: what a slow request that writes waited behind (the owner's production NAS,
// 2026-10-15).
func TestOpenAndMigrateOrStartOver_LogsASlowWrite(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		t.Fatal(err)
	}
	now := clocktest.NewFake(time.Date(2026, 10, 15, 18, 40, 0, 0, time.UTC))
	var logged bytes.Buffer
	database, err := openAndMigrateOrStartOver(t.Context(), config, directories, now, nil,
		slog.New(slog.NewTextHandler(&logged, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() }) //nolint:errcheck // the test is over
	err = database.Write(t.Context(), func(*sqlcgen.Queries) error {
		now.Advance(2 * time.Second)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	text := logged.String()
	slow := `msg="a database write was slow" logEvent=databaseWriteSlow file=persistent.db`
	isLogged := strings.Contains(text, slow) &&
		strings.Contains(text, "TestOpenAndMigrateOrStartOver_LogsASlowWrite") && strings.Contains(text, "heldMs=2000")
	if !isLogged {
		t.Errorf("no slow write logged with its file, its caller and how long it held the writer:\n%s", text)
	}
}

// A write that waited long is logged with the write it waited behind (D303, DL17).
func TestLoggingSlowWrites_NamesTheWriteItWaitedBehind(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	loggingSlowWrites(t.Context(), slog.New(slog.NewTextHandler(&logged, nil)))(store.SlowWrite{
		File: "persistent.db", Caller: "auth.Authenticate", Behind: "identify.IdentifyLibrary",
		Waited: 16 * time.Second,
	})
	if text := logged.String(); !strings.Contains(text, "behind=identify.IdentifyLibrary") ||
		!strings.Contains(text, "waitedMs=16000") {
		t.Errorf("the slow write's line does not name the write it waited behind:\n%s", text)
	}
}

// steppingClock is a fake clock whose time moves on by step each time it is read, so whatever it
// times took step.
type steppingClock struct {
	*clocktest.Fake
	step  time.Duration
	mutex sync.Mutex
	reads time.Duration
}

// Now is the fake's time, moved on by step at each read.
func (stepping *steppingClock) Now() time.Time {
	stepping.mutex.Lock()
	defer stepping.mutex.Unlock()
	stepping.reads += stepping.step
	return stepping.Fake.Now().Add(stepping.reads)
}

// linesWriter hands each line logged to lines.
type linesWriter struct{ lines chan string }

func (writer linesWriter) Write(line []byte) (int, error) {
	writer.lines <- string(line)
	return len(line), nil
}

// The database the serving core opens checkpoints on its own, and logs a checkpoint that took long
// (D596 §2–3).
func TestOpenAndMigrateOrStartOver_LogsASlowCheckpoint(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		t.Fatal(err)
	}
	now := clocktest.NewFake(time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC))
	logged := linesWriter{lines: make(chan string, 64)}
	database, err := openAndMigrateOrStartOver(t.Context(), config, directories,
		&steppingClock{Fake: now, step: store.SlowCheckpointAfter + time.Millisecond}, nil,
		slog.New(slog.NewTextHandler(logged, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() }) //nolint:errcheck // the test is over
	if !now.AwaitArmed(t.Context(), 1) {
		t.Fatal("the database's checkpointer armed no timer")
	}
	now.Advance(time.Minute)
	for {
		select {
		case line := <-logged.lines:
			slow := `msg="a database checkpoint was slow" logEvent=databaseCheckpointSlow file=persistent.db ` +
				`mode=PASSIVE`
			if strings.Contains(line, slow) {
				return
			}
		case <-t.Context().Done():
			t.Fatal("no slow checkpoint was logged")
		}
	}
}

// A slow checkpoint is logged with its file, its mode, how long it took and the log's pages, and a
// failed one as a warning with why: what settles whether checkpoints held the writer (D596 §3).
func TestLoggingSlowCheckpoints_SaysTheModeTheTimeAndTheLogsPages(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	logSlowCheckpoint := loggingSlowCheckpoints(t.Context(), slog.New(slog.NewTextHandler(&logged, nil)))
	logSlowCheckpoint(store.SlowCheckpoint{
		File: "cache.db", Mode: "PASSIVE", Took: 3200 * time.Millisecond, WALPages: 1400, UncopiedPages: 200,
	})
	logSlowCheckpoint(store.SlowCheckpoint{File: "cache.db", Mode: "TRUNCATE", Err: errors.New("disk I/O error")})
	text := logged.String()
	wants := []string{
		`level=INFO msg="a database checkpoint was slow" logEvent=databaseCheckpointSlow file=cache.db mode=PASSIVE ` +
			`tookMs=3200 walPages=1400 uncopiedPages=200`,
		`level=WARN msg="a database checkpoint failed" logEvent=databaseCheckpointFailed file=cache.db mode=TRUNCATE ` +
			`reason="disk I/O error"`,
	}
	for _, want := range wants {
		if !strings.Contains(text, want) {
			t.Errorf("the log lacks %q:\n%s", want, text)
		}
	}
}

// A write a request that only reads makes is logged with who made it (D303, DL10).
func TestOpenAndMigrateOrStartOver_LogsAWriteAReadingRequestMade(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	directories, err := instancedir.Open(config.Instance.paths())
	if err != nil {
		t.Fatal(err)
	}
	var logged bytes.Buffer
	database, err := openAndMigrateOrStartOver(t.Context(), config, directories, clock.System{}, nil,
		slog.New(slog.NewTextHandler(&logged, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() }) //nolint:errcheck // the test is over
	if err = database.Write(waiting.ForAReader(t.Context()), func(*sqlcgen.Queries) error { return nil }); err != nil {
		t.Fatal(err)
	}
	if text := logged.String(); !strings.Contains(text, `msg="a request that only reads wrote to the database"`) ||
		!strings.Contains(text, "TestOpenAndMigrateOrStartOver_LogsAWriteAReadingRequestMade") {
		t.Errorf("no line names the write a reading request made:\n%s", text)
	}
}
