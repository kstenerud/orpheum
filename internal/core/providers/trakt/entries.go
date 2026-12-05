// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
)

// watchedListMaxBytes bounds an answer of the watched list, the one answer this client reads whole
// that grows with the person's history: Trakt gives it in no pages, a show's line holds every
// episode watched (some 70 bytes each), and a long history passes maxResponseBytes. Past this
// bound the list is an error, never a truncation, which would read as titles unwatched at Trakt
// (D622 §5, gone).
const watchedListMaxBytes = 16 << 20

// traktTime is a time as Trakt is sent one; Trakt keeps it to the whole minute.
const traktTime = "2006-01-02T15:04:05.000Z"

// HistoryAdd is a title to add to the person's history at Trakt, and when it was watched: zero for
// Trakt's own now.
type HistoryAdd struct {
	Title     Title
	WatchedAt time.Time
}

// HistoryAdded is what Trakt answered an add: how many entries it made, how many existing entries
// it changed instead (an account holding one play a title moves that play's date, D622 §5,
// superseded), and the titles it found by none of their ids.
type HistoryAdded struct {
	Added    int
	Updated  int
	NotFound []Title
}

// AddToHistory adds each of the titles to the person's history at Trakt (POST /sync/history).
// Trakt answers counts alone, never the entries' ids: TitleEntries reads them back (D622 §4).
// ErrRefused when Trakt no longer takes the token, an outbound.RateLimitedError when it asks to
// wait.
func (client *Client) AddToHistory(
	ctx context.Context, access secrets.Value, adds []HistoryAdd,
) (HistoryAdded, error) {
	//nolint:tagliatelle // Trakt's field names
	var answered struct {
		Added    historyCounts `json:"added"`
		Updated  historyCounts `json:"updated"`
		NotFound notFound      `json:"not_found"`
	}
	if err := client.changeHistory(ctx, access, "/sync/history", historyBody(adds), &answered); err != nil {
		return HistoryAdded{}, fmt.Errorf("trakt: an add to the history: %w", err)
	}
	return HistoryAdded{
		Added: answered.Added.sum(), Updated: answered.Updated.sum(), NotFound: answered.NotFound.titles(),
	}, nil
}

// HistoryRemoved is what Trakt answered a removal: how many entries went, and what it found none
// of, by history id and by title.
type HistoryRemoved struct {
	Deleted         int
	NotFoundEntries []int64
	NotFound        []Title
}

// RemoveFromHistory removes from the person's history at Trakt (POST /sync/history/remove) the
// entries historyIDs name and every entry of each of titles (D622 §3). ErrRefused when Trakt no
// longer takes the token, an outbound.RateLimitedError when it asks to wait.
func (client *Client) RemoveFromHistory(
	ctx context.Context, access secrets.Value, historyIDs []int64, titles []Title,
) (HistoryRemoved, error) {
	whole := make([]HistoryAdd, 0, len(titles))
	for _, title := range titles {
		whole = append(whole, HistoryAdd{Title: title})
	}
	body := historyBody(whole)
	if len(historyIDs) > 0 {
		body["ids"] = historyIDs
	}
	//nolint:tagliatelle // Trakt's field names
	var answered struct {
		Deleted  historyCounts `json:"deleted"`
		NotFound notFound      `json:"not_found"`
	}
	if err := client.changeHistory(ctx, access, "/sync/history/remove", body, &answered); err != nil {
		return HistoryRemoved{}, fmt.Errorf("trakt: a removal from the history: %w", err)
	}
	return HistoryRemoved{
		Deleted: answered.Deleted.sum(), NotFoundEntries: answered.NotFound.IDs,
		NotFound: answered.NotFound.titles(),
	}, nil
}

// historyBody is a change of the history naming each title, by kind, with its time when it has
// one.
func historyBody(titles []HistoryAdd) map[string]any {
	body := map[string]any{}
	for _, add := range titles {
		item := map[string]any{"ids": add.Title.ids()}
		if !add.WatchedAt.IsZero() {
			item["watched_at"] = add.WatchedAt.UTC().Format(traktTime)
		}
		list := add.Title.kind() + "s"
		items, _ := body[list].([]map[string]any) //nolint:errcheck // absent is none yet
		body[list] = append(items, item)
	}
	return body
}

// changeHistory posts body to path and reads Trakt's answer into answered.
func (client *Client) changeHistory(
	ctx context.Context, access secrets.Value, path string, body map[string]any, answered any,
) error {
	encoded, err := json.Marshal(body)
	if err != nil {
		return fmt.Errorf("the request: %w", err)
	}
	answer, err := client.postAs(ctx, access, path, encoded)
	if err != nil {
		return err
	}
	if err := accepted(answer); err != nil {
		return err
	}
	if err := traktAnswers.Unmarshal(answer.Body, answered); err != nil {
		return fmt.Errorf("%w: %w", errGarbled, err)
	}
	return nil
}

// historyCounts is a count Trakt answers a change of the history with, by kind.
type historyCounts struct {
	Movies   int `json:"movies"`
	Episodes int `json:"episodes"`
}

func (counts historyCounts) sum() int {
	return counts.Movies + counts.Episodes
}

// notFound is what Trakt found none of in a change of the history.
type notFound struct {
	Movies []struct {
		IDs traktIDs `json:"ids"`
	} `json:"movies"`
	Episodes []struct {
		IDs traktIDs `json:"ids"`
	} `json:"episodes"`
	IDs []int64 `json:"ids"`
}

// titles is what Trakt found none of, each film and episode by the ids it was sent with.
func (found notFound) titles() []Title {
	var titles []Title
	for _, movie := range found.Movies {
		titles = append(titles, movie.IDs.title(false))
	}
	for _, episode := range found.Episodes {
		titles = append(titles, episode.IDs.title(true))
	}
	return titles
}

// title is the ids as a Title has them.
func (ids traktIDs) title(isEpisode bool) Title {
	return Title{
		IsEpisode: isEpisode, TMDB: positiveNumber(ids.TMDB), TVDB: positiveNumber(ids.TVDB), IMDb: ids.IMDb,
	}
}

// WatchedFilm is a film in the person's watched list at Trakt: its ids, Trakt's own among them,
// the number of its plays at Trakt and when the last was.
type WatchedFilm struct {
	Named

	Plays         int
	LastWatchedAt time.Time
}

// WatchedShow is a show in the person's watched list at Trakt: its ids (a show's, never an
// episode's), and each episode watched, by its numbers alone, as Trakt's list gives them.
type WatchedShow struct {
	TraktID       int64
	TMDB          string
	IMDb          string
	TVDB          string
	Plays         int
	LastWatchedAt time.Time
	Episodes      []WatchedEpisode
}

// WatchedEpisode is an episode watched of a WatchedShow, by its season's number and its own.
type WatchedEpisode struct {
	Season        int
	Number        int
	Plays         int
	LastWatchedAt time.Time
}

// WatchedList is the person's watched list at Trakt, a line a film and a line a show (GET
// /sync/watched/movies and /sync/watched/shows): what D622 §7 compares to find the titles changed.
// ErrRefused when Trakt no longer takes the token; a list past watchedListMaxBytes is an error.
func (client *Client) WatchedList(ctx context.Context, access secrets.Value) ([]WatchedFilm, []WatchedShow, error) {
	//nolint:tagliatelle // Trakt's field names
	var films []struct {
		Plays         int       `json:"plays"`
		LastWatchedAt time.Time `json:"last_watched_at"`
		Movie         *struct {
			IDs traktIDs `json:"ids"`
		} `json:"movie"`
	}
	if err := client.readWatched(ctx, access, "/sync/watched/movies", &films); err != nil {
		return nil, nil, err
	}
	//nolint:tagliatelle // Trakt's field names
	var shows []struct {
		Plays         int       `json:"plays"`
		LastWatchedAt time.Time `json:"last_watched_at"`
		Show          *struct {
			IDs traktIDs `json:"ids"`
		} `json:"show"`
		// Seasons can be absent, as the real Trakt gave one show (measured 2026-12-05): none.
		Seasons []struct {
			Number   int `json:"number"`
			Episodes []struct {
				Number        int       `json:"number"`
				Plays         int       `json:"plays"`
				LastWatchedAt time.Time `json:"last_watched_at"`
			} `json:"episodes"`
		} `json:"seasons"`
	}
	if err := client.readWatched(ctx, access, "/sync/watched/shows", &shows); err != nil {
		return nil, nil, err
	}
	watchedFilms := make([]WatchedFilm, 0, len(films))
	for _, film := range films {
		if film.Movie == nil {
			continue
		}
		watchedFilms = append(watchedFilms, WatchedFilm{
			Named: film.Movie.IDs.named(false), Plays: film.Plays, LastWatchedAt: film.LastWatchedAt,
		})
	}
	watchedShows := make([]WatchedShow, 0, len(shows))
	for _, show := range shows {
		if show.Show == nil {
			continue
		}
		ids := show.Show.IDs.named(false)
		line := WatchedShow{
			TraktID: ids.TraktID, TMDB: ids.TMDB, IMDb: ids.IMDb, TVDB: ids.TVDB, Plays: show.Plays,
			LastWatchedAt: show.LastWatchedAt,
		}
		for _, season := range show.Seasons {
			for _, episode := range season.Episodes {
				line.Episodes = append(line.Episodes, WatchedEpisode{
					Season: season.Number, Number: episode.Number, Plays: episode.Plays,
					LastWatchedAt: episode.LastWatchedAt,
				})
			}
		}
		watchedShows = append(watchedShows, line)
	}
	return watchedFilms, watchedShows, nil
}

func (client *Client) readWatched(ctx context.Context, access secrets.Value, path string, lines any) error {
	answer, err := client.getUpTo(ctx, access, path, nil, watchedListMaxBytes)
	if err != nil {
		return fmt.Errorf("trakt: the watched list: %w", err)
	}
	if err := traktAnswers.Unmarshal(answer.Body, lines); err != nil {
		return fmt.Errorf("trakt's watched list: %w: %w", errGarbled, err)
	}
	return nil
}

// EntriesOf is what TitleEntries reads the entries of: a film, an episode, or every episode of a
// show, by Trakt's own id.
type EntriesOf string

// The kinds of title whose entries are read.
const (
	EntriesOfFilm    EntriesOf = "movies"
	EntriesOfEpisode EntriesOf = "episodes"
	EntriesOfShow    EntriesOf = "shows"
)

// paginationPageCount is the header Trakt says how many pages a paged answer has in.
const paginationPageCount = "X-Pagination-Page-Count"

// TitleEntries is every entry the person's history at Trakt holds of a title, by Trakt's own id
// (GET /sync/history/{kind}/{id}), newest first, read a page at a time to the last: each with its
// history id, its time, and the film's or the episode's ids. ErrRefused when Trakt no longer takes
// the token.
func (client *Client) TitleEntries(
	ctx context.Context, access secrets.Value, kind EntriesOf, traktID int64,
) ([]Play, error) {
	path := "/sync/history/" + string(kind) + "/" + strconv.FormatInt(traktID, 10)
	var entries []Play
	for page := 1; ; page++ {
		answer, err := client.get(ctx, access, path, pageQuery(page))
		if err != nil {
			return nil, fmt.Errorf("trakt: a title's history: %w", err)
		}
		plays, hadAny, err := readPlays(answer.Body, kind != EntriesOfFilm)
		if err != nil {
			return nil, err
		}
		entries = append(entries, plays...)
		if !hadAny || isLastPage(answer, page) {
			return entries, nil
		}
	}
}

// FindTitle is Trakt's own id of title, which TitleEntries reads by, found by the first of its ids
// Trakt finds it by (GET /search/{tmdb|imdb|tvdb}/{id}?type=movie|episode). ErrUnknownTitle when
// Trakt finds it by none, ErrRefused when Trakt no longer takes the token.
func (client *Client) FindTitle(ctx context.Context, access secrets.Value, title Title) (int64, error) {
	searches := [][2]string{}
	if title.TMDB > 0 {
		searches = append(searches, [2]string{"tmdb", strconv.FormatInt(title.TMDB, 10)})
	}
	if title.IMDb != "" {
		searches = append(searches, [2]string{"imdb", url.PathEscape(title.IMDb)})
	}
	if title.TVDB > 0 {
		searches = append(searches, [2]string{"tvdb", strconv.FormatInt(title.TVDB, 10)})
	}
	for _, search := range searches {
		answer, err := client.get(ctx, access, "/search/"+search[0]+"/"+search[1],
			map[string]string{"type": title.kind()})
		if err != nil {
			return 0, fmt.Errorf("trakt: a search of a title's ids: %w", err)
		}
		var found []namedEntry
		if err := traktAnswers.Unmarshal(answer.Body, &found); err != nil {
			return 0, fmt.Errorf("trakt's answer to a search: %w: %w", errGarbled, err)
		}
		for _, entry := range found {
			if named, isNamed := entry.named(title.IsEpisode); isNamed && named.TraktID > 0 {
				return named.TraktID, nil
			}
		}
	}
	return 0, ErrUnknownTitle
}

// isLastPage is whether Trakt said page is its answer's last; with no count said, an empty page
// ends it.
func isLastPage(answer outbound.Answer, page int) bool {
	count, err := strconv.Atoi(answer.Header.Get(paginationPageCount))
	return err == nil && page >= count
}
