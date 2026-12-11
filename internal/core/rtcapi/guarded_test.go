// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapi_test

import (
	"context"
	"log/slog"
	"net/http"
	"net/netip"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/rtcapi/rtcapitest"
	"github.com/kstenerud/orpheum/internal/testutil"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// A panic in what a connection's state change runs, on pion's own goroutine, is logged by the
// callback's name and counted, and the core goes on: unguarded, it ended the process.
func TestPionCallbacks_APanicInAConnectionsStateChangeIsLoggedAndTheCoreGoesOn(t *testing.T) {
	t.Parallel()
	var logged testutil.Log
	server := rtcapi.New(t.Context(), http.NotFoundHandler(), slog.New(slog.NewTextHandler(&logged, nil)))
	t.Cleanup(func() { _ = server.Close() }) //nolint:errcheck // the test is over
	server.AcceptAnyRelayedAddress()
	server.SetHome(home.Listed(netip.MustParsePrefix("0.0.0.0/0")))
	before := guard.Recovered()
	rtcapitest.Connect(t, func(ctx context.Context, offer rtcapi.Description) (rtcapi.Description, error) {
		return server.AnswerRelayed(ctx, offer, func(rtcapi.ProvenAtHome) { panic("the connection's state change") })
	}, rtcapitest.OverIPv4(), rtcapitest.OnLoopback())
	logged.AwaitEvent(t, "panicRecovered", "work=rtcConnectionState")
	if guard.Recovered() <= before {
		t.Error("the callback's panic was not counted")
	}
}
