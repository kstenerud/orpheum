// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// webRTCOf is the WebRTC server over server's handler, judging home by homeRule and taking WebRTC at
// home as config says, which server serves offers to. The rule counts the core's own public IPv6
// networks its connections last found as home for a direct request too (D452 §2).
func webRTCOf(
	ctx context.Context, server *api.Server, config Config, homeRule *home.Rule, logger *slog.Logger,
) *rtcapi.Server {
	rtc := newWebRTC(ctx, server.Handler(), config.WebRTC, logger)
	homeRule.CountOwnIPv6Networks(rtc.OwnIPv6Networks)
	rtc.SetHome(homeRule)
	listenForWebRTCAtHome(ctx, rtc, config, logger)
	server.SetRTC(rtc)
	return rtc
}

// keepWebRTCShareCurrent gives the WebRTC server its network's share of connections from its setting
// (webrtcConnectionsPerNetwork, the owner, 2026-10-25), now and at each change; one that cannot
// be read leaves the share as it was, and says so.
func keepWebRTCShareCurrent(
	ctx context.Context, rtc connectionShare, settingsService *settings.Service, logger *slog.Logger,
) {
	if settingsService == nil {
		return
	}
	apply := func(ctx context.Context) error {
		limit, err := settingsService.Int(ctx, settings.WebRTCConnectionsPerNetwork)
		if err != nil {
			return fmt.Errorf("read the WebRTC connections a network may hold: %w", err)
		}
		rtc.SetConnectionsPerNetwork(int(limit))
		return nil
	}
	if err := apply(ctx); err != nil {
		logger.ErrorContext(ctx, "the WebRTC connections a network may hold stay as they were",
			slogx.EventKey, "webrtcNetworkShareKept", "err", err)
	}
	settingsService.OnChange(settings.WebRTCConnectionsPerNetwork, apply)
}

// listenForWebRTCAtHome has the WebRTC server, when the config names a UDP port, take WebRTC there at
// the house's addresses (D300 §1); a port it cannot have is logged, and WebRTC goes on without it.
func listenForWebRTCAtHome(ctx context.Context, rtc *rtcapi.Server, config Config, logger *slog.Logger) {
	if config.WebRTC.UDPPort == 0 {
		return
	}
	if err := rtc.ListenLAN(config.WebRTC.UDPPort, nil); err != nil {
		logger.ErrorContext(ctx, "WebRTC is not taken at home", slogx.EventKey, "webrtcAtHomeOff", "err", err)
		return
	}
	logger.InfoContext(ctx, "taking WebRTC at home", slogx.EventKey, "webRTCAtHomeTaken",
		"udpPort", config.WebRTC.UDPPort)
}

// newWebRTC is the WebRTC server over the API's handler, as this build serves it, holding as many
// connections as config allows (D348): a development build lets a discovery's offers reach the
// machine's own addresses, a release never (relaxForDevelopment).
func newWebRTC(ctx context.Context, handler http.Handler, config WebRTCConfig, logger *slog.Logger) *rtcapi.Server {
	rtc := rtcapi.New(ctx, handler, logger)
	rtc.SetMaxConnections(config.MaxConnections)
	return relaxForDevelopment(rtc)
}
