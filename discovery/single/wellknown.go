// SPDX-License-Identifier: AGPL-3.0-or-later

package single

import (
	"net/http"
	"slices"

	"github.com/kstenerud/orpheum/discovery/compat"
	"github.com/kstenerud/orpheum/discovery/trust"
)

// WellKnownHandler serves the operator's published directory (Parts.Published) under /.well-known/,
// to be mounted at the issuer's root, through trust.Served: the address document, the root chain, the
// release record and the publisher's chain, each beside its .sig, as `discovery-sign` wrote them.
// With no directory, nothing of it is found. Beside it, at compat.Path, the discovery answers "are we
// compatible?" (D586 §6), whether or not it publishes anything.
func (discovery *Discovery) WellKnownHandler() http.Handler {
	published := http.NotFoundHandler()
	if discovery.parts.Published != "" {
		published = trust.Served(discovery.parts.Published, discovery.parts.Logger)
	}
	mux := http.NewServeMux()
	mux.Handle(compat.Path, compat.Handler(discovery.Compat(), discoveryWords(discovery.parts.Release)))
	mux.Handle("/", published)
	return mux
}

// Compat is what the discovery says of itself to "are we compatible?" (D586 §6): its release and the
// majors of the core's protocol it serves, the ones its handler answers. The loader's interface is
// the web client's, which this package does not know, so the discovery names it not.
func (discovery *Discovery) Compat() compat.Statement {
	return compat.Statement{
		Role: compat.RoleDiscovery, Release: discovery.parts.Release,
		Speaks: compat.Speaks{
			"discovery-core": compat.RangeOf(slices.Min(servedMajors()), slices.Max(servedMajors())),
		},
	}
}

// discoveryWords is what a discovery of release tells a person of each verdict. It names no link to
// recover by: a page reloads itself, and the person who runs the discovery updates it on its server.
func discoveryWords(release string) compat.Words {
	return func(verdict compat.Verdict, asker compat.Role) (said, recovery string) {
		thing := "page"
		switch asker {
		case compat.RoleNative:
			thing = "app"
		case compat.RoleCore:
			thing = "server"
		case compat.RoleUnknown, compat.RoleWebClient, compat.RoleLoader, compat.RoleDiscovery:
		}
		switch verdict {
		case compat.VerdictOK:
			return "This " + thing + " works with this discovery server, which runs " + release + ".", ""
		case compat.VerdictAskerTooOld:
			switch asker {
			case compat.RoleCore:
				return "This server is older than this discovery server can work with. Update it.", ""
			case compat.RoleNative:
				return "This app is older than this discovery server can work with. Update the app.", ""
			case compat.RoleUnknown, compat.RoleWebClient, compat.RoleLoader, compat.RoleDiscovery:
			}
			return "This page is older than this discovery server can work with. Reload it to get the newest.", ""
		case compat.VerdictAnswererTooOld:
			return "This discovery server runs " + release + ", older than this " + thing +
				" works with. Ask the person who runs it to update it.", ""
		case compat.VerdictUnknown:
		}
		return "This discovery server runs " + release + ", and could not tell whether it works with this " +
			thing + ". Reload it, or ask the person who runs the discovery server.", ""
	}
}
