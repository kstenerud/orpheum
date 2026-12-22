// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// D583 §3: a look at the list of files that failed is each admin's own.
func TestLookAtFailedFiles_KeepsEachAdminsOwnLookAndTheUndatedRowsSeen(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	looked := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	fakeClock := clocktest.NewFake(looked)
	service := NewService(database, fakeClock)
	alice := storetest.InsertUser(t, database, "alice", "admin")
	bob := storetest.InsertUser(t, database, "bob", "admin")

	look, err := service.FailedFilesLastLook(t.Context(), alice)
	if err != nil || !look.At.IsZero() || len(look.UndatedKeys) != 0 {
		t.Fatalf("look before any = %+v, %v; want the zero look", look, err)
	}
	if _, err = service.LookAtFailedFiles(t.Context(), alice, []string{"7/pictures/"}); err != nil {
		t.Fatal(err)
	}
	look, err = service.FailedFilesLastLook(t.Context(), alice)
	if err != nil || !look.At.Equal(looked) || !slices.Equal(look.UndatedKeys, []string{"7/pictures/"}) {
		t.Errorf("alice's look = %+v, %v; want at %v with the row seen", look, err, looked)
	}
	if bobs, bobsErr := service.FailedFilesLastLook(t.Context(), bob); bobsErr != nil || !bobs.At.IsZero() {
		t.Errorf("bob's look = %+v, %v; want none: alice's look is her own", bobs, bobsErr)
	}

	fakeClock.Advance(time.Hour)
	if _, err = service.LookAtFailedFiles(t.Context(), alice, nil); err != nil {
		t.Fatal(err)
	}
	look, err = service.FailedFilesLastLook(t.Context(), alice)
	if err != nil || !look.At.Equal(looked.Add(time.Hour)) || len(look.UndatedKeys) != 0 {
		t.Errorf("alice's second look = %+v, %v; want an hour on, with no undated row", look, err)
	}
}
