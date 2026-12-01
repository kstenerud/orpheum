// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi_test

import (
	"log/slog"
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/rtcapi/rtcapitest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// secretInPath is a playback token as a path carries it; no log line may hold it.
const secretInPath = "Kq3vT0kenThatAdmitsAFilm" //nolint:gosec // G101: a stand-in a test looks for, no credential

// Each path whose segment is a credential is logged with the credential put out and the file asked
// for kept; any other path is logged as it is.
func TestLoggedPath_PutsOutTheCredentialAndKeepsTheFile(t *testing.T) {
	t.Parallel()
	for path, want := range map[string]string{
		"/api/v1/playback/" + secretInPath:                         "/api/v1/playback/(token)",
		"/api/v1/playback/" + secretInPath + "/report":             "/api/v1/playback/(token)/report",
		"/api/v1/bytes/media/chunks/" + secretInPath + "/v0/c.mp4": "/api/v1/bytes/media/chunks/(token)/v0/c.mp4",
		"/api/v1/bytes/media/direct/" + secretInPath:               "/api/v1/bytes/media/direct/(token)",
		"/api/v1/bytes/media/sub/" + secretInPath + "/a.vtt":       "/api/v1/bytes/media/sub/(token)/a.vtt",
		"/api/v1/bytes/media/g/" + secretInPath + "/master.m3u8":   "/api/v1/bytes/media/g/(grant)/master.m3u8",
		"/api/v1/items/12": "/api/v1/items/12",
		"/api/v1/playback": "/api/v1/playback",
	} {
		if got := rtcapi.LoggedPath(path); got != want {
			t.Errorf("LoggedPath(%q) = %q; want %q", path, got, want)
		}
	}
}

// A request over WebRTC whose path carries a playback token logs its path without the token: a
// panicking handler's line, which names the path at error (the logging audit of 2026-12-01, C2).
func TestChannel_ALoggedPathHoldsNoToken(t *testing.T) {
	t.Parallel()
	log := &testutil.Log{}
	panicking := http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("a handler that fails") })
	server := rtcapi.New(t.Context(), panicking, slog.New(slog.NewTextHandler(log, nil)))
	t.Cleanup(func() { _ = server.Close() }) //nolint:errcheck // the test is over
	link := rtcapitest.Connect(t, server.Answer)
	link.Do(rtcapi.RequestHead{Method: http.MethodGet, Path: "/api/v1/bytes/media/direct/" + secretInPath}, nil)
	line := log.AwaitLine(t, "a request over WebRTC panicked")
	if strings.Contains(line, secretInPath) {
		t.Errorf("the logged line holds the path's token: %s", line)
	}
	if !strings.Contains(line, "path=/api/v1/bytes/media/direct/(token)") {
		t.Errorf("the logged line does not name the path with its token put out: %s", line)
	}
	if !strings.Contains(line, "logEvent=rtcRequestPanicked") {
		t.Errorf("the logged line does not carry its event, rtcRequestPanicked: %s", line)
	}
}
