// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A person's order of libraries is always every library they reach (D722 §4): all of them
// favourites, by name, until they keep an order; then as kept, a library made since at the foot of
// the favourites, and one they no longer reach left out and back in its place when they reach it
// again.
func TestLibraryOrder_IsAlwaysEveryLibraryThePersonReaches(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	order := func(reachedByName ...int64) string {
		t.Helper()
		got, err := service.LibraryOrder(t.Context(), userID, reachedByName)
		if err != nil {
			t.Fatal(err)
		}
		return fmt.Sprintf("%v, %d favourites", got.LibraryIDs, got.FavoriteCount)
	}
	if got, want := order(3, 1, 2), "[3 1 2], 3 favourites"; got != want {
		t.Errorf("with nothing kept: %s; want %s, by name and all favourites", got, want)
	}
	if got, want := order(), "[], 0 favourites"; got != want {
		t.Errorf("with nothing kept and no library reached: %s; want %s", got, want)
	}

	kept := LibraryOrder{LibraryIDs: []int64{2, 3, 1}, FavoriteCount: 1}
	if err := service.SetLibraryOrder(t.Context(), userID, kept, []int64{3, 1, 2}); err != nil {
		t.Fatal(err)
	}
	for _, each := range []struct{ name, got, want string }{
		{"as kept", order(3, 1, 2), "[2 3 1], 1 favourites"},
		{"with libraries 5 and 4 made since, 5 the first by name", order(5, 3, 1, 4, 2), "[2 5 4 3 1], 3 favourites"},
		{"with the favourite no longer reached", order(3, 1), "[3 1], 0 favourites"},
		{"with one below the line no longer reached", order(1, 2), "[2 1], 1 favourites"},
		{"with every library reached again", order(3, 1, 2), "[2 3 1], 1 favourites"},
	} {
		if each.got != each.want {
			t.Errorf("%s: %s; want %s", each.name, each.got, each.want)
		}
	}

	// An order that names some of the libraries leaves the others unplaced.
	onlyOne := LibraryOrder{LibraryIDs: []int64{1}}
	if err := service.SetLibraryOrder(t.Context(), userID, onlyOne, []int64{3, 1, 2}); err != nil {
		t.Fatal(err)
	}
	if got, want := order(3, 1, 2), "[3 2 1], 2 favourites"; got != want {
		t.Errorf("with only library 1 placed, below the line: %s; want %s", got, want)
	}
}

// An order is kept whole or not at all (D722 §4): one naming a library the person does not reach,
// naming one twice, or with more favourites than libraries, or fewer than none, is refused, and the
// order kept before it stands.
func TestSetLibraryOrder_RefusesAnOrderThatIsNotOneOfTheLibrariesReached(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)))
	userID := storetest.InsertUser(t, database, "alice", "admin")
	reached := []int64{1, 2}
	if err := service.SetLibraryOrder(t.Context(), userID,
		LibraryOrder{LibraryIDs: []int64{2, 1}, FavoriteCount: 2}, reached); err != nil {
		t.Fatal(err)
	}
	for name, order := range map[string]LibraryOrder{
		"a library not reached":       {LibraryIDs: []int64{1, 3}, FavoriteCount: 1},
		"a library named twice":       {LibraryIDs: []int64{1, 2, 1}, FavoriteCount: 1},
		"more favourites than named":  {LibraryIDs: []int64{1, 2}, FavoriteCount: 3},
		"fewer favourites than none":  {LibraryIDs: []int64{1, 2}, FavoriteCount: -1},
		"a favourite of no library":   {FavoriteCount: 1},
		"a library not reached alone": {LibraryIDs: []int64{9}},
	} {
		if err := service.SetLibraryOrder(t.Context(), userID, order, reached); !errors.Is(err, ErrLibraryOrder) {
			t.Errorf("%s: err = %v; want ErrLibraryOrder", name, err)
		}
	}
	got, err := service.LibraryOrder(t.Context(), userID, reached)
	if err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(got.LibraryIDs) != "[2 1]" || got.FavoriteCount != 2 {
		t.Errorf("after the refusals: %+v; want the order kept before them, [2 1] and 2 favourites", got)
	}
}
