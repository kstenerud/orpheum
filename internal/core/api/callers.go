// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Who is asking: the bearer token a request carries, what each kind of operation requires of the
// person it names, and how a refusal is said and logged.

// bearerToken takes the credential from an Authorization header. The credential travels in a
// header, never in a URL (D154).
func bearerToken(header string) string {
	token, found := strings.CutPrefix(header, "Bearer ")
	if !found {
		return ""
	}
	return strings.TrimSpace(token)
}

// requireSignedIn authenticates a request's Authorization header and returns the dependencies
// and who signed in, or the error to answer with. A guest receiver's session is refused: it signs
// in for its cast's routes alone (requireSignedInOrGuest; D465 §2).
func (server *Server) requireSignedIn(
	ctx context.Context, authorization string,
) (*Dependencies, auth.Principal, error) {
	dependencies, principal, err := server.requireSignedInOrGuest(ctx, authorization)
	if err != nil {
		return nil, auth.Principal{}, err
	}
	if principal.IsGuestReceiver() {
		return nil, auth.Principal{}, errGuestReceiver
	}
	return dependencies, principal, nil
}

// errGuestReceiver is a guest receiver's session at a route of a person's: it may receive its cast and
// play its films, and nothing else (D465 §2). Its words name no kind of device: a guest receiver is a
// Google Cast device (D465) or any device whose code was answered by casting to it (D469).
var errGuestReceiver = newError(http.StatusForbidden, CodeForbidden,
	"this device is signed in for one cast alone")

// requireSignedInOrGuest is requireSignedIn that takes a guest receiver's session too, for a route its
// cast needs (D465 §2); its handler holds the guest to that cast.
func (server *Server) requireSignedInOrGuest(
	ctx context.Context, authorization string,
) (*Dependencies, auth.Principal, error) {
	signedIn, err := server.signedInOrGuestUnsaid(ctx, authorization)
	signedIn.sayRefused()
	return signedIn.dependencies, signedIn.principal, err
}

// unsaidSignIn is who a request signed in as, or the saying of its session's refusal, left to its
// route to call (sayRefused).
type unsaidSignIn struct {
	dependencies *Dependencies
	principal    auth.Principal
	refused      func()
}

// sayRefused says the request's session was refused, where it was.
func (signIn unsaidSignIn) sayRefused() {
	if signIn.refused != nil {
		signIn.refused()
	}
}

// signedInOrGuestUnsaid is requireSignedInOrGuest that leaves the refusal of a session unsaid, for a
// route that also takes a Watch Together viewer's membership credential, which is no session, to say
// only where the credential is no viewer's either. A guest's own requests were each said as a refused
// session (the phase 3b walk, 2026-12-08).
func (server *Server) signedInOrGuestUnsaid(ctx context.Context, authorization string) (unsaidSignIn, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return unsaidSignIn{}, err
	}
	token := bearerToken(authorization)
	principal, err := dependencies.Auth.Authenticate(ctx, token)
	if err != nil {
		refused := func() { server.noteSessionRefused(ctx, token, err) }
		return unsaidSignIn{refused: refused}, server.authError(ctx, "authenticate", err)
	}
	rtcapi.NoteClient(ctx, principal.UserID, principal.DeviceID)
	server.noteDeviceSeen(ctx, dependencies, principal)
	return unsaidSignIn{dependencies: dependencies, principal: principal}, nil
}

// The reasons a request is not signed in, in authRequired's detail, so a client can tell the
// person why (cut-a §5.2): a session that was ended, one that lapsed, or none.
const (
	ReasonSessionEnded   = "sessionEnded"
	ReasonSessionExpired = "sessionExpired"
	ReasonNoSession      = "noSession"
)

// notSignedInError is authRequired with why.
func notSignedInError(err error) *Error {
	reason, message := ReasonNoSession, "sign in first"
	switch {
	case errors.Is(err, auth.ErrSessionEnded):
		reason, message = ReasonSessionEnded, "this device was signed out: removed, or signed out from another device"
	case errors.Is(err, auth.ErrSessionExpired):
		reason, message = ReasonSessionExpired, "this device's session lapsed after going unused"
	}
	return newDetailedError(http.StatusUnauthorized, message, SignedOutDetailBody{Reason: reason})
}

// The outcomes the refusal lines say, under outcome, a key a problem report keeps as it is: a
// closed set the code chooses (the logging audit of 2026-12-01, A3).
const (
	outcomeSessionEnded   = ReasonSessionEnded
	outcomeSessionExpired = ReasonSessionExpired
	outcomeUnknownSession = "unknownSession"
	outcomeBadCredentials = "badCredentials"
	outcomeRateLimited    = "rateLimited"
	outcomeBadInvitation  = "badInvitation"
	outcomeWrongPassword  = "wrongPassword"
	outcomeWrongSetupCode = "wrongSetupCode"
)

// noteSessionRefused says, at info, that a session token a request presented was not accepted, and
// why, as a closed outcome: ended, lapsed, or not a session at all. A request that presents none, a
// signed-out page's, is not said: it is no refusal, and would flood the log. The token is never said.
func (server *Server) noteSessionRefused(ctx context.Context, token string, err error) {
	if token == "" || !errors.Is(err, auth.ErrNotAuthenticated) {
		return
	}
	outcome := outcomeUnknownSession
	switch {
	case errors.Is(err, auth.ErrSessionEnded):
		outcome = outcomeSessionEnded
	case errors.Is(err, auth.ErrSessionExpired):
		outcome = outcomeSessionExpired
	}
	server.logger.InfoContext(ctx, "a session was not accepted",
		slogx.EventKey, "sessionRefused", "outcome", outcome)
}

// signInRefusal is the outcome a refused sign-in, password change, setup or invitation is said with,
// and whether err is one. A refusal names no one: the name and the password typed, the invitation
// and the setup code are never said, and no user is known for a credential that matched none.
func signInRefusal(err error) (string, bool) {
	switch {
	case errors.Is(err, auth.ErrBadCredentials):
		return outcomeBadCredentials, true
	case errors.Is(err, auth.ErrRateLimited), errors.Is(err, auth.ErrTooManyPasswordChecks),
		errors.Is(err, auth.ErrTooManySetupCodes):
		return outcomeRateLimited, true
	case errors.Is(err, auth.ErrBadInvitation):
		return outcomeBadInvitation, true
	case errors.Is(err, auth.ErrWrongPassword):
		return outcomeWrongPassword, true
	case errors.Is(err, auth.ErrWrongSetupCode):
		return outcomeWrongSetupCode, true
	}
	return "", false
}

// noteSignInRefused says, at info, that err refused a sign-in or a like credential, and why.
func (server *Server) noteSignInRefused(ctx context.Context, action string, err error) {
	if outcome, isRefusal := signInRefusal(err); isRefusal {
		server.logger.InfoContext(ctx, "a sign-in was refused", slogx.EventKey, "signInRefused",
			"action", action, "outcome", outcome)
	}
}

// authError maps the auth package's refusals to API errors. Every handler that calls auth answers
// through it, so a refusal always leaves with one code and one message.
func (server *Server) authError(ctx context.Context, action string, err error) error {
	server.noteSignInRefused(ctx, action, err)
	switch {
	case errors.Is(err, auth.ErrNotAuthenticated):
		return notSignedInError(err)
	case errors.Is(err, auth.ErrBadCredentials):
		return newError(http.StatusUnauthorized, CodeAuthRequired, "the name or password is wrong")
	case errors.Is(err, auth.ErrRateLimited):
		return newError(http.StatusTooManyRequests, CodeRateLimited, "too many failed sign-ins; wait and try again")
	case errors.Is(err, auth.ErrWrongPassword):
		return newError(http.StatusForbidden, CodeForbidden, "the current password is wrong")
	case errors.Is(err, auth.ErrWrongSetupCode):
		return newError(http.StatusForbidden, CodeForbidden,
			"the setup code is wrong; it is in the server's log, or run `orpheum setup-code`")
	case errors.Is(err, auth.ErrSetupComplete):
		return newError(http.StatusConflict, CodeConflict, "setup is already complete; sign in instead")
	case errors.Is(err, auth.ErrNameTaken):
		return newError(http.StatusConflict, CodeConflict, "someone already has that name")
	case errors.Is(err, auth.ErrBadName):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.name", auth.ErrBadName.Error())
	case errors.Is(err, auth.ErrNoUser):
		return newError(http.StatusNotFound, CodeNotFound, "no such person")
	case errors.Is(err, auth.ErrNoOwnLink):
		return newError(http.StatusNotFound, CodeNotFound, "you have no link of your own")
	case errors.Is(err, auth.ErrRemoveSelf):
		return newError(http.StatusConflict, CodeConflict, auth.ErrRemoveSelf.Error())
	case errors.Is(err, auth.ErrNoDevice):
		return newError(http.StatusNotFound, CodeNotFound, "no such device")
	}
	for _, refusal := range []func(error) *Error{
		linkRefusal, roleRefusal, pairingRefusal, handOffRefusal, guestRefusal, passwordChecksRefusal,
		setupCodesRefusal,
	} {
		if refused := refusal(err); refused != nil {
			return refused
		}
	}
	return server.logInternalError(ctx, action, err)
}

// linkRefusal is the API's error for a link that no longer works, or nil for another error: the one
// an invitation was used by is linkUsed, so its person is sent to sign in, and any other is
// authRequired, unknown, cancelled, replaced and expired alike.
func linkRefusal(err error) *Error {
	switch {
	case errors.Is(err, auth.ErrLinkUsed):
		return newError(http.StatusGone, CodeLinkUsed, "this link was used to make an account; sign in instead")
	case errors.Is(err, auth.ErrBadInvitation):
		return newError(http.StatusUnauthorized, CodeAuthRequired, auth.ErrBadInvitation.Error())
	}
	return nil
}

// roleRefusal is the API's error for auth's refusal of a change to a role, or nil for another.
func roleRefusal(err error) *Error {
	switch {
	case errors.Is(err, auth.ErrNoNote):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.adminNote", auth.ErrNoNote.Error())
	case errors.Is(err, auth.ErrNoInvitation):
		return newError(http.StatusNotFound, CodeNotFound, auth.ErrNoInvitation.Error())
	case errors.Is(err, auth.ErrInvitationUsed):
		return newError(http.StatusConflict, CodeConflict, auth.ErrInvitationUsed.Error())
	case errors.Is(err, auth.ErrNoRole):
		return newError(http.StatusNotFound, CodeNotFound, "no such role")
	case errors.Is(err, auth.ErrRoleNameTaken):
		return newError(http.StatusConflict, CodeConflict, "another role already has that name")
	case errors.Is(err, auth.ErrBadRole):
		return invalidRequestAt(http.StatusBadRequest, "body", err.Error())
	case errors.Is(err, auth.ErrNoLibraryToGive):
		return invalidRequestAt(http.StatusBadRequest, "body.libraries", err.Error())
	case errors.Is(err, auth.ErrBuiltinRole):
		return newError(http.StatusConflict, CodeConflict, auth.ErrBuiltinRole.Error())
	case errors.Is(err, auth.ErrRoleHeld):
		return newError(http.StatusConflict, CodeConflict, auth.ErrRoleHeld.Error())
	}
	return nil
}

// requireAdmin is requireSignedIn for an administrator, who is read from the database as they stand
// (principalNow), not from memory: a demoted administrator or an ended session is refused at once
// (D893 §2).
func (server *Server) requireAdmin(ctx context.Context, authorization string) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if principal, err = server.principalNow(ctx, dependencies, authorization); err != nil {
		return nil, principal, err
	}
	if !principal.IsAdmin() {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden, "only an administrator may do this")
	}
	// Administering is from the house alone, unless the admin chose otherwise (D297 §6, D302).
	if !server.administersHere(ctx, principal) {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden,
			"administering works only from the server's own network for now: open it at home"+
				server.thisMachineHint())
	}
	return dependencies, principal, nil
}

// principalNow is who the request's session belongs to as the database has it now, its person and
// their role, not memory's copy: the one way a request that needs an administrator learns whether it
// has one (D893 §2). Such requests are rare, so the read costs nothing worth keeping.
func (server *Server) principalNow(
	ctx context.Context, dependencies *Dependencies, authorization string,
) (auth.Principal, error) {
	principal, err := dependencies.Auth.AuthenticateFromDatabase(ctx, bearerToken(authorization))
	if err != nil {
		return auth.Principal{}, server.authError(ctx, "authenticate an administrator", err)
	}
	return principal, nil
}

// requireAccountManager is requireSignedIn for a session that may change the account's security: its
// password, its devices, and the codes it enters for others. A device a code activated may not
// (D292 §4; the security audit's A11).
func (server *Server) requireAccountManager(ctx context.Context, authorization string) (
	*Dependencies, auth.Principal, error,
) {
	dependencies, principal, err := server.requireSignedIn(ctx, authorization)
	if err != nil {
		return nil, principal, err
	}
	if !principal.CanManageAccount() {
		return nil, principal, newError(http.StatusForbidden, CodeForbidden,
			"this device was activated by a code and may not change the account's security; do it on a "+
				"device signed in with the password")
	}
	return dependencies, principal, nil
}
