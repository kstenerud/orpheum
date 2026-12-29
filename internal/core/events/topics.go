// SPDX-License-Identifier: AGPL-3.0-or-later

package events

// SessionsEnded is sessions of one person's that ended: removed with their device, ended by a sign-out
// here or elsewhere, by a changed password, by a registration link's new password, by a reset of the
// admin, or with the person removed. Each is named by its key, the hex of its token's SHA-256 that its
// grant row keeps (auth's Principal.SessionKey), never by its token. DevicesSignedOut are the
// person's devices, by id, that hold no live session once they ended: one removed from their list or
// signed out on itself (auth's RemoveDevice, D320 §1), told even where it had no session live, every
// device of a person removed, and each device left listed whose last session they were, or that held
// none already. A Watch Together session hosted on one of them ends (D877, D879).
type SessionsEnded struct {
	UserID           int64
	SessionKeys      []string
	DevicesSignedOut []int64
}

// CastEnded is a cast that ended in Watch Together's hub, by whichever route ended it: its remote's
// Stop, its receiver taking control back or declining, its castee silent or never answering, its
// caster's seat moved to another device, the session it was a part in ending or its caster leaving
// it, a film its caster has no right to without that session, or nothing played in a guest's cast
// for its idle end (D555 §2). Named by the hub's terms: the cast's id, the person who cast it (0 for
// a guest's cast by link, known by membership alone) and why it ended, one of the hub's Cast…
// reasons. Never a cast's credential, which is a secret.
type CastEnded struct {
	CastID int64
	UserID int64
	Reason string
}
