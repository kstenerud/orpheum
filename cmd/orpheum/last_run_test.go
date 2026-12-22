// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// lastRunStart is the fake time a test's runs begin at.
var lastRunStart = time.Date(2026, 12, 1, 7, 0, 0, 0, time.UTC)

// readRunRecord is the run record of kind in folder.
func readRunRecord(t *testing.T, folder, kind string) runRecord {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(folder, runRecordFilePrefix+kind+".json"))
	if err != nil {
		t.Fatal(err)
	}
	var record runRecord
	if err = strictjson.Unmarshal(data, &record); err != nil {
		t.Fatal(err)
	}
	return record
}

// A start says when the run before it did not stop cleanly, with its version, when it started and
// when it was last alive, and when its version was another; after a clean stop of this version it says
// neither (the logging drill of 2026-12-01, reports 12 and 13).
func TestBeginRun_SaysALastRunThatDidNotStopCleanlyAndAChangedVersion(t *testing.T) {
	t.Parallel()
	folder := filepath.Join(t.TempDir(), "log")
	fake := clocktest.NewFake(lastRunStart)
	beginRun(t.Context(), folder, "v0.9.1", "core", fake, slog.New(slog.DiscardHandler))
	fake.Advance(time.Hour)
	captured := newCapturedLog()
	mark := beginRun(t.Context(), folder, "v0.9.2", "core", fake, captured.logger)
	notStopped := testutil.LineWith(t, captured.String(), eventLastRunNotStopped)
	for _, want := range []string{
		`"level":"WARN"`, `"lastVersion":"v0.9.1"`, `"lastStartedAtMs":1796108400000`,
		`"lastAliveAtMs":1796108400000`,
	} {
		if !strings.Contains(notStopped, want) {
			t.Errorf("the line for a run that did not stop does not hold %s: %s", want, notStopped)
		}
	}
	changed := testutil.LineWith(t, captured.String(), eventVersionChanged)
	if !strings.Contains(changed, `"previousVersion":"v0.9.1"`) || !strings.Contains(changed, `"level":"INFO"`) {
		t.Errorf("the version's line does not say the last run's at info: %s", changed)
	}
	mark.stopped(t.Context())
	if record := readRunRecord(t, folder, "core"); !record.IsStopped || record.Version != "v0.9.2" {
		t.Errorf("the record after a clean stop = %+v; want this version, stopped", record)
	}
	again := newCapturedLog()
	beginRun(t.Context(), folder, "v0.9.2", "core", fake, again.logger)
	if lines := testutil.LinesWith(again.String(), eventLastRunNotStopped); len(lines) != 0 {
		t.Errorf("a start after a clean stop says the last run did not stop: %v", lines)
	}
	if lines := testutil.LinesWith(again.String(), eventVersionChanged); len(lines) != 0 {
		t.Errorf("a start of the same version says it changed: %v", lines)
	}
}

// A run's record a run before D783 §7 wrote, its times as startedAt, aliveAt and stoppedAt, still
// reads with those times, and the next write keeps them with their unit alone.
func TestRunRecord_AnOlderRecordsTimesStillRead(t *testing.T) {
	t.Parallel()
	var read runRecord
	older := `{"version":"v0.9.1","startedAt":1,"aliveAt":2,"isStopped":true,"stoppedAt":3,"serviceKind":"core"}`
	if err := strictjson.Unmarshal([]byte(older), &read); err != nil {
		t.Fatalf("read %s: %v", older, err)
	}
	want := runRecord{
		Version: "v0.9.1", StartedAtMs: 1, AliveAtMs: 2, IsStopped: true, StoppedAtMs: 3, ServiceKind: "core",
	}
	if read != want {
		t.Errorf("read %s: %+v; want %+v", older, read, want)
	}
	written, err := json.Marshal(read)
	if err != nil {
		t.Fatal(err)
	}
	if want := `{"version":"v0.9.1","startedAtMs":1,"aliveAtMs":2,"isStopped":true,"stoppedAtMs":3,` +
		`"serviceKind":"core"}`; string(written) != want {
		t.Errorf("written: %s; want %s", written, want)
	}
}

// A run's record says it is alive each minute, so a run that ended without stopping is known to have
// ended within a minute of the time it last said.
func TestKeepAlive_SaysTheRunIsAliveEachMinute(t *testing.T) {
	t.Parallel()
	folder := filepath.Join(t.TempDir(), "log")
	fake := clocktest.NewFake(lastRunStart)
	mark := beginRun(t.Context(), folder, "v0.9.2", "node", fake, slog.New(slog.DiscardHandler))
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() {
		defer close(done)
		mark.keepAlive(ctx)
	}()
	for range 2 {
		if !fake.AwaitArmed(t.Context(), 1) {
			t.Fatal("the alive timer was never armed")
		}
		fake.Advance(aliveEvery)
	}
	if !fake.AwaitArmed(t.Context(), 1) {
		t.Fatal("the alive timer was not armed again")
	}
	cancel()
	testutil.Receive(t, done, "the alive timer to stop")
	record := readRunRecord(t, folder, "node")
	if want := lastRunStart.Add(2 * aliveEvery).UnixMilli(); record.AliveAtMs != want || record.IsStopped {
		t.Errorf("the record after two minutes = %+v; want alive at %d, not stopped", record, want)
	}
}

// A crash the last run left is said once at the next start, at error, its head only, and the file it
// was in is the process's alone.
func TestBeginRun_SaysTheLastRunsCrashOnce(t *testing.T) {
	t.Parallel()
	folder := filepath.Join(t.TempDir(), "log")
	if err := os.MkdirAll(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	crash := "panic: a test's crash\n\ngoroutine 1 [running]:\nmain.main()\n" + strings.Repeat("frame\n", 4000)
	crashFile := filepath.Join(folder, crashFilePrefix+"core.txt")
	if err := os.WriteFile(crashFile, []byte(crash), 0o600); err != nil {
		t.Fatal(err)
	}
	fake := clocktest.NewFake(lastRunStart)
	captured := newCapturedLog()
	beginRun(t.Context(), folder, "v0.9.2", "core", fake, captured.logger)
	line := testutil.LineWith(t, captured.String(), eventLastRunCrashed)
	if !strings.Contains(line, `"level":"ERROR"`) || !strings.Contains(line, "panic: a test's crash") ||
		!strings.Contains(line, "main.main()") || !strings.Contains(line, `"crashedAtMs":`) {
		t.Errorf("the crash's line does not say its panic, top frame and when, at error: %s", line)
	}
	if len(line) > crashSaidMostBytes+1024 {
		t.Errorf("the crash's line is %d bytes; want its head, at most about %d", len(line), crashSaidMostBytes)
	}
	info, err := os.Stat(crashFile)
	if err != nil {
		t.Fatal(err)
	}
	if info.Size() != 0 || info.Mode().Perm() != 0o600 {
		t.Errorf("the crash file after the start is %d bytes, mode %v; want empty and 0600", info.Size(), info.Mode())
	}
	again := newCapturedLog()
	beginRun(t.Context(), folder, "v0.9.2", "core", fake, again.logger)
	if lines := testutil.LinesWith(again.String(), eventLastRunCrashed); len(lines) != 0 {
		t.Errorf("a crash was said twice: %v", lines)
	}
}

// The core says at its start how its last run ended and the crash it left, and marks its own run
// stopped as it stops.
func TestServe_SaysHowTheLastRunEndedAndMarksItsOwnStopped(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	folder := config.Instance.recentLogFolder()
	if err := os.MkdirAll(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(folder, runRecordFilePrefix+"core.json"),
		[]byte(`{"version":"v0.0.1","startedAtMs":1,"aliveAtMs":2,"isStopped":false,"serviceKind":"core"}`),
		0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(folder, crashFilePrefix+"core.txt"),
		[]byte("fatal error: a test's crash\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	captured := newCapturedLog(eventReady)
	server := startServing(t, config, captured, eventReady, nil)
	for _, event := range []string{eventLastRunNotStopped, eventLastRunCrashed, eventVersionChanged} {
		testutil.LineWith(t, captured.String(), event)
	}
	if err := server.stop(); err != nil {
		t.Fatal(err)
	}
	if record := readRunRecord(t, folder, "core"); !record.IsStopped || record.Version != version {
		t.Errorf("the core's record after a clean stop = %+v; want this version, stopped", record)
	}
}

// The node says at its start how its last run ended, and marks its own run stopped as it stops.
func TestRunNode_SaysHowTheLastRunEndedAndMarksItsOwnStopped(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	config.Node.ConfinementPolicy = "require"
	folder := config.Instance.recentLogFolder()
	if err := os.MkdirAll(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(folder, runRecordFilePrefix+"node.json"),
		[]byte(`{"version":"v0.0.1","startedAtMs":1,"aliveAtMs":2,"isStopped":false,"serviceKind":"node"}`),
		0o600); err != nil {
		t.Fatal(err)
	}
	locked := nodeSeams{isUnconfined: true, statusEvery: time.Second, mechanismStates: func() []confine.State {
		return []confine.State{{Mechanism: confine.MechanismLandlock, Reason: "not enabled at boot"}}
	}}
	captured := newCapturedLog()
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := runNodeWith(ctx, config, processLog{logger: captured.logger}, locked); err != nil {
		t.Fatal(err)
	}
	testutil.LineWith(t, captured.String(), eventLastRunNotStopped)
	if record := readRunRecord(t, folder, "node"); !record.IsStopped || record.Version != version {
		t.Errorf("the node's record after a clean stop = %+v; want this version, stopped", record)
	}
}

// passingAcceptError is an accept's failure net/http retries, as it does a machine short of descriptors.
type passingAcceptError struct{}

func (passingAcceptError) Error() string   { return "a test's passing accept failure" }
func (passingAcceptError) Timeout() bool   { return false }
func (passingAcceptError) Temporary() bool { return true }

// failingOnceListener fails its first accept with passingAcceptError.
type failingOnceListener struct {
	net.Listener
	hasFailed atomic.Bool
}

func (listener *failingOnceListener) Accept() (net.Conn, error) {
	if !listener.hasFailed.Swap(true) {
		return nil, passingAcceptError{}
	}
	return listener.Listener.Accept()
}

// What the core's HTTP server could not serve is said on its log at warn, not on standard error alone
// (the logging drill of 2026-12-01, report 12).
func TestServe_SaysWhatTheHTTPServerCouldNotServeAtWarn(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	inner, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	captured := newCapturedLog(eventReady)
	server := startServingOn(t, &failingOnceListener{Listener: inner}, config, captured, eventReady, nil)
	defer func() { _ = server.stop() }() //nolint:errcheck // the test's own stop
	line := testutil.LineWith(t, captured.String(), eventFrontDoorError)
	if !strings.Contains(line, `"level":"WARN"`) || !strings.Contains(line, "a test's passing accept failure") {
		t.Errorf("the HTTP server's error line = %s; want the accept's failure at warn", line)
	}
}

// noCertificate is a certificate source with none to serve.
type noCertificate struct{}

func (noCertificate) GetCertificate(*tls.ClientHelloInfo) (*tls.Certificate, error) {
	return nil, errors.New("no certificate in a test")
}

// What the core's HTTPS server could not serve, a handshake that failed, is said on its log at warn.
func TestServeHTTPS_SaysAFailedHandshakeAtWarn(t *testing.T) {
	t.Parallel()
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	config, _ := testConfig(t)
	logged := &testutil.Log{}
	stop := serveHTTPS(t.Context(), config, listener, noCertificate{}, http.NotFoundHandler(),
		slog.New(slog.NewJSONHandler(logged, nil)))
	t.Cleanup(func() { _ = stop() }) //nolint:errcheck // the test's own stop
	connection, err := (&net.Dialer{}).DialContext(t.Context(), "tcp", listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = connection.Close() }() //nolint:errcheck // read to the end below
	if _, err = io.WriteString(connection, "GET / HTTP/1.0\r\n\r\n"); err != nil {
		t.Fatal(err)
	}
	_, _ = io.ReadAll(connection) //nolint:errcheck // the server closes it
	logged.AwaitEvent(t, eventFrontDoorError, `"level":"WARN"`, "TLS handshake error")
}
