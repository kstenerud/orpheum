// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"log/slog"
	"net"
	"net/netip"
	"reflect"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/relay"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The heartbeat's `turn` keeps the voice relay when no own relay is paired, and hands each server
// with its credential as the discovery passes it on.
func TestWithOwnRelay_KeepsTheVoiceRelayAndHandsCredentialsAsFound(t *testing.T) {
	t.Parallel()
	voice := []discoveryproto.ICEServer{{URLs: []string{"turn:203.0.113.7:3478"}, Username: "u", Credential: "p"}}
	got := withOwnRelay(nil, func(context.Context) []discoveryproto.ICEServer { return voice })(t.Context())
	if !reflect.DeepEqual(got, voice) {
		t.Errorf("with no own relay: %v; want the voice relay %v", got, voice)
	}
	if servers := ownRelayForCore(t.Context(), nil); servers != nil {
		t.Errorf("the core's servers with no own relay: %v", servers)
	}
	found := foundServers([]turn.ICEServer{{
		URLs:        []string{"turn:203.0.113.9:3478?transport=udp"},
		Credentials: turn.Credentials{Username: "n", Password: "w"},
	}})
	want := []discoveryproto.ICEServer{{
		URLs: []string{"turn:203.0.113.9:3478?transport=udp"}, Username: "n", Credential: "w",
	}}
	if !reflect.DeepEqual(found, want) {
		t.Errorf("found = %v; want %v", found, want)
	}
}

// sealedInMemory is the core's sealed secrets as the own relay keeps its secret in them, in memory.
type sealedInMemory struct {
	mutex  sync.Mutex
	values map[secrets.Name]secrets.Value
}

func (sealed *sealedInMemory) Open(_ context.Context, name secrets.Name) (secrets.Value, error) {
	sealed.mutex.Lock()
	defer sealed.mutex.Unlock()
	value, isSet := sealed.values[name]
	if !isSet {
		return secrets.Value{}, secrets.ErrNotSet
	}
	return value, nil
}

func (sealed *sealedInMemory) Set(_ context.Context, name secrets.Name, value secrets.Value, _ *int64) error {
	sealed.mutex.Lock()
	defer sealed.mutex.Unlock()
	sealed.values[name] = value
	return nil
}

// pairedOwnRelay is the core's own relay service paired with a household relay on loopback, its
// test not yet run.
func pairedOwnRelay(t *testing.T) (*ownrelay.Service, *relay.Relay) {
	t.Helper()
	fake := clocktest.NewFake(time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC))
	stateDir := t.TempDir()
	served, err := relay.Start(t.Context(), relay.Config{
		Mode: relay.ModeHousehold, StateDir: stateDir, PublicAddress: net.IPv4(127, 0, 0, 1),
		Listen: "127.0.0.1:0", ListenTLS: "127.0.0.1:0", RelayPortMin: 40000, RelayPortMax: 49999,
	}, relay.Parts{Clock: fake, Logger: slog.New(slog.DiscardHandler), Random: rand.Reader})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = served.Close() }) //nolint:errcheck // the test's end
	directories, err := instancedir.Open(instancedir.PathsIn(t.TempDir()))
	if err != nil {
		t.Fatal(err)
	}
	service, err := ownrelay.New(t.Context(), ownrelay.Parts{
		Files: directories, Secrets: &sealedInMemory{values: map[secrets.Name]secrets.Value{}},
		Rates: settingstest.Seeded(t, storetest.OpenMigrated(t)), Clock: fake,
		Logger: slog.New(slog.DiscardHandler), CoreID: "core-under-test",
		TURNPort: netip.MustParseAddrPort(served.Address().String()).Port(),
	})
	if err != nil {
		t.Fatal(err)
	}
	code, err := relay.IssueCode(stateDir, fake, rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	if err = service.PairWith(t.Context(), served.TLSAddress().String(), code.Code, 1); err != nil {
		t.Fatalf("pair: %v", err)
	}
	return service, served
}

// The heartbeat a core's discovery sends names the household's own relay once it is paired and has
// passed its test, with a client's credential, and nothing of it before (D604; the household relay
// plan's §5, flow 2).
func TestDiscoveryParts_TheHeartbeatNamesTheOwnRelayOnceItPassesItsTest(t *testing.T) {
	t.Parallel()
	var config Config
	var opened openedServices
	opened.reachability = newReachability(config, opened)
	own, served := pairedOwnRelay(t)
	opened.ownRelay = own
	parts := discoveryParts(config, opened, nil, nil, nil, slog.New(slog.DiscardHandler))

	if named := parts.TURN(t.Context()); len(named) != 0 {
		t.Fatalf("before its test the heartbeat names %+v; want nothing", named)
	}
	own.Test(t.Context())
	if standing := own.Standing(); standing.Test != ownrelay.TestPassed {
		t.Fatalf("the relay on loopback did not pass its test: %+v", standing)
	}
	named := parts.TURN(t.Context())
	want := "turn:" + served.Address().String() + "?transport=udp"
	if len(named) != 1 || !slices.Contains(named[0].URLs, want) || named[0].Username == "" ||
		named[0].Credential == "" {
		t.Errorf("after its test the heartbeat names %+v; want the own relay, %s, with a credential", named, want)
	}
}
