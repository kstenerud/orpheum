// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"crypto/sha256"
	"encoding/hex"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// probeFactsByVersion is what the probe reads of a file at each ProbeVersion since its shape had a
// version of its own (D868 §1): a hash of the type of every fact it holds, at any depth, by type alone,
// so a fact renamed, moved or given another unit is the same fact and a fact added or removed is not.
// A version is added here with each raise of ProbeVersion, and never changed after.
var probeFactsByVersion = map[int]string{
	// 5 reads a picture its stream says is progressive as interlaced where a picture sampled along the
	// film is coded so (the 12-13 batch's item 3): what is read is 4's.
	5: "eaca228eeea171bf2441dad056ba12d0b5f15f7ee0426bbff82cf35bcd38d5ab",
}

// probeShapeByShapeVersion is how the probe is spelled at each ProbeShapeVersion: a hash of every field
// of it, at any depth, with its type and wire tag. A version is added here with each raise of
// ProbeShapeVersion, with its golden and its upgrade step (internal/core/library's probe shapes), and
// never changed after.
var probeShapeByShapeVersion = map[int]string{
	// 1 is every probe kept before shapes had a version: the shape of ProbeVersion 4 and 5, its bit
	// rates bitRateBps (D578, D579, D645).
	1: "63aa3d25c520f42c0bdf8e4c6b2262c12161e0d7db76a4871cd786250d6ab49e",
	// 2 names its bit rates in whole kbit/s, bitRateKbps (D784 §6), and says its shape (D868 §1).
	2: "4ba0789a6257971240f25ebab3b1c5571d5d4a32bdb595695f4c423a33a26fb4",
}

// TestProbeShapeVersion_IsRaisedWithAnyChangeToHowTheProbeIsSpelled holds that the probe's fields are
// the ones this ProbeShapeVersion was raised for (D868 §1): a field added, removed, retyped or renamed
// without raising it, which would leave a probe kept at the older shape unread, or a raise without its
// shape recorded, fails.
func TestProbeShapeVersion_IsRaisedWithAnyChangeToHowTheProbeIsSpelled(t *testing.T) {
	t.Parallel()
	got := probeShape()
	if want, recorded := probeShapeByShapeVersion[ProbeShapeVersion]; !recorded || want != got {
		t.Errorf("the probe's shape is %s; probe shape %d records %q. Changing how the probe is spelled raises "+
			"ProbeShapeVersion, with its upgrade step and golden, and the new shape is recorded in "+
			"probeShapeByShapeVersion", got, ProbeShapeVersion, want)
	}
}

// TestProbeVersion_IsRaisedWithAnyChangeToWhatTheProbeReads holds that the facts the probe holds are
// the ones this ProbeVersion was raised for (D535 §1, D868 §1): a fact added or removed without
// raising it, which would leave the files an older probe read unread again, or a raise without its
// facts recorded, fails. A rename, a unit or a move is ProbeShapeVersion's; a change to how a fact is
// read is the review's.
func TestProbeVersion_IsRaisedWithAnyChangeToWhatTheProbeReads(t *testing.T) {
	t.Parallel()
	got := probeFacts()
	if want, recorded := probeFactsByVersion[ProbeVersion]; !recorded || want != got {
		t.Errorf("the probe's facts are %s; probe version %d records %q. Adding or removing a fact raises "+
			"ProbeVersion, and the new version's facts are recorded in probeFactsByVersion", got, ProbeVersion, want)
	}
}

// probeShape is a hash of every field of the probe record, at any depth.
func probeShape() string {
	fields := fieldsOf(reflect.TypeFor[Probe](), map[reflect.Type]bool{})
	slices.Sort(fields)
	sum := sha256.Sum256([]byte(strings.Join(fields, "\n")))
	return hex.EncodeToString(sum[:])
}

// probeFacts is a hash of the kind of every fact of the probe record, at any depth: each field that is
// not a record or a list of records, but the versions the record says itself, by its type alone, its
// name, tag and place left out.
func probeFacts() string {
	facts := factsOf(reflect.TypeFor[Probe]())
	slices.Sort(facts)
	sum := sha256.Sum256([]byte(strings.Join(facts, "\n")))
	return hex.EncodeToString(sum[:])
}

// factsOf is the type of each fact a record of typ holds, at any depth.
func factsOf(typ reflect.Type) []string {
	var facts []string
	for field := range typ.Fields() {
		if field.Name == "Version" || field.Name == "ShapeVersion" {
			continue
		}
		inner := field.Type
		for inner.Kind() == reflect.Pointer || inner.Kind() == reflect.Slice {
			inner = inner.Elem()
		}
		if inner.Kind() == reflect.Struct {
			facts = append(facts, factsOf(inner)...)
			continue
		}
		facts = append(facts, field.Type.String())
	}
	return facts
}
