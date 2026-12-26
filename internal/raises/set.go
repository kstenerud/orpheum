// SPDX-License-Identifier: AGPL-3.0-or-later

package raises

import (
	"errors"
	"fmt"
	"maps"
	"slices"
)

// Set is a document of raises as a value: the zero Set is raises.json's, the ones this build ships,
// and Raised is one raised past them. A service that chooses its files by the raises reads them
// from a Set it is given, so a test can raise a kind for some files without a raises.json of its
// own; the server gives none, which is the shipped raises.
type Set struct {
	// document is the raises read; nil is the shipped ones.
	document *raisesDocument
}

// Raised is the set with raise added to kind's, after its newest, checked as raises.json is
// (readRaises): its version above the newest, a why, and concerns naming facts a probe has.
func (set Set) Raised(kind Kind, raise Raise) (Set, error) {
	document := set.raises()
	kinds, found := document.Kinds[kind]
	if !found {
		return Set{}, fmt.Errorf("%s: no such kind of work", kind)
	}
	kinds.Raises = append(slices.Clone(kinds.Raises), raise)
	if err := errors.Join(checkKind(kind, kinds)...); err != nil {
		return Set{}, err
	}
	raised := raisesDocument{Kinds: maps.Clone(document.Kinds)}
	raised.Kinds[kind] = kinds
	return Set{document: &raised}, nil
}

// Newest is the newest version of a kind in the set (Newest).
func (set Set) Newest(kind Kind) int { return set.raises().newest(kind) }

// Wanted is the version a file of facts wants a kind's work at, by the set's raises (Wanted).
func (set Set) Wanted(kind Kind, facts Facts) int { return set.raises().wanted(kind, facts) }

// raises are the set's document: the shipped one for the zero Set.
func (set Set) raises() raisesDocument {
	if set.document == nil {
		return shippedRaises()
	}
	return *set.document
}

// Owed is whether a file's work of kind, kept at version kept, is owed in the set (the package's
// Owed).
func (set Set) Owed(kind Kind, facts Facts, kept int) bool { return kept < set.Wanted(kind, facts) }

// ReadsMedia is whether making a file's work of kind again, kept at version kept, reads the file: a
// raise newer than kept that concerns its facts reads the media (Raise.Reads, D868 §2). It is false
// where every such raise reads only the output kept, and where none concerns it.
func (set Set) ReadsMedia(kind Kind, facts Facts, kept int) bool {
	for _, raise := range set.Since(kind, kept) {
		if raise.Reads == ReadsMedia && raise.concerns(facts) {
			return true
		}
	}
	return false
}

// Since are a kind's raises in the set newer than version (the package's Since).
func (set Set) Since(kind Kind, version int) []Raise { return set.raises().since(kind, version) }
