// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// index is one index file beside the sheets (D649 §5): what cache.db keeps of one version of a
// video's bytes' pictures, so a cache.db whose pictures are thrown out keeps the sheets still on disk.
// It is written whole each time its rows change, and removed with them.
type index struct {
	PayloadHash string `json:"payloadHash"`
	Version     int64  `json:"version"`
	// Run is how the run at the version ended, absent while none has.
	Run    *indexRun    `json:"run,omitempty"`
	Sheets []indexSheet `json:"sheets"`
}

// indexRun is a run's row: the picture stream it made, and when it was made or how it failed.
type indexRun struct {
	VideoStreamIndex int64   `json:"videoStreamIndex"`
	DoneAtMs         *int64  `json:"doneAtMs,omitempty"`
	Failure          *string `json:"failure,omitempty"`
	FailedAtMs       *int64  `json:"failedAtMs,omitempty"`
	FailedOnVersion  *string `json:"failedOnVersion,omitempty"`
}

// indexSheet is a sheet's row: its index from the film's start, its image's SHA-256 and size, its
// pictures' height, and when it was made.
type indexSheet struct {
	Index         int64  `json:"index"`
	Sha256Hex     string `json:"sha256Hex"`
	SizeBytes     int64  `json:"sizeBytes"`
	PictureHeight int64  `json:"pictureHeight"`
	MadeAtMs      int64  `json:"madeAtMs"`
}

// UnmarshalJSON reads a run's row as it is written, or as a core before this one wrote it, its times
// as doneAt and failedAt (D783 §7): the next write keeps them with their unit. The older reading goes
// after one release.
func (run *indexRun) UnmarshalJSON(data []byte) error {
	type written indexRun
	var read struct {
		written
		DoneAt   json.RawMessage `json:"doneAt"`
		FailedAt json.RawMessage `json:"failedAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a pictures run: %w", err)
	}
	for _, older := range []struct {
		value json.RawMessage
		into  **int64
	}{{read.DoneAt, &read.DoneAtMs}, {read.FailedAt, &read.FailedAtMs}} {
		if len(older.value) > 0 && *older.into == nil {
			if err := strictjson.Unmarshal(older.value, older.into); err != nil {
				return fmt.Errorf("read a pictures run's older time: %w", err)
			}
		}
	}
	*run = indexRun(read.written)
	return nil
}

// UnmarshalJSON reads a sheet's row as it is written, or as a core before this one wrote it, its time
// as madeAt (D783 §7): the next write keeps it as madeAtMs. The older reading goes after one release.
func (sheet *indexSheet) UnmarshalJSON(data []byte) error {
	type written indexSheet
	var read struct {
		written
		MadeAt json.RawMessage `json:"madeAt"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a pictures sheet: %w", err)
	}
	if len(read.MadeAt) > 0 && read.MadeAtMs == 0 {
		if err := strictjson.Unmarshal(read.MadeAt, &read.MadeAtMs); err != nil {
			return fmt.Errorf("read a pictures sheet's madeAt: %w", err)
		}
	}
	*sheet = indexSheet(read.written)
	return nil
}

// nameOf is the index file of payloadHash's pictures at version.
func nameOf(payloadHash []byte, version int64) instancedir.TrickplayIndexName {
	return instancedir.TrickplayIndexName{PayloadHashHex: hex.EncodeToString(payloadHash), Version: version}
}

// writeIndex writes the index file of payloadHash's pictures at version from their rows, or removes
// it when none is kept. A failure is logged, not returned: the index is a copy, and the sweep writes
// it again (indexEveryVersionKept).
func (service *Service) writeIndex(ctx context.Context, payloadHash []byte, version int64) {
	if err := service.syncIndex(ctx, payloadHash, version); err != nil {
		service.logger.WarnContext(ctx, "a scrub-bar pictures' index file is not written; the sweep writes it again",
			slogx.EventKey, "trickplayIndexUnwritten", "payloadHash", hex.EncodeToString(payloadHash),
			"version", version, "err", err)
	}
}

// syncIndex is writeIndex, its failure returned.
func (service *Service) syncIndex(ctx context.Context, payloadHash []byte, version int64) error {
	service.indexes.Lock()
	defer service.indexes.Unlock()
	written, err := service.indexOf(ctx, payloadHash, version)
	if err != nil {
		return err
	}
	name := nameOf(payloadHash, version)
	if written.Run == nil && len(written.Sheets) == 0 {
		return service.sheets.RemoveTrickplayIndex(name)
	}
	contents, err := json.Marshal(written)
	if err != nil {
		return fmt.Errorf("encode the index: %w", err)
	}
	return service.sheets.WriteTrickplayIndex(name, contents)
}

// indexOf reads the index of payloadHash's pictures at version from their rows.
func (service *Service) indexOf(ctx context.Context, payloadHash []byte, version int64) (index, error) {
	queries := service.cache.Read()
	written := index{PayloadHash: hex.EncodeToString(payloadHash), Version: version, Sheets: []indexSheet{}}
	run, err := store.OrNotFound(queries.GetTrickplay(ctx, cachegen.GetTrickplayParams{
		PayloadHash: payloadHash, Version: version,
	}))
	switch {
	case err == nil:
		written.Run = &indexRun{
			VideoStreamIndex: run.VideoStreamIndex, Failure: run.Failure,
			DoneAtMs: run.DoneAt, FailedAtMs: run.FailedAt,
			FailedOnVersion: run.FailedOnVersion,
		}
	case !errors.Is(err, store.ErrNotFound):
		return index{}, fmt.Errorf("read the run: %w", err)
	}
	sheets, err := queries.ListTrickplaySheets(ctx, cachegen.ListTrickplaySheetsParams{
		PayloadHash: payloadHash, Version: version,
	})
	if err != nil {
		return index{}, fmt.Errorf("read the sheets: %w", err)
	}
	for _, sheet := range sheets {
		written.Sheets = append(written.Sheets, indexSheet{
			Index: sheet.SheetIndex, Sha256Hex: sheet.SheetSha256Hex, SizeBytes: sheet.SizeBytes,
			PictureHeight: sheet.PictureHeight, MadeAtMs: sheet.MadeAt,
		})
	}
	return written, nil
}

// RestoreFromIndex makes the rows of the pictures again from the index files beside the sheets, when
// cache.db keeps none, as a start finds it once its pictures part or the whole file is thrown out
// (D649 §5), and returns how many versions it kept again. Only the sheets whose images are still on
// disk are kept; a run's end is kept when it failed or when every sheet it made is, so the sweep
// makes again from the first sheet missing. An index that cannot be read, or names bytes no file has,
// is removed and logged. It runs at a start before any sweep, as ForgetTheRemoved would remove every
// sheet no row names.
func (service *Service) RestoreFromIndex(ctx context.Context) (int, error) {
	isKept, err := service.cache.Read().HasAnyTrickplay(ctx)
	if err != nil {
		return 0, fmt.Errorf("read whether any trickplay is kept: %w", err)
	}
	if isKept != 0 {
		return 0, nil
	}
	names, err := service.sheets.ListTrickplayIndexes()
	if err != nil || len(names) == 0 {
		return 0, err
	}
	isNamed, isOnDisk, err := service.namedAndOnDisk(ctx)
	if err != nil {
		return 0, err
	}
	service.files.Lock()
	defer service.files.Unlock()
	restored := 0
	for _, name := range names {
		isRestored, restoreErr := service.restoreIndexed(ctx, name, isNamed, isOnDisk)
		if restoreErr != nil {
			return restored, restoreErr
		}
		if isRestored {
			restored++
		}
	}
	return restored, nil
}

// namedAndOnDisk are the payload hashes some file has, in hex, and the images in the cache
// directory: an index is kept again only of bytes a file has, and of its sheets on disk.
func (service *Service) namedAndOnDisk(ctx context.Context) (isNamed, isOnDisk map[string]bool, err error) {
	payloadHashes, err := service.database.Read().ListPayloadHashesOfFiles(ctx)
	if err != nil {
		return nil, nil, fmt.Errorf("list the files' payload hashes: %w", err)
	}
	isNamed = make(map[string]bool, len(payloadHashes))
	for _, payloadHash := range payloadHashes {
		isNamed[hex.EncodeToString(payloadHash)] = true
	}
	images, err := service.sheets.ListTrickplaySheets()
	if err != nil {
		return nil, nil, fmt.Errorf("list the trickplay images: %w", err)
	}
	isOnDisk = make(map[string]bool, len(images))
	for _, image := range images {
		isOnDisk[image] = true
	}
	return isNamed, isOnDisk, nil
}

// restoreIndexed keeps the rows of one index file again, and says whether it kept any; an index that
// cannot be read, or of bytes no file has, is removed and logged. The caller holds service.files.
func (service *Service) restoreIndexed(
	ctx context.Context, name instancedir.TrickplayIndexName, isNamed, isOnDisk map[string]bool,
) (bool, error) {
	read, err := service.readIndex(name)
	if err == nil && !isNamed[name.PayloadHashHex] {
		err = errors.New("no file has its bytes")
	}
	if err != nil {
		service.logger.WarnContext(ctx, "a scrub-bar pictures' index file is dropped",
			slogx.EventKey, "trickplayIndexDropped", "payloadHash", name.PayloadHashHex, "version", name.Version,
			"err", err)
		return false, service.sheets.RemoveTrickplayIndex(name)
	}
	return service.keepIndexed(ctx, read, isOnDisk)
}

// readIndex reads one index file, and checks it names the bytes and version its file is named by.
func (service *Service) readIndex(name instancedir.TrickplayIndexName) (index, error) {
	contents, err := service.sheets.ReadTrickplayIndex(name)
	if err != nil {
		return index{}, err
	}
	var read index
	if err := strictjson.Unmarshal(contents, &read); err != nil {
		return index{}, fmt.Errorf("decode the index: %w", err)
	}
	if read.PayloadHash != name.PayloadHashHex || read.Version != name.Version {
		return index{}, fmt.Errorf("the index says %s at %d", read.PayloadHash, read.Version)
	}
	return read, nil
}

// keepIndexed keeps the rows an index says, of the sheets whose images isOnDisk, and writes the index
// again from them; it says whether it kept any. The caller holds service.files.
func (service *Service) keepIndexed(ctx context.Context, read index, isOnDisk map[string]bool) (bool, error) {
	payloadHash, err := hex.DecodeString(read.PayloadHash)
	if err != nil {
		return false, fmt.Errorf("the index of %s: %w", read.PayloadHash, err)
	}
	isWhole, kept := true, 0
	err = service.cache.Write(ctx, func(queries *cachegen.Queries) error {
		for _, sheet := range read.Sheets {
			if !isOnDisk[sheet.Sha256Hex] {
				isWhole = false
				continue
			}
			kept++
			if upsertErr := queries.UpsertTrickplaySheet(ctx, cachegen.UpsertTrickplaySheetParams{
				PayloadHash: payloadHash, Version: read.Version, SheetIndex: sheet.Index,
				SheetSha256Hex: sheet.Sha256Hex, SizeBytes: sheet.SizeBytes, PictureHeight: sheet.PictureHeight,
				MadeAt: sheet.MadeAtMs,
			}); upsertErr != nil {
				return upsertErr
			}
		}
		run := read.Run
		if run == nil || (run.Failure == nil && !isWhole) {
			return nil
		}
		kept++
		return queries.UpsertTrickplay(ctx, cachegen.UpsertTrickplayParams{
			PayloadHash: payloadHash, Version: read.Version, VideoStreamIndex: run.VideoStreamIndex,
			DoneAt: run.DoneAtMs, Failure: run.Failure, FailedAt: run.FailedAtMs, FailedOnVersion: run.FailedOnVersion,
		})
	})
	if err != nil {
		return false, fmt.Errorf("keep the index of %s at %d: %w", read.PayloadHash, read.Version, err)
	}
	if err := service.syncIndex(ctx, payloadHash, read.Version); err != nil {
		return false, fmt.Errorf("write the index of %s at %d again: %w", read.PayloadHash, read.Version, err)
	}
	return kept > 0, nil
}

// forgetSuperseded throws out every version of pictures older than one made, as a build before the
// older were thrown out on the newer's making left them (D649 §3).
func (service *Service) forgetSuperseded(ctx context.Context) error {
	superseded, err := service.cache.Read().ListTrickplaysSuperseded(ctx)
	if err != nil {
		return fmt.Errorf("list the trickplays superseded: %w", err)
	}
	var order []string
	versionsOf := map[string][]int64{}
	for _, row := range superseded {
		key := string(row.PayloadHash)
		if _, isListed := versionsOf[key]; !isListed {
			order = append(order, key)
		}
		versionsOf[key] = append(versionsOf[key], row.Version)
	}
	for _, key := range order {
		if err := service.forgetVersions(ctx, []byte(key), versionsOf[key]); err != nil {
			return err
		}
	}
	return nil
}

// indexEveryVersionKept writes the index of every version of pictures kept that has none, as pictures
// made before the index were left (D649 §5), and writes again each index whose version keeps no rows,
// which removes it.
func (service *Service) indexEveryVersionKept(ctx context.Context) error {
	kept, err := service.cache.Read().ListTrickplaysKept(ctx)
	if err != nil {
		return fmt.Errorf("list the trickplays kept: %w", err)
	}
	names, err := service.sheets.ListTrickplayIndexes()
	if err != nil {
		return fmt.Errorf("list the trickplay indexes: %w", err)
	}
	isIndexed := make(map[instancedir.TrickplayIndexName]bool, len(names))
	for _, name := range names {
		isIndexed[name] = true
	}
	isKept := make(map[instancedir.TrickplayIndexName]bool, len(kept))
	for _, row := range kept {
		name := nameOf(row.PayloadHash, row.Version)
		isKept[name] = true
		if !isIndexed[name] {
			if err := service.syncIndex(ctx, row.PayloadHash, row.Version); err != nil {
				return fmt.Errorf("index %s at %d: %w", name.PayloadHashHex, name.Version, err)
			}
		}
	}
	for _, name := range names {
		if isKept[name] {
			continue
		}
		payloadHash, err := hex.DecodeString(name.PayloadHashHex)
		if err != nil {
			return fmt.Errorf("the index %s: %w", name.PayloadHashHex, err)
		}
		// Written again from its rows, under the lock, so one a run is keeping now stays.
		if err := service.syncIndex(ctx, payloadHash, name.Version); err != nil {
			return fmt.Errorf("index %s at %d: %w", name.PayloadHashHex, name.Version, err)
		}
	}
	return nil
}
