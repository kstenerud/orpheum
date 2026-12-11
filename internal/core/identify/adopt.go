// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"

	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// adopt has a library's pass file, from now on, the titles of the videos it files whose filing
// library files none of their files any more, and their series: a library deleted, another of its
// kind whose folder inside the filer's now owns their places (D671 §1), or a place of theirs in its
// folder that now speaks for them (D363 §5, §10; D664 §4). They keep their ids and their history,
// so a library that covers what another did finds it as it was. Read first, it takes the writer
// only when there is one to adopt, and logs each.
func (pass *Pass) adopt(ctx context.Context, libraryID int64) error {
	queries := pass.database.Read()
	titleIDs, err := titlesToAdopt(ctx, queries, libraryID)
	if err != nil {
		return err
	}
	seriesIDs, err := queries.ListSeriesToAdopt(ctx, &libraryID)
	if err != nil {
		return fmt.Errorf("list the series library %d adopts: %w", libraryID, err)
	}
	if len(titleIDs) == 0 && len(seriesIDs) == 0 {
		return nil
	}
	err = pass.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if adoptErr := setFilingLibrary(ctx, queries, libraryID, titleIDs); adoptErr != nil {
			return adoptErr
		}
		// A series follows its episodes once they are this library's.
		followed, listErr := queries.ListSeriesToAdopt(ctx, &libraryID)
		if listErr != nil {
			return fmt.Errorf("list the series library %d adopts: %w", libraryID, listErr)
		}
		if adoptErr := setFilingLibrary(ctx, queries, libraryID, followed); adoptErr != nil {
			return adoptErr
		}
		pass.logger.InfoContext(ctx, "a library's pass files titles another library filed, which files them no more",
			slogx.EventKey, "libraryTitlesAdopted",
			"libraryId", libraryID, "titleIds", titleIDs, "seriesIds", followed)
		return nil
	})
	if err != nil {
		return fmt.Errorf("adopt titles into library %d: %w", libraryID, err)
	}
	return nil
}

// titlesToAdopt are the titles of the videos libraryID covers that it files and their filing library
// files none of, by the place that speaks for each of their files (D664 §4).
func titlesToAdopt(ctx context.Context, queries *sqlcgen.Queries, libraryID int64) ([]int64, error) {
	rows, err := queries.ListWorksToAdopt(ctx, libraryID)
	if err != nil || len(rows) == 0 {
		return nil, wrapAdopting(err, libraryID)
	}
	adopting, err := queries.GetLibraryForIdentify(ctx, libraryID)
	if err != nil {
		return nil, wrapAdopting(err, libraryID)
	}
	fileIDs := map[int64]bool{}
	for _, row := range rows {
		fileIDs[row.FileID] = true
	}
	places, err := readPlacesOfFiles(ctx, queries, adopting.Kind, slices.Sorted(maps.Keys(fileIDs)),
		storedNFOBody(queries))
	if err != nil {
		return nil, wrapAdopting(err, libraryID)
	}
	filesHere, filesThere := map[int64]bool{}, map[int64]bool{} // by title: files this library, its own
	for _, row := range rows {
		filesHere[row.WorkID] = filesHere[row.WorkID] || places.filedBy(row.FileID, libraryID)
		filingLibrary := ptr.ValueOrZero(row.FilingLibraryID)
		filesThere[row.WorkID] = filesThere[row.WorkID] || places.filedBy(row.FileID, filingLibrary)
	}
	var titleIDs []int64
	for _, titleID := range slices.Sorted(maps.Keys(filesHere)) {
		if filesHere[titleID] && !filesThere[titleID] {
			titleIDs = append(titleIDs, titleID)
		}
	}
	return titleIDs, nil
}

// wrapAdopting says an error was met listing the titles a library adopts; nil for none.
func wrapAdopting(err error, libraryID int64) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("list the titles library %d adopts: %w", libraryID, err)
}

// setFilingLibrary has libraryID's pass file the items named.
func setFilingLibrary(ctx context.Context, queries *sqlcgen.Queries, libraryID int64, itemIDs []int64) error {
	if len(itemIDs) == 0 {
		return nil
	}
	encoded, err := json.Marshal(itemIDs)
	if err != nil {
		return fmt.Errorf("encode %d item ids: %w", len(itemIDs), err)
	}
	err = queries.SetItemsFilingLibrary(ctx, sqlcgen.SetItemsFilingLibraryParams{
		LibraryID: &libraryID, ItemIdsJSON: string(encoded),
	})
	if err != nil {
		return fmt.Errorf("adopt %d items into library %d: %w", len(itemIDs), libraryID, err)
	}
	return nil
}
