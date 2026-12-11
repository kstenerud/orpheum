// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"log/slog"

	"github.com/pion/webrtc/v4"

	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/identity"
	"github.com/kstenerud/orpheum/internal/core/ownrelay"
	"github.com/kstenerud/orpheum/internal/core/turn"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// openOwnRelay is the household's own relay, paired or not, its household named from the core's
// lasting installation id, and its test running until ctx ends (the household relay plan's §5).
func openOwnRelay(ctx context.Context, opened openedServices, logger *slog.Logger) (*ownrelay.Service, error) {
	installation, err := identity.LoadOrMakeInstallation(opened.directories, rand.Reader)
	if err != nil {
		return nil, err
	}
	service, err := ownrelay.New(ctx, ownrelay.Parts{
		Files: opened.directories, Secrets: opened.secrets, Rates: opened.settings, Clock: clock.System{},
		Logger: logger, CoreID: installation,
	})
	if err != nil {
		return nil, err
	}
	guard.Go(ctx, logger, "ownRelay", func() {
		guard.Loop(ctx, logger, clock.System{}, "ownRelay", service.Run)
	})
	return service, nil
}

// withOwnRelay is the heartbeat's `turn`: the household's own relay first, with client credentials,
// while it passes its test, then the core's voice relay (the plan's §5, flow 2).
func withOwnRelay(
	own *ownrelay.Service, voice func(context.Context) []discoveryproto.ICEServer,
) func(context.Context) []discoveryproto.ICEServer {
	return func(ctx context.Context) []discoveryproto.ICEServer {
		var servers []discoveryproto.ICEServer
		if own != nil {
			servers = foundServers(own.ForClients(ctx))
		}
		return append(servers, voice(ctx)...)
	}
}

// foundServers are ICE servers as the discovery hands them to the devices it finds the core for.
func foundServers(servers []turn.ICEServer) []discoveryproto.ICEServer {
	found := make([]discoveryproto.ICEServer, 0, len(servers))
	for _, server := range servers {
		found = append(found, discoveryproto.ICEServer{
			URLs: server.URLs, Username: server.Credentials.Username, Credential: server.Credentials.Password,
		})
	}
	return found
}

// ownRelayForCore is the own relay as the core gathers its own candidates through it, with the
// core's credential, added by the core itself and never taken from a discovery (§5, flow 2); none
// while it is unpaired or failing its test.
func ownRelayForCore(ctx context.Context, own *ownrelay.Service) []webrtc.ICEServer {
	if own == nil {
		return nil
	}
	var servers []webrtc.ICEServer
	for _, server := range own.ForCore(ctx) {
		servers = append(servers, webrtc.ICEServer{
			URLs: server.URLs, Username: server.Credentials.Username, Credential: server.Credentials.Password,
		})
	}
	return servers
}
