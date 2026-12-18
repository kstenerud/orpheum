// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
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
	// mark is the matcher's version and the library's mark the pass reads with, kept with its stamps;
	// isStale a pass whose person's last was kept with another, which reads every title again (D746).
	mark        string
	isStale     bool
	needsList   bool
	isListed    bool
	titles      []pullTitle
	next        int
	needsPauses bool
	pausePage   int
	isPaused    bool
	seenPaused  map[int64]bool
	pauses      []Pause
	// isReadBack is a pass that reads the saved pauses alone, once after a pause was sent, and keeps
	// no stamps; sentPauses the titles whose pause was sent before they were read (D622 §11).
	isReadBack bool
	sentPauses map[int64]bool
}

// pullTitle is a film or a show at Trakt whose line in the watched list differs from the one kept:
// Trakt's own id of it, its line now ("" for one gone from the list), the titles here it was last
// found to hold, and its entries, once read.
type pullTitle struct {
	isShow  bool
	traktID int64
	line    string
	held    []int64
	isRead  bool
	entries []Play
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
	isStale := hasKept && (row.ReadMark == nil || *row.ReadMark != mark)
	return &pullPass{
		userID: row.UserID, linkedAt: row.LinkedAt, read: read, hasKept: hasKept, mark: mark, isStale: isStale,
		needsList: !hasKept || isStale || kept.FilmsWatched != read.FilmsWatched ||
			kept.EpisodesWatched != read.EpisodesWatched,
		needsPauses: !hasKept || isStale || kept.FilmsPaused != read.FilmsPaused ||
			kept.EpisodesPaused != read.EpisodesPaused,
		pausePage: 1, seenPaused: map[int64]bool{},
	}
}

// newReadBackPass is a pass that reads the person's saved pauses alone, once after a pause of theirs
// was sent, for Trakt's time of it (D622 settled list): no last activities are asked for it.
func newReadBackPass(row sqlcgen.ListTraktLinksToReadRow) *pullPass {
	return &pullPass{
		userID: row.UserID, linkedAt: row.LinkedAt, needsPauses: true, isReadBack: true,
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

// plan finds the titles of the watched list whose lines differ from those kept, every one of them on
// a stale pass (D746), and those kept that are gone from it. A film none of whose ids is a title
// here, and that holds none, is passed over.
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
) (map[int64]keptFilm, map[int64]string, error) {
	films, shows := map[int64]keptFilm{}, map[int64]string{}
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
		shows[row.TraktShowID] = row.Line
	}
	return films, shows, nil
}

// keptFilm is a film's line as kept, and the titles here it holds.
type keptFilm struct {
	line string
	held []int64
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
		if (isKept && was.line == line && !pass.isStale) || len(held) == 0 {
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
	ctx context.Context, queries *sqlcgen.Queries, userID int64, shows []WatchedShow, kept map[int64]string,
) error {
	listed := map[int64]bool{}
	for _, show := range shows {
		if show.TraktID == 0 {
			continue
		}
		listed[show.TraktID] = true
		line := showLine(show)
		if was, isKept := kept[show.TraktID]; isKept && was == line && !pass.isStale {
			continue
		}
		held, err := heldOfShow(ctx, queries, userID, show.TraktID)
		if err != nil {
			return err
		}
		pass.titles = append(pass.titles, pullTitle{isShow: true, traktID: show.TraktID, line: line, held: held})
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

func heldOfShow(ctx context.Context, queries *sqlcgen.Queries, userID, traktID int64) ([]int64, error) {
	held, err := queries.ListTraktWorksOfShow(ctx, sqlcgen.ListTraktWorksOfShowParams{
		UserID: userID, TraktShowID: &traktID,
	})
	if err != nil {
		return nil, fmt.Errorf("read the titles of show %d at Trakt: %w", traktID, err)
	}
	return held, nil
}

// filmLine is a film's line in the watched list, as kept: its plays and its last watch.
func filmLine(listed WatchedFilm) string {
	return strconv.Itoa(listed.Plays) + "|" + listed.LastWatchedAt.UTC().Format(time.RFC3339Nano)
}

// showLine is a show's line in the watched list, as kept: its plays and its last watch, and each
// episode's where the list gave its seasons; the real Trakt was measured to give a show none.
func showLine(show WatchedShow) string {
	parts := make([]string, 0, len(show.Episodes)+1)
	parts = append(parts, strconv.Itoa(show.Plays)+"|"+show.LastWatchedAt.UTC().Format(time.RFC3339Nano))
	episodes := make([]string, 0, len(show.Episodes))
	for _, episode := range show.Episodes {
		episodes = append(episodes, fmt.Sprintf("%d.%d:%d|%s", episode.Season, episode.Number, episode.Plays,
			episode.LastWatchedAt.UTC().Format(time.RFC3339Nano)))
	}
	slices.Sort(episodes)
	return strings.Join(append(parts, episodes...), " ")
}

func union(one, other []int64) []int64 {
	all := slices.Concat(one, other)
	slices.Sort(all)
	return slices.Compact(all)
}
