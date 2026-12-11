// SPDX-License-Identifier: AGPL-3.0-or-later

package identify_test

import (
	"context"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
)

// TestIdentifyOwed_ALibraryWhosePassPanicsFailsAloneAndTheNextIsIdentified checks that a panic in
// one library's pass fails that library, as an error would, and the pass goes on to the libraries
// after it (the owner, 2026-12-11: a stray panic fails the unit of work it is in, and no more).
func TestIdentifyOwed_ALibraryWhosePassPanicsFailsAloneAndTheNextIsIdentified(t *testing.T) {
	t.Parallel()
	lib := newTestLibrary(t, "movie", "nfo")
	passes := 0
	lib.pass.AfterPass(func(context.Context, identify.Report) {
		passes++
		if passes == 1 {
			panic("a stray panic in the first library's pass")
		}
	})
	next := librarytest.LibraryOn(t, lib.database, lib.nodeID,
		librarytest.Library{Name: "The next", Kind: "movie", MetadataSource: "nfo", Root: "/next"})
	lib.pass.OwePass(lib.libraryID)
	lib.pass.OwePass(next)
	ran, err := lib.pass.IdentifyOwed(t.Context())
	if err != nil || ran != 1 || passes != 2 {
		t.Errorf("the owed passes ran %d of 2 (%d reached their end), %v; want the panicking one failed "+
			"alone and the next run", ran, passes, err)
	}
}
