// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// TitleDetail is a film, episode or extra with what a detail page shows: its versions and their
// files and streams, its extras, and, for an episode, its series and place.
type TitleDetail struct {
	sqlcgen.GetWorkDetailRow
	Versions []Version
	Extras   []sqlcgen.ListWorkExtrasRow
	Episode  *EpisodePlace
	Art      Art
	// Unreadable is why none of its files can be read now, or nil when one can (D241 §3).
	Unreadable *Unreadable
	// IsWatched is whether its person watched it, by playing or by hand (D370 §1).
	IsWatched bool
	// PlayCount is how many times its person watched it: the plays they hold of it (D622 §6).
	PlayCount int64
	// IsTraktWaiting is whether a write of its person's watching waits to be sent to their Trakt
	// (D622 §8): the count and the mark here are not yet at Trakt.
	IsTraktWaiting bool
	// People are its genres and credits; an episode's are its series', which its source keeps them
	// on (step 0067).
	People TitlePeople
}

// Version is one of a title's versions: its files in part order (D155).
type Version struct {
	ID    int64
	Files []FileDetail
}

// FileDetail is one file of a version, with its streams, at the places its person reaches: Path is the
// first of them, and Paths each, in the order they were found (D363 §8). An admin reaches every place.
type FileDetail struct {
	ID        int64
	Path      string
	Paths     []string
	SizeBytes *int64
	Streams   []sqlcgen.ListStreamsOfVideoFileRow
	// ResumeAtMs is where its person's playback of it starts, as the player's does (ResumeAtMs): 0
	// at its start.
	ResumeAtMs int64
}

// IsCollection is whether an item is a collection (a series) rather than a title, which says whose
// detail its page reads; a credited person, or an item that does not exist, is ErrNoItem (D425 §7).
func (browser *Browser) IsCollection(ctx context.Context, itemID int64) (bool, error) {
	kind, err := store.OrNotFound(browser.database.Read().GetItemKind(ctx, itemID))
	if errors.Is(err, store.ErrNotFound) || (err == nil && kind == itemKindPerson) {
		return false, fmt.Errorf("item %d: %w", itemID, ErrNoItem)
	}
	if err != nil {
		return false, fmt.Errorf("read the kind of item %d: %w", itemID, err)
	}
	return kind == itemKindSeries, nil
}

// Title is a title's detail as userID sees it, an episode placed in the ordering they watch its
// series in; one in a library reach does not reach is ErrNoItem, as one that does not exist (D243 §4).
func (browser *Browser) Title(ctx context.Context, reach auth.Reach, userID, titleID int64) (TitleDetail, error) {
	queries := browser.database.Read()
	title, err := store.OrNotFound(queries.GetWorkDetail(ctx, titleID))
	if errors.Is(err, store.ErrNotFound) {
		return TitleDetail{}, fmt.Errorf("title %d: %w", titleID, ErrNoItem)
	}
	if err != nil {
		return TitleDetail{}, fmt.Errorf("read title %d: %w", titleID, err)
	}
	if reachErr := ReachItem(ctx, queries, reach, titleID); reachErr != nil {
		return TitleDetail{}, reachErr
	}
	detail := TitleDetail{GetWorkDetailRow: title}
	if detail.Versions, err = browser.versionsResumed(ctx, reach, userID, titleID); err != nil {
		return TitleDetail{}, err
	}
	isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
	detail.Extras, err = queries.ListWorkExtras(ctx, sqlcgen.ListWorkExtrasParams{
		OwnerWork: titleID, IsEveryLibrary: isEveryLibrary, LibraryIdsJSON: libraryIDsJSON,
	})
	if err != nil {
		return TitleDetail{}, fmt.Errorf("list title %d's extras: %w", titleID, err)
	}
	if detail.Art, err = browser.itemArt(ctx, titleID); err != nil {
		return TitleDetail{}, err
	}
	if detail.Art, err = browser.withPosterArt(ctx, titleID, detail.Kind, detail.Art); err != nil {
		return TitleDetail{}, err
	}
	if detail.Episode, err = browser.EpisodePlaceOf(ctx, userID, titleID); err != nil {
		return TitleDetail{}, err
	}
	unreadable, err := browser.unreadableItems(ctx, reach, []int64{titleID}, false)
	if err != nil {
		return TitleDetail{}, err
	}
	if why, isUnreadable := unreadable[titleID]; isUnreadable {
		detail.Unreadable = &why
	}
	if detail.IsWatched, detail.PlayCount, err = watchingOf(ctx, queries, userID, titleID); err != nil {
		return TitleDetail{}, err
	}
	if detail.IsTraktWaiting, err = isTraktWaiting(ctx, queries, userID, titleID); err != nil {
		return TitleDetail{}, err
	}
	peopleOf := titleID
	if detail.Episode != nil {
		peopleOf = detail.Episode.SequenceID
	}
	if detail.People, err = browser.peopleOf(ctx, peopleOf); err != nil {
		return TitleDetail{}, err
	}
	return detail, nil
}

// watchingOf is whether userID watched titleID, by its watched mark (D370), and how many times: the
// plays they hold of it (D622 §6).
func watchingOf(ctx context.Context, queries *sqlcgen.Queries, userID, titleID int64) (bool, int64, error) {
	marks, err := queries.ListWorksWatched(ctx, sqlcgen.ListWorksWatchedParams{
		WorkIdsJSON: "[" + strconv.FormatInt(titleID, 10) + "]", UserID: userID,
	})
	if err != nil {
		return false, 0, fmt.Errorf("read user %d's watched mark of title %d: %w", userID, titleID, err)
	}
	isWatched := len(marks) > 0 && marks[0].WatchedAtMs != nil
	plays, err := queries.CountWorkPlays(ctx, sqlcgen.CountWorkPlaysParams{UserID: userID, WorkID: titleID})
	if err != nil {
		return false, 0, fmt.Errorf("count user %d's plays of title %d: %w", userID, titleID, err)
	}
	return isWatched, plays, nil
}

// versionsResumed are a title's versions (versions), each file with where userID's playback of it
// resumes (D477 §3).
func (browser *Browser) versionsResumed(
	ctx context.Context, reach auth.Reach, userID, titleID int64,
) ([]Version, error) {
	versions, err := browser.versions(ctx, reach, titleID)
	if err != nil {
		return nil, err
	}
	if err := browser.withResumePositions(ctx, userID, titleID, versions); err != nil {
		return nil, err
	}
	return versions, nil
}

// versions are a title's versions and their files at the places reach reaches, each file once with
// every such place; a version none of whose files it reaches is not among them (D363 §8).
func (browser *Browser) versions(ctx context.Context, reach auth.Reach, titleID int64) ([]Version, error) {
	queries := browser.database.Read()
	isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
	places, err := queries.ListWorkFiles(ctx, sqlcgen.ListWorkFilesParams{
		WorkID: titleID, IsEveryLibrary: isEveryLibrary, LibraryIdsJSON: libraryIDsJSON,
	})
	if err != nil {
		return nil, fmt.Errorf("list title %d's files: %w", titleID, err)
	}
	versions := []Version{}
	for _, place := range places {
		if len(versions) == 0 || versions[len(versions)-1].ID != place.VersionID {
			versions = append(versions, Version{ID: place.VersionID})
		}
		last := &versions[len(versions)-1]
		if count := len(last.Files); count > 0 && last.Files[count-1].ID == place.FileID {
			last.Files[count-1].Paths = append(last.Files[count-1].Paths, place.Path)
			continue
		}
		streams, err := queries.ListStreamsOfVideoFile(ctx, place.FileID)
		if err != nil {
			return nil, fmt.Errorf("list file %d's streams: %w", place.FileID, err)
		}
		last.Files = append(last.Files, FileDetail{
			ID: place.FileID, Path: place.Path, Paths: []string{place.Path}, SizeBytes: place.SizeBytes,
			Streams: streams,
		})
	}
	return versions, nil
}

// withResumePositions sets where each of a title's files resumes for userID, in versions, which a
// title's page names its Play by without waiting on its warm-up (D477 §3).
func (browser *Browser) withResumePositions(ctx context.Context, userID, titleID int64, versions []Version) error {
	positions, err := browser.database.Read().ListWorkFilePlayPositions(ctx,
		sqlcgen.ListWorkFilePlayPositionsParams{UserID: userID, WorkID: titleID})
	if err != nil {
		return fmt.Errorf("read the positions in title %d's files: %w", titleID, err)
	}
	if len(positions) == 0 {
		return nil
	}
	thresholds, err := ReadResumeThresholds(ctx, browser.settings)
	if err != nil {
		return err
	}
	fileIDs := make([]int64, 0, len(positions))
	for _, position := range positions {
		fileIDs = append(fileIDs, position.FileID)
	}
	credits, err := ReadCreditsStarts(ctx, browser.database.Read(), fileIDs)
	if err != nil {
		return err
	}
	resumeAt := map[int64]int64{}
	for _, position := range positions {
		resumeAt[position.FileID] = thresholds.ResumeAtMs(position.PositionMs, position.PositionReadAtMs,
			position.MarkedAtMs, credits.EndOf(position.FileID, position.DurationMs, position.IsTitleWatched == 1))
	}
	for versionIndex := range versions {
		files := versions[versionIndex].Files
		for fileIndex := range files {
			files[fileIndex].ResumeAtMs = resumeAt[files[fileIndex].ID]
		}
	}
	return nil
}

// SeriesDetail is a series with its episodes in the ordering its person watches it in.
type SeriesDetail struct {
	sqlcgen.GetSeriesDetailRow
	// Ordering is the ordering its person watches it in (ViewingOrdering), and Orderings every one it
	// has, as its page offers them.
	Ordering  string
	Orderings []Ordering
	// FilesOrdering is the ordering its files' numbers are in, which an admin sets (D210 §1): aired
	// until one does.
	FilesOrdering string
	// NotInOrderingCount is how many of its episodes Ordering leaves out, listed after its groups.
	NotInOrderingCount int64
	// Seasons are the ordering's groups in its order, aired's seasons with the specials last: the
	// series' page lists them, and each one's episodes are read by Season (D306 §9).
	Seasons []SeasonSummary
	Art     Art
	// Unreadable is why none of the series' files can be read now, or nil when one can (D241 §3).
	Unreadable *Unreadable
	// IsWatched is whether its person watched every one of its episodes with a file, one at least, in
	// the ordering they watch it in (D370 §3).
	IsWatched bool
	// People are its genres and credits (step 0067).
	People TitlePeople
}

// SeasonSummary is one season of a series, a group of the ordering it is shown in: its number,
// aired's 0 for the specials and the episodes with no season, how many episodes it has, its own
// poster, and the still of its first episode that has one.
type SeasonSummary struct {
	Number int64
	// Name is the ordering's name for the group ("Disc 2"), "" where it names none, as aired names
	// none of its seasons.
	Name         string
	EpisodeCount int64
	// PosterSha256 is the season's own poster (D379), "" where it has none stored; only aired's
	// seasons are a provider's seasons, so another ordering's groups have none.
	PosterSha256 string
	StillSha256  string
	// IsWatched is whether its person watched every one of its episodes with a file, one at least
	// (D370 §3).
	IsWatched bool
}

// Series is a series' detail, its seasons summed up in the ordering userID watches it in; one in a
// library reach does not reach is ErrNoItem, as one that does not exist (D243 §4).
func (browser *Browser) Series(ctx context.Context, reach auth.Reach, userID, seriesID int64) (SeriesDetail, error) {
	queries := browser.database.Read()
	series, err := browser.reachedSeries(ctx, reach, seriesID)
	if err != nil {
		return SeriesDetail{}, err
	}
	ordering, err := ViewingOrdering(ctx, queries, userID, seriesID)
	if err != nil {
		return SeriesDetail{}, err
	}
	isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
	episodes, err := queries.ListSeriesEpisodeDetails(ctx, sqlcgen.ListSeriesEpisodeDetailsParams{
		IsEveryLibrary: isEveryLibrary, LibraryIdsJSON: libraryIDsJSON, SequenceID: seriesID, OrderingName: ordering,
	})
	if err != nil {
		return SeriesDetail{}, fmt.Errorf("list series %d's episodes in its %s ordering: %w", seriesID, ordering, err)
	}
	detail := SeriesDetail{GetSeriesDetailRow: series, Ordering: ordering}
	if artErr := browser.withArtAndPeople(ctx, &detail); artErr != nil {
		return SeriesDetail{}, artErr
	}
	ids := make([]int64, 0, len(episodes))
	for _, episode := range episodes {
		ids = append(ids, episode.WorkID)
	}
	stills, err := browser.shownArtSourceSha256s(ctx, ArtStill, ids)
	if err != nil {
		return SeriesDetail{}, err
	}
	watched, err := watchedTitles(ctx, queries, userID, ids)
	if err != nil {
		return SeriesDetail{}, err
	}
	detail.Seasons = seasonsOf(episodes, stills, watched, ordering == OrderingAired)
	if ordering == OrderingAired {
		err = browser.withSeasonPosters(ctx, seriesID, detail.Seasons)
		if err != nil {
			return SeriesDetail{}, err
		}
	}
	detail.IsWatched = len(detail.Seasons) > 0
	for _, season := range detail.Seasons {
		detail.IsWatched = detail.IsWatched && season.IsWatched
	}
	err = browser.withOrderings(ctx, &detail)
	if err != nil {
		return SeriesDetail{}, err
	}
	unreadable, err := browser.unreadableItems(ctx, reach, []int64{seriesID}, true)
	if err != nil {
		return SeriesDetail{}, err
	}
	if why, isUnreadable := unreadable[seriesID]; isUnreadable {
		detail.Unreadable = &why
	}
	return detail, nil
}

// withArtAndPeople is detail with its series' art, genres and credits.
func (browser *Browser) withArtAndPeople(ctx context.Context, detail *SeriesDetail) error {
	var err error
	if detail.Art, err = browser.itemArt(ctx, detail.ID); err != nil {
		return err
	}
	if detail.Art, err = browser.withPosterArt(ctx, detail.ID, string(ListSeries), detail.Art); err != nil {
		return err
	}
	detail.People, err = browser.peopleOf(ctx, detail.ID)
	return err
}

// reachedSeries is a series reach reaches; ErrNoItem for one it does not, or that does not exist.
func (browser *Browser) reachedSeries(
	ctx context.Context, reach auth.Reach, seriesID int64,
) (sqlcgen.GetSeriesDetailRow, error) {
	queries := browser.database.Read()
	series, err := store.OrNotFound(queries.GetSeriesDetail(ctx, seriesID))
	if errors.Is(err, store.ErrNotFound) {
		return sqlcgen.GetSeriesDetailRow{}, fmt.Errorf("series %d: %w", seriesID, ErrNoItem)
	}
	if err != nil {
		return sqlcgen.GetSeriesDetailRow{}, fmt.Errorf("read series %d: %w", seriesID, err)
	}
	if err := ReachItem(ctx, queries, reach, seriesID); err != nil {
		return sqlcgen.GetSeriesDetailRow{}, err
	}
	return series, nil
}

// seasonsOf sums a series' episodes, in an ordering's order, up by its groups, in order: in aired,
// numbered seasons in order, then the specials; in another, whose group 0 is a part like the rest
// (a TMDB episode group's first), by number alone. A season is watched once every episode of it with
// a file is, one at least (D370 §3).
func seasonsOf(
	episodes []sqlcgen.ListSeriesEpisodeDetailsRow, stills map[int64]string, watched map[int64]bool, isAired bool,
) []SeasonSummary {
	byNumber := map[int64]*SeasonSummary{}
	var numbers []int64
	unwatched := map[int64]bool{} // a season with an episode with a file its person has not watched
	for _, episode := range episodes {
		number := ptr.ValueOrZero(episode.GroupNumber)
		season, isSeen := byNumber[number]
		if !isSeen {
			season = &SeasonSummary{Number: number}
			byNumber[number] = season
			numbers = append(numbers, number)
		}
		if episode.Available {
			season.IsWatched = !unwatched[number]
			if !watched[episode.WorkID] {
				season.IsWatched, unwatched[number] = false, true
			}
		}
		season.EpisodeCount++
		if season.StillSha256 == "" {
			season.StillSha256 = stills[episode.WorkID]
		}
	}
	// The specials, aired's season 0, come after every numbered season.
	sortKey := func(number int64) int64 {
		if number == 0 && isAired {
			return math.MaxInt64
		}
		return number
	}
	slices.SortFunc(numbers, func(first, second int64) int { return cmp.Compare(sortKey(first), sortKey(second)) })
	seasons := make([]SeasonSummary, 0, len(numbers))
	for _, number := range numbers {
		seasons = append(seasons, *byNumber[number])
	}
	return seasons
}

// SeasonQuery asks for a page of one season's episodes as a person sees them: a series, the person,
// whose ordering's group the season is, its number, aired's 0 for the specials, a cursor from the
// page before ("" for the first) and how many at most.
type SeasonQuery struct {
	SeriesID int64
	UserID   int64
	Season   int64
	Cursor   string
	Limit    int64
}

// SeasonPage is a page of a season's episodes, in the order of the ordering it is a group of, with
// each one's still and why none of its files can be read now where none can, and the cursor of the
// next page, "" on the last.
type SeasonPage struct {
	Episodes               []sqlcgen.ListSeasonEpisodeDetailsRow
	StillSha256ByEpisodeID map[int64]string
	UnreadableByEpisodeID  map[int64]Unreadable
	// IsWatchedByEpisodeID are those its person watched (D370 §2).
	IsWatchedByEpisodeID map[int64]bool
	NextCursor           string
}

// Season is a page of one season's episodes; a series reach does not reach is ErrNoItem, and a
// cursor this server did not give ErrBadCursor (D306 §9).
func (browser *Browser) Season(ctx context.Context, reach auth.Reach, query SeasonQuery) (SeasonPage, error) {
	return browser.episodePage(ctx, reach, query, func(
		queries *sqlcgen.Queries, ordering string, after episodeAfter,
	) ([]sqlcgen.ListSeasonEpisodeDetailsRow, error) {
		isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
		episodes, err := queries.ListSeasonEpisodeDetails(ctx, sqlcgen.ListSeasonEpisodeDetailsParams{
			IsEveryLibrary: isEveryLibrary, LibraryIdsJSON: libraryIDsJSON,
			SequenceID: query.SeriesID, OrderingName: ordering, SeasonNumber: query.Season,
			AfterSortOrder: after.sortOrder, AfterID: after.id,
			MaxRows: query.Limit + 1,
		})
		if err != nil {
			return nil, fmt.Errorf("list season %d of series %d: %w", query.Season, query.SeriesID, err)
		}
		return episodes, nil
	})
}

// NotInOrdering is a page of the series' episodes the ordering its person watches it in leaves out,
// in aired order and at their aired places, which its page lists after the ordering's groups, so
// nothing in the library disappears by a viewing choice (episode-orderings.md §7 Q4). In aired it
// is empty. The query's season is not read.
func (browser *Browser) NotInOrdering(ctx context.Context, reach auth.Reach, query SeasonQuery) (SeasonPage, error) {
	return browser.episodePage(ctx, reach, query, func(
		queries *sqlcgen.Queries, ordering string, after episodeAfter,
	) ([]sqlcgen.ListSeasonEpisodeDetailsRow, error) {
		if ordering == OrderingAired {
			return nil, nil
		}
		isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
		rows, err := queries.ListEpisodesNotInOrdering(ctx, sqlcgen.ListEpisodesNotInOrderingParams{
			IsEveryLibrary: isEveryLibrary, LibraryIdsJSON: libraryIDsJSON,
			SequenceID: query.SeriesID, OrderingName: ordering, AfterSortOrder: after.sortOrder, AfterID: after.id,
			MaxRows: query.Limit + 1,
		})
		if err != nil {
			return nil, fmt.Errorf("list series %d's episodes its %s ordering leaves out: %w", query.SeriesID,
				ordering, err)
		}
		episodes := make([]sqlcgen.ListSeasonEpisodeDetailsRow, 0, len(rows))
		for _, row := range rows {
			episodes = append(episodes, sqlcgen.ListSeasonEpisodeDetailsRow(row))
		}
		return episodes, nil
	})
}

// episodeAfter is where a page of a series' episodes starts: after the episode at this sort order
// and, among those at the same one, after this id (D416 §6).
type episodeAfter struct {
	sortOrder float64
	id        int64
}

// episodeAfterCursor is where the page after cursor starts, the list's start for "", and
// ErrBadCursor for a cursor this server did not give: the browse lists' cursor (EncodeCursor), its
// key the last episode's sort order.
func episodeAfterCursor(cursor string) (episodeAfter, error) {
	if cursor == "" {
		return episodeAfter{sortOrder: math.Inf(-1)}, nil
	}
	key, id, err := DecodeCursor(cursor)
	if err != nil {
		return episodeAfter{}, err
	}
	sortOrder, isFloat := keyFloat64(key)
	if !isFloat {
		return episodeAfter{}, ErrBadCursor
	}
	return episodeAfter{sortOrder: sortOrder, id: id}, nil
}

// episodePage is a page of a series' episodes as list reads them, after the cursor, in the ordering
// the query's person watches it in, with their stills and why none of their files can be read now.
func (browser *Browser) episodePage(
	ctx context.Context, reach auth.Reach, query SeasonQuery,
	list func(
		queries *sqlcgen.Queries, ordering string, after episodeAfter,
	) ([]sqlcgen.ListSeasonEpisodeDetailsRow, error),
) (SeasonPage, error) {
	if _, err := browser.reachedSeries(ctx, reach, query.SeriesID); err != nil {
		return SeasonPage{}, err
	}
	after, err := episodeAfterCursor(query.Cursor)
	if err != nil {
		return SeasonPage{}, err
	}
	queries := browser.database.Read()
	ordering, err := ViewingOrdering(ctx, queries, query.UserID, query.SeriesID)
	if err != nil {
		return SeasonPage{}, err
	}
	episodes, err := list(queries, ordering, after)
	if err != nil {
		return SeasonPage{}, err
	}
	page := SeasonPage{}
	if int64(len(episodes)) > query.Limit {
		episodes = episodes[:query.Limit]
		last := episodes[len(episodes)-1]
		page.NextCursor = EncodeCursor(float64Key(last.SortOrder), last.WorkID)
	}
	page.Episodes = episodes
	ids := make([]int64, 0, len(episodes))
	for _, episode := range episodes {
		ids = append(ids, episode.WorkID)
	}
	if page.StillSha256ByEpisodeID, err = browser.shownArtSourceSha256s(ctx, ArtStill, ids); err != nil {
		return SeasonPage{}, err
	}
	if page.UnreadableByEpisodeID, err = browser.unreadableItems(ctx, reach, ids, false); err != nil {
		return SeasonPage{}, err
	}
	if page.IsWatchedByEpisodeID, err = watchedTitles(ctx, queries, query.UserID, ids); err != nil {
		return SeasonPage{}, err
	}
	return page, nil
}

// FileWork is what a file is, as a player names it: its title, when one is filed, by id, kind
// and name, its first place's path, a library reach reaches that covers it, which a person goes back
// up to, 0 for none, and how long it plays, 0 before it is probed.
type FileWork struct {
	TitleID int64
	// TitleKind is its title's kind (TitleKindMovie and the rest); "" for a file filed as no title.
	TitleKind string
	Name      string
	Path      string
	LibraryID int64
	// LibraryName is LibraryID's name, which the Play page's trail shows (D367 §8); "" for none.
	LibraryName string
	DurationMs  int64
	// Year is its title's year, which a cast's notification shows under a film's name (D855); 0 for none.
	Year int64
}

// Opened is a file as a person opened it: the file, and the title they opened it from, 0 for none
// in particular. One file's bytes can be filed as two titles, a film and an episode (the same copy
// in a films library and a series library); it plays as the title opened (B0 question 20).
type Opened struct {
	FileID  int64
	TitleID int64
}

// WorkOfFile is what an opened file is: the title it was opened from where it is filed as that one,
// else the one it is filed as first (GetFilesWork); the library named one reach reaches;
// library.ErrNoFile for a file there is not.
func (browser *Browser) WorkOfFile(ctx context.Context, reach auth.Reach, opened Opened) (FileWork, error) {
	fileID := opened.FileID
	queries := browser.database.Read()
	row, err := store.OrNotFound(queries.GetFilesWork(ctx,
		sqlcgen.GetFilesWorkParams{ID: fileID, OpenedAs: opened.TitleID}))
	if errors.Is(err, store.ErrNotFound) {
		return FileWork{}, fmt.Errorf("file %d: %w", fileID, ErrNoFile)
	}
	if err != nil {
		return FileWork{}, fmt.Errorf("read what file %d is: %w", fileID, err)
	}
	libraryIDs, err := queries.ListLibrariesOfFile(ctx, fileID)
	if err != nil {
		return FileWork{}, fmt.Errorf("read the libraries of file %d: %w", fileID, err)
	}
	work := FileWork{
		TitleID: ptr.ValueOrZero(row.WorkID), TitleKind: ptr.ValueOrZero(row.WorkKind),
		Name: ptr.ValueOrZero(row.Name), Path: row.Path, DurationMs: row.DurationMs,
		Year: ptr.ValueOrZero(row.Year),
	}
	for _, libraryID := range libraryIDs {
		if reach.Reaches(&libraryID) {
			work.LibraryID = libraryID
			break
		}
	}
	if work.LibraryID == 0 {
		return work, nil
	}
	// GetLibrary reads only a library a page shows: the system library is none (D435 §1), so its
	// file, a system video, plays with no library named and no trail to one.
	library, err := store.OrNotFound(queries.GetLibrary(ctx, work.LibraryID))
	switch {
	case errors.Is(err, store.ErrNotFound):
		work.LibraryID = 0
	case err != nil:
		return FileWork{}, fmt.Errorf("read the name of library %d: %w", work.LibraryID, err)
	default:
		work.LibraryName = library.Name
	}
	return work, nil
}

// SecondLine is the facts of a title a player's second line shows, where they are known: the show's
// name and the aired season and episode numbers for an episode, the year and the first two genres
// for anything else (D787 §9). A fact not known is "", 0 or none.
type SecondLine struct {
	ShowName      string
	SeasonNumber  int64
	EpisodeNumber int64
	Year          int64
	Genres        []string
}

// maxSecondLineGenres is how many of a film's genres its second line names.
const maxSecondLineGenres = 2

// SecondLineOf is the second line's facts of the title titleID, whose kind is titleKind (FileWork.TitleKind); the
// zero SecondLine for a title not there.
func (browser *Browser) SecondLineOf(ctx context.Context, titleID int64, titleKind string) (SecondLine, error) {
	queries := browser.database.Read()
	if titleKind == TitleKindEpisode {
		place, err := store.OrNotFound(queries.GetEpisodePlace(ctx, titleID))
		switch {
		case errors.Is(err, store.ErrNotFound):
			return SecondLine{}, nil
		case err != nil:
			return SecondLine{}, fmt.Errorf("read title %d's place: %w", titleID, err)
		}
		return SecondLine{
			ShowName:     ptr.ValueOrZero(place.SeriesName),
			SeasonNumber: ptr.ValueOrZero(place.GroupNumber), EpisodeNumber: ptr.ValueOrZero(place.NumberInGroup),
		}, nil
	}
	title, err := store.OrNotFound(queries.GetWorkDetail(ctx, titleID))
	switch {
	case errors.Is(err, store.ErrNotFound):
		return SecondLine{}, nil
	case err != nil:
		return SecondLine{}, fmt.Errorf("read title %d: %w", titleID, err)
	}
	line := SecondLine{Year: ptr.ValueOrZero(title.Year)}
	genres, err := queries.ListItemGenres(ctx, titleID)
	if err != nil {
		return SecondLine{}, fmt.Errorf("list title %d's genres: %w", titleID, err)
	}
	for _, genre := range genres[:min(len(genres), maxSecondLineGenres)] {
		line.Genres = append(line.Genres, genre.Name)
	}
	return line, nil
}

// isTraktWaiting is whether a write of userID's title waits to be sent to their Trakt (D622 §8).
func isTraktWaiting(ctx context.Context, queries *sqlcgen.Queries, userID, titleID int64) (bool, error) {
	waiting, err := queries.GetTraktWritesWaitingOfTitle(ctx, sqlcgen.GetTraktWritesWaitingOfTitleParams{
		UserID: userID, WorkID: titleID,
	})
	if err != nil {
		return false, fmt.Errorf("read user %d's writes to Trakt of title %d: %w", userID, titleID, err)
	}
	return waiting.HasAdd == 1 || waiting.HasRemove == 1, nil
}
