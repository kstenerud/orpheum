// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// pullPass is one pass of the pull for a person, read a request a tick: the watched list when its
// stamps moved, then the entries of each title whose line differs, then the resume points when
// theirs moved. It is applied, and its stamps kept, only once read whole.
type pullPass struct {
	userID   int64
	linkedAt int64
	read     Activities
	hasKept  bool
	// mark is the matcher's version and the library's mark the pass reads with, kept with its stamps.
	// isMatcherStale is a pass whose person's last was kept with another matcher, which reads every
	// title again (D746); isLibraryMoved one whose last was kept with another library, which reads the
	// watched list, and the entries of each title whose matches here grew (D748 section 2).
	mark           string
	isMatcherStale bool
	isLibraryMoved bool
	needsList      bool
	isListed       bool
	titles         []pullTitle
	next           int
	needsPauses    bool
	pausePage      int
	isPaused       bool
	seenPaused     map[int64]bool
	pauses         []Pause
	// isReadBack is a pass that reads the saved pauses alone, once after a pause was sent, and keeps
	// no stamps; sentPauses the titles whose pause was sent before they were read (D622 §11).
	isReadBack bool
	sentPauses map[int64]bool
}

// pullTitle is a film or a show at Trakt whose line in the watched list differs from the one kept,
// or whose matches here grew: Trakt's own id of it, its line now ("" for one gone from the list),
// a show's series mark now, the titles here it was last found to hold, and its entries, once read.
type pullTitle struct {
	isShow     bool
	traktID    int64
	line       string
	seriesMark string
	held       []int64
	isRead     bool
	entries    []Play
}

// passKept is what a pass applied: how many titles changed, how many entries were read and how many
// resume points were taken.
type passKept struct {
	titles, entries, resumePoints int
}

// readMark is the matcher's version and the mark of the library's matchable titles a pass reads
// with: a pass whose own differs from the one kept with the person's stamps reads whole (D746).
func readMark(library sqlcgen.GetTraktLibraryMarkRow) string {
	return fmt.Sprintf("%d|%d.%d.%d", matcherVersion, library.IDCount, library.TitleSum, library.IDSum)
}

func newPullPass(row sqlcgen.ListTraktLinksToReadRow, read Activities, mark string) *pullPass {
	kept, hasKept := keptActivities(row.WatchedStamp)
	isLibraryMoved := hasKept && (row.ReadMark == nil || *row.ReadMark != mark)
	isMatcherStale := hasKept && (row.ReadMark == nil || matcherOf(*row.ReadMark) != matcherOf(mark))
	return &pullPass{
		userID: row.UserID, linkedAt: row.LinkedAtMs, read: read, hasKept: hasKept, mark: mark,
		isMatcherStale: isMatcherStale, isLibraryMoved: isLibraryMoved,
		needsList: !hasKept || isLibraryMoved || kept.FilmsWatched != read.FilmsWatched ||
			kept.EpisodesWatched != read.EpisodesWatched,
		needsPauses: !hasKept || isLibraryMoved || kept.FilmsPaused != read.FilmsPaused ||
			kept.EpisodesPaused != read.EpisodesPaused,
		pausePage: 1, seenPaused: map[int64]bool{},
	}
}

// matcherOf is the matcher's version a read mark was made with.
func matcherOf(mark string) string {
	version, _, _ := strings.Cut(mark, "|")
	return version
}

// newReadBackPass is a pass that reads the person's saved pauses alone, once after a pause of theirs
// was sent, for Trakt's time of it (D622 settled list): no last activities are asked for it.
func newReadBackPass(row sqlcgen.ListTraktLinksToReadRow) *pullPass {
	return &pullPass{
		userID: row.UserID, linkedAt: row.LinkedAtMs, needsPauses: true, isReadBack: true,
		pausePage: 1, seenPaused: map[int64]bool{},
	}
}

// isRead is whether nothing is left to read.
func (pass *pullPass) isRead() bool {
	return (!pass.needsList || pass.isListed) && pass.next >= len(pass.titles) && (!pass.needsPauses || pass.isPaused)
}

// readNext makes the pass's next request.
func (pass *pullPass) readNext(ctx context.Context, links *Links, access secrets.Value) error {
	switch {
	case pass.needsList && !pass.isListed:
		films, shows, err := links.client.WatchedList(ctx, access)
		if err != nil {
			return fmt.Errorf("read the watched list: %w", err)
		}
		return pass.plan(ctx, links, films, shows)
	case pass.next < len(pass.titles):
		title := &pass.titles[pass.next]
		kind := EntriesOfFilm
		if title.isShow {
			kind = EntriesOfShow
		}
		entries, err := links.client.TitleEntries(ctx, access, kind, title.traktID)
		if err != nil {
			return fmt.Errorf("read a title's entries: %w", err)
		}
		title.entries, title.isRead = entries, true
		pass.skipRead()
		return nil
	}
	return pass.readPauses(ctx, links, access)
}

// skipRead moves the pass past the titles that need no request: those gone from the list.
func (pass *pullPass) skipRead() {
	for pass.next < len(pass.titles) && pass.titles[pass.next].isRead {
		pass.next++
	}
}

// readPauses reads the next page of the person's resume points, to the last (rule 8): a page of
// what was already read is Trakt answering every page alike, the list's end.
func (pass *pullPass) readPauses(ctx context.Context, links *Links, access secrets.Value) error {
	pauses, hasMore, err := links.client.PausedPage(ctx, access, pass.pausePage)
	if err != nil {
		return fmt.Errorf("read the resume points: %w", err)
	}
	isNew := false
	for _, pause := range pauses {
		if !pass.seenPaused[pause.PlaybackID] {
			pass.seenPaused[pause.PlaybackID], isNew = true, true
			pass.pauses = append(pass.pauses, pause)
		}
	}
	if hasMore && isNew && pass.pausePage < pausedPagesMost {
		pass.pausePage++
		return nil
	}
	pass.isPaused = true
	pass.sentPauses = links.importing.takeSentPauses(pass.userID)
	return nil
}

// plan finds the titles of the watched list whose lines differ from those kept, or whose matches here
// grew (D748 section 2), every one of them on a pass with a matcher stale (D746), and those kept that
// are gone from it. A film none of whose ids is a title here, and a show none of whose ids is a
// series here, that hold none, are passed over unread (D748 section 1).
func (pass *pullPass) plan(ctx context.Context, links *Links, films []WatchedFilm, shows []WatchedShow) error {
	queries := links.database.Read()
	filmsKept, showsKept, err := pass.keptLines(ctx, queries, pass.userID)
	if err != nil {
		return err
	}
	if err := pass.planFilms(ctx, queries, films, filmsKept); err != nil {
		return err
	}
	if err := pass.planShows(ctx, queries, pass.userID, shows, showsKept); err != nil {
		return err
	}
	pass.isListed = true
	pass.skipRead()
	return nil
}

// keptLines is the lines kept of the person's films, by Trakt's id with the titles here each holds,
// and of their shows: none on a pass with no stamps kept, which reads every title afresh.
func (pass *pullPass) keptLines(
	ctx context.Context, queries *sqlcgen.Queries, userID int64,
) (map[int64]keptFilm, map[int64]keptShow, error) {
	films, shows := map[int64]keptFilm{}, map[int64]keptShow{}
	if !pass.hasKept {
		return films, shows, nil
	}
	filmRows, err := queries.ListTraktFilmLines(ctx, userID)
	if err != nil {
		return nil, nil, fmt.Errorf("read the films' lines kept: %w", err)
	}
	for _, row := range filmRows {
		film := films[row.TraktItemID]
		film.line = row.Line
		film.held = append(film.held, row.WorkID)
		films[row.TraktItemID] = film
	}
	showRows, err := queries.ListTraktShowLines(ctx, userID)
	if err != nil {
		return nil, nil, fmt.Errorf("read the shows' lines kept: %w", err)
	}
	for _, row := range showRows {
		shows[row.TraktShowID] = keptShow{line: row.Line, seriesMark: row.SeriesMark}
	}
	return films, shows, nil
}

// keptFilm is a film's line as kept, and the titles here it holds.
type keptFilm struct {
	line string
	held []int64
}

// keptShow is a show's line as kept, and the mark of the series here it matched then.
type keptShow struct {
	line       string
	seriesMark string
}

func (pass *pullPass) planFilms(
	ctx context.Context, queries *sqlcgen.Queries, films []WatchedFilm, kept map[int64]keptFilm,
) error {
	named := make([]Named, 0, len(films))
	for _, film := range films {
		named = append(named, film.Named)
	}
	matched, err := matchTitles(ctx, queries, named)
	if err != nil {
		return err
	}
	listed := map[int64]bool{}
	for index, film := range films {
		if film.TraktID == 0 {
			continue
		}
		listed[film.TraktID] = true
		line := filmLine(film)
		was, isKept := kept[film.TraktID]
		held := union(matched[index], was.held)
		isSame := isKept && was.line == line && !pass.isMatcherStale && len(held) == len(was.held)
		if isSame || len(held) == 0 {
			continue
		}
		pass.titles = append(pass.titles, pullTitle{traktID: film.TraktID, line: line, held: held})
	}
	for traktID, was := range kept {
		if !listed[traktID] {
			pass.titles = append(pass.titles, pullTitle{traktID: traktID, held: was.held, isRead: true})
		}
	}
	return nil
}

func (pass *pullPass) planShows(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, shows []WatchedShow, kept map[int64]keptShow,
) error {
	marks, err := matchShows(ctx, queries, shows)
	if err != nil {
		return err
	}
	listed := map[int64]bool{}
	for index, show := range shows {
		if show.TraktID == 0 {
			continue
		}
		listed[show.TraktID] = true
		line, mark := showLine(show), marks[index]
		was, isKept := kept[show.TraktID]
		if isKept && was.line == line && was.seriesMark == mark && !pass.isMatcherStale {
			continue
		}
		held, err := heldOfShow(ctx, queries, userID, show.TraktID)
		if err != nil {
			return err
		}
		title := pullTitle{isShow: true, traktID: show.TraktID, line: line, seriesMark: mark, held: held}
		if mark == "" && len(held) == 0 {
			if !isKept {
				continue
			}
			// Kept once, it matches nothing here now: its line goes, with no request.
			title.line, title.isRead = "", true
		}
		pass.titles = append(pass.titles, title)
	}
	for traktID := range kept {
		if listed[traktID] {
			continue
		}
		held, err := heldOfShow(ctx, queries, userID, traktID)
		if err != nil {
			return err
		}
		pass.titles = append(pass.titles, pullTitle{isShow: true, traktID: traktID, held: held, isRead: true})
	}
	return nil
}

// matchShows is the mark of the series here each of shows matches by its own ids, by its index in
// shows: none for a show that matches no series (D748 section 1).
func matchShows(ctx context.Context, queries *sqlcgen.Queries, shows []WatchedShow) (map[int]string, error) {
	rows := make([][4]any, 0, len(shows))
	for index, show := range shows {
		rows = append(rows, [4]any{index, orNil(show.TMDB), orNil(show.IMDb), orNil(show.TVDB)})
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		return nil, fmt.Errorf("encode the shows Trakt names: %w", err)
	}
	matches, err := queries.MatchTraktShows(ctx, string(encoded))
	if err != nil {
		return nil, fmt.Errorf("match the shows Trakt names to the series here: %w", err)
	}
	marks := map[int]string{}
	for _, match := range matches {
		marks[int(match.NamedKey)] = fmt.Sprintf("%d.%d.%d", match.IDCount, match.TitleSum, match.IDSum)
	}
	return marks, nil
}

func heldOfShow(ctx context.Context, queries *sqlcgen.Queries, userID, traktID int64) ([]int64, error) {
	held, err := queries.ListTraktWorksOfShow(ctx, sqlcgen.ListTraktWorksOfShowParams{
		UserID: userID, TraktShowID: &traktID,
	})
	if err != nil {
		return nil, fmt.Errorf("read the titles of show %d at Trakt: %w", traktID, err)
	}
	return held, nil
}

// filmLine is a film's line in the watched list, as kept: its plays, its last watch and Trakt's last
// change of its entries (D748 section 3).
func filmLine(listed WatchedFilm) string {
	return watchedLineOf(listed.Plays, listed.LastWatchedAt, listed.LastUpdatedAt)
}

// showLine is a show's line in the watched list, as kept: its episodes' plays, their last watch and
// Trakt's last change of any of their entries, which moves when an entry goes as well as when one
// comes (D748 section 3).
func showLine(show WatchedShow) string {
	return watchedLineOf(show.Plays, show.LastWatchedAt, show.LastUpdatedAt)
}

func watchedLineOf(plays int, lastWatchedAt, lastUpdatedAt time.Time) string {
	return strconv.Itoa(plays) + "|" + lastWatchedAt.UTC().Format(time.RFC3339Nano) + "|" +
		lastUpdatedAt.UTC().Format(time.RFC3339Nano)
}

func union(one, other []int64) []int64 {
	all := slices.Concat(one, other)
	slices.Sort(all)
	return slices.Compact(all)
}
