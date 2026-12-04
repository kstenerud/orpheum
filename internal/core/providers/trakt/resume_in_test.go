// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"fmt"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// filmPause is a resume point at Trakt, as /sync/playback gives it.
func filmPause(playbackID int64, pausedAt time.Time, tmdb int64, progress float64) map[string]any {
	return map[string]any{
		"progress": progress, "paused_at": pausedAt.UTC().Format(time.RFC3339), "id": playbackID, "type": "movie",
		"movie": map[string]any{"ids": map[string]any{"trakt": playbackID + 1000, "tmdb": tmdb, "imdb": nil}},
	}
}

// episodePause is the episode's, TVDB 2002, at 65.5%.
func episodePause(pausedAt time.Time) map[string]any {
	return map[string]any{
		"progress": 65.5, "paused_at": pausedAt.UTC().Format(time.RFC3339), "id": 2, "type": "episode",
		"episode": map[string]any{"ids": map[string]any{"trakt": 2002, "tvdb": 2002, "tmdb": nil}},
		"show":    map[string]any{"ids": map[string]any{"trakt": 7, "tvdb": 9999, "tmdb": 9998}},
	}
}

// positionIn is the person's position in file and when it was watched, "none" where there is none.
func (fixture linksFixture) positionIn(t *testing.T, file int64) string {
	t.Helper()
	rows := storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT position_ms || ' at ' || position_read_at FROM play_position WHERE user_id = %d AND file_id = %d`,
		person, file))
	if len(rows) == 0 {
		return "none"
	}
	return rows[0]
}

func at(position int64, when time.Time) string {
	return fmt.Sprintf("%d at %d", position, when.UnixMilli())
}

// A resume point at Trakt is taken into a title here with no position, matched by its own ids, at
// its percentage of the title's own length, the latest of its pauses; a title of unknown length, or
// whose file is filed as several titles, takes none. It makes nothing watched, is never sent back to
// Trakt, and stays when the person unlinks (the owner, 2026-12-04).
func TestResume_APauseAtTraktIsTakenWhereThereIsNoPositionHereAtItsShareOfTheLength(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO item_provider_id (item_id, provider, provider_id) VALUES (13, 'tmdb', '113'), (14, 'tmdb', '104')`,
		`DELETE FROM file_probe WHERE file_id = 13`)
	hourAgo := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.fake.paused(filmPause(1, hourAgo, 101, 40), episodePause(hourAgo),
		filmPause(3, hourAgo, 113, 50), filmPause(4, hourAgo, 104, 50), filmPause(5, hourAgo.Add(-time.Hour), 101, 10))
	fixture.ticks(t, 8)
	if got, want := fixture.positionIn(t, filmFile), at(400_000, hourAgo); got != want {
		t.Errorf("paused at 40%% at Trakt, the film's position is %s; want %s", got, want)
	}
	if got, want := fixture.positionIn(t, episodeFile), at(655_000, hourAgo); got != want {
		t.Errorf("paused at 65.5%% at Trakt, the episode's position is %s; want %s", got, want)
	}
	if got := fixture.positionIn(t, noIDFile); got != "none" {
		t.Errorf("a film of unknown length took %s; want none", got)
	}
	if got := fixture.positionIn(t, fileOfTwo); got != "none" {
		t.Errorf("a file filed as two films took %s; want none", got)
	}
	if got := fixture.watchedHere(t, film); got != "none" {
		t.Errorf("a pause at Trakt left the film %s; want not watched", got)
	}
	fixture.ticks(t, 5)
	fixture.wantScrobbles(t)
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	if got, want := fixture.positionIn(t, filmFile), at(400_000, hourAgo); got != want {
		t.Errorf("after unlinking, the film's position is %s; want %s, still taken", got, want)
	}
}

// A position here watched after Trakt's pause stays; one watched before it is moved to Trakt's. A
// pause at Trakt alone is read within the hour.
func TestResume_APositionHereWatchedAfterThePauseStaysAndAnOlderOneMoves(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	start := fixture.clock.Now().Truncate(time.Second)
	fixture.play(t, "paused", episodeFile, 100_000)
	fixture.clock.Advance(2 * time.Hour)
	fixture.play(t, "paused", filmFile, 300_000)
	playedHere := fixture.clock.Now()
	pausedAt := start.Add(time.Hour)
	fixture.fake.paused(filmPause(1, pausedAt, 101, 40), episodePause(pausedAt))
	fixture.ticks(t, 8)
	if got, want := fixture.positionIn(t, filmFile), at(300_000, playedHere); got != want {
		t.Errorf("played here after its pause at Trakt, the film's position is %s; want %s", got, want)
	}
	if got, want := fixture.positionIn(t, episodeFile), at(655_000, pausedAt); got != want {
		t.Errorf("played here before its pause at Trakt, the episode's position is %s; want %s", got, want)
	}
	pausedLater := fixture.clock.Now().Truncate(time.Second)
	fixture.fake.paused(filmPause(3, pausedLater, 101, 70), episodePause(pausedAt))
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
	if got, want := fixture.positionIn(t, filmFile), at(700_000, pausedLater); got != want {
		t.Errorf("paused again at Trakt since, the film's position is %s; want %s", got, want)
	}
}

// A title watched here takes only a pause at Trakt after its last watch, a rewatch, as a play here
// would make it, and stays watched; a pause from before it is not taken. A pause dated after now is
// taken as now.
func TestResume_AWatchedTitleTakesOnlyAPauseAfterItsLastWatchHere(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.watchedByPlay(t, film)
	fixture.clock.Advance(2 * time.Hour)
	fixture.watchedByPlay(t, episodeTitle)
	now := fixture.clock.Now()
	fixture.fake.paused(filmPause(1, now.Add(time.Hour), 101, 40), episodePause(now.Add(-time.Hour)))
	fixture.ticks(t, 8)
	if got := fixture.positionIn(t, episodeFile); got != "none" {
		t.Errorf("paused at Trakt before its last watch here, the episode took %s; want none", got)
	}
	got := fixture.positionIn(t, filmFile)
	position, readAt, _ := strings.Cut(got, " at ")
	when, err := strconv.ParseInt(readAt, 10, 64)
	if position != "400000" || err != nil || when <= now.UnixMilli() || when > fixture.clock.Now().UnixMilli() {
		t.Errorf("paused at Trakt after its last watch here, the film took %s; want 400000 at the read, not later", got)
	}
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by play") {
		t.Errorf("after taking a pause at Trakt, the film is %s; want still watched", got)
	}
}

// A position watched after the pause in any of a title's files keeps the title from taking it, a
// file of unknown length, which can take none, among them.
func TestResume_APositionHereAfterThePauseInAnotherFileOfTheTitleKeepsItFromTakingIt(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO version (id, work_id, created_at) VALUES (16, 10, 1)`,
		`INSERT INTO file (id, size_bytes) VALUES (16, 1)`,
		`INSERT INTO place
		  (id, file_id, node_id, path, reported_path_raw, modified_at, filing, first_seen_at, last_seen_at)
		  VALUES (16, 16, 1, '/a/16.mp4', CAST('/a/16.mp4' AS BLOB), 1, 'read', 1, 1)`,
		`INSERT INTO file_filing
		  (file_id, library_kind, filing, filing_reason, version_id, part_index, identified_from_path)
		  VALUES (16, 'movie', 'listed', 'movie folder', 16, 1, '/a/16.mp4')`)
	pausedAt := fixture.clock.Now().Add(-time.Hour).Truncate(time.Second)
	fixture.play(t, "paused", 16, 200_000)
	fixture.fake.paused(filmPause(1, pausedAt, 101, 40))
	fixture.ticks(t, 8)
	if got := fixture.positionIn(t, filmFile); got != "none" {
		t.Errorf("played here since in its other file, the film took %s; want none", got)
	}
}
