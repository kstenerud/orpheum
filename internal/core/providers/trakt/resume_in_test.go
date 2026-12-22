// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"fmt"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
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
		`SELECT position_ms || ' at ' || position_read_at_ms FROM play_position WHERE user_id = %d AND file_id = %d`,
		person, file))
	if len(rows) == 0 {
		return "none"
	}
	return rows[0]
}

// positionMsIn is the person's position in file without when it was watched, "none" where there is
// none: a resume point taken is watched as of this server's taking it.
func (fixture linksFixture) positionMsIn(t *testing.T, file int64) string {
	t.Helper()
	position, _, _ := strings.Cut(fixture.positionIn(t, file), " at ")
	return position
}

// traktClock gives the fake Trakt a clock of its own, off this server's by offset: a pause sent is
// dated by it, as Trakt dates one by its own.
func (fixture linksFixture) traktClock(offset time.Duration) *clocktest.Fake {
	clock := clocktest.NewFake(fixture.clock.Now().Add(offset))
	fixture.fake.useClock(clock)
	return clock
}

// pauseHere pauses person's play of file at positionMs, and ticks until the pause is sent to Trakt and
// read back.
func (fixture linksFixture) pauseHere(t *testing.T, file, positionMs int64) {
	t.Helper()
	fixture.play(t, "paused", file, positionMs)
	fixture.ticks(t, 8)
}

// firstPagesOfPauses is how many times the person's resume points at Trakt were read from the first.
func (fixture linksFixture) firstPagesOfPauses() int {
	read := 0
	for _, request := range fixture.fake.requestsTo("/sync/playback") {
		if request.Page == "1" {
			read++
		}
	}
	return read
}

// recheck lets the hour between Trakt's checks pass, and ticks until what changed is read.
func (fixture linksFixture) recheck(t *testing.T) {
	t.Helper()
	fixture.clock.Advance(checkInterval)
	fixture.ticks(t, 8)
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
	if got, want := fixture.positionMsIn(t, filmFile), "400000"; got != want {
		t.Errorf("paused at 40%% at Trakt, the film's position is %s; want %s", got, want)
	}
	if got, want := fixture.positionMsIn(t, episodeFile), "655000"; got != want {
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
	if got, want := fixture.positionMsIn(t, filmFile), "400000"; got != want {
		t.Errorf("after unlinking, the film's position is %s; want %s, still taken", got, want)
	}
}

// A position here whose pause was sent after Trakt's pause stays; one whose pause was sent before it
// moves to Trakt's, both by Trakt's own times (D622 §10, §11). A pause at Trakt alone is read within
// the hour.
func TestResume_APositionHereWatchedAfterThePauseStaysAndAnOlderOneMoves(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	trakt := fixture.traktClock(0)
	fixture.pauseHere(t, episodeFile, 100_000)
	trakt.Advance(time.Hour)
	pausedAt := trakt.Now().Truncate(time.Second)
	fixture.fake.paused(filmPause(1, pausedAt, 101, 40), episodePause(pausedAt))
	trakt.Advance(time.Hour)
	fixture.clock.Advance(2 * time.Hour)
	fixture.pauseHere(t, filmFile, 300_000)
	if got, want := fixture.positionMsIn(t, filmFile), "300000"; got != want {
		t.Errorf("paused here after its pause at Trakt, the film's position is %s; want %s", got, want)
	}
	if got, want := fixture.positionMsIn(t, episodeFile), "655000"; got != want {
		t.Errorf("paused here before its pause at Trakt, the episode's position is %s; want %s", got, want)
	}
	trakt.Advance(time.Minute)
	fixture.fake.paused(filmPause(3, trakt.Now().Truncate(time.Second), 101, 70), episodePause(pausedAt))
	fixture.recheck(t)
	if got, want := fixture.positionMsIn(t, filmFile), "700000"; got != want {
		t.Errorf("paused again at Trakt since, the film's position is %s; want %s", got, want)
	}
}

// A title watched here takes only a pause at Trakt after the play sent of it, by Trakt's time, a
// rewatch, and stays watched; a pause from before it is not taken. A point taken is watched as of
// this server's taking it.
func TestResume_AWatchedTitleTakesOnlyAPauseAfterItsLastWatchHere(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.fake.useClock(fixture.clock)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 8)
	fixture.clock.Advance(2 * time.Hour)
	fixture.watchedByPlay(t, episodeTitle)
	fixture.ticks(t, 8)
	now := fixture.clock.Now()
	fixture.fake.paused(filmPause(1, now.Add(-time.Hour), 101, 40), episodePause(now.Add(-time.Hour)))
	fixture.recheck(t)
	if got := fixture.positionIn(t, episodeFile); got != "none" {
		t.Errorf("paused at Trakt before the play sent of it, the episode took %s; want none", got)
	}
	got := fixture.positionIn(t, filmFile)
	position, readAt, _ := strings.Cut(got, " at ")
	when, err := strconv.ParseInt(readAt, 10, 64)
	if position != "400000" || err != nil || when <= now.UnixMilli() || when > fixture.clock.Now().UnixMilli() {
		t.Errorf("paused at Trakt after the play sent of it, the film took %s; want 400000 at its taking", got)
	}
	if got := fixture.watchedHere(t, film); !strings.HasPrefix(got, "1 by play") {
		t.Errorf("after taking a pause at Trakt, the film is %s; want still watched", got)
	}
}

// A pause at Trakt is taken once: read again, unchanged, it neither moves a position played here
// since nor is watched again as of that read. Each read took it anew, as of the read, and the bar's
// last thing played became it (the owner, 2026-12-20).
func TestResume_APauseAtTraktIsTakenOnce(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.fake.paused(filmPause(1, fixture.clock.Now().Add(-time.Hour).Truncate(time.Second), 101, 40))
	fixture.ticks(t, 8)
	taken := fixture.positionIn(t, filmFile)
	if position, _, _ := strings.Cut(taken, " at "); position != "400000" {
		t.Fatalf("paused at 40%% at Trakt, the film took %s; want 400000", taken)
	}
	fixture.recheck(t)
	if got := fixture.positionIn(t, filmFile); got != taken {
		t.Errorf("read again, the same pause left the film at %s; want %s, as first taken", got, taken)
	}
}

// A pause sent of one file of a title is the title's pause at Trakt, read back as this server's
// own: the pause Trakt held of it before is gone, and none of the title's files takes anything.
func TestResume_APositionHereAfterThePauseInAnotherFileOfTheTitleKeepsItFromTakingIt(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO version (id, work_id, created_at_ms) VALUES (16, 10, 1)`,
		`INSERT INTO file (id, size_bytes) VALUES (16, 1)`,
		`INSERT INTO place
		  (id, file_id, node_id, path, reported_path_raw, modified_at_ms, read_outcome, first_seen_at_ms,
			last_seen_at_ms)
		  VALUES (16, 16, 1, '/a/16.mp4', CAST('/a/16.mp4' AS BLOB), 1, 'read', 1, 1)`,
		`INSERT INTO file_filing
		  (file_id, library_kind, filing, filing_reason, version_id, part_index, identified_from_path)
		  VALUES (16, 'movie', 'listed', 'movie folder', 16, 1, '/a/16.mp4')`,
		`INSERT INTO file_probe (file_id, probe_json, duration_ms) VALUES (16, '{}', 1000000)`)
	trakt := fixture.traktClock(0)
	fixture.fake.paused(filmPause(1, trakt.Now().Add(-time.Hour).Truncate(time.Second), 101, 40))
	fixture.pauseHere(t, 16, 200_000)
	fixture.recheck(t)
	if got := fixture.positionIn(t, filmFile); got != "none" {
		t.Errorf("paused here since in its other file, the film took %s; want none", got)
	}
}

// A pause at Trakt newer, by Trakt's time, than the pause sent of its title moves the position here
// to it (D622 §11).
func TestResume_APauseAtTraktNewerThanOursMovesTheResumePoint(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	trakt := fixture.traktClock(0)
	fixture.pauseHere(t, filmFile, 300_000)
	trakt.Advance(time.Second)
	fixture.fake.paused(filmPause(9, trakt.Now(), 101, 40))
	fixture.recheck(t)
	if got, want := fixture.positionMsIn(t, filmFile), "400000"; got != want {
		t.Errorf("paused at Trakt a second after the pause sent, the film's position is %s; want %s", got, want)
	}
}

// The pause sent, read back from Trakt, is this server's own and moves nothing, though the person
// has played on here since without a pause sent.
func TestResume_OurOwnPauseReadBackChangesNothing(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	fixture.traktClock(0)
	fixture.pauseHere(t, filmFile, 300_000)
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(
		`UPDATE play_position SET position_ms = 500000 WHERE user_id = %d AND file_id = %d`, person, filmFile))
	fixture.recheck(t)
	fixture.recheck(t)
	if got, want := fixture.positionMsIn(t, filmFile), "500000"; got != want {
		t.Errorf("with only its own pause at Trakt, the film's position is %s; want %s", got, want)
	}
}

// A pause at Trakt older, by Trakt's time, than the pause sent of its title changes nothing.
func TestResume_AnOlderPauseAtTraktChangesNothing(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	trakt := fixture.traktClock(0)
	older := trakt.Now().Truncate(time.Second)
	trakt.Advance(time.Hour)
	fixture.pauseHere(t, filmFile, 300_000)
	fixture.fake.paused(filmPause(9, older, 101, 40))
	fixture.recheck(t)
	if got, want := fixture.positionMsIn(t, filmFile), "300000"; got != want {
		t.Errorf("paused at Trakt an hour before the pause sent, the film's position is %s; want %s", got, want)
	}
}

// This server's clock hours or days off Trakt's, either way, changes nothing that is taken: only
// Trakt's times are compared with Trakt's (D622 §10).
func TestResume_OrpheumsClockBeingWrongChangesNoOutcome(t *testing.T) {
	t.Parallel()
	for _, offset := range []time.Duration{0, 6 * time.Hour, -6 * time.Hour, 48 * time.Hour, -48 * time.Hour} {
		t.Run(offset.String(), func(t *testing.T) {
			t.Parallel()
			fixture := newImportFixture(t)
			trakt := fixture.traktClock(offset)
			fixture.pauseHere(t, episodeFile, 100_000)
			episodeSent := trakt.Now().Truncate(time.Second)
			trakt.Advance(time.Hour)
			fixture.pauseHere(t, filmFile, 300_000)
			trakt.Advance(time.Hour)
			fixture.fake.paused(filmPause(9, trakt.Now(), 101, 40), episodePause(episodeSent.Add(-time.Minute)))
			fixture.recheck(t)
			if got, want := fixture.positionMsIn(t, filmFile), "400000"; got != want {
				t.Errorf("paused at Trakt after the pause sent, the film's position is %s; want %s", got, want)
			}
			if got, want := fixture.positionMsIn(t, episodeFile), "100000"; got != want {
				t.Errorf("paused at Trakt before the pause sent, the episode's position is %s; want %s", got, want)
			}
		})
	}
}

// A pause sent is read back from /sync/playback once, its list read from the first page to its end,
// Trakt's time of it kept for its title and person, within the writes' pacing.
func TestResume_ASentPauseIsReadBackOnce(t *testing.T) {
	t.Parallel()
	fixture := newImportFixture(t)
	trakt := fixture.traktClock(3 * time.Hour)
	fixture.ticks(t, 8)
	before := fixture.firstPagesOfPauses()
	fixture.play(t, "paused", filmFile, 300_000)
	sentAt := trakt.Now().Truncate(time.Second).UnixMilli()
	fixture.ticks(t, 30)
	if got := fixture.firstPagesOfPauses() - before; got != 1 {
		t.Errorf("after a pause was sent, /sync/playback was read %d times; want once", got)
	}
	kept := storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT sent_trakt_at_ms FROM trakt_work WHERE user_id = %d AND work_id = %d`, person, film))
	if want := strconv.FormatInt(sentAt, 10); len(kept) != 1 || kept[0] != want {
		t.Errorf("Trakt's time of the pause sent is kept as %v; want %s", kept, want)
	}
}
