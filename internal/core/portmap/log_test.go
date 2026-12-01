// SPDX-License-Identifier: AGPL-3.0-or-later

package portmap

import (
	"errors"
	"log/slog"
	"net/netip"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// loggedService is a service asking router, whose log, at debug, is log.
func loggedService(
	t *testing.T, router *fakeRouter, log *testutil.Log, change func(*Parts),
) (*Service, *clocktest.Fake) {
	t.Helper()
	clock := clocktest.NewFake(time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC))
	isWanted := true
	parts := router.parts(clock, &isWanted)
	parts.Logger = slog.New(slog.NewTextHandler(log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	if change != nil {
		change(&parts)
	}
	service, err := New(parts)
	if err != nil {
		t.Fatal(err)
	}
	return service, clock
}

// A mapping is said at info as the router opens it, and its renewal, which changes nothing, only at
// debug: every renewal said the same line at info (the logging audit of 2026-12-01, B3).
func TestStep_SaysAMappingAtInfoOnlyWhenItChanges(t *testing.T) {
	t.Parallel()
	log := &testutil.Log{}
	service, clock := loggedService(t, startRouter(t, speaksPCP), log, nil)
	service.step(t.Context())
	log.AwaitEvent(t, "portMappingOpened", "level=INFO", "method=pcp")
	clock.Advance(31 * time.Minute)
	service.step(t.Context())
	log.AwaitEvent(t, "portMappingRenewed", "level=DEBUG", "method=pcp")
	if opened := testutil.LinesWith(log.String(), "portMappingOpened"); len(opened) != 1 {
		t.Errorf("the mapping was said opened %d times; want once, as it was made:\n%s", len(opened), log)
	}
}

// A way that keeps failing is said as a lasting failure: as it begins, again an hour on with how often
// it failed, the retries between unsaid, and as it ends, with how long it lasted (slogx.Failing; the
// logging audit of 2026-12-01, B3; once a minute said each 5-minute retry, the drill of the same day).
func TestStep_SaysAWaysLastingFailureAndItsEnd(t *testing.T) {
	t.Parallel()
	log := &testutil.Log{}
	gatewayErr := errors.New("the router is not known")
	service, clock := loggedService(t, startRouter(t, speaksPCP), log, func(parts *Parts) {
		parts.Gateway = func() (netip.Addr, error) {
			if gatewayErr != nil {
				return netip.Addr{}, gatewayErr
			}
			return netip.MustParseAddr("127.0.0.1"), nil
		}
	})
	service.step(t.Context())
	log.AwaitEvent(t, "portMappingWayFailed", "way=IPv4", "router is not known")
	clock.Advance(5 * time.Minute)
	service.step(t.Context())
	if failed := testutil.LinesWith(log.String(), "portMappingWayFailed"); len(failed) != 1 {
		t.Errorf("the way's retry 5 minutes on was said; want only its first failure:\n%s", log)
	}
	clock.Advance(55 * time.Minute)
	service.step(t.Context())
	log.AwaitEvent(t, "portMappingWayFailed", "way=IPv4", "failureCount=3", "failingSince=")
	gatewayErr = nil
	clock.Advance(5 * time.Minute)
	service.step(t.Context())
	log.AwaitEvent(t, "portMappingWayRecovered", "way=IPv4", "failedForMs=3900000", "failureCount=3")
}
