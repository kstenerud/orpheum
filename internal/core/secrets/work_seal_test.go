// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"crypto/rand"
	"testing"
)

// A work seal opens only for the node it was made for, the work it was made over and the key that made
// it, so a node cannot pass off another node's work, or work it changed, as given to it (the API
// integrity audit, 2026-12-31, H1).
func TestKey_AWorkSealIsTheNodesAndTheWorksAlone(t *testing.T) {
	t.Parallel()
	ours, err := GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	theirs, err := GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	work := []byte(`{"type":"hashWhole","hashWhole":{"file":{"fileId":7}}}`)
	other := []byte(`{"type":"hashWhole","hashWhole":{"file":{"fileId":8}}}`)
	seal := ours.SealWork(1, work)
	if !ours.IsWorkSealOf(1, work, seal) {
		t.Fatal("the seal does not open for the node and work it was made for")
	}
	for name, opens := range map[string]bool{
		"another node":     ours.IsWorkSealOf(2, work, seal),
		"other work":       ours.IsWorkSealOf(1, other, seal),
		"another key's":    ours.IsWorkSealOf(1, work, theirs.SealWork(1, work)),
		"no seal":          ours.IsWorkSealOf(1, work, ""),
		"a seal not hex":   ours.IsWorkSealOf(1, work, "not hex"),
		"a seal truncated": ours.IsWorkSealOf(1, work, seal[:len(seal)-2]),
	} {
		if opens {
			t.Errorf("the seal opens for %s; want it refused", name)
		}
	}
}
