// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"errors"
	"net/http"

	"github.com/kstenerud/orpheum/internal/core/auth"
)

// wrongLink is how every request for a link is refused, a wrong secret and one from an address that
// waits alike: 404, with nothing to say which it was (D778 §1).
func wrongLink() *Error {
	return newError(http.StatusNotFound, CodeNotFound,
		"this link doesn't work; it may have expired: ask whoever sent it for a new one")
}

// linkWaits is the refusal for a request for a link from an address that gave a wrong secret less
// than auth.LinkWait ago, which is answered before its secret is read, or nil when it does not wait
// (D778 §1).
func linkWaits(dependencies *Dependencies, address string) error {
	if dependencies.Auth.LinkFailures().IsWaiting(address) {
		return wrongLink()
	}
	return nil
}

// linkSecretRefused counts a wrong secret for a link from address, so the address waits, and is its
// refusal (D778 §1). Nothing is logged of it: a flood of them would flood the log, and the Network
// page shows the core's count.
func linkSecretRefused(dependencies *Dependencies, address string) error {
	dependencies.Auth.LinkFailures().Fail(address)
	return wrongLink()
}

// isWrongLinkSecret is whether err is auth's refusal of a secret no live link of the core's has: not
// one whose link was used, which its holder is told to sign in by.
func isWrongLinkSecret(err error) bool {
	return errors.Is(err, auth.ErrBadInvitation) && !errors.Is(err, auth.ErrLinkUsed)
}
