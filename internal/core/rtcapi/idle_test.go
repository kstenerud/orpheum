// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi_test

import (
	"log/slog"
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/rtcapi/rtcapitest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// idleHarness is a server timed by a fake clock, whose handler holds a request for /wait, saying so on
// entered, until the test closes release.
type idleHarness struct {
	server  *rtcapi.Server
	fake    *clocktest.Fake
	entered <-chan struct{}
	release chan<- struct{}
}

// idleServer is an idleHarness.
func idleServer(t *testing.T) idleHarness {
	t.Helper()
	entered := make(chan struct{}, 1)
	release := make(chan struct{})
	handler := http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.URL.Path == "/wait" {
			entered <- struct{}{}
			select {
			case <-release:
			case <-request.Context().Done():
			}
		}
		writer.WriteHeader(http.StatusNoContent)
	})
	server := rtcapi.New(t.Context(), handler, slog.New(slog.DiscardHandler))
	t.Cleanup(func() { _ = server.Close() }) //nolint:errcheck // the test is over
	fake := clocktest.NewFake(time.Unix(1_800_000_000, 0))
	rtcapi.SetClock(server, fake)
	return idleHarness{server: server, fake: fake, entered: entered, release: release}
}

// connectHeld connects a client the server holds, and waits until the server arms its wait to close
// it idle.
func connectHeld(t *testing.T, server *rtcapi.Server, fake *clocktest.Fake) *rtcapitest.Client {
	t.Helper()
	client := rtcapitest.Connect(t, server.Answer, rtcapitest.OnLoopback())
	if verdict := client.Verdict(); verdict != (rtcapi.Verdict{IsHeld: true}) {
		t.Fatalf("verdict %+v; want held", verdict)
	}
	if !fake.AwaitArmed(t.Context(), 1) {
		t.Fatal("the wait to close the connection idle was never armed")
	}
	return client
}

// A connection that makes no request is closed once it has been idle for its bound, and not before,
// so no network holds the core's slots by connecting and sending nothing
// (audit-remote-access-2026-12-31.md §1).
func TestIdle_AConnectionThatMakesNoRequestIsClosedAfterItsBound(t *testing.T) {
	t.Parallel()
	harness := idleServer(t)
	server, fake := harness.server, harness.fake
	client := connectHeld(t, server, fake)
	fake.Advance(rtcapi.IdleClosesAfter - time.Second)
	if !fake.AwaitArmed(t.Context(), 1) || rtcapi.ConnectionCount(server) != 1 {
		t.Fatalf("a connection idle for less than its bound was closed")
	}
	fake.Advance(time.Second)
	if !client.IsClosedWithin(10 * time.Second) {
		t.Fatal("a connection idle for its bound was kept")
	}
	if got := rtcapi.ConnectionCount(server); got != 0 {
		t.Errorf("the core still counts %d connections after closing the idle one", got)
	}
}

// A connection with a request in flight, a film's response or a socket open, is never idle however
// long it lasts; once its last request ends it is idle from then (audit-remote-access-2026-12-31.md §1).
func TestIdle_ARequestInFlightKeepsItsConnectionAndItsEndStartsTheBound(t *testing.T) {
	t.Parallel()
	harness := idleServer(t)
	server, fake := harness.server, harness.fake
	client := connectHeld(t, server, fake)
	waiting := client.Begin(rtcapi.RequestHead{Method: http.MethodGet, Path: "/wait"}, true)
	testutil.Receive(t, harness.entered, "the request reaching the handler")
	fake.Advance(2 * rtcapi.IdleClosesAfter)
	if !fake.AwaitArmed(t.Context(), 1) || rtcapi.ConnectionCount(server) != 1 {
		t.Fatal("a connection with a request in flight was closed as idle")
	}
	close(harness.release)
	if !waiting.IsAnsweredWithin(10 * time.Second) {
		t.Fatal("the request was not answered")
	}
	awaitNoneInFlight(t, server)
	fake.Advance(rtcapi.IdleClosesAfter)
	if !client.IsClosedWithin(10 * time.Second) {
		t.Fatal("a connection idle for its bound since its last request ended was kept")
	}
}

// awaitNoneInFlight waits, ten seconds at most, until the server serves no request: a response
// arrives before its request's end is counted.
func awaitNoneInFlight(t *testing.T, server *rtcapi.Server) {
	t.Helper()
	giveUp := time.NewTimer(10 * time.Second)
	defer giveUp.Stop()
	look := time.NewTicker(10 * time.Millisecond)
	defer look.Stop()
	for rtcapi.RequestsInFlight(server) > 0 {
		select {
		case <-giveUp.C:
			t.Fatalf("the server still serves %d requests", rtcapi.RequestsInFlight(server))
		case <-look.C:
		}
	}
}
