// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"net"
	"net/netip"
	"net/url"
	"strconv"

	"github.com/kstenerud/orpheum/internal/core/home"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// setupLinkRoute is the page the first admin is made on: the web app's root, which is the sign-in
// that opens on setting up while no admin exists (web/apps/web/src/sign-in.tsx). There is no route of
// its own.
const setupLinkRoute = "/"

// setupLinkCodeKey is the fragment's key the web app reads the setup code from
// (web/apps/web/src/set-up-link.ts): a fragment, so no server log or proxy ever sees the code (D527 §1.2).
const setupLinkCodeKey = "code"

// setupReach is how a browser at home reaches the core: the HTTP port it takes plain connections on
// and the machine's interfaces, read when asked, which a test replaces.
type setupReach struct {
	port       int
	interfaces func() []home.Interface
	// known is the address at home known to reach the core, learned, set or the deployment's seed, read
	// when asked; nil, or an invalid address, for none (D588 §3).
	known func() netip.Addr
}

// links are the magic links (D527 §1.2) that make the first admin with code: one at the address at
// home when one is known, as the interfaces of a core in a VM are the VM's (D588 §3); else one for each
// private address of this machine; none when the machine has no such address or the port is not known.
func (reach setupReach) links(code string) []string {
	if reach.port <= 0 {
		return nil
	}
	if reach.known != nil {
		if known := reach.known(); known.IsValid() {
			return []string{setupLink(known, reach.port, code)}
		}
	}
	if reach.interfaces == nil {
		return nil
	}
	var links []string
	for _, address := range home.AddressesAtHome(reach.interfaces(), nil) {
		links = append(links, setupLink(address, reach.port, code))
	}
	return links
}

// knowsTheAddressAtHome is whether the links are made at an address at home known to reach the core,
// rather than at the machine's interfaces, which in a VM are the VM's (D588 §3).
func (reach setupReach) knowsTheAddressAtHome() bool {
	return reach.known != nil && reach.known().IsValid()
}

// ifNoLinkOpens is the address in words said beside links made from the machine's interfaces alone:
// they are right on a Linux machine, but a core in a VM (Docker on a Mac) holds the VM's addresses, and
// nothing in the VM tells the two apart, so the person is told the address to fill in (D588 §4). It is
// empty when the links name the address at home known, or there is no port to say.
func (reach setupReach) ifNoLinkOpens(code string) string {
	if reach.port <= 0 || reach.knowsTheAddressAtHome() {
		return ""
	}
	host := "<this machine's address>"
	if reach.port != plainHTTPDefaultPort {
		host += ":" + strconv.Itoa(reach.port)
	}
	return "http://" + host + setupLinkRoute + "#" + setupLinkCodeKey + "=" + url.QueryEscape(code)
}

// setupLink is the address that opens the web app on setting up with code already filled in:
// http://address:port/#code=code, the port left out when it is the scheme's own.
func setupLink(address netip.Addr, port int, code string) string {
	host := address.String()
	if port != plainHTTPDefaultPort {
		host = net.JoinHostPort(host, strconv.Itoa(port))
	}
	link := url.URL{Scheme: "http", Host: host, Path: setupLinkRoute}
	return link.String() + "#" + setupLinkCodeKey + "=" + url.QueryEscape(code)
}

// finishSetupMessage is what each link to finish setting up is said with, on its own short line.
const finishSetupMessage = "to finish setting up, open this link in a browser at home"

// logFinishSetup says each link on a line of its own, at info, after the warning that names them all
// among its fields: a person reading a NAS panel's log for the next step passed the link by inside the
// long warning, which read as an error (the owner's install, 2026-11-20).
func logFinishSetup(ctx context.Context, logger *slog.Logger, links []string) {
	for _, link := range links {
		logger.InfoContext(ctx, finishSetupMessage, slogx.EventKey, "setupLinkShown", "link", link)
	}
}

// ifNoLinkOpensMessage is what the address in words is said with, after the interfaces' links.
const ifNoLinkOpensMessage = "if no link opens (Docker in a VM, as on a Mac), open this instead, " +
	"with this machine's address put in"

// logIfNoLinkOpens says, after links made from the machine's interfaces alone, the address to open in
// words instead (D588 §4); nothing when the links name the address at home known.
func logIfNoLinkOpens(ctx context.Context, logger *slog.Logger, reach setupReach, code string) {
	if address := reach.ifNoLinkOpens(code); address != "" {
		logger.InfoContext(ctx, ifNoLinkOpensMessage, slogx.EventKey, "setupAddressShown", "open", address)
	}
}
