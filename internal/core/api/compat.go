// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"maps"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/discoveryproto"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// apiMajor is the API's major version: the v1 of Prefix, and documentVersion.
// TestCompat_TheCoreSpeaksTheAPIItsPrefixNames.
const apiMajor = 1

// ServeCompat answers the one question that never changes, "are we compatible?", at compat.Path
// for a core of release, from the moment the server exists and with no sign-in (D586 §3, §6): what
// the core speaks of the API, its discovery's protocol and Watch Together's, and words for each
// verdict. The client argument is what the web client built into the binary speaks beyond those,
// as its build names it: the discovery's loader interface ("loader"), which a loader asks of before it runs the
// client; nil for a binary built without the client, whose core names no loader interface.
func (server *Server) ServeCompat(release string, client compat.Speaks) {
	statement := compat.Statement{
		Role: compat.RoleCore, Release: release,
		Speaks: compat.Speaks{
			"api":            compat.RangeOf(apiMajor, apiMajor),
			"discovery-core": compat.RangeOf(discoveryproto.ProtocolMajor, discoveryproto.ProtocolMajor),
			"together":       compat.RangeOf(together.ProtocolVersion, together.ProtocolVersion),
		},
	}
	maps.Copy(statement.Speaks, client)
	server.mux.Handle("GET "+compat.Path, compat.Handler(statement, coreWords(release)))
}

// coreWords is what a core of release tells a person of each verdict. It names no link to recover
// by: an asker reloads the page it runs, or updates the app, itself, and the person who runs the
// core updates it on its Update page, which has no address of its own.
func coreWords(release string) compat.Words {
	return func(verdict compat.Verdict, asker compat.Role) (said, recovery string) {
		thing := "page"
		if asker == compat.RoleNative {
			thing = "app"
		}
		switch verdict {
		case compat.VerdictOK:
			return "This " + thing + " works with this server, which runs " + release + ".", ""
		case compat.VerdictAskerTooOld:
			switch asker {
			case compat.RoleNative:
				return "This app is older than this server can work with. Update the app.", ""
			case compat.RoleLoader:
				// A reload brings the same loader back: the discovery that serves it is to be updated.
				return "The site this server was opened through is older than the server can work with, " +
					"and needs updating first. Tell the person who runs your server.", ""
			case compat.RoleWebClient, compat.RoleCore, compat.RoleDiscovery, compat.RoleUnknown:
			}
			return "This page is older than this server can work with. Reload it to get the server's own.", ""
		case compat.VerdictAnswererTooOld:
			return "This server runs " + release + ", older than this " + thing +
				" works with. Ask the person who runs it to update it.", ""
		case compat.VerdictUnknown:
		}
		return "This server runs " + release + ", and could not tell whether it works with this " + thing +
			". Reload it, or ask the person who runs the server.", ""
	}
}
