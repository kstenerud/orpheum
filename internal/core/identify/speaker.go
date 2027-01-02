// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"path"
	"slices"
	"strconv"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// The points a place of a file scores by what is on disk there (D664 §1).
const (
	pointsNFONamingAnID = 8 // an NFO attached to the video that names a provider's id
	pointsNFO           = 6 // an NFO attached to the video that does not
	pointsWholeName     = 4 // a name the library's kind reads whole
	pointsTellingFolder = 2 // a folder that says what it is
	pointsImage         = 1 // an image named for the video
)

// showNFOName is a series' NFO, in its folder.
const showNFOName = "tvshow.nfo"

// scoredPlace is one live place of a file, as the libraries of a kind cover it, and what it says on
// disk: its NFO, its images and its points (D664 §1).
type scoredPlace struct {
	place sqlcgen.ListPlacesOfFilesForKindRow
	// readNFO is the NFO attached to its video, read; nil for none.
	readNFO *NFO
	// images are the images attached to its video: named for it.
	images []sqlcgen.ListSidecarsBesidePlacesRow
	// isExtra is a place that makes the file a film's extra, which competes only with others that do
	// (D664 §5).
	isExtra bool
	points  int
}

// placesOfFiles are the places of files, by file, the place that speaks for each first and then the
// others, best-scored first, less those that make a title's file an extra (D664 §1–3, §5).
type placesOfFiles map[int64][]scoredPlace

// speaker is the place that speaks for a file, whose library files it (D664 §1, §4); false for a file
// with no place read that a library of the kind covers.
func (places placesOfFiles) speaker(fileID int64) (scoredPlace, bool) {
	if ranked := places[fileID]; len(ranked) > 0 {
		return ranked[0], true
	}
	return scoredPlace{}, false
}

// filedBy is whether libraryID files a file: the library of the kind that would file the place that
// speaks for it (D664 §4).
func (places placesOfFiles) filedBy(fileID, libraryID int64) bool {
	speaker, found := places.speaker(fileID)
	return found && speaker.place.OwningLibraryID == libraryID
}

// nfoBodyReader reads an NFO's bytes; nil for an NFO none are kept of.
type nfoBodyReader func(ctx context.Context, fileID int64) ([]byte, error)

// readPlacesOfFiles reads every place of the files named that a library of kind covers, with what
// lies beside each, scores each and ranks each file's: worked out anew each pass, from what is on
// disk alone, so a sidecar added or a file renamed changes the speaker at the next (D664 §6).
func readPlacesOfFiles(
	ctx context.Context, queries *sqlcgen.Queries, kind string, fileIDs []int64, nfoBody nfoBodyReader,
) (placesOfFiles, error) {
	ranked := placesOfFiles{}
	if len(fileIDs) == 0 {
		return ranked, nil
	}
	encoded, err := json.Marshal(fileIDs)
	if err != nil {
		return nil, fmt.Errorf("encode %d file ids: %w", len(fileIDs), err)
	}
	rows, err := queries.ListPlacesOfFilesForKind(ctx, sqlcgen.ListPlacesOfFilesForKindParams{
		LibraryKind: kind, FileIdsJSON: string(encoded),
	})
	if err != nil {
		return nil, fmt.Errorf("list the places of %d files: %w", len(fileIDs), err)
	}
	places := make([]scoredPlace, len(rows))
	byPlace := map[int64]*scoredPlace{}
	for index, row := range rows {
		places[index].place = row
		byPlace[row.PlaceID] = &places[index]
	}
	if err := readBeside(ctx, queries, byPlace, nfoBody); err != nil {
		return nil, err
	}
	for index := range places {
		if err := places[index].score(ctx, queries, kind); err != nil {
			return nil, err
		}
		ranked[places[index].place.FileID] = append(ranked[places[index].place.FileID], places[index])
	}
	for fileID, filePlaces := range ranked {
		slices.SortFunc(filePlaces, compareSpeakers)
		// A place that makes the file an extra neither names a title nor lends it an NFO or an image
		// (D664 §5).
		speaksAsExtra := filePlaces[0].isExtra
		ranked[fileID] = slices.DeleteFunc(filePlaces, func(place scoredPlace) bool {
			return place.isExtra && !speaksAsExtra
		})
	}
	return ranked, nil
}

// compareSpeakers orders two places of a file, the one that speaks for it first: a place that stands
// as a title before one that makes the file an extra (D664 §5), then the most points, then the
// shortest absolute path, the path first in byte order and the lower node id (§2).
func compareSpeakers(first, second scoredPlace) int {
	return cmp.Or(
		compareFalseFirst(first.isExtra, second.isExtra),
		cmp.Compare(second.points, first.points),
		cmp.Compare(len(first.place.ReportedPathRaw), len(second.place.ReportedPathRaw)),
		bytes.Compare(first.place.ReportedPathRaw, second.place.ReportedPathRaw),
		cmp.Compare(first.place.NodeID, second.place.NodeID),
	)
}

// sidecarKindsJSON is the kinds of sidecar a query asks for, as the JSON array it takes.
func sidecarKindsJSON(kinds ...nodeproto.SidecarKind) string {
	quoted := make([]string, len(kinds))
	for index, kind := range kinds {
		quoted[index] = strconv.Quote(string(kind))
	}
	return "[" + strings.Join(quoted, ",") + "]"
}

// readBeside reads the NFO files and images attached to the places, each place's last NFO in its
// path's order being the one it has, as a library's pass reads its own.
func readBeside(
	ctx context.Context, queries *sqlcgen.Queries, byPlace map[int64]*scoredPlace, nfoBody nfoBodyReader,
) error {
	encoded, err := json.Marshal(slices.Sorted(maps.Keys(byPlace)))
	if err != nil {
		return fmt.Errorf("encode %d place ids: %w", len(byPlace), err)
	}
	sidecars, err := queries.ListSidecarsBesidePlaces(ctx, sqlcgen.ListSidecarsBesidePlacesParams{
		SidecarKindsJSON: sidecarKindsJSON(nodeproto.SidecarNFO, nodeproto.SidecarImage), PlaceIdsJSON: string(encoded),
	})
	if err != nil {
		return fmt.Errorf("list what lies beside %d places: %w", len(byPlace), err)
	}
	for _, sidecar := range sidecars {
		place := byPlace[sidecar.PlaceID]
		if sidecar.SidecarKind == string(nodeproto.SidecarImage) {
			place.images = append(place.images, sidecar)
			continue
		}
		body, bodyErr := nfoBody(ctx, sidecar.ID)
		if bodyErr != nil {
			return fmt.Errorf("read the NFO %s: %w", sidecar.Path, bodyErr)
		}
		nfo, parseErr := ParseNFO(body)
		if parseErr != nil || nfo.Kind == nfoShow {
			continue // not an NFO of the video's
		}
		place.readNFO = &nfo
	}
	return nil
}

// score gives a place its points by what is on disk there (D664 §1): an NFO, but not in a library
// set to ignore them (D183 §2); a name its kind reads whole and a folder that says what it is, but
// not in a library of other videos, which reads every name alike; and an image named for the video.
// A film's place that makes the file an extra is marked so (§5).
func (scored *scoredPlace) score(ctx context.Context, queries *sqlcgen.Queries, kind string) error {
	if scored.readNFO != nil && scored.place.OwningMetadataSource != sourceTMDB {
		scored.points += pointsNFO
		if namesAnID(*scored.readNFO) {
			scored.points += pointsNFONamingAnID - pointsNFO
		}
	}
	if len(scored.images) > 0 {
		scored.points += pointsImage
	}
	relative, found := library.RelativeToRoot(scored.place.ReportedPathRaw, scored.place.OwningNodePath)
	if kind == library.LibraryKindOther || !found {
		return nil
	}
	relativePath := library.PathText(relative)
	parsed := ParsePath(relativePath)
	if kind == library.LibraryKindSeries {
		parsed = ParseEpisodePath(relativePath)
	} else {
		_, scored.isExtra = detectExtra(relativePath)
	}
	if readsWhole(parsed) {
		scored.points += pointsWholeName
	}
	telling, err := folderSaysWhatItIs(ctx, queries, scored.place, relativePath, parsed)
	if telling {
		scored.points += pointsTellingFolder
	}
	return err
}

// namesAnID is whether an NFO names a provider's id.
func namesAnID(nfo NFO) bool {
	for _, id := range nfo.ProviderIDs {
		if id != "" {
			return true
		}
	}
	return false
}

// readsWhole is whether a path's name, as the library's kind reads it, is whole: a film's title and
// year, an episode's series, season and number (D664 §1).
func readsWhole(parsed ParsedPath) bool {
	if parsed.Kind == library.TitleKindEpisode {
		return parsed.Name != "" && parsed.Episode > 0 && !parsed.IsUnnumbered
	}
	return parsed.Name != "" && parsed.Year != 0
}

// folderSaysWhatItIs is whether the folder a place is in says what the video is (D664 §1): a film's
// own folder, named with its title and year; a season folder; or a series' folder with its
// tvshow.nfo. The library's own folder says nothing of one video.
func folderSaysWhatItIs(
	ctx context.Context, queries *sqlcgen.Queries, place sqlcgen.ListPlacesOfFilesForKindRow,
	relativePath string, parsed ParsedPath,
) (bool, error) {
	folder := path.Dir(relativePath)
	if folder == "." {
		return false, nil
	}
	if parsed.Kind != library.TitleKindEpisode {
		name, year := cleanTitle(path.Base(folder))
		return name != "" && year != 0, nil
	}
	if isSeasonFolder(path.Base(folder)) {
		return true, nil
	}
	showNFO := path.Join(path.Dir(string(place.ReportedPathRaw)), showNFOName)
	_, err := store.OrNotFound(queries.GetLiveFileByReportedPathRaw(ctx, sqlcgen.GetLiveFileByReportedPathRawParams{
		NodeID: place.NodeID, ReportedPathRaw: []byte(showNFO),
	}))
	switch {
	case errors.Is(err, store.ErrNotFound):
		return false, nil
	case err != nil:
		return false, fmt.Errorf("look for %s: %w", showNFO, err)
	}
	return true, nil
}

// storedNFOBody is an NFO's bytes as the store keeps them; nil for one none are kept of.
func storedNFOBody(queries *sqlcgen.Queries) nfoBodyReader {
	return func(ctx context.Context, fileID int64) ([]byte, error) {
		body, err := store.OrNotFound(queries.GetNFOBody(ctx, fileID))
		if errors.Is(err, store.ErrNotFound) {
			return nil, nil
		}
		return body, err //nolint:wrapcheck // its caller says which file
	}
}
