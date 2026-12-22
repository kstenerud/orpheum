// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"fmt"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/store"
)

// FilesByUse are the ids of every live video file a library covers whose probe is kept, in the order
// owed work is made (D649 §4): the files someone is part-way through first, the latest watched
// first, as Home's Continue watching reads a position (ResumeAtMs); then the rest by when anyone
// last played them, the latest first; then those never played, the newest found first; and the
// rest by id. A sweep making a raise's owed work goes through them in this order, so what is about
// to be watched is made before what was found long ago and never opened.
func FilesByUse(ctx context.Context, database *store.Database, config IntSettings) ([]int64, error) {
	queries := database.Read()
	files, err := queries.ListFilesByUse(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the files by use: %w", err)
	}
	positions, err := queries.ListPartwayPositions(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the positions past a file's start: %w", err)
	}
	thresholds, err := ReadResumeThresholds(ctx, config)
	if err != nil {
		return nil, err
	}
	positionFileIDs := make([]int64, 0, len(positions))
	for _, position := range positions {
		positionFileIDs = append(positionFileIDs, position.FileID)
	}
	credits, err := ReadCreditsStarts(ctx, queries, positionFileIDs)
	if err != nil {
		return nil, err
	}
	// partwayAt is when a file's latest position part-way through it was watched, by anyone.
	partwayAt := map[int64]int64{}
	for _, position := range positions {
		end := credits.EndOf(position.FileID, position.DurationMs, position.IsTitleWatched == 1)
		if thresholds.ResumeAtMs(position.PositionMs, position.PositionReadAtMs, position.MarkedAtMs, end) > 0 {
			partwayAt[position.FileID] = max(partwayAt[position.FileID], position.PositionReadAtMs)
		}
	}
	var partway, rest []int64
	for _, file := range files {
		if _, isPartway := partwayAt[file.ID]; isPartway {
			partway = append(partway, file.ID)
		} else {
			rest = append(rest, file.ID)
		}
	}
	// Stable, so files part-way at the same moment keep the query's order.
	slices.SortStableFunc(partway, func(first, second int64) int {
		return cmp.Compare(partwayAt[second], partwayAt[first])
	})
	return append(partway, rest...), nil
}

// StartingSettings read each setting's starting value: the order of use for an owner given no
// settings.
type StartingSettings struct{}

// Int is the starting value of the setting key.
func (StartingSettings) Int(_ context.Context, key settings.Key) (int64, error) {
	return settings.StartingInt(key), nil
}
