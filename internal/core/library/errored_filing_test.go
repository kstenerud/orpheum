// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A video a library's pass already filed that the node then cannot read keeps its filing and its
// filings, so its title stays on disk, with the failure kept beside them for the Libraries page, and
// the next listing reads it again, unchanged as it is (D669 §2): an episode copied in was read
// while still written, filed errored and "not on disk" until a person scanned again (the owner,
// 2026-12-10). It was errored and no kind's video (D163, D363 §6) before.
func TestIngest_AFiledVideoThatCannotBeReadKeepsItsFilingsAndIsReadAgain(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.scan([]nodeproto.ScanRecord{observedRecord("locked.mkv", "locked")}, true)
	fileID := world.liveFilesByPath()[root+"/locked.mkv"].ID
	err := world.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return FileAs(t.Context(), queries, fileID, LibraryKindMovie, "unidentified", "no NFO file")
	})
	if err != nil {
		t.Fatal(err)
	}
	world.scan([]nodeproto.ScanRecord{errorRecord("locked.mkv", nodeproto.ScopeEntry)}, true)
	world.wantKeptWithItsFailure(fileID, "read|permissionDenied|movie")
	taken, _ := world.takeListingAfter(0, listedFile("locked.mkv", int64(len("locked")), 1))
	if got, want := examined(taken), []string{"video locked.mkv"}; !slices.Equal(got, want) {
		t.Errorf("the listing after the failed read examined %v, want %v", got, want)
	}
}

// A video stored unread at its listing whose first read fails is kept so, with its failure, and
// read again by the next listing, never filed broken for good (D669 §2).
func TestIngest_AVideoWhoseFirstReadFailsIsReadAgain(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	world.takeListingAfter(0, listedFile("locked.mkv", 6, 1))
	fileID := world.liveFilesByPath()[root+"/locked.mkv"].ID
	world.scan([]nodeproto.ScanRecord{errorRecord("locked.mkv", nodeproto.ScopeEntry)}, true)
	world.wantKeptWithItsFailure(fileID, "read|permissionDenied|")
	taken, _ := world.takeListingAfter(0, listedFile("locked.mkv", 6, 1))
	if got, want := examined(taken), []string{"video locked.mkv"}; !slices.Equal(got, want) {
		t.Errorf("the listing after the failed read examined %v, want %v", got, want)
	}
}

// wantKeptWithItsFailure checks the place's filing, its read failure and its filings' kinds, as
// "filing|failure|kind", and that the Libraries page lists it with its failure's code.
func (world *harness) wantKeptWithItsFailure(fileID int64, want string) {
	world.t.Helper()
	got := storetest.QueryRaw(world.t, world.database.Path(),
		"SELECT place.read_outcome, coalesce(place.read_failure, ''), coalesce(file_filing.library_kind, '') "+
			"FROM place LEFT JOIN file_filing ON file_filing.file_id = place.file_id WHERE place.id = "+itoa(fileID))
	if !slices.Equal(got, []string{want}) {
		world.t.Errorf("the file whose read failed = %v; want %v: kept as filed, with its failure", got, want)
	}
	listed, err := world.database.Read().ListUnreadablePaths(world.t.Context())
	if err != nil {
		world.t.Fatal(err)
	}
	if len(listed) != 1 || listed[0].FilingReason == nil ||
		*listed[0].FilingReason != string(nodeproto.CodePermissionDenied) {
		world.t.Errorf("the Libraries page lists %+v, want the file with its failure", listed)
	}
}
