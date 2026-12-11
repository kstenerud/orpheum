// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"path/filepath"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// panickingAt is captured with its logger panicking at the first line of event, where the code that
// logs it stands: a stray panic in the request that logs it.
func panickingAt(captured capturedLog, event string) capturedLog {
	captured.logger = slog.New(testutil.NewPanickingOnce(captured.logger.Handler(), event))
	return captured
}

// A request to the core's API that panics fails alone: it is answered as the API answers a panic, an
// internal error, and logged under the front door's name, the core going on (D678; the owner,
// 2026-12-11: a stray panic must not bring the server down).
func TestServe_ARequestThatPanicsIsAnsweredAsAnInternalErrorAndLogged(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	// The line saying a session was not accepted, which the request logs, panics.
	captured := panickingAt(newCapturedLog(eventReady), "sessionRefused")
	server := startServing(t, config, captured, eventReady, nil)
	defer func() { _ = server.stop() }() //nolint:errcheck // the test's own stop
	answer := requestAPI(t, http.MethodGet, server.baseURL+"/me", "not-a-session-the-core-issued", nil)
	if answer.status != http.StatusInternalServerError || !strings.Contains(answer.body, `"internal error"`) {
		t.Errorf("the request that panicked was answered %d %s; want the API's internal error",
			answer.status, answer.body)
	}
	line := testutil.LineWith(t, captured.String(), "requestPanicked")
	if !strings.Contains(line, `"server":"http"`) || !strings.Contains(line, "a stray panic at sessionRefused") {
		t.Errorf("the panic's line = %s; want it under the front door's name, with its value", line)
	}
	if health := requestAPI(t, http.MethodGet, server.baseURL+"/health", "", nil); health.status != http.StatusOK {
		t.Errorf("after the panic the core answered its health %d; want it still serving", health.status)
	}
}

// A request on the nodes' channel that panics fails alone: it is answered with a bare internal error
// and logged under the channel's name, the core going on (D678).
func TestServe_ARequestOnTheNodesChannelThatPanicsIsAnsweredAndLogged(t *testing.T) {
	t.Parallel()
	config, _ := testConfig(t)
	// The line saying a request came without the socket's key, which the channel logs, panics.
	captured := panickingAt(newCapturedLog(eventReady), "socketKeyRefused")
	server := startServing(t, config, captured, eventReady, nil)
	defer func() { _ = server.stop() }() //nolint:errcheck // the test's own stop
	socket := filepath.Join(config.Instance.RunDir, coreSocketName)
	client := &http.Client{Transport: &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "unix", socket)
		},
	}}
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, "http://node-channel/", http.NoBody)
	if err != nil {
		t.Fatal(err)
	}
	answer, err := client.Do(request)
	if err != nil {
		t.Fatalf("the request without the socket's key that panicked was not answered: %v", err)
	}
	defer func() { _ = answer.Body.Close() }() //nolint:errcheck // read to the end below
	body, err := io.ReadAll(answer.Body)
	if err != nil {
		t.Fatal(err)
	}
	if answer.StatusCode != http.StatusInternalServerError || !strings.Contains(string(body), "internal error") {
		t.Errorf("the request that panicked was answered %d %s; want a bare internal error", answer.StatusCode, body)
	}
	line := testutil.LineWith(t, captured.String(), "requestPanicked")
	if !strings.Contains(line, `"server":"nodeChannel"`) ||
		!strings.Contains(line, "a stray panic at socketKeyRefused") {
		t.Errorf("the panic's line = %s; want it under the nodes' channel's name, with its value", line)
	}
}
