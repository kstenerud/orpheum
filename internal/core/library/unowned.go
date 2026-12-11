// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// unownedKeptFor is how long a file no library owns keeps its cached data from when it was last owned
// (D671 §9): an admin who moves a folder back within the day finds it as it was.
const unownedKeptFor = 24 * time.Hour

// UseCache has the admin service record in cache.db when each file no library owns may lose its cached
// data (D671 §9); without, it records nothing.
func (admin *Admin) UseCache(cache *store.Cache) { admin.cache = cache }

// RecordUnownedFiles brings cache.db's record of the files no library owns up to persistent.db's: each
// one unrecorded is evictable a day from now, and each a library owns again is forgotten (D671 §9).
// A change to the libraries' folders calls it as it ends, and the start once, which gives each file
// left unowned while the core was down, or by a cache discarded, a fresh day.
func (admin *Admin) RecordUnownedFiles(ctx context.Context) error {
	if admin.cache == nil {
		return nil
	}
	unowned, err := admin.database.Read().ListUnownedFiles(ctx)
	if err != nil {
		return fmt.Errorf("list the files no library owns: %w", err)
	}
	evictableFrom := admin.clock.Now().Add(unownedKeptFor).UnixMilli()
	return admin.cache.Write(ctx, func(queries *cachegen.Queries) error {
		return recordUnowned(ctx, queries, unowned, evictableFrom)
	})
}

// recordUnowned makes cache.db's record the files unowned: each unrecorded is evictable from
// evictableFrom, and each recorded and not among them is forgotten.
func recordUnowned(ctx context.Context, queries *cachegen.Queries, unowned []int64, evictableFrom int64) error {
	recorded, err := queries.ListUnownedFileRecords(ctx)
	if err != nil {
		return fmt.Errorf("list the files recorded as no library's: %w", err)
	}
	for _, fileID := range recorded {
		if slices.Contains(unowned, fileID) {
			continue
		}
		if err := queries.ForgetUnownedFile(ctx, fileID); err != nil {
			return fmt.Errorf("forget file %d, a library's again: %w", fileID, err)
		}
	}
	for _, fileID := range unowned {
		if slices.Contains(recorded, fileID) {
			continue
		}
		record := cachegen.RecordUnownedFileParams{FileID: fileID, EvictableFrom: evictableFrom}
		err := queries.RecordUnownedFile(ctx, record)
		if err != nil {
			return fmt.Errorf("record file %d as no library's: %w", fileID, err)
		}
	}
	return nil
}

// unownedChanged records the files a change to the libraries' folders left to no library or gave one
// again; the change is made, so a failure is logged, and the next change or start records them.
func (admin *Admin) unownedChanged(ctx context.Context) {
	if err := admin.RecordUnownedFiles(ctx); err != nil {
		admin.log().WarnContext(ctx, "the files no library owns could not be recorded",
			slogx.EventKey, "unownedFilesNotRecorded", "err", err)
	}
}
