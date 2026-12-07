// SPDX-License-Identifier: AGPL-3.0-or-later

package chars

import "unicode/utf8"

// Count is how many characters text holds, its code points.
func Count(text string) int {
	return utf8.RuneCountInString(text)
}

// AtMost is whether text holds no more than most characters.
func AtMost(text string, most int) bool {
	// A string's bytes are never fewer than its characters.
	return len(text) <= most || utf8.RuneCountInString(text) <= most
}

// First is text's first most characters: text itself when it holds no more.
func First(text string, most int) string {
	if most <= 0 {
		return ""
	}
	seen := 0
	for at := range text {
		if seen == most {
			return text[:at]
		}
		seen++
	}
	return text
}
