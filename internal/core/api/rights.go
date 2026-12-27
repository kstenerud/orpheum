// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/auth"
)

// The rights a device has, as who is signed in lists them: the web decides what it offers from the
// list alone (D871 §12). Each is worked out at each request, and none is a role's capability (D130).
const (
	// RightBrowse is reading the library, which a Watch Together guest's seat masks out on every
	// device of theirs, from their joining until the session ends for them, and a host's keeps.
	RightBrowse = "browse"
	// RightSignOut is signing out, which every person signed in has, and a guest by link never.
	RightSignOut = "signOut"
	// RightAdminister is administering: an admin's, from home, or from away while
	// shouldAdministerFromAway is on (administersHere).
	RightAdminister = "administer"
)

// rightsOf is the rights principal has on the device it signed in on, where the request came from.
func (server *Server) rightsOf(ctx context.Context, dependencies *Dependencies, principal auth.Principal) []string {
	rights := []string{RightSignOut}
	if !isBrowsingMasked(dependencies, principal) {
		rights = append(rights, RightBrowse)
	}
	if server.administersHere(ctx, principal) {
		rights = append(rights, RightAdminister)
	}
	return rights
}

// isBrowsingMasked is whether principal's browsing is masked out: they are a Watch Together guest
// signed in (D871 §12).
func isBrowsingMasked(dependencies *Dependencies, principal auth.Principal) bool {
	return dependencies.Together.IsGuestIn(principal.UserID)
}

// requireBrowsing is requireSignedIn for a read of the library, refused while the person's browsing
// is masked out (D871 §12).
func (server *Server) requireBrowsing(
	ctx context.Context, authorization string,
) (*Dependencies, auth.Principal, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, auth.Principal{}, err
	}
	if isBrowsingMasked(dependencies, principal) {
		return nil, auth.Principal{}, errBrowsingMasked
	}
	return dependencies, principal, nil
}

// errBrowsingMasked is a read of the library by a Watch Together guest signed in.
var errBrowsingMasked = newError(http.StatusForbidden, CodeBrowsingMasked,
	"a Watch Together guest reads no library until the session ends for them")
