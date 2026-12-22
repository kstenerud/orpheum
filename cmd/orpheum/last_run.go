// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"runtime/debug"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/atomics"
	"github.com/kstenerud/orpheum/pkg/guard"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A service, the core's or a node's, keeps beside its recent log files what tells how its last run
// ended, so "the server was down this morning" can be told apart: a crash, a kill or a power loss, or
// a clean restart (the logging drill of 2026-12-01, report 12).

// crashFilePrefix begins the name of the file the runtime writes a fatal error's message and stacks to
// (debug.SetCrashOutput), as well as to standard error, which a container's restart loses; the
// service's kind follows, as a test's node shares its core's instance.
const crashFilePrefix = "crash-"

// runRecordFilePrefix begins the name of the run's record: its version, when it started, when it was
// last alive and whether it stopped cleanly; the service's kind follows.
const runRecordFilePrefix = "run-"

// aliveEvery is how often a run says in its record that it is still alive: a run that ended without
// stopping ended within this of its last alive time.
const aliveEvery = time.Minute

// crashSaidMostBytes is the most of a crash's file the next start's line says: the panic's message and
// the top frames, not every goroutine's stack.
const crashSaidMostBytes = 4 << 10

// slogx.EventKey's values for what a start says of the run before it.
const (
	eventLastRunCrashed    = "lastRunCrashed"
	eventLastRunNotStopped = "lastRunNotStopped"
	eventVersionChanged    = "versionChanged"
	eventFrontDoorError    = "frontDoorError"
)

// runRecord is a run's record, kept in runRecordFileName. Times are milliseconds since the epoch.
type runRecord struct {
	Version     string `json:"version"`
	StartedAtMs int64  `json:"startedAtMs"`
	AliveAtMs   int64  `json:"aliveAtMs"`
	IsStopped   bool   `json:"isStopped"`
	StoppedAtMs int64  `json:"stoppedAtMs,omitempty"`
	ServiceKind string `json:"serviceKind"`
}

// UnmarshalJSON reads a run's record as it is written, or as a run before this one wrote it, its
// times as startedAt, aliveAt and stoppedAt (D783 §7): the next write keeps them with their unit.
// The older reading goes after one release.
func (record *runRecord) UnmarshalJSON(data []byte) error {
	type written runRecord
	var read struct {
		written
		StartedAt json.RawMessage `json:"startedAt"`
		AliveAt   json.RawMessage `json:"aliveAt"`
		StoppedAt json.RawMessage `json:"stoppedAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a run's record: %w", err)
	}
	for _, older := range []struct {
		value json.RawMessage
		into  *int64
	}{
		{read.StartedAt, &read.StartedAtMs}, {read.AliveAt, &read.AliveAtMs}, {read.StoppedAt, &read.StoppedAtMs},
	} {
		if len(older.value) > 0 && *older.into == 0 {
			if err := strictjson.Unmarshal(older.value, older.into); err != nil {
				return fmt.Errorf("read a run's record's older time: %w", err)
			}
		}
	}
	*record = runRecord(read.written)
	return nil
}

// runMark is this run's record, kept while it runs and marked stopped when it stops cleanly.
type runMark struct {
	root *os.Root
	// name is the record's file's name in root.
	name    string
	clock   clock.Clock
	logger  *slog.Logger
	record  runRecord
	failing slogx.Failing
}

// beginRun says what the last run in folder left behind, then starts this run's record there and
// sends a crash's stacks to folder's crash file: a crash this run left in it, the version and times of
// a run that did not stop cleanly, and a version that changed since. It returns this run's mark, which
// keepAlive refreshes and stopped marks; nil, with the failure logged, when folder cannot be used, or
// when there is no folder, an instance with no directory.
func beginRun(
	ctx context.Context, folder, version, kind string, clk clock.Clock, logger *slog.Logger,
) *runMark {
	if folder == "" {
		return nil
	}
	if err := os.MkdirAll(folder, 0o700); err != nil {
		logger.WarnContext(ctx, "could not keep the run's record", slogx.EventKey, "runRecordKeepFailed", "err", err)
		return nil
	}
	root, err := os.OpenRoot(folder) //nolint:forbidigo // the instance's own log folder, no media root
	if err != nil {
		logger.WarnContext(ctx, "could not keep the run's record", slogx.EventKey, "runRecordKeepFailed", "err", err)
		return nil
	}
	crashFile, recordFile := crashFilePrefix+kind+".txt", runRecordFilePrefix+kind+".json"
	sayLastCrash(ctx, root, crashFile, logger)
	sayLastRun(ctx, root, recordFile, version, logger)
	catchCrashes(ctx, root, crashFile, logger)
	now := clk.Now().UnixMilli()
	mark := &runMark{
		root: root, name: recordFile, clock: clk, logger: logger,
		record: runRecord{Version: version, StartedAtMs: now, AliveAtMs: now, ServiceKind: kind},
	}
	if err = mark.write(); err != nil {
		logger.WarnContext(ctx, "could not keep the run's record", slogx.EventKey, "runRecordKeepFailed", "err", err)
	}
	return mark
}

// sayLastCrash logs the crash the last run left in root's crashFile, if any, then empties the file
// so it is said once.
func sayLastCrash(ctx context.Context, root *os.Root, crashFile string, logger *slog.Logger) {
	file, err := root.Open(crashFile)
	if errors.Is(err, fs.ErrNotExist) {
		return
	}
	if err != nil {
		logger.WarnContext(ctx, "could not read the last run's crash", slogx.EventKey, "lastRunCrashReadFailed", "err",
			err)
		return
	}
	defer func() { _ = file.Close() }() //nolint:errcheck // read only
	info, err := file.Stat()
	if err != nil {
		logger.WarnContext(ctx, "could not read the last run's crash", slogx.EventKey, "lastRunCrashReadFailed", "err",
			err)
		return
	}
	head := make([]byte, crashSaidMostBytes)
	read, err := io.ReadFull(file, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) && !errors.Is(err, io.EOF) {
		logger.WarnContext(ctx, "could not read the last run's crash", slogx.EventKey, "lastRunCrashReadFailed", "err",
			err)
		return
	}
	if read == 0 {
		return
	}
	logger.ErrorContext(ctx, "the last run crashed", slogx.EventKey, eventLastRunCrashed,
		"crashedAt", info.ModTime().UTC(), "crashBytes", info.Size(), "crash", string(head[:read]))
	if err = atomics.Replace(root, crashFile, nil, 0o600); err != nil {
		logger.WarnContext(ctx, "could not set the last run's crash aside",
			slogx.EventKey, "lastRunCrashSetAsideFailed", "err", err)
	}
}

// sayLastRun logs what the last run's record, root's recordFile, says: that it did not stop cleanly, and that its
// version was not this one.
func sayLastRun(ctx context.Context, root *os.Root, recordFile, version string, logger *slog.Logger) {
	data, err := root.ReadFile(recordFile)
	if errors.Is(err, fs.ErrNotExist) {
		return
	}
	var last runRecord
	if err == nil {
		err = strictjson.Unmarshal(data, &last)
	}
	if err != nil {
		logger.WarnContext(ctx, "could not read the last run's record", slogx.EventKey, "lastRunRecordReadFailed",
			"err", err)
		return
	}
	if !last.IsStopped {
		logger.WarnContext(ctx, "the last run did not stop cleanly", slogx.EventKey, eventLastRunNotStopped,
			"lastVersion", last.Version, "lastStartedAt", time.UnixMilli(last.StartedAtMs).UTC(),
			"lastAliveAt", time.UnixMilli(last.AliveAtMs).UTC())
	}
	if last.Version != version {
		logger.InfoContext(ctx, "the version changed since the last run", slogx.EventKey, eventVersionChanged,
			"previousVersion", last.Version, "version", version)
	}
}

// catchCrashes sends the runtime's fatal errors to root's crashFile as well as standard error.
func catchCrashes(ctx context.Context, root *os.Root, crashFile string, logger *slog.Logger) {
	file, err := root.OpenFile(crashFile, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		logger.WarnContext(ctx, "could not keep a crash's stacks", slogx.EventKey, "crashStacksKeepFailed", "err", err)
		return
	}
	// SetCrashOutput keeps its own duplicate of the file, so this one closes.
	err = errors.Join(debug.SetCrashOutput(file, debug.CrashOptions{}), file.Close())
	if err != nil {
		logger.WarnContext(ctx, "could not keep a crash's stacks", slogx.EventKey, "crashStacksKeepFailed", "err", err)
	}
}

// write writes the run's record whole.
func (mark *runMark) write() error {
	data, err := json.Marshal(mark.record)
	if err != nil {
		return fmt.Errorf("the run's record: %w", err)
	}
	return atomics.Replace(mark.root, mark.name, data, 0o600)
}

// keepAlive refreshes the run's record's alive time each aliveEvery until ctx ends.
func (mark *runMark) keepAlive(ctx context.Context) {
	if mark == nil {
		return
	}
	timer := mark.clock.NewTimer(aliveEvery)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C():
		}
		now := mark.clock.Now()
		mark.record.AliveAtMs = now.UnixMilli()
		if err := mark.write(); err != nil {
			if isSaid, attributes := mark.failing.Fail(now); isSaid {
				mark.logger.WarnContext(ctx, "could not say in the run's record that it is alive",
					append([]any{slogx.EventKey, "runAliveWriteFailing"}, append([]any{"err", err},
						attributes...)...)...)
			}
		} else if isEnded, attributes := mark.failing.Succeed(now); isEnded {
			mark.logger.InfoContext(ctx, "says in the run's record that it is alive again",
				append([]any{slogx.EventKey, "runAliveWriteRecovered"}, attributes...)...)
		}
		timer.Reset(aliveEvery)
	}
}

// stopped marks the run's record stopped cleanly, and closes it.
func (mark *runMark) stopped(ctx context.Context) {
	if mark == nil {
		return
	}
	now := mark.clock.Now().UnixMilli()
	mark.record.AliveAtMs, mark.record.StoppedAtMs, mark.record.IsStopped = now, now, true
	if err := errors.Join(mark.write(), mark.root.Close()); err != nil {
		mark.logger.WarnContext(ctx, "could not mark the run's record stopped",
			slogx.EventKey, "runRecordStopFailed", "err", err)
	}
}

// keepRunRecord begins this run's record in the instance's recent log folder, keeps it alive while ctx
// runs, and returns what marks it stopped, which a clean stop calls (beginRun).
func keepRunRecord(ctx context.Context, instance Instance, kind instanceKind, logger *slog.Logger) func() {
	mark := beginRun(ctx, instance.recentLogFolder(), version, string(kind), clock.System{}, logger)
	aliveCtx, cancel := context.WithCancel(ctx)
	done := make(chan struct{})
	guard.Go(ctx, logger, "runRecord", func() {
		defer close(done)
		guard.Loop(aliveCtx, logger, clock.System{}, "runRecord", mark.keepAlive)
	})
	return func() {
		cancel()
		<-done
		mark.stopped(context.WithoutCancel(ctx))
	}
}

// withFrontDoorErrorLog is server, the core's HTTP or HTTPS one, with its error log on the process's:
// what net/http says of a connection it could not serve (a handshake that failed, a handler's panic,
// an accept that failed) is logged at warn, where before it went to standard error alone.
func withFrontDoorErrorLog(server *http.Server, logger *slog.Logger) *http.Server {
	server.ErrorLog = slog.NewLogLogger(logger.With(slogx.EventKey, eventFrontDoorError).Handler(), slog.LevelWarn)
	return server
}
