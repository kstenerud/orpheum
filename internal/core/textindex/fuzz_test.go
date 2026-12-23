// SPDX-License-Identifier: AGPL-3.0-or-later

package textindex

import (
	"slices"
	"strings"
	"testing"
	"unicode"
	"unicode/utf8"
)

// cleanSeeds are the texts the clean tests use: what can lie, what can spill, and what real scripts need.
func cleanSeeds() []string {
	hidden := func(character rune) string { return string(character) }
	return []string{
		"evil" + hidden(0x202E) + "vkm.exe", "a" + hidden(0x2066) + "b" + hidden(0x2069) + "c",
		"in" + hidden(0x200B) + "visible" + hidden(0xFEFF), "tab\tand\nnewline\r\x07bell",
		"  spaced   out  ", "c1" + hidden(0x85) + "control", "bad \xff byte",
		"Z" + strings.Repeat(hidden(0x301), 40) + "algo", "Vi" + hidden(0x1EC7) + "t Nam",
		hidden(0x1F469) + hidden(0x200D) + hidden(0x1F4BB) + " a" + hidden(0x200F) + hidden(0x0645),
		"One.\n\n\n\nTwo.\r\nThree.", strings.Repeat("x", 600),
		"/media/Films/Metropolis (1927)/Metropolis.mkv", "/media/two  spaces.mkv", "/media/line\nbreak.mkv",
		strings.Repeat("x", 511) + " y", strings.Repeat("x", 9_999) + "\n\n\ny",
	}
}

// Whatever a name holds, Line shows it on one line: valid UTF-8, nothing a display never shows, no
// control, no line break, no run of spaces or space at an end, no more than maxMarkRun marks on a
// letter, no more than MaxNameRunes runes; and a line cleaned again is unchanged.
func FuzzLine(f *testing.F) {
	for _, seed := range cleanSeeds() {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, text string) {
		line := Line(text)
		checkShown(t, text, line, false)
		if runes := utf8.RuneCountInString(line); runes > MaxNameRunes {
			t.Errorf("Line(%q) kept %d runes; at most %d", text, runes, MaxNameRunes)
		}
		if again := Line(line); again != line {
			t.Errorf("Line(%q) = %q, and cleaned again %q", text, line, again)
		}
	})
}

// Whatever an overview holds, Prose shows it as Line would but for its line breaks, which it keeps at
// most two in a row and never beside a space; it keeps no more than MaxProseRunes runes, and an
// overview cleaned again is unchanged.
func FuzzProse(f *testing.F) {
	for _, seed := range cleanSeeds() {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, text string) {
		prose := Prose(text)
		checkShown(t, text, prose, true)
		if strings.Contains(prose, "\n\n\n") || strings.Contains(prose, " \n") || strings.Contains(prose, "\n ") {
			t.Errorf("Prose(%q) = %q: three breaks in a row, or a space beside one", text, prose)
		}
		if runes := utf8.RuneCountInString(prose); runes > MaxProseRunes {
			t.Errorf("Prose(%q) kept %d runes; at most %d", text, runes, MaxProseRunes)
		}
		if again := Prose(prose); again != prose {
			t.Errorf("Prose(%q) = %q, and cleaned again %q", text, prose, again)
		}
	})
}

// checkShown fails when shown, cleaned from text, holds what a display must not: invalid UTF-8, a
// character never shown, a control or space other than one space (or, in prose, a line break)
// between words, or a run of more than maxMarkRun marks.
func checkShown(t *testing.T, text, shown string, isProse bool) {
	t.Helper()
	if !utf8.ValidString(shown) {
		t.Fatalf("%q cleaned as %q, which is not UTF-8", text, shown)
	}
	if strings.HasPrefix(shown, " ") || strings.HasSuffix(shown, " ") || strings.Contains(shown, "  ") ||
		strings.HasPrefix(shown, "\n") || strings.HasSuffix(shown, "\n") {
		t.Errorf("%q cleaned as %q: a space or break at an end, or two spaces", text, shown)
	}
	marks := 0
	for _, character := range shown {
		switch {
		case character == '\n' && isProse, character == ' ':
		case unicode.IsSpace(character) || unicode.IsControl(character) || isNeverShown(character):
			t.Errorf("%q cleaned as %q, which keeps %U", text, shown, character)
		}
		if !unicode.In(character, unicode.Mn, unicode.Me) {
			marks = 0
			continue
		}
		marks++
		if marks > maxMarkRun {
			t.Errorf("%q cleaned as %q, which stacks %d marks", text, shown, marks)
		}
	}
}

// Whatever a path holds, Path shows it rune for rune: each character a display must not show, and
// each invalid byte, is U+FFFD, a mark past maxMarkRun is dropped, and everything else is kept, so a
// path with nothing hidden in it is shown as it is; a path shown again is unchanged.
func FuzzPath(f *testing.F) {
	for _, seed := range cleanSeeds() {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, text string) {
		shown := Path(text)
		if !utf8.ValidString(shown) {
			t.Fatalf("Path(%q) = %q, which is not UTF-8", text, shown)
		}
		for _, character := range shown {
			if (unicode.IsControl(character) && character != ' ') || isNeverShown(character) {
				t.Errorf("Path(%q) = %q, which keeps %U", text, shown, character)
			}
		}
		if again := Path(shown); again != shown {
			t.Errorf("Path(%q) = %q, and shown again %q", text, shown, again)
		}
		if utf8.RuneCountInString(shown) > utf8.RuneCountInString(strings.ToValidUTF8(text, "�")) {
			t.Errorf("Path(%q) = %q, longer than the path", text, shown)
		}
		if isPlain(text) && shown != text {
			t.Errorf("Path(%q) = %q; a path with nothing hidden is shown as it is", text, shown)
		}
	})
}

// isPlain is whether text is UTF-8 with nothing Path replaces or drops.
func isPlain(text string) bool {
	return utf8.ValidString(text) && strings.IndexFunc(text, func(character rune) bool {
		return (unicode.IsControl(character) && character != ' ') || isNeverShown(character) ||
			unicode.In(character, unicode.Mn, unicode.Me)
	}) < 0
}

// Whatever a person searches for, PlanQuery's index query holds their text only inside FTS5
// strings: outside them are only the operators the plan writes, so nothing typed is read as an
// operator. A substring plan is the folded query, under minTrigramRunes runes; a trigram plan is
// the folded query as one string.
func FuzzPlanQuery(f *testing.F) {
	for _, seed := range []string{
		"", "  ", "up", "5%", "metropolis NEAR 95", `the "quote"`,
		"a* OR b", `"" ("x") ^y:z -w`, "Việt Nam",
	} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, query string) {
		plan := PlanQuery(query)
		if wrong := planFault(plan, strings.TrimSpace(Fold(query))); wrong != "" {
			t.Errorf("PlanQuery(%q) = %+v: %s", query, plan, wrong)
		}
	})
}

// planFault is what is wrong with plan, the plan of a query folded as folded, or "" when nothing is.
func planFault(plan Plan, folded string) string {
	strs, operators, isWhole := splitFTS5(plan.IndexQuery)
	switch plan.Route {
	case "":
		if plan.IndexQuery != "" {
			return "a query with no route"
		}
	case RouteSubstring:
		if plan.IndexQuery != folded || utf8.RuneCountInString(folded) >= minTrigramRunes {
			return "not the substring plan of " + folded
		}
	case RouteTrigram:
		if !isWhole || !slices.Equal(strs, []string{folded}) || operators != "" {
			return "not one string, " + folded
		}
	case RouteWords:
		if !isWhole || len(strs) == 0 || strings.Trim(operators, "()ORAND* ") != "" {
			return "text outside its strings"
		}
	default:
		return "an unknown route"
	}
	return ""
}

// splitFTS5 reads an FTS5 query into its strings, "" inside one being a quote, and what lies
// outside them; isWhole is false when a string is left open.
func splitFTS5(query string) (strs []string, operators string, isWhole bool) {
	var outside strings.Builder
	for query != "" {
		start := strings.IndexByte(query, '"')
		if start < 0 {
			outside.WriteString(query)
			break
		}
		outside.WriteString(query[:start])
		text, rest, isClosed := readFTS5String(query[start+1:])
		if !isClosed {
			return strs, outside.String(), false
		}
		strs, query = append(strs, text), rest
	}
	return strs, outside.String(), true
}

// readFTS5String reads one FTS5 string after its opening quote: its text, what follows its closing
// quote, and whether it closes.
func readFTS5String(query string) (text, rest string, isClosed bool) {
	var builder strings.Builder
	for {
		end := strings.IndexByte(query, '"')
		if end < 0 {
			return "", "", false
		}
		builder.WriteString(query[:end])
		if !strings.HasPrefix(query[end+1:], `"`) {
			return builder.String(), query[end+1:], true
		}
		builder.WriteByte('"')
		query = query[end+2:]
	}
}
