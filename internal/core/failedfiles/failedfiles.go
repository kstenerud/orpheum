// SPDX-License-Identifier: AGPL-3.0-or-later

package failedfiles

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/core/unexpected"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// What is the thing of a file that failed, in the admin's words.
type What string

// The things of a file that fail.
const (
	WhatPlay      What = "play"
	WhatScan      What = "scan"
	WhatPictures  What = "pictures"
	WhatSubtitles What = "subtitles"
	WhatSound     What = "sound"
)

// whatOfKind is what failed when a job of kind does; a kind not named here is the file's scan, which
// every other work on a file is a part of.
func whatOfKind(kind string) What {
	switch jobs.Kind(kind) {
	case jobs.KindMakeChunks:
		return WhatPlay
	case jobs.KindExtractSubtitle, jobs.KindConvertFetchedSubtitle:
		return WhatSubtitles
	case jobs.KindTrickplay:
		return WhatPictures
	default:
		return WhatScan
	}
}

// Row is one file and one thing that failed of it.
type Row struct {
	FileID int64
	What   What
	// Kind is the kind of work that failed, for a failure of unknown cause; empty for one kept as a
	// fact, whose What says as much as is kept.
	Kind string
	// Error is the newest failure's words, whole: a path may be in them.
	Error string
	// Version is the Orpheum version the newest failure happened on; empty for a fact kept before
	// facts kept one (D583 §2).
	Version string
	// FirstAt and LastAt are when it first and last failed; zero for scrub-bar pictures whose fact
	// was kept before their facts kept a time (D583 §2).
	FirstAt, LastAt time.Time
	// Count is how many times it failed: a failure of unknown cause's own count, or the facts of
	// the file that failed.
	Count int64
	// Path is where the file is, for the admin's eyes alone.
	Path string
}

// Key names the row among the list's, the same at every reading: what an admin's seen rows are
// kept by when the row keeps no time.
func (row Row) Key() string {
	return strconv.FormatInt(row.FileID, 10) + "/" + string(row.What) + "/" + row.Kind
}

// Parts are what a Lister reads.
type Parts struct {
	Database *store.Database
	Cache    *store.Cache
	// Unknown keeps the failures of unknown cause.
	Unknown *unexpected.Recorder
	// Clock and Version are when a player's failure is kept, and the server's version it is kept
	// with (PlayerFailed).
	Clock   clock.Clock
	Version string
}

// Lister gathers the list of files that failed.
type Lister struct {
	parts Parts
}

// NewLister returns the lister over parts.
func NewLister(parts Parts) *Lister {
	return &Lister{parts: parts}
}

// List is every file that failed and what failed of it: the newest failure first, the rows that
// keep no time last.
func (lister *Lister) List(ctx context.Context) ([]Row, error) {
	unknown, err := lister.unknown(ctx)
	if err != nil {
		return nil, err
	}
	facts, err := lister.facts(ctx)
	if err != nil {
		return nil, err
	}
	pictures, err := lister.pictures(ctx)
	if err != nil {
		return nil, err
	}
	played, err := lister.played(ctx)
	if err != nil {
		return nil, err
	}
	noPicture, err := lister.noPicture(ctx)
	if err != nil {
		return nil, err
	}
	failed := withNoPicture(withPlayed(slices.Concat(unknown, facts, pictures), played), noPicture)
	rows, err := lister.withPaths(ctx, failed)
	if err != nil {
		return nil, err
	}
	slices.SortStableFunc(rows, func(a, b Row) int {
		return cmp.Or(b.LastAt.Compare(a.LastAt), cmp.Compare(a.FileID, b.FileID), cmp.Compare(a.What, b.What))
	})
	return rows, nil
}

// unknown are the failures of unknown cause whose subject is a file, a chunk store or a fetched
// subtitle.
func (lister *Lister) unknown(ctx context.Context) ([]Row, error) {
	report, err := lister.parts.Unknown.Report(ctx)
	if err != nil {
		return nil, fmt.Errorf("read the failures of unknown cause: %w", err)
	}
	var rows []Row
	for _, kind := range report.Kinds {
		for _, failure := range kind.Failures {
			fileID, err := lister.fileOf(ctx, failure.Subject)
			if err != nil {
				return nil, err
			}
			if fileID == 0 {
				continue
			}
			rows = append(rows, Row{
				FileID: fileID, What: whatOfKind(failure.Kind), Kind: failure.Kind, Error: failure.Error,
				Version: failure.Version, FirstAt: failure.FirstAt, LastAt: failure.LastAt, Count: failure.Count,
			})
		}
	}
	return rows, nil
}

// NoPictureError is the words a file with no picture is listed with: why it is not a video.
const NoPictureError = "This file has no picture, so it is not shown as a video."

// noPicture are the files a scan found no picture in, each its scan's row (library.ReasonNoPicture,
// media-kinds-and-sets.md §11.2). Its place keeps no time it was found so, only the last scan's, so
// the row keeps none: it is unseen until an admin has looked at the list while it was in it, and not
// again while the file is the same file (Row.Key).
func (lister *Lister) noPicture(ctx context.Context) ([]Row, error) {
	reason := library.ReasonNoPicture
	fileIDs, err := lister.parts.Database.Read().ListFilesWithNoPicture(ctx, &reason)
	if err != nil {
		return nil, fmt.Errorf("list the files with no picture: %w", err)
	}
	rows := make([]Row, 0, len(fileIDs))
	for _, fileID := range fileIDs {
		rows = append(rows, Row{FileID: fileID, What: WhatScan, Error: NoPictureError, Count: 1})
	}
	return rows, nil
}

// withNoPicture is rows with the files that have no picture, each in place of any other row of its
// scan with no kind of work: what a read of it as a video failed at, before it was found to have no
// picture, is beside the point, and one file's scan is one row.
func withNoPicture(rows, noPicture []Row) []Row {
	hasNoPicture := make(map[int64]bool, len(noPicture))
	for _, row := range noPicture {
		hasNoPicture[row.FileID] = true
	}
	rows = slices.DeleteFunc(rows, func(row Row) bool {
		return hasNoPicture[row.FileID] && row.What == WhatScan && row.Kind == ""
	})
	return append(rows, noPicture...)
}

// fileOf is the file a failure's subject names or is of; 0 when it names none, or one that is gone.
func (lister *Lister) fileOf(ctx context.Context, subject string) (int64, error) {
	target, ok := jobs.TargetOf(subject)
	if !ok {
		return 0, nil
	}
	var fileID int64
	var err error
	switch {
	case target.FileID != 0:
		return target.FileID, nil
	case target.ChunkStoreID != 0:
		var chunkStore cachegen.ChunkStore
		chunkStore, err = lister.parts.Cache.Read().GetChunkStore(ctx, target.ChunkStoreID)
		fileID = chunkStore.SourceFile
	case target.FetchedSubtitleID != 0:
		fileID, err = lister.parts.Database.Read().GetVideoFileOfFetchedSubtitle(ctx, target.FetchedSubtitleID)
	default:
		return 0, nil
	}
	if _, err = store.OrNotFound(fileID, err); errors.Is(err, store.ErrNotFound) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("find the file of %s: %w", subject, err)
	}
	return fileID, nil
}

// facts are the failures kept as facts in persistent.db, the facts of one file and one thing one
// row: its newest words, its first and last time, and how many there are.
func (lister *Lister) facts(ctx context.Context) ([]Row, error) {
	facts, err := lister.parts.Database.Read().ListFailedFileFacts(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the failures kept as facts: %w", err)
	}
	var rows []Row
	for _, fact := range facts { // ordered by file, thing and time
		if fact.FileID == nil {
			continue
		}
		failedAt := time.UnixMilli(fact.FailedAtMs)
		if last := len(rows) - 1; last >= 0 && rows[last].FileID == *fact.FileID && rows[last].What == What(fact.What) {
			rows[last].Error, rows[last].LastAt = fact.Failure, failedAt
			rows[last].Version = ptr.ValueOrZero(fact.FailedOnVersion)
			rows[last].Count++
			continue
		}
		rows = append(rows, Row{
			FileID: *fact.FileID, What: What(fact.What), Error: fact.Failure,
			Version: ptr.ValueOrZero(fact.FailedOnVersion), FirstAt: failedAt, LastAt: failedAt, Count: 1,
		})
	}
	return rows, nil
}

// pictures are the scrub-bar pictures FFmpeg could not make, kept by payload hash in cache.db, under
// each live file of the bytes: the newest trickplay version's words, the Orpheum version it failed on,
// when its versions first and last failed, and how many versions failed. A failure kept with no time
// leaves the row's times zero, and one with no Orpheum version leaves it empty.
func (lister *Lister) pictures(ctx context.Context) ([]Row, error) {
	failures, err := lister.parts.Cache.Read().ListTrickplayFailures(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the scrub-bar pictures that failed: %w", err)
	}
	var rows []Row
	for start := 0; start < len(failures); { // a hash's newest version first
		newest, end := failures[start], start+1
		for end < len(failures) && slices.Equal(failures[end].PayloadHash, newest.PayloadHash) {
			end++
		}
		firstAt, lastAt := failedAtOf(failures[start:end])
		fileIDs, err := lister.parts.Database.Read().ListLiveFileIDsOfPayloadHash(ctx, newest.PayloadHash)
		if err != nil {
			return nil, fmt.Errorf("find the files of the pictures that failed: %w", err)
		}
		for _, fileID := range fileIDs {
			if fileID != nil {
				rows = append(rows, Row{
					FileID: *fileID, What: WhatPictures, Error: newest.Failure,
					Version: ptr.ValueOrZero(newest.FailedOnVersion), FirstAt: firstAt, LastAt: lastAt,
					Count: int64(end - start),
				})
			}
		}
		start = end
	}
	return rows, nil
}

// failedAtOf is when the earliest and the latest of failures happened, of those that keep a time;
// zero when none does.
func failedAtOf(failures []cachegen.ListTrickplayFailuresRow) (firstAt, lastAt time.Time) {
	for _, failure := range failures {
		if failure.FailedAt == nil {
			continue
		}
		at := time.UnixMilli(*failure.FailedAt)
		if firstAt.IsZero() || at.Before(firstAt) {
			firstAt = at
		}
		if at.After(lastAt) {
			lastAt = at
		}
	}
	return firstAt, lastAt
}

// withPaths is rows with where each file is, and without the rows of a file with no live place.
func (lister *Lister) withPaths(ctx context.Context, rows []Row) ([]Row, error) {
	ids := make([]int64, 0, len(rows))
	for _, row := range rows {
		ids = append(ids, row.FileID)
	}
	encoded, err := json.Marshal(ids)
	if err != nil {
		return nil, fmt.Errorf("encode the failed files' ids: %w", err)
	}
	places, err := lister.parts.Database.Read().ListLivePathsOfFiles(ctx, string(encoded))
	if err != nil {
		return nil, fmt.Errorf("find where the failed files are: %w", err)
	}
	paths := make(map[int64]string, len(places))
	for _, place := range places {
		if place.FileID != nil {
			paths[*place.FileID] = place.Path
		}
	}
	there := make([]Row, 0, len(rows))
	for _, row := range rows {
		if path, isThere := paths[row.FileID]; isThere {
			row.Path = path
			there = append(there, row)
		}
	}
	return there, nil
}

// IsUnseen is whether an admin who last looked at seenAt has not looked at the row: it failed after
// that, or it keeps no time and its key is not among seenUndated.
func (row Row) IsUnseen(seenAt time.Time, seenUndated []string) bool {
	if row.LastAt.IsZero() {
		return !slices.Contains(seenUndated, row.Key())
	}
	return row.LastAt.After(seenAt)
}

// Unseen is how many of rows an admin has not looked at.
func Unseen(rows []Row, seenAt time.Time, seenUndated []string) int {
	unseen := 0
	for _, row := range rows {
		if row.IsUnseen(seenAt, seenUndated) {
			unseen++
		}
	}
	return unseen
}

// UndatedKeys are the keys of the rows that keep no time: what a look at the list keeps as seen.
func UndatedKeys(rows []Row) []string {
	keys := []string{}
	for _, row := range rows {
		if row.LastAt.IsZero() {
			keys = append(keys, row.Key())
		}
	}
	return keys
}

// Reported are rows as a problem report holds them: without where each file is (D583 §4).
func Reported(rows []Row) []problemreport.FailedFile {
	reported := make([]problemreport.FailedFile, 0, len(rows))
	for _, row := range rows {
		reported = append(reported, problemreport.FailedFile{
			FileID: row.FileID, What: string(row.What), Kind: row.Kind, Error: row.Error, Version: row.Version,
			FirstAt: row.FirstAt, LastAt: row.LastAt, Count: row.Count,
		})
	}
	return reported
}

// Reported is the list as a problem report gathers it.
func (lister *Lister) Reported(ctx context.Context) ([]problemreport.FailedFile, error) {
	rows, err := lister.List(ctx)
	if err != nil {
		return nil, err
	}
	return Reported(rows), nil
}
