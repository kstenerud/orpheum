// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"errors"
	"net/http"
	"testing"
)

// A request over WebRTC names no page it came from, its Host and Origin never believed (the security
// audit's A1): its link is made at the server's public name, and where it has none the link is
// refused, saying why, not made at an origin that is none (the owner, 2026-12-21).
func TestLinkOrigin_ARequestNamingNoPageIsMadeAtThePublicNameElseRefused(t *testing.T) {
	t.Parallel()
	overWebRTC := PageOrigin{pageOrigin: "http://"} // Resolve's, for a request of no Host
	server := &Server{}
	got, err := server.linkOrigin(&Dependencies{System: System{PublicName: "media.example"}}, overWebRTC)
	if err != nil || got != "https://media.example" {
		t.Errorf("with a public name, the link's origin is %q, %v; want https://media.example", got, err)
	}
	got, err = server.linkOrigin(&Dependencies{}, overWebRTC)
	var refused *Error
	if !errors.As(err, &refused) || refused.GetStatus() != http.StatusConflict ||
		refused.ErrorBody.Error.Code != CodeConflict {
		t.Errorf("with no public name, the link's origin is %q, %v; want refused as a conflict", got, err)
	}
	asked := PageOrigin{pageOrigin: "https://page.example"}
	if got, err = server.linkOrigin(&Dependencies{System: System{PublicName: "media.example"}}, asked); err != nil ||
		got != "https://page.example" {
		t.Errorf("asked from a page, the link's origin is %q, %v; want the page's, https://page.example", got, err)
	}
}
