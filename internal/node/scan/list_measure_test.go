// SPDX-License-Identifier: AGPL-3.0-or-later

package scan

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
)

// A listing measures how far it is by the entries of the directory it starts at listed, each with
// all below it, of all of them; a directory below says nothing (node-work-design-2026-12-07 §3.6).
func TestList_MeasuresItselfByItsStartsEntriesListed(t *testing.T) {
	t.Parallel()
	root := writeTree(t, map[string]string{"a/x.mkv": "x", "a/u.mkv": "u", "b.mkv": "b", "c/z.mkv": "z"})
	media := nodetest.OpenMediaRoot(t, root)
	scanner := NewScanner([]*confine.MediaRoot{media}, &fakeProber{}, options)
	var said []float64
	ctx := execx.WithMeasured(t.Context(), func(done, total int64) {
		said = append(said, float64(done)/float64(total))
	})
	if _, err := scanner.List(ctx, media, everything, neverWaits); err != nil {
		t.Fatal(err)
	}
	if want := []float64{0, 1.0 / 3, 2.0 / 3, 1}; !slices.Equal(said, want) {
		t.Errorf("the listing said it had done %v of its whole; want %v", said, want)
	}
}
