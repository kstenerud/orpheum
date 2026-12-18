// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// fakeHistoryMode is how the fake Trakt's accounts hold the plays of a title, which an account's
// setting or age decides at the real Trakt and nothing tells an app (D622, context).
type fakeHistoryMode int

// The modes. With fakeOnePlay an account holds one play a title, as the real one was measured to
// (2026-12-05): a second add, or a stop outside the held window, moves the one entry's date and
// keeps its id, and an add answers updated 1. With fakeSeveralPlays it holds every play: each add
// and each stop is a new entry.
const (
	fakeOnePlay fakeHistoryMode = iota
	fakeSeveralPlays
)

// The lengths a title the fake learns of by its first request is given, and the show an episode it
// learns of so is in, by Trakt's own id and its TVDB id.
const (
	fakeFilmRuntime    = 2 * time.Hour
	fakeEpisodeRuntime = 45 * time.Minute
	fakeShow           = 500
	fakeShowTVDB       = 5000
)

// fakeTitle is a film or an episode the fake Trakt knows: its ids, Trakt's own among them, its
// length, and an episode's show and numbers.
type fakeTitle struct {
	isEpisode bool
	trakt     int64
	tmdb      int64
	tvdb      int64
	imdb      string
	runtime   time.Duration
	show      int64
	season    int
	number    int
}

// fakeEntry is one play in an account's history at the fake Trakt.
type fakeEntry struct {
	id        int64
	title     fakeTitle
	watchedAt time.Time
}

// fakeState is what the fake Trakt holds of its accounts, each by its access token: its history
// entries, by history id, in the mode set. Its clock is the fake's own unless a test gives it
// another; its now is cut to the whole minute, as Trakt keeps a time.
type fakeState struct {
	clock   *clocktest.Fake
	mode    fakeHistoryMode
	titles  []fakeTitle
	unknown map[int64]bool
	entries map[string][]fakeEntry
	lastID  int64
	// searches is how many searches of a title's ids the fake was sent.
	searches int
	// updated is when each film and each show of an account last had an entry added, moved or
	// removed, as the watched list's last_updated_at says it: never earlier than the last.
	updated map[string]map[fakeLine]time.Time
}

// fakeLine is a line of the watched list: a film by Trakt's own id, or a show by its own.
type fakeLine struct {
	isShow bool
	id     int64
}

// lineOf is the line of the watched list an entry of title is counted in.
func (title fakeTitle) lineOf() fakeLine {
	if title.isEpisode {
		return fakeLine{isShow: true, id: title.show}
	}
	return fakeLine{id: title.trakt}
}

// touched says an entry of title's line was added, moved or removed now. Called with the mutex
// held.
func (fake *fakeTrakt) touched(token string, title fakeTitle) {
	if fake.state.updated[token] == nil {
		fake.state.updated[token] = map[fakeLine]time.Time{}
	}
	line := title.lineOf()
	updatedAt := fake.now()
	if last := fake.state.updated[token][line]; !updatedAt.After(last) {
		updatedAt = last.Add(time.Second)
	}
	fake.state.updated[token][line] = updatedAt
}

func newFakeState() fakeState {
	return fakeState{
		clock:   clocktest.NewFake(time.Date(2026, 12, 4, 12, 0, 0, 0, time.UTC)),
		unknown: map[int64]bool{}, entries: map[string][]fakeEntry{}, lastID: 3_000_000_000,
		updated: map[string]map[fakeLine]time.Time{},
	}
}

// hold makes the entries of kind, "movies" or "episodes", of the account fakeAccessToken is for the
// plays given as Trakt's history gives them, each title known by Trakt's own id: a film's 1000 on
// its TMDB id, an episode's 2000 on its TVDB id, in fakeShow's first season. Called with the mutex
// held.
func (fake *fakeTrakt) hold(kind string, plays []map[string]any) {
	isEpisode := kind == "episodes"
	was := fake.lineEntries(fakeAccessToken)
	defer func() {
		now := fake.lineEntries(fakeAccessToken)
		for line, entries := range now {
			if was[line] != entries {
				fake.touched(fakeAccessToken, fakeTitleOfLine(line))
			}
		}
		for line := range was {
			if _, has := now[line]; !has {
				fake.touched(fakeAccessToken, fakeTitleOfLine(line))
			}
		}
	}()
	kept := slices.DeleteFunc(slices.Clone(fake.state.entries[fakeAccessToken]),
		func(entry fakeEntry) bool { return entry.title.isEpisode == isEpisode })
	for _, play := range plays {
		entry, err := playEntry(isEpisode, play)
		if err != nil {
			fake.failures = append(fake.failures, err)
			continue
		}
		if !slices.ContainsFunc(fake.state.titles, entry.title.isNamedBy) {
			fake.state.titles = append(fake.state.titles, entry.title)
		}
		kept = append(kept, entry)
	}
	fake.state.entries[fakeAccessToken] = kept
}

// lineEntries is each line of an account's watched list with its entries, as text to compare.
func (fake *fakeTrakt) lineEntries(token string) map[fakeLine]string {
	lines := map[fakeLine]string{}
	for _, entry := range fake.state.entries[token] {
		lines[entry.title.lineOf()] += fmt.Sprintf("%d@%s ", entry.id, entry.watchedAt.Format(time.RFC3339))
	}
	return lines
}

// fakeTitleOfLine is a title whose entries are counted in line.
func fakeTitleOfLine(line fakeLine) fakeTitle {
	if line.isShow {
		return fakeTitle{isEpisode: true, show: line.id}
	}
	return fakeTitle{trakt: line.id}
}

// playEntry is the entry a play in Trakt's history names, as filmPlay and episodePlay make one.
func playEntry(isEpisode bool, play map[string]any) (fakeEntry, error) {
	id, isID := play["id"].(int64)
	stamp, isStamp := play["watched_at"].(string)
	key := "movie"
	if isEpisode {
		key = "episode"
	}
	item, isItem := play[key].(map[string]any)
	if !isID || !isStamp || !isItem {
		return fakeEntry{}, fmt.Errorf("the fake cannot hold play %v", play)
	}
	ids, isIDs := item["ids"].(map[string]any)
	watchedAt, err := time.Parse(time.RFC3339, stamp)
	if !isIDs || err != nil {
		return fakeEntry{}, fmt.Errorf("the fake cannot hold play %v: %w", play, err)
	}
	title := fakeTitle{isEpisode: isEpisode, runtime: fakeFilmRuntime}
	if isEpisode {
		tvdb, _ := ids["tvdb"].(int64) //nolint:errcheck // absent is 0
		tmdb, _ := ids["tmdb"].(int64) //nolint:errcheck // absent is 0
		own := tvdb
		if own == 0 {
			own = tmdb // an episode named by its TMDB id alone
		}
		title.tvdb, title.tmdb, title.trakt, title.runtime = tvdb, tmdb, 2000+own, fakeEpisodeRuntime
		title.show, title.season, title.number = fakeShow, 1, int(own)
	} else {
		tmdb, _ := ids["tmdb"].(int64) //nolint:errcheck // absent is 0
		title.tmdb, title.trakt = tmdb, 1000+tmdb
	}
	return fakeEntry{id: id, title: title, watchedAt: watchedAt}, nil
}

// holdPlays sets how the fake's accounts hold the plays of a title.
func (fake *fakeTrakt) holdPlays(mode fakeHistoryMode) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.state.mode = mode
}

// useClock makes the fake Trakt's now clock's.
func (fake *fakeTrakt) useClock(clock *clocktest.Fake) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.state.clock = clock
}

// knows makes the fake Trakt know title, in place of what it would give a title it learns of.
func (fake *fakeTrakt) knows(title fakeTitle) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.state.titles = append(fake.state.titles, title)
}

// knowsNoTMDB makes the fake Trakt find no title by the TMDB id tmdb.
func (fake *fakeTrakt) knowsNoTMDB(tmdb int64) {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.state.unknown[tmdb] = true
}

// entries is the history at the fake Trakt of the account fakeAccessToken is for, as it holds it.
func (fake *fakeTrakt) entries() []fakeEntry {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	return slices.Clone(fake.state.entries[fakeAccessToken])
}

// fakeAnswer is what the fake's state answers a request: its status, body and headers.
type fakeAnswer struct {
	status int
	body   any
	header http.Header
}

// serveState answers a request the fake's state answers, and whether it is one. Called with the
// mutex held.
func (fake *fakeTrakt) serveState(request *http.Request, raw []byte) (fakeAnswer, bool) {
	token := strings.TrimPrefix(request.Header.Get("Authorization"), "Bearer ")
	path := request.URL.Path
	switch {
	case path == "/scrobble/stop":
		return fake.stop(token, raw), true
	case path == "/scrobble/pause":
		return fake.pause(raw), true
	case path == "/sync/history":
		return fake.add(token, raw), true
	case path == "/sync/history/remove":
		return fake.remove(token, raw), true
	case path == "/sync/watched/movies":
		return fakeAnswer{status: http.StatusOK, body: fake.watchedFilms(token)}, true
	case path == "/sync/watched/shows":
		noSeasons := request.URL.Query().Get("extended") == "noseasons"
		return fakeAnswer{status: http.StatusOK, body: fake.watchedShows(token, noSeasons)}, true
	case strings.Count(path, "/") == 4 && strings.HasPrefix(path, "/sync/history/"):
		return fake.titleEntries(token, request), true
	case strings.Count(path, "/") == 3 && strings.HasPrefix(path, "/search/"):
		return fake.search(request), true
	}
	return fakeAnswer{}, false
}

func (fake *fakeTrakt) now() time.Time {
	return fake.state.clock.Now().UTC().Truncate(time.Minute)
}

// moved says the account's history changed, as last_activities does on every change, a removal
// included. Called with the mutex held.
func (fake *fakeTrakt) moved() {
	fake.activities = time.Unix(int64(len(fake.activities)), 0).UTC().Format(time.RFC3339) + fake.activities
}

// titleOf is the title an item names by its ids, learning of one it has not met; false for one it
// knows none of. Called with the mutex held.
func (fake *fakeTrakt) titleOf(isEpisode bool, item map[string]any) (fakeTitle, bool) {
	sent := sentTitle(isEpisode, item)
	for _, title := range fake.state.titles {
		if title.isNamedBy(sent) {
			return title, true
		}
	}
	if (sent.tmdb == 0 && sent.tvdb == 0 && sent.imdb == "") || fake.state.unknown[sent.tmdb] {
		return fakeTitle{}, false
	}
	learnt := sent
	learnt.trakt, learnt.runtime = int64(1000+len(fake.state.titles)), fakeFilmRuntime
	if isEpisode {
		learnt.runtime, learnt.show, learnt.season, learnt.number = fakeEpisodeRuntime, fakeShow, 1,
			len(fake.state.titles)+1
	}
	fake.state.titles = append(fake.state.titles, learnt)
	return learnt, true
}

// sentTitle is the title an item of a request names, by the ids it was sent with.
func sentTitle(isEpisode bool, item map[string]any) fakeTitle {
	ids, _ := item["ids"].(map[string]any) //nolint:errcheck // none is a title not found
	number := func(key string) int64 {
		value, _ := ids[key].(float64) //nolint:errcheck // absent is 0
		return int64(value)
	}
	imdb, _ := ids["imdb"].(string) //nolint:errcheck // absent is ""
	return fakeTitle{
		isEpisode: isEpisode, tmdb: number("tmdb"), tvdb: number("tvdb"), imdb: imdb, trakt: number("trakt"),
	}
}

// isNamedBy is whether sent names the title by any id they share.
func (title fakeTitle) isNamedBy(sent fakeTitle) bool {
	if title.isEpisode != sent.isEpisode {
		return false
	}
	return (sent.tmdb > 0 && title.tmdb == sent.tmdb) || (sent.tvdb > 0 && title.tvdb == sent.tvdb) ||
		(sent.imdb != "" && title.imdb == sent.imdb) || (sent.trakt > 0 && title.trakt == sent.trakt)
}

// last is the account's newest entry of title, and whether it has one.
func (fake *fakeTrakt) last(token string, title fakeTitle) (int, bool) {
	found := -1
	for index, entry := range fake.state.entries[token] {
		if entry.title.trakt == title.trakt && entry.title.isEpisode == title.isEpisode &&
			(found < 0 || entry.watchedAt.After(fake.state.entries[token][found].watchedAt)) {
			found = index
		}
	}
	return found, found >= 0
}

// record makes a play of title at watchedAt: a new entry, or in fakeOnePlay the title's one entry
// with its date moved. It answers the entry's id and whether it was moved.
func (fake *fakeTrakt) record(token string, title fakeTitle, watchedAt time.Time) (int64, bool) {
	defer fake.moved()
	defer fake.touched(token, title)
	if index, has := fake.last(token, title); has && fake.state.mode == fakeOnePlay {
		fake.state.entries[token][index].watchedAt = watchedAt
		return fake.state.entries[token][index].id, true
	}
	fake.state.lastID++
	fake.state.entries[token] = append(fake.state.entries[token],
		fakeEntry{id: fake.state.lastID, title: title, watchedAt: watchedAt})
	return fake.state.lastID, false
}

func (fake *fakeTrakt) stop(token string, raw []byte) fakeAnswer {
	var stop struct {
		Movie    map[string]any `json:"movie"`
		Episode  map[string]any `json:"episode"`
		Progress float64        `json:"progress"`
	}
	if json.Unmarshal(raw, &stop) != nil {
		return fakeAnswer{status: http.StatusBadRequest, body: map[string]any{}}
	}
	item := stop.Movie
	if stop.Episode != nil {
		item = stop.Episode
	}
	title, isKnown := fake.titleOf(stop.Episode != nil, item)
	switch {
	case !isKnown:
		return fakeAnswer{status: http.StatusNotFound, body: map[string]any{}}
	case stop.Progress < 1:
		return fakeAnswer{status: http.StatusUnprocessableEntity, body: map[string]any{}}
	case stop.Progress < stopProgressLeast:
		return fakeAnswer{status: http.StatusCreated, body: map[string]any{"id": 7, "action": "pause"}}
	}
	now := fake.now()
	if index, has := fake.last(token, title); has {
		watchedAt := fake.state.entries[token][index].watchedAt
		if expires := watchedAt.Add(title.runtime); now.Before(expires) {
			return fakeAnswer{status: http.StatusConflict, body: map[string]any{
				"watched_at": watchedAt.Format(traktTime), "expires_at": expires.Format(traktTime),
			}}
		}
	}
	id, _ := fake.record(token, title, now)
	return fakeAnswer{status: http.StatusCreated, body: map[string]any{
		"id": id, "action": "scrobble", "progress": stop.Progress,
	}}
}

// search answers a search of a title by one of its ids, learning of one it has not met: the one it
// finds, or none.
func (fake *fakeTrakt) search(request *http.Request) fakeAnswer {
	parts := strings.Split(request.URL.Path, "/")
	isEpisode := request.URL.Query().Get("type") == "episode"
	ids := map[string]any{parts[2]: parts[3]}
	if number, err := strconv.ParseInt(parts[3], 10, 64); err == nil && parts[2] != "imdb" {
		ids[parts[2]] = float64(number)
	}
	fake.state.searches++
	title, isKnown := fake.titleOf(isEpisode, map[string]any{"ids": ids})
	if !isKnown {
		return fakeAnswer{status: http.StatusOK, body: []any{}}
	}
	kind := strings.TrimSuffix(title.kind(), "s")
	return fakeAnswer{status: http.StatusOK, body: []any{map[string]any{
		"type": kind, "score": 1000, kind: map[string]any{"ids": title.ids()},
	}}}
}

// fakeChange is a change of the history as sent: films, episodes and history ids.
type fakeChange struct {
	Movies   []map[string]any `json:"movies"`
	Episodes []map[string]any `json:"episodes"`
	IDs      []int64          `json:"ids"`
}

// each calls onTitle with each title the change names, and is the items it found none of, by kind.
func (fake *fakeTrakt) each(
	change fakeChange, onTitle func(item map[string]any, title fakeTitle),
) map[string]any {
	notFound := map[string][]any{"movies": {}, "episodes": {}}
	for _, kind := range []string{"movies", "episodes"} {
		items := change.Movies
		if kind == "episodes" {
			items = change.Episodes
		}
		for _, item := range items {
			title, isKnown := fake.titleOf(kind == "episodes", item)
			if !isKnown {
				notFound[kind] = append(notFound[kind], map[string]any{"ids": item["ids"]})
				continue
			}
			onTitle(item, title)
		}
	}
	return map[string]any{
		"movies": notFound["movies"], "episodes": notFound["episodes"], "shows": []any{}, "seasons": []any{},
	}
}

func (fake *fakeTrakt) add(token string, raw []byte) fakeAnswer {
	var change fakeChange
	if json.Unmarshal(raw, &change) != nil {
		return fakeAnswer{status: http.StatusBadRequest, body: map[string]any{}}
	}
	added, updated := map[string]int{"movies": 0, "episodes": 0}, map[string]int{"movies": 0, "episodes": 0}
	notFound := fake.each(change, func(item map[string]any, title fakeTitle) {
		watchedAt := fake.now()
		if sent, isSent := item["watched_at"].(string); isSent {
			if parsed, err := time.Parse(time.RFC3339, sent); err == nil {
				watchedAt = parsed.UTC().Truncate(time.Minute)
			}
		}
		if _, wasMoved := fake.record(token, title, watchedAt); wasMoved {
			updated[title.kind()]++
		} else {
			added[title.kind()]++
		}
	})
	return fakeAnswer{status: http.StatusCreated, body: map[string]any{
		"added": added, "updated": updated, "existing": map[string]int{"movies": 0, "episodes": 0},
		"not_found": notFound,
	}}
}

func (title fakeTitle) kind() string {
	if title.isEpisode {
		return "episodes"
	}
	return "movies"
}

func (fake *fakeTrakt) remove(token string, raw []byte) fakeAnswer {
	var change fakeChange
	if json.Unmarshal(raw, &change) != nil {
		return fakeAnswer{status: http.StatusBadRequest, body: map[string]any{}}
	}
	deleted := map[string]int{"movies": 0, "episodes": 0}
	drop := func(isGone func(entry fakeEntry) bool) bool {
		kept := fake.state.entries[token][:0]
		dropped := false
		for _, entry := range fake.state.entries[token] {
			if isGone(entry) {
				deleted[entry.title.kind()]++
				dropped = true
				fake.touched(token, entry.title)
				continue
			}
			kept = append(kept, entry)
		}
		fake.state.entries[token] = kept
		return dropped
	}
	notFound := fake.each(change, func(_ map[string]any, title fakeTitle) {
		drop(func(entry fakeEntry) bool { return entry.title.trakt == title.trakt })
	})
	idsNotFound := []int64{}
	for _, id := range change.IDs {
		if !drop(func(entry fakeEntry) bool { return entry.id == id }) {
			idsNotFound = append(idsNotFound, id)
		}
	}
	notFound["ids"] = idsNotFound
	fake.moved()
	return fakeAnswer{status: http.StatusOK, body: map[string]any{"deleted": deleted, "not_found": notFound}}
}

// ids is the title's ids as Trakt answers them.
func (title fakeTitle) ids() map[string]any {
	ids := map[string]any{"trakt": title.trakt, "tmdb": title.tmdb}
	if title.tvdb > 0 {
		ids["tvdb"] = title.tvdb
	}
	if title.imdb != "" {
		ids["imdb"] = title.imdb
	}
	return ids
}

// plays is the account's entries grouped by title, each title's newest entry first.
func (fake *fakeTrakt) plays(token string, isEpisode bool) map[int64][]fakeEntry {
	byTitle := map[int64][]fakeEntry{}
	for _, entry := range fake.newestFirst(token) {
		if entry.title.isEpisode == isEpisode {
			byTitle[entry.title.trakt] = append(byTitle[entry.title.trakt], entry)
		}
	}
	return byTitle
}

func (fake *fakeTrakt) newestFirst(token string) []fakeEntry {
	entries := slices.Clone(fake.state.entries[token])
	slices.SortStableFunc(entries, func(one, other fakeEntry) int { return other.watchedAt.Compare(one.watchedAt) })
	return entries
}

func (fake *fakeTrakt) watchedFilms(token string) []map[string]any {
	lines := []map[string]any{}
	for _, entries := range fake.plays(token, false) {
		title := entries[0].title
		lines = append(lines, map[string]any{
			"plays": len(entries), "last_watched_at": entries[0].watchedAt.Format(traktTime),
			"last_updated_at": fake.state.updated[token][title.lineOf()].Format(traktTime),
			"movie":           map[string]any{"ids": title.ids()},
		})
	}
	return lines
}

// watchedShows is the account's watched shows, a line each, with every season's episodes watched
// unless noSeasons, as Trakt's ?extended=noseasons asks.
func (fake *fakeTrakt) watchedShows(token string, noSeasons bool) []map[string]any {
	type showLine struct {
		plays   int
		last    time.Time
		seasons map[int][]map[string]any
	}
	shows := map[int64]*showLine{}
	for _, entries := range fake.plays(token, true) {
		episode := entries[0].title
		show, has := shows[episode.show]
		if !has {
			show = &showLine{seasons: map[int][]map[string]any{}}
			shows[episode.show] = show
		}
		show.plays += len(entries)
		if entries[0].watchedAt.After(show.last) {
			show.last = entries[0].watchedAt
		}
		show.seasons[episode.season] = append(show.seasons[episode.season], map[string]any{
			"number": episode.number, "plays": len(entries), "last_watched_at": entries[0].watchedAt.Format(traktTime),
		})
	}
	lines := []map[string]any{}
	for id, show := range shows {
		ids := map[string]any{"trakt": id}
		if id == fakeShow {
			ids["tvdb"] = fakeShowTVDB
		}
		line := map[string]any{
			"plays": show.plays, "last_watched_at": show.last.Format(traktTime), "reset_at": nil,
			"last_updated_at": fake.state.updated[token][fakeLine{isShow: true, id: id}].Format(traktTime),
			"show":            map[string]any{"ids": ids},
		}
		if !noSeasons {
			seasons := []map[string]any{}
			for number, episodes := range show.seasons {
				seasons = append(seasons, map[string]any{"number": number, "episodes": episodes})
			}
			line["seasons"] = seasons
		}
		lines = append(lines, line)
	}
	return lines
}

// titleEntries answers GET /sync/history/{movies|episodes|shows}/{trakt id}, a page at a time, with
// Trakt's pagination headers.
func (fake *fakeTrakt) titleEntries(token string, request *http.Request) fakeAnswer {
	parts := strings.Split(request.URL.Path, "/")
	kind := parts[3]
	id, err := strconv.ParseInt(parts[4], 10, 64)
	if err != nil {
		return fakeAnswer{status: http.StatusNotFound, body: map[string]any{}}
	}
	var entries []map[string]any
	for _, entry := range fake.newestFirst(token) {
		title := entry.title
		matches := (kind == "movies" && !title.isEpisode && title.trakt == id) ||
			(kind == "episodes" && title.isEpisode && title.trakt == id) ||
			(kind == "shows" && title.isEpisode && title.show == id)
		if !matches {
			continue
		}
		rendered := map[string]any{
			"id": entry.id, "watched_at": entry.watchedAt.Format(traktTime), "action": "scrobble",
			"type": strings.TrimSuffix(title.kind(), "s"),
		}
		if title.isEpisode {
			rendered["episode"] = map[string]any{"season": title.season, "number": title.number, "ids": title.ids()}
			rendered["show"] = map[string]any{"ids": map[string]any{"trakt": title.show}}
		} else {
			rendered["movie"] = map[string]any{"ids": title.ids()}
		}
		entries = append(entries, rendered)
	}
	limit, limitErr := strconv.Atoi(request.URL.Query().Get("limit"))
	pages := 1
	if limitErr == nil && limit > 0 {
		pages = max(1, (len(entries)+limit-1)/limit)
	}
	return fakeAnswer{
		status: http.StatusOK, body: pageOf(entries, request),
		header: http.Header{paginationPageCount: {strconv.Itoa(pages)}},
	}
}

// pause keeps a pause sent as the person's saved pause of its title, at the fake's own time to the
// second, in place of any of the same title, with a playback id of its own, and says the pauses
// changed, as Trakt does: /sync/playback then gives it with Trakt's paused_at. Called with the
// mutex held.
func (fake *fakeTrakt) pause(raw []byte) fakeAnswer {
	var sent struct {
		Movie    map[string]any `json:"movie"`
		Episode  map[string]any `json:"episode"`
		Progress float64        `json:"progress"`
	}
	if err := json.Unmarshal(raw, &sent); err != nil {
		fake.failures = append(fake.failures, fmt.Errorf("a pause: %w", err))
		return fakeAnswer{status: http.StatusBadRequest, body: map[string]any{}}
	}
	kind, item, key := "movie", sent.Movie, "tmdb"
	if sent.Episode != nil {
		kind, item, key = "episode", sent.Episode, "tvdb"
	}
	ids, _ := item["ids"].(map[string]any) //nolint:errcheck // a pause names its title by its ids
	fake.state.lastID++
	saved := map[string]any{
		"id": fake.state.lastID, "type": kind, "progress": sent.Progress,
		"paused_at": fake.state.clock.Now().UTC().Truncate(time.Second).Format(time.RFC3339),
		kind:        map[string]any{"ids": ids},
	}
	fake.pauses = slices.DeleteFunc(slices.Clone(fake.pauses), func(held map[string]any) bool {
		heldItem, _ := held[kind].(map[string]any)     //nolint:errcheck // another kind's has none
		heldIDs, _ := heldItem["ids"].(map[string]any) //nolint:errcheck // as above
		return heldIDs != nil && fmt.Sprint(heldIDs[key]) == fmt.Sprint(ids[key])
	})
	fake.pauses = append(fake.pauses, saved)
	fake.pausedAt = time.Unix(int64(len(fake.pausedAt)), 0).UTC().Format(time.RFC3339) + fake.pausedAt
	return fakeAnswer{
		status: http.StatusCreated,
		body:   map[string]any{"id": fake.state.lastID, "action": "pause", "progress": sent.Progress},
	}
}
