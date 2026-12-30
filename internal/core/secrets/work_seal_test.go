// SPDX-License-Identifier: AGPL-3.0-or-later

package secrets

import (
	"crypto/rand"
	"testing"
)

// A work seal opens only for the node it was made for, the attempt it was made for (its job and token),
// the work it was made over and the key that made it, so a node cannot pass off another node's work,
// work it changed, or work given as another attempt, as given to it as this one (the API integrity
// audit, 2026-12-31, H1; the audit of 2026-12-30, §2).
func TestKey_AWorkSealIsTheNodesTheAttemptsAndTheWorksAlone(t *testing.T) {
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
	seal := ours.SealWork(1, 5, "attempt a", work)
	if !ours.IsWorkSealOf(1, 5, "attempt a", work, seal) {
		t.Fatal("the seal does not open for the node, attempt and work it was made for")
	}
	for name, opens := range map[string]bool{
		"another node":     ours.IsWorkSealOf(2, 5, "attempt a", work, seal),
		"another job":      ours.IsWorkSealOf(1, 6, "attempt a", work, seal),
		"another token":    ours.IsWorkSealOf(1, 5, "attempt b", work, seal),
		"no token":         ours.IsWorkSealOf(1, 5, "", work, seal),
		"other work":       ours.IsWorkSealOf(1, 5, "attempt a", other, seal),
		"another key's":    ours.IsWorkSealOf(1, 5, "attempt a", work, theirs.SealWork(1, 5, "attempt a", work)),
		"no seal":          ours.IsWorkSealOf(1, 5, "attempt a", work, ""),
		"a seal not hex":   ours.IsWorkSealOf(1, 5, "attempt a", work, "not hex"),
		"a seal truncated": ours.IsWorkSealOf(1, 5, "attempt a", work, seal[:len(seal)-2]),
		// The token's length is sealed, so its last bytes cannot move into the work's first.
		"a token's end moved into the work": ours.IsWorkSealOf(1, 5, "attempt ", append([]byte("a"), work...), seal),
	} {
		if opens {
			t.Errorf("the seal opens for %s; want it refused", name)
		}
	}
}
