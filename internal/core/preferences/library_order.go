// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// axisLibraryOrder is a person's axis at the user scope: the order they keep their libraries in, and
// how many of them, from the first, are their favourites (D722 §4).
const axisLibraryOrder = "library_order"

// ErrLibraryOrder is an order of libraries that cannot be kept: a library named twice, one the
// person does not reach, or a count of favourites that is not a count of the libraries named.
var ErrLibraryOrder = errors.New("no such order of libraries")

// LibraryOrder is the order a person keeps their libraries in (D722 §4): LibraryIDs from the first,
// the first FavoriteCount of them their favourites, which stand in the navigation.
type LibraryOrder struct {
	LibraryIDs    []int64 `json:"libraryIds"`
	FavoriteCount int     `json:"favoriteCount"`
}

// LibraryOrder is userID's order of reachedByName, the libraries they reach in name order, and it
// is always every one of them (D722 §4): with nothing kept, in name order and all favourites; else as
// kept, a library they no longer reach left out, and one they have not placed at the foot of their
// favourites.
func (service *Service) LibraryOrder(ctx context.Context, userID int64, reachedByName []int64) (LibraryOrder, error) {
	personal, err := service.database.Read().ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return LibraryOrder{}, fmt.Errorf("read user %d's preferences: %w", userID, err)
	}
	kept := LibraryOrder{}
	for _, preference := range personal {
		if preference.Axis != axisLibraryOrder {
			continue
		}
		if err := strictjson.Unmarshal([]byte(preference.ValueJSON), &kept); err != nil {
			return LibraryOrder{}, fmt.Errorf("read user %d's %s: %w", userID, axisLibraryOrder, err)
		}
	}
	return completeOrder(kept, reachedByName), nil
}

// completeOrder is kept as an order of every library of reachedByName and no other: kept's
// favourites that are reached, then the reached libraries kept does not name, in name order, as
// favourites too, then the rest of kept's that are reached.
func completeOrder(kept LibraryOrder, reachedByName []int64) LibraryOrder {
	favoriteCount := min(max(kept.FavoriteCount, 0), len(kept.LibraryIDs))
	isReached := func(libraryID int64) bool { return slices.Contains(reachedByName, libraryID) }
	order := make([]int64, 0, len(reachedByName))
	for _, libraryID := range kept.LibraryIDs[:favoriteCount] {
		if isReached(libraryID) {
			order = append(order, libraryID)
		}
	}
	for _, libraryID := range reachedByName {
		if !slices.Contains(kept.LibraryIDs, libraryID) {
			order = append(order, libraryID)
		}
	}
	complete := LibraryOrder{FavoriteCount: len(order)}
	for _, libraryID := range kept.LibraryIDs[favoriteCount:] {
		if isReached(libraryID) {
			order = append(order, libraryID)
		}
	}
	complete.LibraryIDs = order
	return complete
}

// SetLibraryOrder keeps order as userID's, whole (D722 §4). It names each library once and only
// libraries of reached, those the person reaches, and its favourites are a count of them; anything
// else is ErrLibraryOrder. It need not name every one: one left unnamed is unplaced, as a library
// made later is (LibraryOrder).
func (service *Service) SetLibraryOrder(ctx context.Context, userID int64, order LibraryOrder, reached []int64) error {
	if order.FavoriteCount < 0 || order.FavoriteCount > len(order.LibraryIDs) {
		return fmt.Errorf("%d favourites of %d libraries: %w", order.FavoriteCount, len(order.LibraryIDs),
			ErrLibraryOrder)
	}
	for index, libraryID := range order.LibraryIDs {
		if !slices.Contains(reached, libraryID) {
			return fmt.Errorf("library %d is not reached: %w", libraryID, ErrLibraryOrder)
		}
		if slices.Contains(order.LibraryIDs[:index], libraryID) {
			return fmt.Errorf("library %d is named twice: %w", libraryID, ErrLibraryOrder)
		}
	}
	if order.LibraryIDs == nil {
		order.LibraryIDs = []int64{}
	}
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		at := place{userID: userID, scope: scopeUser, axis: axisLibraryOrder}
		return service.set(ctx, queries, replacing, at, order)
	})
	if err != nil {
		return fmt.Errorf("keep user %d's %s: %w", userID, axisLibraryOrder, err)
	}
	return nil
}
