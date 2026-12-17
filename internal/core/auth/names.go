// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"errors"
	"strings"
)

// ErrBadName is a new or changed name holding something besides ASCII letters, digits, '-', '_'
// and '.' (D738 §1).
var ErrBadName = errors.New("a name may hold only letters, digits, '-', '_' and '.'")

// nameSymbols are the symbols a name may hold besides ASCII letters and digits (D738 §1).
const nameSymbols = "-_."

// checkNewName is ErrBadName when name, made or changed now, holds anything but ASCII letters,
// digits and nameSymbols (D738 §1): an email address taken for a name was the commonest wrong
// sign-in, and a name of plain characters is one a person remembers and types the same on every
// device. ASCII alone, as the core matches a name in any case of its ASCII letters alone, while a
// sign-in from away lower-cases it in the browser and in Go (proof.RealmName), whose lower cases
// beyond ASCII do not always agree. A name kept before the rule is never checked: its sign-in
// goes on working.
func checkNewName(name string) error {
	for _, character := range name {
		isLetter := (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z')
		isDigit := character >= '0' && character <= '9'
		if !isLetter && !isDigit && !strings.ContainsRune(nameSymbols, character) {
			return ErrBadName
		}
	}
	return nil
}
