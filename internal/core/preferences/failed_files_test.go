// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"fmt"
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
	if err != nil || !look.LastLookAt.IsZero() || len(look.UndatedKeys) != 0 {
		t.Fatalf("look before any = %+v, %v; want the zero look", look, err)
	}
	if _, err = service.LookAtFailedFiles(t.Context(), alice, []string{"7/pictures/"}); err != nil {
		t.Fatal(err)
	}
	look, err = service.FailedFilesLastLook(t.Context(), alice)
	if err != nil || !look.LastLookAt.Equal(looked) || !slices.Equal(look.UndatedKeys, []string{"7/pictures/"}) {
		t.Errorf("alice's look = %+v, %v; want at %v with the row seen", look, err, looked)
	}
	if bobs, bobsErr := service.FailedFilesLastLook(t.Context(), bob); bobsErr != nil || !bobs.LastLookAt.IsZero() {
		t.Errorf("bob's look = %+v, %v; want none: alice's look is her own", bobs, bobsErr)
	}

	fakeClock.Advance(time.Hour)
	if _, err = service.LookAtFailedFiles(t.Context(), alice, nil); err != nil {
		t.Fatal(err)
	}
	look, err = service.FailedFilesLastLook(t.Context(), alice)
	if err != nil || !look.LastLookAt.Equal(looked.Add(time.Hour)) || len(look.UndatedKeys) != 0 {
		t.Errorf("alice's second look = %+v, %v; want an hour on, with no undated row", look, err)
	}
}

// D783 §7: a last look an older release kept, its instant then atMs, still reads.
func TestFailedFilesLastLook_ReadsALookKeptUnderItsOlderName(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)))
	alice := storetest.InsertUser(t, database, "alice", "admin")
	looked := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	storetest.ExecRaw(t, database.Path(), fmt.Sprintf(`INSERT INTO preference (user_id, scope, scope_id, axis,
		value_json, set_at_ms) VALUES (%d, 'user', 0, 'failedFilesLastLook',
		'{"atMs":%d,"undatedKeys":["7/pictures/"]}', 0)`, alice, looked.UnixMilli()))

	look, err := service.FailedFilesLastLook(t.Context(), alice)
	if err != nil || !look.LastLookAt.Equal(looked) || !slices.Equal(look.UndatedKeys, []string{"7/pictures/"}) {
		t.Errorf("the older look = %+v, %v; want at %v with the row seen", look, err, looked)
	}
}
