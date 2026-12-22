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

// probeShapeByVersion is the shape of the probe record at each ProbeVersion: a hash of every field
// of it, at any depth, with its type and wire tag. A version is added here with each raise of
// ProbeVersion, and never changed after.
var probeShapeByVersion = map[int]string{
	// 1 is the probe with a sound's first packet's stretch (D534 §1) and the version that read it
	// (D535 §1).
	1: "52a5ec9c3347197268de6650ab4f316d747e7228df39e44acce67d28513f60fd",
	// 2 adds where each picture's and sound's data ends, and takes the film's length from those ends
	// (D578).
	2: "8e47e04b17662c067e15f5d49c46e9973a8b6dd06e6d680b5871e9d4122cdff6",
	// 3 adds each picture's sample aspect ratio, the shape of one of its pixels (D579).
	3: "08c3fab3ee9c8d3a888287b3ca6afdc7fac2f34ee7949c991e9c2570010a9678",
	// 4 adds each picture's field order, whether it is coded as interlaced fields (D645).
	4: "63aa3d25c520f42c0bdf8e4c6b2262c12161e0d7db76a4871cd786250d6ab49e",
	// 5 reads a picture its stream says is progressive as interlaced where a picture sampled along the
	// film is coded so (the 12-13 batch's item 3): the shape was 4's. Its bit rates are since in whole
	// kbit/s, bitRateKbps (D784 §6): re-recorded, not raised, because the core reads a probe kept under
	// bitRateBps once (library.DecodeProbe, D783 §7), so no file is probed again for a name.
	5: "3d0f0f7175d5e3678563e8a51a757a3206f93eadb5e61cf1f321de51981aed90",
}

// TestProbeVersion_IsRaisedWithAnyChangeToTheProbe holds that the probe's shape is the one this
// ProbeVersion was raised for (D535 §1): a fact added, removed, retyped or renamed without raising
// it, which would leave the files an older probe read unread again, or a raise without its shape
// recorded, fails. A change to how a fact is read is the review's.
func TestProbeVersion_IsRaisedWithAnyChangeToTheProbe(t *testing.T) {
	t.Parallel()
	got := probeShape()
	if want, recorded := probeShapeByVersion[ProbeVersion]; !recorded || want != got {
		t.Errorf("the probe's shape is %s; probe version %d records %q. Changing the probe raises ProbeVersion, "+
			"and the new version's shape is recorded in probeShapeByVersion", got, ProbeVersion, want)
	}
}

// probeShape is a hash of every field of the probe record, at any depth.
func probeShape() string {
	fields := fieldsOf(reflect.TypeFor[Probe](), map[reflect.Type]bool{})
	slices.Sort(fields)
	sum := sha256.Sum256([]byte(strings.Join(fields, "\n")))
	return hex.EncodeToString(sum[:])
}
