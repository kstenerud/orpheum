// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/store/cachegen"
)

// Forget throws out the pictures made of a file's bytes, at every version, once the probe's facts
// they were made from change (library.DerivedDroppers.Trickplay, D392 §3): their rows, then each
// sheet's image no other row names. It says whether there were any.
func (service *Service) Forget(ctx context.Context, of library.DerivedOf) (bool, error) {
	return service.forget(ctx, of.PayloadHash)
}

// forget throws out what is kept of payloadHash's pictures, and their index files.
func (service *Service) forget(ctx context.Context, payloadHash []byte) (bool, error) {
	service.files.Lock()
	defer service.files.Unlock()
	var images []string
	var versions []int64
	var forgotten int64
	err := service.cache.Write(ctx, func(queries *cachegen.Queries) error {
		var err error
		if images, err = queries.ListTrickplaySheetFilesOf(ctx, payloadHash); err != nil {
			return err
		}
		if versions, err = queries.ListTrickplayVersionsOf(ctx, payloadHash); err != nil {
			return err
		}
		sheets, err := queries.DeleteTrickplaySheetsOf(ctx, payloadHash)
		if err != nil {
			return err
		}
		rows, err := queries.DeleteTrickplayOf(ctx, payloadHash)
		forgotten = sheets + rows
		return err
	})
	if err != nil {
		return false, fmt.Errorf("forget the trickplay of %s: %w", hex.EncodeToString(payloadHash), err)
	}
	for _, version := range versions {
		service.writeIndex(ctx, payloadHash, version)
	}
	for _, image := range images {
		if err := service.removeUnnamed(ctx, image); err != nil {
			return true, err
		}
	}
	return forgotten > 0, nil
}

// forgetOlderThan throws out every version of payloadHash's pictures older than version, made at
// version (D649 §3): their rows, their index files, and each sheet's image no other row names.
func (service *Service) forgetOlderThan(ctx context.Context, payloadHash []byte, version int64) error {
	versions, err := service.cache.Read().ListTrickplayVersionsOf(ctx, payloadHash)
	if err != nil {
		return fmt.Errorf("list the trickplay versions of %s: %w", hex.EncodeToString(payloadHash), err)
	}
	var older []int64
	for _, kept := range versions {
		if kept < version {
			older = append(older, kept)
		}
	}
	return service.forgetVersions(ctx, payloadHash, older)
}

// forgetVersions throws out the versions named of payloadHash's pictures: their rows, their index
// files, and each sheet's image no other row names.
func (service *Service) forgetVersions(ctx context.Context, payloadHash []byte, versions []int64) error {
	if len(versions) == 0 {
		return nil
	}
	service.files.Lock()
	defer service.files.Unlock()
	var images []string
	err := service.cache.Write(ctx, func(queries *cachegen.Queries) error {
		for _, version := range versions {
			at, err := queries.ListTrickplaySheetFilesAt(ctx, cachegen.ListTrickplaySheetFilesAtParams{
				PayloadHash: payloadHash, Version: version,
			})
			if err != nil {
				return err
			}
			images = append(images, at...)
			if _, err := queries.DeleteTrickplaySheetsAt(ctx, cachegen.DeleteTrickplaySheetsAtParams{
				PayloadHash: payloadHash, Version: version,
			}); err != nil {
				return err
			}
			if _, err := queries.DeleteTrickplayAt(ctx, cachegen.DeleteTrickplayAtParams{
				PayloadHash: payloadHash, Version: version,
			}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("forget the older trickplays of %s: %w", hex.EncodeToString(payloadHash), err)
	}
	for _, version := range versions {
		service.writeIndex(ctx, payloadHash, version)
	}
	for _, image := range images {
		if err := service.removeUnnamed(ctx, image); err != nil {
			return err
		}
	}
	return nil
}

// ForgetFailuresOfFiles forgets, in a write of its own, the runs FFmpeg failed of the bytes of the
// files named (identify.GivenUpForgetters.Trickplay): every rescan forgets them in its scope (D535
// §8), and a node's new FFmpeg of its files (§9), so the sweep asks for their pictures again, after
// the sheets kept. Pictures made stay.
func (service *Service) ForgetFailuresOfFiles(ctx context.Context, fileIDs []int64) error {
	if len(fileIDs) == 0 {
		return nil
	}
	idsJSON, err := json.Marshal(fileIDs)
	if err != nil {
		return fmt.Errorf("name the files whose trickplay failures to forget: %w", err)
	}
	payloadHashes, err := service.database.Read().ListPayloadHashesOfFileIDs(ctx, string(idsJSON))
	if err != nil {
		return fmt.Errorf("list the bytes of files %v: %w", fileIDs, err)
	}
	versionsOf := make([][]int64, len(payloadHashes))
	err = service.cache.Write(ctx, func(queries *cachegen.Queries) error {
		for position, payloadHash := range payloadHashes {
			versions, listErr := queries.ListTrickplayVersionsOf(ctx, payloadHash)
			if listErr != nil {
				return fmt.Errorf("of %s: %w", hex.EncodeToString(payloadHash), listErr)
			}
			versionsOf[position] = versions
			if _, forgetErr := queries.ForgetTrickplayFailureOf(ctx, payloadHash); forgetErr != nil {
				return fmt.Errorf("of %s: %w", hex.EncodeToString(payloadHash), forgetErr)
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("forget the trickplay failures of files %v: %w", fileIDs, err)
	}
	for position, payloadHash := range payloadHashes {
		for _, version := range versionsOf[position] {
			service.writeIndex(ctx, payloadHash, version)
		}
	}
	return nil
}

// removeUnnamed removes a sheet's image once no row names it; the caller holds service.files.
func (service *Service) removeUnnamed(ctx context.Context, image string) error {
	named, err := service.cache.Read().CountTrickplaySheetsOfFile(ctx, image)
	if err != nil {
		return fmt.Errorf("count the trickplay sheets of image %s: %w", image, err)
	}
	if named > 0 {
		return nil
	}
	if err := service.sheets.RemoveTrickplaySheet(image); err != nil {
		return fmt.Errorf("remove trickplay image %s: %w", image, err)
	}
	return nil
}

// ForgetTheRemoved throws out the pictures of bytes no file names any more, a file removed or
// changed, every older version of pictures made at a newer one, as an earlier build left them
// (D649 §3), and every image in the cache directory no row names, as a cache.db thrown out leaves
// them (D231 §3); and it writes the index of every version kept that has none, as pictures made before
// the index were left, and removes each index whose rows are gone (D649 §5). It queues nothing: a
// sweep's Derive, which says how many it queued.
func (service *Service) ForgetTheRemoved(ctx context.Context) (int, error) {
	if err := service.forgetSuperseded(ctx); err != nil {
		return 0, err
	}
	if err := service.indexEveryVersionKept(ctx); err != nil {
		return 0, err
	}
	named, err := service.database.Read().ListPayloadHashesOfFiles(ctx)
	if err != nil {
		return 0, fmt.Errorf("list the files' payload hashes: %w", err)
	}
	isNamed := make(map[string]bool, len(named))
	for _, payloadHash := range named {
		isNamed[string(payloadHash)] = true
	}
	kept, err := service.cache.Read().ListTrickplayPayloadHashes(ctx)
	if err != nil {
		return 0, fmt.Errorf("list the trickplays kept: %w", err)
	}
	for _, payloadHash := range kept {
		if isNamed[string(payloadHash)] {
			continue
		}
		if _, forgetErr := service.forget(ctx, payloadHash); forgetErr != nil {
			return 0, forgetErr
		}
	}
	service.files.Lock()
	defer service.files.Unlock()
	images, err := service.sheets.ListTrickplaySheets()
	if err != nil {
		return 0, fmt.Errorf("list the trickplay images: %w", err)
	}
	for _, image := range images {
		if err := service.removeUnnamed(ctx, image); err != nil {
			return 0, err
		}
	}
	return 0, nil
}
