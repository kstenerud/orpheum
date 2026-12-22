// SPDX-License-Identifier: AGPL-3.0-or-later

package strictjson

import "reflect"

// WrittenOrOlder is a renamed key's value as a document holds it under its new name, written, or,
// where that is absent (its zero value), as an older writer wrote it under its older name, older; a
// document with neither has the zero value. A reader taking a key under both names reads the new
// one first (D783 §7, D786 §6): the one way to read a renamed key (AGENTS.md rule 11).
func WrittenOrOlder[T any](written T, older *T) T {
	if older != nil && reflect.ValueOf(&written).Elem().IsZero() {
		return *older
	}
	return written
}
