// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/discovery/proof"
)

// PageOrigin is the origin of the page that asks for a link to be made, as its request says: the
// Origin header a browser sends, else the scheme and host it reached the server by. A link is made
// at the discovery's client while one has claimed the server, else at this origin (linkOrigin;
// D776 §1).
type PageOrigin struct {
	pageOrigin string
}

// Resolve records the asking page's origin.
func (origin *PageOrigin) Resolve(ctx huma.Context) []error {
	if named := ctx.Header("Origin"); named != "" && named != "null" {
		origin.pageOrigin = named
		return nil
	}
	origin.pageOrigin = "http://" + ctx.Host()
	if ctx.TLS() != nil {
		origin.pageOrigin = "https://" + ctx.Host()
	}
	return nil
}

// linkOrigin is the origin a new link is made at: the discovery's client while one has claimed the
// server, so the link leads there from anywhere (the protocol's §3.1), else the asking page's (D776
// §1). A request over WebRTC names no page origin, whose headers saying where it came from are never
// believed (the security audit's A1): its link is made at the server's public name, and with none it
// is refused, saying so (the owner, 2026-12-21). Every link is its origin: the link's secret is bound
// to it (D776 §9, §12). A test names the client origin in place of the discovery's, as it does for
// crossOrigin.
func (server *Server) linkOrigin(dependencies *Dependencies, asking PageOrigin) (string, error) {
	if named := server.namedClientOrigin.Load(); named != nil {
		return *named, nil
	}
	if dependencies.Discovery != nil {
		if status := dependencies.Discovery.Status(); status.IsPublished() && status.ClientOrigin != "" {
			if canonical, err := proof.CanonicalOrigin(status.ClientOrigin); err == nil {
				return canonical, nil
			}
		}
	}
	if canonical, err := proof.CanonicalOrigin(asking.pageOrigin); err == nil {
		return canonical, nil
	}
	if name := dependencies.System.PublicName; name != "" {
		if canonical, err := proof.CanonicalOrigin("https://" + name); err == nil {
			return canonical, nil
		}
	}
	return "", noLinkOrigin()
}

// noLinkOrigin is a link asked for where the server has no origin to make it at: no discovery has
// claimed it, it has no public name, and the request named no page it came from.
func noLinkOrigin() *Error {
	return newError(http.StatusConflict, CodeConflict,
		"this server has no address to make a link at: no discovery has claimed it and it has no public "+
			"name (https.domain); make the link from a page at the server's own address")
}
