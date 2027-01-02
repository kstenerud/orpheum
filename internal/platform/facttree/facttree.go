// SPDX-License-Identifier: AGPL-3.0-or-later

package facttree

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// openings and closings are the brackets dimensions take, in order, a rune each: the plain ones
// first, then ones higher in Unicode that still look like brackets and take one column. None looks
// like < or >.
const (
	openings = "[({«⟦⦃⦅⟬⁅⦇⌈⌊"
	closings = "])}»⟧⦄⦆⟭⁆⦈⌉⌋"
)

// Pair is the brackets of the dimension at index: past the listed pairs, each repeats, doubled,
// then tripled.
func Pair(index int) (opening, closing string) {
	opens, closes := []rune(openings), []rune(closings)
	at, times := index%len(opens), index/len(opens)+1
	return strings.Repeat(string(opens[at]), times), strings.Repeat(string(closes[at]), times)
}

// none is what an entry says beneath a folder with a value when it has none itself.
const none = "—"

// factsColumnMost bounds how far right the facts start: a long name pushes its own facts on, not
// everyone's.
const factsColumnMost = 56

// Tree is paths and their facts, drawn as a tree. Use New.
type Tree struct {
	dimensions []string
	root       entry
}

type entry struct {
	name     string
	children []*entry
	// facts are the entry's own values, one per dimension; nil for a folder given none.
	facts []string
	// isNote is a line beneath a folder that is not a path: what the folder holds, told in a line.
	isNote bool
}

// New is a tree whose entries have facts in the dimensions named, in order: the names are the
// legend's.
func New(dimensions ...string) *Tree {
	return &Tree{dimensions: dimensions}
}

// Add adds a path, split at "/", with its facts: one per dimension in the order New named them, ""
// for none, and any past the last dimension dropped. A path added again takes the facts given last.
// Facts given a folder hold for everything in it that says no other.
func (tree *Tree) Add(path string, facts ...string) {
	added := tree.entryAt(path)
	added.facts = make([]string, len(tree.dimensions))
	copy(added.facts, facts)
}

// Note adds a line of text beneath a folder ("" for the top), drawn after the folder's entries and
// with no facts: what it holds, such as twenty-four subtitles, told in a line.
func (tree *Tree) Note(folder, text string) {
	holder := tree.entryAt(folder)
	holder.children = append(holder.children, &entry{name: text, isNote: true})
}

func (tree *Tree) entryAt(path string) *entry {
	current := &tree.root
	for segment := range strings.SplitSeq(path, "/") {
		if segment == "" {
			continue
		}
		index := slices.IndexFunc(current.children, func(child *entry) bool {
			return !child.isNote && child.name == segment
		})
		if index < 0 {
			current.children = append(current.children, &entry{name: segment})
			index = len(current.children) - 1
		}
		current = current.children[index]
	}
	return current
}

// Legend is the dimensions' names, each in its brackets on a line of its own, and how a value beside
// a folder holds.
func (tree *Tree) Legend() string {
	var legend strings.Builder
	legend.WriteString("Legend:\n")
	for index, name := range tree.dimensions {
		opening, closing := Pair(index)
		legend.WriteString("  - " + opening + oneLine(name) + closing + "\n")
	}
	legend.WriteString("A fact beside a folder applies to everything inside it, unless an entry shows its own; " +
		none + " means none.\n")
	return legend.String()
}

// String is the legend, a blank line and the tree, each entry on a line of its own.
func (tree *Tree) String() string {
	drawing := drawing{tree: tree, values: map[*entry]values{}}
	drawing.share(&tree.root)
	drawing.children(&tree.root, "", make([]string, len(tree.dimensions)))
	column := 0
	for _, drawn := range drawing.lines {
		if drawn.facts != "" {
			column = max(column, min(utf8.RuneCountInString(drawn.text)+2, factsColumnMost))
		}
	}
	var text strings.Builder
	text.WriteString(tree.Legend())
	text.WriteString("\n")
	for _, drawn := range drawing.lines {
		text.WriteString(drawn.text)
		if drawn.facts != "" {
			text.WriteString(strings.Repeat(" ", max(column-utf8.RuneCountInString(drawn.text), 2)))
			text.WriteString(drawn.facts)
		}
		text.WriteString("\n")
	}
	return text.String()
}

// values are an entry's value in each dimension, and whether it is one: everything beneath a
// folder with no facts of its own has it; and how many entries with facts of their own hold them.
// A folder writes a shared value only when two or more do: one file's facts stay beside the file,
// whichever folders it is nested in.
type values struct {
	value   []string
	isOne   []bool
	holders int
}

type drawing struct {
	tree   *Tree
	values map[*entry]values
	lines  []line
}

// line is one entry drawn: its branch and name, and its facts.
type line struct{ text, facts string }

// share is an entry's values: its own, or those everything beneath it shares; false when it has
// none and nothing beneath it has any.
func (drawing *drawing) share(node *entry) (values, bool) {
	count := len(drawing.tree.dimensions)
	held := values{value: make([]string, count), isOne: make([]bool, count)}
	seen := false
	for _, child := range node.children {
		if child.isNote {
			continue
		}
		beneath, ok := drawing.share(child)
		if !ok {
			continue
		}
		for index := range count {
			if !seen {
				held.value[index], held.isOne[index] = beneath.value[index], beneath.isOne[index]
			} else if !beneath.isOne[index] || beneath.value[index] != held.value[index] {
				held.isOne[index] = false
			}
		}
		held.holders += beneath.holders
		seen = true
	}
	if node.facts != nil {
		copy(held.value, node.facts)
		for index := range count {
			held.isOne[index] = true
		}
		held.holders, seen = 1, true
	}
	drawing.values[node] = held
	return held, seen
}

func (drawing *drawing) children(at *entry, indent string, above []string) {
	children := slices.Clone(at.children)
	slices.SortStableFunc(children, func(first, second *entry) int {
		switch {
		case first.isNote && second.isNote:
			return 0
		case first.isNote:
			return 1
		case second.isNote:
			return -1
		}
		return strings.Compare(first.name, second.name)
	})
	for index, child := range children {
		drawing.entry(child, indent, index == len(children)-1, above)
	}
}

func (drawing *drawing) entry(node *entry, indent string, isLast bool, above []string) {
	branch, under := "├── ", "│   "
	if isLast {
		branch, under = "└── ", "    "
	}
	name := oneLine(node.name)
	if !node.isNote && len(node.children) > 0 {
		name += "/"
	}
	drawn := line{text: indent + branch + name}
	here := slices.Clone(above)
	if held, ok := drawing.values[node]; ok && !node.isNote && (node.facts != nil || held.holders > 1) {
		var facts []string
		for index, value := range held.value {
			value = oneLine(value)
			if !held.isOne[index] || value == above[index] {
				continue // the entries beneath differ and each says its own, or the one above says it
			}
			here[index] = value
			if value == "" {
				value = none
			}
			opening, closing := Pair(index)
			facts = append(facts, opening+value+closing)
		}
		drawn.facts = strings.Join(facts, "  ")
	}
	drawing.lines = append(drawing.lines, drawn)
	drawing.children(node, indent+under, here)
}

// oneLine is text with its line breaks made spaces.
func oneLine(text string) string {
	return strings.NewReplacer("\r\n", " ", "\n", " ", "\r", " ").Replace(text)
}
