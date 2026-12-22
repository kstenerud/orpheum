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
	mux.Handle(compat.Path, compat.Handler(discovery.Compat(), compat.DiscoveryWords(discovery.parts.Release)))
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
			compat.BoundaryDiscoveryCore: compat.RangeOf(slices.Min(servedMajors()), slices.Max(servedMajors())),
		},
	}
}
