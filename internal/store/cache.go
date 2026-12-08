// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"context"
	"database/sql"
	_ "embed" // the cache schema
	"errors"
	"slices"

	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// CacheApplicationID marks a SQLite file as our cache.db: 'VPMC'. It differs from persistent.db's,
// so a cache path pointed at persistent.db is refused rather than discarded.
const CacheApplicationID = 0x56504D43

//go:embed cache/schema.sql
var cacheSchema string

// ErrCacheOutdated is returned by OpenCache for a cache.db neither kept by parts nor at the last
// schema version kept whole (D646): the caller deletes the file and opens again.
var ErrCacheOutdated = errors.New("cache.db was built by another schema version; discard it")

// Cache is cache.db: the job queue, kept match candidates, artwork's last-served days, chunk
// stores and subtitle text, never backed up (schema.md).
type Cache struct {
	database *Database
	// partsDiscardedAtOpen are the parts the open dropped and built again, sorted.
	partsDiscardedAtOpen []string
}

// SizeBytes is how large cache.db is: its pages, not counting the write-ahead log.
func (cache *Cache) SizeBytes(ctx context.Context) (uint64, error) {
	return cache.database.SizeBytes(ctx)
}

// PartsDiscardedAtOpen are the names of the parts (CacheParts) OpenCache dropped and built again,
// their rows gone, sorted; none when it kept every part or built a new file.
func (cache *Cache) PartsDiscardedAtOpen() []string {
	return slices.Clone(cache.partsDiscardedAtOpen)
}

// OpenCache opens cache.db at path and brings its parts to the embedded schema's (D646): a new file
// is built whole; a part whose version changed, with the parts discarded with it, is dropped and built
// again, the others kept. A file of ours neither kept by parts nor at the last version kept whole
// returns ErrCacheOutdated, closed; a file not ours is refused.
func OpenCache(ctx context.Context, path string, options OpenOptions) (*Cache, error) {
	return openCacheOfSchema(ctx, path, options, cacheSchema)
}

// openCacheOfSchema is OpenCache with the schema given.
func openCacheOfSchema(ctx context.Context, path string, options OpenOptions, schema string) (*Cache, error) {
	parts, err := parseCacheParts(schema)
	if err != nil {
		return nil, err
	}
	database, err := open(ctx, path, options, CacheApplicationID)
	if err != nil {
		return nil, err
	}
	var discarded []string
	err = database.transact(ctx, func(transaction *sql.Tx) error {
		var bringErr error
		discarded, bringErr = bringCacheToParts(ctx, transaction, path, parts)
		return bringErr
	})
	if err != nil {
		return nil, errors.Join(err, database.Close())
	}
	return &Cache{database: database, partsDiscardedAtOpen: discarded}, nil
}

// Close closes cache.db.
func (cache *Cache) Close() error {
	return cache.database.Close()
}

// Read returns the cache queries over the read-only pool.
func (cache *Cache) Read() *cachegen.Queries {
	return cachegen.New(tallying{inner: cache.database.readers})
}

// ReadTx runs read in one read transaction on cache.db's reader pool: every query in it sees one
// commit (D303, M2).
func (cache *Cache) ReadTx(ctx context.Context, read func(queries *cachegen.Queries) error) error {
	return readTransaction(ctx, cache.database.readers, func(transaction *sql.Tx) error {
		return read(cachegen.New(tallying{inner: transaction}))
	})
}

// Write runs change in one write transaction on cache.db's single writer.
func (cache *Cache) Write(ctx context.Context, change func(queries *cachegen.Queries) error) error {
	return cache.database.transact(ctx, func(transaction *sql.Tx) error {
		return cache.database.keepingStatements(transaction, func(connection tallying) error {
			return change(cachegen.New(connection))
		})
	})
}
