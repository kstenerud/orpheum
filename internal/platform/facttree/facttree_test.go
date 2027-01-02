// SPDX-License-Identifier: AGPL-3.0-or-later

package facttree_test

import (
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/kstenerud/orpheum/internal/platform/facttree"
)

// wide are the blocks whose characters take two columns in a monospace font (East Asian Width W or
// F): the CJK brackets, the fullwidth forms. The standard library has no table of widths.
var wide = [][2]rune{
	{0x1100, 0x115F},
	{0x2E80, 0x303E},
	{0x3041, 0xA4CF},
	{0xAC00, 0xD7A3},
	{0xF900, 0xFAFF},
	{0xFE30, 0xFE4F},
	{0xFF00, 0xFF60},
	{0xFFE0, 0xFFE6},
}

// Each dimension's brackets are its own, however many there are, none is < or > (Markdown reads them
// as HTML), and each takes one column, so the facts line up (D919).
func TestPairs_AreDistinctNarrowAndNeverAngleBrackets(t *testing.T) {
	t.Parallel()
	seen := map[string]int{}
	for index := range 40 {
		opening, closing := facttree.Pair(index)
		if earlier, ok := seen[opening+closing]; ok {
			t.Errorf("dimension %d has dimension %d's brackets %s%s", index, earlier, opening, closing)
		}
		seen[opening+closing] = index
		if opening == closing {
			t.Errorf("dimension %d opens and closes with %s alike", index, opening)
		}
		for _, r := range opening + closing {
			if r == '<' || r == '>' || r == '‹' || r == '›' || r == '⟨' || r == '⟩' {
				t.Errorf("dimension %d's brackets %s%s are, or look like, < and >", index, opening, closing)
			}
			for _, block := range wide {
				if r >= block[0] && r <= block[1] {
					t.Errorf("dimension %d's %q takes two columns", index, r)
				}
			}
		}
	}
}

// A path is drawn as the tree command draws it, each folder once, in name order, with its notes
// after its entries.
func TestString_DrawsEachFolderOnceInNameOrder(t *testing.T) {
	t.Parallel()
	tree := facttree.New("read")
	tree.Add("Show/Season 2/b", "two")
	tree.Note("Show/Season 1", "3 subtitles")
	tree.Add("Show/Season 1/a", "one")
	tree.Add("Show/Season 1/a", "one again")
	got := strings.SplitN(tree.String(), "\n\n", 2)[1]
	want := "" +
		"└── Show/\n" +
		"    ├── Season 1/\n" +
		"    │   ├── a  [one again]\n" +
		"    │   └── 3 subtitles\n" +
		"    └── Season 2/\n" +
		"        └── b  [two]\n"
	if got != want {
		t.Errorf("the tree is:\n%s\nwant:\n%s", got, want)
	}
	if first, second := tree.String(), tree.String(); first != second {
		t.Error("the tree drawn twice differs: drawing changed it")
	}
}

// A value everything in a folder shares is written once, beside the folder; beneath, only where it
// differs; a dimension in which the entries differ is written beside each, and an entry with no value
// beneath a folder that has one says so (D919).
func TestString_WritesAValueOnlyWhereItDiffersFromTheOneAbove(t *testing.T) {
	t.Parallel()
	tree := facttree.New("read", "filed", "identified")
	tree.Add("Show/S1/e1", "one-one", "main", "confirmed")
	tree.Add("Show/S1/e2", "one-two", "main", "confirmed")
	tree.Add("Show/S2/e1", "two-one", "main", "guessed")
	tree.Add("Show/S2/e2", "two-two", "main", "")
	tree.Note("Show/S2/subs", "24 subtitles")
	got := tree.String()
	for _, want := range []string{
		"Legend: - [read] - (filed) - {identified} A fact beside a folder applies to everything inside it, " +
			"unless an entry shows its own; — means none.",
		"└── Show/   (main)\n",
		"├── S1/   {confirmed}\n",
		"├── e1   [one-one]\n",
		"├── e1   [two-one]  {guessed}\n",
		"├── e2   [two-two]\n",
		"└── subs/\n",
		"└── 24 subtitles\n",
	} {
		if !strings.Contains(strings.Join(strings.Fields(got), " ")+"\n", strings.Join(strings.Fields(want), " ")) {
			t.Errorf("the tree is:\n%s\nwant a line %q", got, want)
		}
	}
	if strings.Count(got, "(main)") != 1 {
		t.Errorf("the tree is:\n%s\nwant the filing every file shares written once, beside their folder", got)
	}
	if strings.Contains(got, "S2/   {") {
		t.Errorf("the tree is:\n%s\nwant no identification beside a folder whose files differ in it", got)
	}

	beneath := facttree.New("identified")
	beneath.Add("Show/", "confirmed")
	beneath.Add("Show/e1", "")
	beneath.Add("Show/e2", "confirmed")
	if drawn := beneath.String(); !strings.Contains(drawn, "e1  [—]") || strings.Contains(drawn, "e2  [") {
		t.Errorf("the tree is:\n%s\nwant e1 to say it has none and e2 to say nothing, its folder saying it", drawn)
	}

	nested := facttree.New("read", "identified")
	nested.Add("Show/Episode 01/e1", "one-one", "confirmed")
	nested.Add("Show/Episode 02/e2", "one-two", "confirmed")
	got = nested.String()
	flat := strings.Join(strings.Fields(got), " ")
	if !strings.Contains(flat, "└── Show/ (confirmed)") || !strings.Contains(got, "├── Episode 01/\n") ||
		!strings.Contains(got, "e1  [one-one]\n") {
		t.Errorf("the tree is:\n%s\nwant a file alone in its folder to keep its facts beside it, and what two "+
			"files share written once, above both", got)
	}
}

// A name or a value with a line break is drawn on one line: a report's tree is read line by line.
func TestString_KeepsEachEntryOnOneLine(t *testing.T) {
	t.Parallel()
	tree := facttree.New("read\nas")
	tree.Add("a\nb", "one\r\ntwo")
	got := tree.String()
	if want := "Legend:\n  - [read as]\n"; !strings.Contains(got, want) {
		t.Errorf("the tree is:\n%s\nwant %q", got, want)
	}
	if want := "└── a b  [one two]\n"; !strings.HasSuffix(got, want) {
		t.Errorf("the tree is:\n%q\nwant it to end %q", got, want)
	}
}

// The facts start in one column, but a name longer than the bound pushes only its own facts on.
func TestString_LinesUpTheFactsButALongNameOnlyPushesItsOwn(t *testing.T) {
	t.Parallel()
	tree := facttree.New("read")
	tree.Add("short", "one")
	tree.Add("ünïcödé", "two")
	tree.Add(strings.Repeat("long", 20)+"", "three")
	lines := strings.Split(strings.TrimSpace(strings.SplitN(tree.String(), "\n\n", 2)[1]), "\n")
	column := func(line string) int {
		before, _, _ := strings.Cut(line, "[")
		return utf8.RuneCountInString(before)
	}
	if column(lines[1]) != column(lines[2]) || column(lines[1]) > 60 {
		t.Errorf("the facts start at %d and %d, want one column within the bound:\n%s", column(lines[1]),
			column(lines[2]), strings.Join(lines, "\n"))
	}
	if !strings.Contains(lines[0], "long  [three]") {
		t.Errorf("the long name's line is %q; want its facts two spaces on", lines[0])
	}
}
