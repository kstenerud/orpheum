// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"context"
	"fmt"
	"path"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
)

// load reads the library, its roots, its files, and the titles and series it already has.
func (filer *libraryFiler) load(ctx context.Context, libraryID int64) error {
	var err error
	if filer.library, err = filer.queries.GetLibraryForIdentify(ctx, libraryID); err != nil {
		return fmt.Errorf("read the library: %w", err)
	}
	if filer.roots, err = filer.queries.ListLibraryRoots(ctx, libraryID); err != nil {
		return fmt.Errorf("list its roots: %w", err)
	}
	if filer.files, err = filer.queries.ListIdentifyFiles(ctx, libraryID); err != nil {
		return fmt.Errorf("list its files: %w", err)
	}
	if !filer.readsAsItGoes {
		if err := filer.loadSnapshot(ctx, libraryID); err != nil {
			return err
		}
	}
	if err := filer.loadRecordedTimes(ctx, libraryID); err != nil {
		return err
	}
	if filer.library.MetadataSource != sourceTMDB {
		if err := filer.loadNFOs(ctx); err != nil {
			return err
		}
	}
	return filer.loadTitles(ctx, libraryID)
}

// loadNFOs reads the NFO files the library's source takes. A library asked for "TMDB only,
// ignore NFO files" reads none, not even their ids or locked fields (D183 §2); they stay filed
// as sidecars, so changing the library's source finds them. A video found at more than one place is
// described by the NFO beside its first place, before one beside a copy (D363 §9).
func (filer *libraryFiler) loadNFOs(ctx context.Context) error {
	besideACopy := map[int64]bool{} // the videos whose NFO so far is one beside a copy
	for _, file := range filer.files {
		isNFO := ptr.ValueOrZero(file.SidecarKind) == string(nodeproto.SidecarNFO)
		if file.Filing != library.FilingAttached || !isNFO {
			continue
		}
		body, bodyErr := filer.nfoBody(ctx, file.ID)
		if bodyErr != nil {
			return fmt.Errorf("read the NFO %s: %w", file.Path, bodyErr)
		}
		nfo, parseErr := ParseNFO(body)
		if parseErr != nil {
			continue // not an NFO we can read: the file identifies without it
		}
		switch {
		case nfo.Kind == nfoShow:
			filer.showNFOs[path.Dir(file.Path)] = nfo
		case file.AttachedToFile != nil:
			video := *file.AttachedToFile
			if _, isHeld := filer.nfoByVideo[video]; isHeld && file.IsBesideACopy == 1 && !besideACopy[video] {
				break // the first place's NFO speaks for the file
			}
			filer.nfoByVideo[video], besideACopy[video] = nfo, file.IsBesideACopy == 1
		}
		stem := strings.TrimSuffix(path.Base(file.Path), path.Ext(file.Path))
		folder := path.Dir(file.Path)
		filer.nfosByFolder[folder] = append(filer.nfosByFolder[folder], namedNFO{stem: stem, nfo: nfo})
	}
	return filer.loadSidecarsElsewhere(ctx, besideACopy)
}

// loadSidecarsElsewhere reads what lies beside a video's places the library does not cover: a video
// two libraries of a kind cover is filed by one of them, and the NFO beside its first place speaks
// for it whichever library's folder holds that place (D363 §9; the owner's library, 2026-12-10: a
// video filed by the library holding its copy was named by the copy's file, its NFO in the other's
// folder). One beside the first place wins over a copy's; one beside a copy elsewhere is taken only
// where the library's own places have none. The videos whose NFO so far is a copy's are besideACopy.
// The images there are kept for mapLocalArtwork (imagesElsewhere).
func (filer *libraryFiler) loadSidecarsElsewhere(ctx context.Context, besideACopy map[int64]bool) error {
	elsewhere, err := filer.queries.ListSidecarsBesidePlacesElsewhere(ctx, filer.library.ID)
	if err != nil {
		return fmt.Errorf("list what lies beside its videos' places elsewhere: %w", err)
	}
	for _, file := range elsewhere {
		if file.SidecarKind == string(nodeproto.SidecarImage) {
			filer.imagesElsewhere = append(filer.imagesElsewhere, file)
			continue
		}
		_, isHeld := filer.nfoByVideo[file.AttachedToFile]
		if isHeld && (file.IsBesideACopy == 1 || !besideACopy[file.AttachedToFile]) {
			continue
		}
		body, bodyErr := filer.queries.GetNFOBody(ctx, file.ID) // not of the library: the snapshot holds none
		if bodyErr != nil {
			return fmt.Errorf("read the NFO %s: %w", file.Path, bodyErr)
		}
		nfo, parseErr := ParseNFO(body)
		if parseErr != nil || nfo.Kind == nfoShow {
			continue
		}
		filer.nfoByVideo[file.AttachedToFile], besideACopy[file.AttachedToFile] = nfo, file.IsBesideACopy == 1
	}
	return nil
}

func (filer *libraryFiler) loadTitles(ctx context.Context, libraryID int64) error {
	titles, err := filer.queries.ListLibraryWorks(ctx, &libraryID)
	if err != nil {
		return fmt.Errorf("list its titles: %w", err)
	}
	for _, title := range titles {
		if title.Name != nil && title.Kind == KindMovie {
			filer.titleIDByKey[movieKey(*title.Name, int(ptr.ValueOrZero(title.Year)))] = title.ID
		}
	}
	series, err := filer.queries.ListLibrarySeries(ctx, &libraryID)
	if err != nil {
		return fmt.Errorf("list its series: %w", err)
	}
	for _, show := range series {
		if show.Name == nil {
			continue
		}
		filer.snap.holdSeries(show.ID)
		filer.seriesIDByName[textindex.SameWork(*show.Name)] = show.ID
		if err := filer.knowEpisodesOf(ctx, show.ID); err != nil {
			return err
		}
	}
	filer.snap.seriesPlaces = nil // the pass's writes would leave it behind: a later read asks
	return nil
}

// knowEpisodesOf lets a series' episodes be found at their places. One hidden with a deleted
// library comes back when a file of it is filed (D231 section 7).
func (filer *libraryFiler) knowEpisodesOf(ctx context.Context, seriesID int64) error {
	episodes, err := filer.seriesEpisodePlaces(ctx, seriesID)
	if err != nil {
		return fmt.Errorf("list the episodes of series %d: %w", seriesID, err)
	}
	for _, episode := range episodes {
		filer.titleIDByKey[episodeKey(seriesID, int(ptr.ValueOrZero(episode.GroupNumber)),
			int(ptr.ValueOrZero(episode.NumberInGroup)))] = episode.WorkID
		if episode.RemovedAt != nil {
			filer.returningEpisodes[episode.WorkID] = true
		}
	}
	return nil
}
