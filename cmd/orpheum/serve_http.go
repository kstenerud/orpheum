// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/pprof"
	"os"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/webclient"
	"github.com/kstenerud/orpheum/internal/platform/build"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// mountDebug serves pprof on the API's mux when the shouldServeDebugPprof setting says so, and only on a
// loopback listener (cut-a §2a, D91). It reads the settings once, at start. Metrics are a setting
// too and not built yet; the log says so.
func mountDebug(
	ctx context.Context, mux *http.ServeMux, config Config, settingsService *settings.Service, logger *slog.Logger,
) error {
	shouldServePprof, err := settingsService.Bool(ctx, settings.ShouldServeDebugPProf)
	if err != nil {
		return err
	}
	shouldServeMetrics, err := settingsService.Bool(ctx, settings.ShouldServeDebugMetrics)
	if err != nil {
		return err
	}
	isLoopbackListen := isLoopback(config.Server.Listen)
	if shouldServePprof && isLoopbackListen {
		mux.HandleFunc("/debug/pprof/", pprof.Index)
		mux.HandleFunc("/debug/pprof/cmdline", pprof.Cmdline)
		mux.HandleFunc("/debug/pprof/profile", pprof.Profile)
		mux.HandleFunc("/debug/pprof/symbol", pprof.Symbol)
		mux.HandleFunc("/debug/pprof/trace", pprof.Trace)
		logger.InfoContext(ctx, "pprof is on", slogx.EventKey, "pprofOn", "path", "/debug/pprof/")
	}
	if (shouldServePprof || shouldServeMetrics) && !isLoopbackListen {
		logger.WarnContext(ctx, "debug endpoints are served only on a loopback listen address; they are off",
			slogx.EventKey, "debugEndpointsOff",
			"listen", config.Server.Listen)
	}
	if shouldServeMetrics && isLoopbackListen {
		logger.WarnContext(ctx,
			"shouldServeDebugMetrics is set, but /metrics is not built yet; nothing is served there",
			slogx.EventKey, "debugMetricsUnbuilt")
	}
	return nil
}

// homeRuleOf is the rule of the house's addresses the config makes, with the networks of the core's
// own interfaces as they are at start; the address at home reaches it from keepAddressAtHome (D452 §1).
func homeRuleOf(config Config) *home.Rule {
	return home.NewRule(config.Server.homeNetworksOf(home.InterfaceNetworks()))
}

// newAPIServer is the API's server, an admin administering from anywhere or, as the server's setting
// shouldAdministerFromAway says, from the addresses the config's home rule holds alone (D297 §6, D452,
// D860), and that rule, which WebRTC judges home by too. It answers whether an asker is compatible with this build,
// and with the web client built into it, from the start (D586 §6).
func newAPIServer(config Config, logger *slog.Logger) (*api.Server, *home.Rule) {
	server := api.NewServer(logger)
	server.ServeCompat(build.This().Version, builtClientSpeaks(webClientFiles()))
	homeRule := homeRuleOf(config)
	server.SetHome(homeRule)
	server.SetThisMachinePort(config.Server.thisMachinePort())
	server.SetAwayPort(config.HTTPS.awayPort())
	return server, homeRule
}

// webClientVariable names a directory holding a built web client that a development build serves in
// place of the one built into it, as the core's own client and as a discovery's loader: the
// cross-release browser test serves a released tag's from it, each side's against this source's other
// (D586 §2). A release reads no environment (environmentLookup), so it serves its own alone.
const webClientVariable = "ORPHEUM_DEV_WEB_CLIENT"

// webClientFiles is the web client this binary serves: the one webClientVariable names, in a
// development build, or else the one built into it; false when it has none.
func webClientFiles() (fs.FS, bool) {
	if directory, isNamed := environmentLookup()(webClientVariable); isNamed && directory != "" {
		return webclient.Built(os.DirFS(directory))
	}
	return webclient.Files()
}

// builtClientSpeaks is what the web client clientFiles speaks that the core states for it: the
// discovery's loader interface its build names. Nil for a binary built without the client,
// hasClient false, or a client naming none.
func builtClientSpeaks(clientFiles fs.FS, hasClient bool) compat.Speaks {
	if !hasClient {
		return nil
	}
	major, isNamed := compat.LoaderMajor(clientFiles)
	if !isNamed {
		return nil
	}
	return compat.Speaks{compat.BoundaryLoader: compat.RangeOf(major, major)}
}

// serveClient serves the built web client, clientFiles, at "/", and has every API answer name its
// script, so a page left open across an update reloads itself (api.ClientScriptHeader), and its
// manifest signed, which a discovery's loader checks before it runs it (D308 §6); a binary built
// without the client, hasClient false, serves the placeholder and names none.
func serveClient(server *api.Server, clientFiles fs.FS, hasClient bool) error {
	if hasClient {
		server.SetClientScript(webclient.ScriptName(clientFiles))
		manifest, err := webclient.ManifestOf(clientFiles, thisBuild().Version)
		if err != nil {
			return err
		}
		server.SetClientManifest(manifest)
		page, err := fs.ReadFile(clientFiles, "index.html")
		if err != nil {
			return fmt.Errorf("read the client's page: %w", err)
		}
		server.SetClientPage(page) // which the start request carries (D723 §1)
	}
	server.Mux().Handle("/", webclient.Handler(clientFiles, api.Prefix))
	return nil
}
