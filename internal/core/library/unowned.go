// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock"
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
	return recordUnownedFiles(ctx, admin.database, admin.cache, admin.clock)
}

// recordUnownedFiles is RecordUnownedFiles for the admin service and the ingest, which a scan that
// places a file in a library calls too (D671 §9); a nil cache records nothing.
func recordUnownedFiles(ctx context.Context, database *store.Database, cache *store.Cache, now clock.Clock) error {
	if cache == nil {
		return nil
	}
	unowned, err := database.Read().ListUnownedFiles(ctx)
	if err != nil {
		return fmt.Errorf("list the files no library owns: %w", err)
	}
	evictableFrom := now.Now().Add(unownedKeptFor).UnixMilli()
	return cache.Write(ctx, func(queries *cachegen.Queries) error {
		return recordUnowned(ctx, queries, unowned, evictableFrom)
	})
}

// UseCache has a scan that places a file in a library, a new one or one brought back or moved, forget
// cache.db's record of it as no library's (D671 §9); without, it records nothing.
func (ingester *Ingester) UseCache(cache *store.Cache) { ingester.cache = cache }

// placedInLibraries brings the record of the files no library owns up to date after a batch that
// placed files in libraries, when any is recorded: one moved back into a library's folder is owned
// again. The batch is stored, so a failure is logged, and the next folder change or start records it.
func (ingester *Ingester) placedInLibraries(ctx context.Context) {
	if ingester.cache == nil {
		return
	}
	recorded, err := ingester.cache.Read().ListUnownedFileRecords(ctx)
	if err == nil && len(recorded) > 0 {
		err = recordUnownedFiles(ctx, ingester.database, ingester.cache, ingester.clock)
	}
	if err != nil {
		ingester.logger.WarnContext(ctx, "the files no library owns could not be recorded",
			slogx.EventKey, "unownedFilesNotRecorded", "err", err)
	}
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
