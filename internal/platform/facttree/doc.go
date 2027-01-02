// SPDX-License-Identifier: AGPL-3.0-or-later

// Package facttree draws paths as a tree, the way the tree command does, with facts beside each
// entry in as many dimensions as its caller has: each dimension is set off by its own pair of
// brackets, named in a legend above the tree (D919). It is the one way a report lists paths with
// what is known of each (AGENTS.md rule 11); the filing report is its first user.
//
// A path is written once, as a branch of the tree, so a series' many files in nested folders cost
// each folder's name once. A value is written only where it differs from the one above it: a value
// every entry in a folder shares is written once, beside the folder, and holds for everything in
// it.
//
// # Invariants
//
//   - No pair is < and >: a report is read as Markdown, where they open HTML (the owner,
//     2027-01-02). TestPairs_AreDistinctNarrowAndNeverAngleBrackets.
//   - Each dimension has a pair no other has, however many dimensions there are: past the listed
//     pairs they repeat, doubled, then tripled. TestPairs_AreDistinctNarrowAndNeverAngleBrackets.
//   - Every pair is a single-column character in a monospace font (East Asian Width N or Na), so
//     the facts line up. TestPairs_AreDistinctNarrowAndNeverAngleBrackets.
//   - A value shared by everything in a folder is written once, beside the folder; a value is
//     never written where the nearest one above already says it, and an entry with no value
//     beneath a folder that has one says "—". TestString_WritesAValueOnlyWhereItDiffersFromTheOneAbove.
//   - Every path added is drawn once, its folders once each, in name order, with notes after a
//     folder's entries. TestString_DrawsEachFolderOnceInNameOrder.
//   - No line breaks inside an entry: a name or a value with one is drawn on one line.
//     TestString_KeepsEachEntryOnOneLine.
//   - This package imports nothing from the module. Enforced by the depguard rule
//     platform-is-a-leaf.
//
// Widths are counted in code points: a name in a script whose characters take two columns pushes
// its own facts right, and no one else's. The standard library has no table of widths.
//
// # Read before changing
//
//   - D919: the notation, and the filing report it was made for.
//
// # Where to change
//
//   - facttree.go.
package facttree
