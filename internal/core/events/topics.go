// SPDX-License-Identifier: AGPL-3.0-or-later

package events

// SessionsEnded is sessions of one person's that ended: removed with their device, ended by a sign-out
// here or elsewhere, by a changed password, by a registration link's new password, by a reset of the
// admin, or with the person removed. Each is named by its key, the hex of its token's SHA-256 that its
// grant row keeps (auth's Principal.SessionKey), never by its token.
type SessionsEnded struct {
	UserID      int64
	SessionKeys []string
}
