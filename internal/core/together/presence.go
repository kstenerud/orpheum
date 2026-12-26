// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"crypto/sha256"
	"time"
)

// isCastee is whether attached is a cast's device in its person's place, a TV they cast to: one
// attached by a cast's credential, never by one of the person's own. A castee never counts as the
// person's presence: their status follows the device they joined on, the one holding their voice
// (D867 §12).
func (each *member) isCastee(attached *device) bool {
	for _, kept := range each.credentials {
		if kept.hash == attached.credentialHash {
			return kept.castID != 0 || kept.castOf != [sha256.Size]byte{}
		}
	}
	return false
}

// isPresent is whether a device of the member's own, no castee, is attached.
func (each *member) isPresent() bool {
	for _, attached := range each.devices {
		if !each.isCastee(attached) {
			return true
		}
	}
	return false
}

// notePresence keeps when the member's connection was lost, as changed, the device of theirs that
// came or went: a device of their own coming back clears it, and the last of their own going without
// leaving sets it, now, kept until one is back or the session ends (D867 §1, §12). A castee coming or
// going changes nothing of it. A member who leaves, or whom the host removes, is no longer one.
func (each *member) notePresence(changed *device, now time.Time) {
	switch {
	case each.isCastee(changed):
	case each.isPresent():
		each.lostAt = time.Time{}
	default:
		each.lostAt = now
	}
}

// lostAtMs is lostAt in milliseconds of the Unix epoch, as the roster says it; 0 while they are not
// lost.
func (each *member) lostAtMs() int64 {
	if each.lostAt.IsZero() {
		return 0
	}
	return each.lostAt.UnixMilli()
}
