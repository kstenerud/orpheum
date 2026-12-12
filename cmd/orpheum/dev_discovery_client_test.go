// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build dev

package main

import (
	"bufio"
	"context"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// devDiscoveryRun is a started `orpheum dev discovery`: the address it says it serves at, "" when it
// ended before serving, its stderr then, and the wait for its end.
type devDiscoveryRun struct {
	base, stderr string
	wait         func() int
}

// startedDevDiscovery runs `orpheum dev discovery` until its context ends.
func startedDevDiscovery(ctx context.Context, t *testing.T) devDiscoveryRun {
	t.Helper()
	failures := &testutil.Log{}
	return startedDevDiscoveryIn(ctx, t, t.TempDir(), failures, failures.String)
}

// startedDevDiscoveryIn runs `orpheum dev discovery` until its context ends, its record kept in state
// and its stderr written to stderr, which said reads.
func startedDevDiscoveryIn(
	ctx context.Context, t *testing.T, state string, stderr io.Writer, said func() string,
) devDiscoveryRun {
	t.Helper()
	out, written := io.Pipe()
	ended := make(chan int, 1)
	go func() {
		code := commandDevDiscovery(ctx, invocation{
			arguments: []string{"--listen", "127.0.0.1:0", "--state", state},
			stdout:    written, stderr: stderr,
		})
		_ = written.Close() //nolint:errcheck // a pipe's close
		ended <- code
	}()
	line, _ := bufio.NewReader(out).ReadString('\n') //nolint:errcheck // EOF: it ended unserving
	wait := func() int { return <-ended }
	base, isServing := strings.CutPrefix(strings.TrimSpace(line), "serving the discovery at ")
	if !isServing {
		code := wait()
		return devDiscoveryRun{stderr: said(), wait: func() int { return code }}
	}
	go func() { _, _ = io.Copy(io.Discard, out) }() //nolint:errcheck // what it says after
	return devDiscoveryRun{base: base, wait: wait}
}

// The development discovery serves the web client the environment names, as the core does, so the
// cross-release browser test can run a released tag's loader against this source's core (D586 §2).
// Not parallel: it sets the environment.
func TestDevDiscovery_ServesTheWebClientTheEnvironmentNames(t *testing.T) {
	released := t.TempDir()
	page := "<!doctype html><html><head></head><body><p>the released loader</p></body></html>"
	if err := os.WriteFile(filepath.Join(released, "index.html"), []byte(page), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv(webClientVariable, released)
	ctx, stop := context.WithCancel(t.Context())
	run := startedDevDiscovery(ctx, t)
	base, stderr, wait := run.base, run.stderr, run.wait
	if base == "" {
		t.Fatalf("the development discovery did not serve: %s", stderr)
	}
	defer func() {
		stop()
		wait()
	}()
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, base+"/", http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	answer, err := (&http.Client{}).Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer answer.Body.Close() //nolint:errcheck // a read body's close
	served, err := io.ReadAll(answer.Body)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(served), "the released loader") {
		t.Errorf("the development discovery served another client than %s names:\n%s", webClientVariable, served)
	}
}

// A development discovery with no client to serve says the environment's directory may be why, as
// well as the build. Not parallel: it sets the environment.
func TestDevDiscovery_WithNoClientNamesTheEnvironmentsDirectory(t *testing.T) {
	t.Setenv(webClientVariable, t.TempDir())
	ctx, stop := context.WithCancel(t.Context())
	defer stop()
	run := startedDevDiscovery(ctx, t)
	base, stderr, wait := run.base, run.stderr, run.wait
	if base != "" {
		stop()
		wait()
		t.Fatalf("the development discovery served at %s with %s naming a directory holding no client",
			base, webClientVariable)
	}
	if code := wait(); code == exitSuccess {
		t.Errorf("the development discovery with no client ended successfully")
	}
	if !strings.Contains(stderr, webClientVariable) {
		t.Errorf("the failure does not name %s: %q", webClientVariable, stderr)
	}
}

// panickingAtText is a command's stderr that panics once, at the first write holding text, where the
// code that logs it stands, and keeps every other write in log.
type panickingAtText struct {
	log      *testutil.Log
	text     string
	panicked atomic.Bool
}

func (stderr *panickingAtText) Write(written []byte) (int, error) {
	if strings.Contains(string(written), stderr.text) && stderr.panicked.CompareAndSwap(false, true) {
		panic("a stray panic at " + stderr.text)
	}
	return stderr.log.Write(written)
}

// A request to the development discovery that panics fails alone: it is answered an internal error
// and logged under the discovery's server's name, the discovery serving on (D678). The request that
// panics is a core's opening of a session while the record cannot be read, at the line saying so.
// Not parallel: it sets the environment.
func TestDevDiscovery_ARequestThatPanicsIsAnsweredAndLoggedAndTheDiscoveryServesOn(t *testing.T) {
	client, state := t.TempDir(), t.TempDir()
	page := "<!doctype html><html><head></head><body></body></html>"
	if err := os.WriteFile(filepath.Join(client, "index.html"), []byte(page), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv(webClientVariable, client)
	stderr := &panickingAtText{log: &testutil.Log{}, text: "discoveryAnswerFailed"}
	ctx, stop := context.WithCancel(t.Context())
	run := startedDevDiscoveryIn(ctx, t, state, stderr, stderr.log.String)
	if run.base == "" {
		t.Fatalf("the development discovery did not serve: %s", run.stderr)
	}
	defer func() {
		stop()
		run.wait()
	}()
	if err := os.WriteFile(filepath.Join(state, "single.json"), []byte("not a record"), 0o600); err != nil {
		t.Fatal(err)
	}
	openSession := func() int {
		request, err := http.NewRequestWithContext(t.Context(), http.MethodPost,
			run.base+discoveryCoreAPI+discoveryproto.PathSession, strings.NewReader(`{"instanceId":"one"}`))
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set(discoveryproto.ProtocolHeader, "1.0")
		answer, err := (&http.Client{}).Do(request)
		if err != nil {
			t.Fatalf("the request that panicked was not answered: %v", err)
		}
		_ = answer.Body.Close() //nolint:errcheck // an unread body's close
		return answer.StatusCode
	}
	if status := openSession(); status != http.StatusInternalServerError {
		t.Errorf("the request that panicked was answered %d; want an internal error", status)
	}
	stderr.log.AwaitLine(t, "logEvent=requestPanicked", "server=devDiscovery")
	// The discovery serves on: the same call again fails as its unread record fails it, logged this time.
	if status := openSession(); status != http.StatusInternalServerError {
		t.Errorf("the call after the panic was answered %d; want the unread record's failure", status)
	}
	stderr.log.AwaitLine(t, "discoveryAnswerFailed")
}
