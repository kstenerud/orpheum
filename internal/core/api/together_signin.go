// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// signedInBy is the person a Watch Together join or device is signed in as, and their device, by its
// session token: nil for none, or for one lapsed or ended, which joins as nobody, as the link allows.
// A guest receiver is its person's only on its cast's socket, by that cast's credential: a join by a
// link takes it for nobody (isGuestTaken false; D465 §2).
// A token that could not be checked is the server's failure: taken for nobody, the session would not
// have followed its person (D267 §2), and nothing said why (the M4 closing audit, 2026-10-08).
// The sign-in's isGuestReceiver says whether it is a guest receiver's, for the log
// (proposals-2026-12-02 E5).
func signedInBy(
	ctx context.Context, dependencies *Dependencies, token string, isGuestTaken bool,
) (signedIn *together.SignedIn, isGuestReceiver bool, err error) {
	if token == "" {
		return nil, false, nil // no sign-in is no error
	}
	principal, err := dependencies.Auth.Authenticate(ctx, token)
	switch {
	case err == nil && principal.IsGuestReceiver() && !isGuestTaken:
		return nil, false, nil // a guest receiver joins by a link as nobody
	case err == nil:
		return &together.SignedIn{
			Person:   together.Person{UserID: principal.UserID, Name: principal.Name},
			DeviceID: principal.DeviceID,
		}, principal.IsGuestReceiver(), nil
	case errors.Is(err, auth.ErrNotAuthenticated):
		return nil, false, nil // a lapsed sign-in joins as nobody
	}
	return nil, false, fmt.Errorf("check a session token: %w", err)
}

// signedInAttributes name, for a Watch Together log line, the person a join or a device is signed in
// as: their userId, or nothing for nobody (proposals-2026-12-02 E5).
func signedInAttributes(signedIn *together.SignedIn) []any {
	if signedIn == nil {
		return nil
	}
	return []any{logKeyUserID, signedIn.UserID}
}

// refusalAttributes are a Watch Together log line's attributes, after its event, for a join or a take
// back by someone signed in as signedIn, or nobody, refused for err (D870).
func refusalAttributes(err error, signedIn *together.SignedIn) []any {
	return append([]any{"err", err}, signedInAttributes(signedIn)...)
}
