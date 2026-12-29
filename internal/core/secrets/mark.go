// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"crypto/hmac"
	"crypto/sha256"
)

// A backup's mark (file-picker.md §10): an HMAC-SHA256 over the SHA-256 of its database and its kind,
// by a key derived from secret.key, so it needs no password and is made for every backup. Only a mark
// this server's key opens, or its previous key's, says the backup is this server's; the words it gives
// warn, they do not refuse.
const (
	// The domain the mark's key is derived from secret.key's under, so the mark reveals nothing of it
	// and no other use of the key makes the same bytes.
	markKeyDomain = "orpheum backup mark key v1"
	// The domain that begins what the mark is over.
	markDomain = "orpheum backup mark v1"
)

// MarkBackup is the mark key makes for a backup of kind whose database has databaseSHA256.
func (key Key) MarkBackup(kind string, databaseSHA256 [sha256.Size]byte) []byte {
	derived := hmac.New(sha256.New, key.material[:])
	_, _ = derived.Write([]byte(markKeyDomain)) // a hash's Write never fails
	mark := hmac.New(sha256.New, derived.Sum(nil))
	_, _ = mark.Write([]byte(markDomain))
	_, _ = mark.Write([]byte{0})
	_, _ = mark.Write([]byte(kind))
	_, _ = mark.Write([]byte{0})
	_, _ = mark.Write(databaseSHA256[:])
	return mark.Sum(nil)
}

// IsBackupMarkOf says whether mark is the one key makes for a backup of kind whose database has
// databaseSHA256: false for any other mark, a backup altered, or one another key made.
func (key Key) IsBackupMarkOf(kind string, databaseSHA256 [sha256.Size]byte, mark []byte) bool {
	return hmac.Equal(key.MarkBackup(kind, databaseSHA256), mark)
}
