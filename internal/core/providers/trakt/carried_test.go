// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"fmt"
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The titles a file is filed anew as, and the other video filed anew as a film.
const (
	episodeFiledAnew = int64(16) // episode 16: TVDB 2016
	otherVideoFile   = int64(20) // other video 20, no id
	otherVideo       = int64(20)
	filmFiledAnew    = int64(21) // film 21: TMDB 121
)

// fileAnew files file anew as title, of kind, by a library of libraryKind whose folder holds it,
// the item followed at sourceID (TVDB for an episode, TMDB for a film), and carries the person's
// watch of what the file was filed as before to it, as the identification pass asks once it has
// filed the library (D671 §7). The title is the library's id too.
func (fixture linksFixture) fileAnew(t *testing.T, file, title int64, kind, libraryKind, sourceID string) {
	t.Helper()
	source := "tmdb"
	if kind == "episode" {
		source = "tvdb"
	}
	storetest.ExecRaw(t, fixture.database.Path(),
		fmt.Sprintf(`INSERT INTO library
		  (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable, created_at_ms)
		  VALUES (%[1]d, 'Filed anew', '%[2]s', 'nfo_then_tmdb', 'interval', 6, 0, 1)`, title, libraryKind),
		fmt.Sprintf(`INSERT INTO library_root (library_id, node_id, node_path) VALUES (%d, 1, '/a')`, title),
		fmt.Sprintf(`INSERT INTO item
		  (id, kind, filing_library_id, added_at_ms, followed_source, followed_source_id, identification_state)
		  VALUES (%[1]d, '%[2]s', %[1]d, 1, '%[3]s', '%[4]s', 'identified')`, title, kind, source, sourceID),
		fmt.Sprintf(`INSERT INTO work (id, kind) VALUES (%d, '%s')`, title, kind),
		fmt.Sprintf(`INSERT INTO version (id, work_id, created_at_ms) VALUES (%[1]d, %[1]d, 1)`, title),
		fmt.Sprintf(`INSERT INTO file_filing
		  (file_id, library_kind, filing, filing_reason, version_id, part_index, identified_from_path)
		  VALUES (%[1]d, '%[2]s', 'listed', 'filed anew', %[3]d, 1, '/a/%[1]d.mp4')`, file, libraryKind, title))
	err := playback.CarryWatched(t.Context(), fixture.database, slog.New(slog.DiscardHandler), title)
	if err != nil {
		t.Fatal(err)
	}
	if plays := fixture.playsOf(t, title); !slices.Equal(plays, []string{"carried"}) {
		t.Fatalf("title %d's plays = %v; want the watch carried", title, plays)
	}
}

// seedOtherVideo files an other video, with no id, in a file of its own that no library owns now.
func (fixture linksFixture) seedOtherVideo(t *testing.T) {
	t.Helper()
	storetest.ExecRaw(t, fixture.database.Path(),
		fmt.Sprintf(`INSERT INTO item (id, kind, added_at_ms, followed_source, identification_state)
		  VALUES (%d, 'other', 1, 'none', 'identified')`, otherVideo),
		fmt.Sprintf(`INSERT INTO work (id, kind) VALUES (%d, 'other')`, otherVideo),
		fmt.Sprintf(`INSERT INTO version (id, work_id, created_at_ms) VALUES (%[1]d, %[1]d, 1)`, otherVideo),
		fmt.Sprintf(`INSERT INTO file (id, size_bytes) VALUES (%d, 1)`, otherVideoFile),
		fmt.Sprintf(`INSERT INTO place
		  (id, file_id, node_id, path, reported_path_raw, modified_at_ms, read_outcome, first_seen_at_ms,
			last_seen_at_ms)
		  VALUES (%[1]d, %[1]d, 1, '/a/%[1]d.mp4', CAST('/a/%[1]d.mp4' AS BLOB), 1, 'read', 1, 1)`, otherVideoFile),
		fmt.Sprintf(`INSERT INTO file_filing
		  (file_id, library_kind, filing, filing_reason, version_id, part_index, identified_from_path)
		  VALUES (%[1]d, 'other', 'listed', 'other folder', %[2]d, 1, '/a/%[1]d.mp4')`, otherVideoFile, otherVideo))
}

// playsOf is how each of the person's live plays of title came, oldest first.
func (fixture linksFixture) playsOf(t *testing.T, title int64) []string {
	t.Helper()
	return storetest.QueryRaw(t, fixture.database.Path(), fmt.Sprintf(
		`SELECT how FROM live_work_play WHERE user_id = %d AND work_id = %d ORDER BY played_at_ms, id`, person, title))
}

// episodesAtTrakt is how many of entries are of an episode.
func episodesAtTrakt(entries []fakeEntry) int {
	count := 0
	for _, entry := range entries {
		if entry.title.isEpisode {
			count++
		}
	}
	return count
}

// D671 §7, D622 §9: a film watched before linking whose file was filed anew as an episode is one
// viewing. Answered yes, the offer sends it once, as the film whose play holds it; the watch carried
// to the episode is not sent besides.
func TestOffer_AWatchCarriedFromAFilmToAnEpisodeIsSentOnce(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	watched := fixture.clock.Now()
	fixture.watchedByPlay(t, film)
	fixture.clock.Advance(time.Hour)
	fixture.fileAnew(t, filmFile, episodeFiledAnew, "episode", "series", "2016")
	fixture.link(t)
	fixture.answerOffer(t, true)
	fixture.ticks(t, 6)
	entries := fixture.fake.entries()
	if len(entries) != 1 || entries[0].title.isEpisode || entries[0].title.tmdb != 101 ||
		!entries[0].watchedAt.Equal(watched.Truncate(time.Minute)) {
		t.Errorf("Trakt holds %v; want the one viewing, once, as the film at its time %v", entries, watched)
	}
	if fixture.waiting(t) != 0 || fixture.state(t).HistoryOffer != OfferDone {
		t.Errorf("%d writes wait and the offer is %q; want none, done", fixture.waiting(t),
			fixture.state(t).HistoryOffer)
	}
}

// D671 §7, D622 §9, §12: a film sent to Trakt when it was played, its file then filed anew as an
// episode, is not sent again as the episode when the person links again and answers yes.
func TestOffer_AWatchCarriedAfterItsFilmWasSentIsNotSentAgain(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeOnePlay)
	fixture.link(t)
	fixture.answerOffer(t, false)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	if entries := fixture.fake.entries(); len(entries) != 1 {
		t.Fatalf("after the play Trakt holds %v; want the film", entries)
	}
	fixture.clock.Advance(time.Hour)
	fixture.fileAnew(t, filmFile, episodeFiledAnew, "episode", "series", "2016")
	fixture.ticks(t, 3)
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	fixture.clock.Advance(time.Hour)
	fixture.link(t)
	fixture.answerOffer(t, true)
	fixture.ticks(t, 6)
	if entries := fixture.fake.entries(); episodesAtTrakt(entries) != 0 {
		t.Errorf("linked again and answered yes, Trakt holds %v; want no episode: the viewing is the film's", entries)
	}
}

// D671 §7, D622 §9: the old title gone from its version after the carry, its play is still the
// viewing, sent once as the film, and the carried watch is not sent besides.
func TestOffer_AWatchCarriedFromAFilmRemovedSinceIsSentOnce(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.watchedByPlay(t, film)
	fixture.clock.Advance(time.Hour)
	fixture.fileAnew(t, filmFile, episodeFiledAnew, "episode", "series", "2016")
	storetest.ExecRaw(t, fixture.database.Path(), fmt.Sprintf(`UPDATE version SET removed_at_ms = 2 WHERE id = %d`,
		film))
	fixture.link(t)
	fixture.answerOffer(t, true)
	fixture.ticks(t, 6)
	if entries := fixture.fake.entries(); len(entries) != 1 || episodesAtTrakt(entries) != 0 {
		t.Errorf("Trakt holds %v; want the one viewing, once, as the film", entries)
	}
}

// D671 §7, D622 §9: a watch carried from a film of which Trakt cannot be told (no id) is the only way the
// viewing reaches Trakt, so the offer sends it, once, as the episode.
func TestOffer_AWatchCarriedFromAFilmWithNoIDIsSentAsTheEpisode(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.watchedByPlay(t, filmWithNoIDs)
	fixture.clock.Advance(time.Hour)
	fixture.fileAnew(t, noIDFile, episodeFiledAnew, "episode", "series", "2016")
	fixture.link(t)
	fixture.answerOffer(t, true)
	fixture.ticks(t, 6)
	if entries := fixture.fake.entries(); len(entries) != 1 || entries[0].title.tvdb != 2016 {
		t.Errorf("Trakt holds %v; want the one viewing, once, as the episode", entries)
	}
}

// D671 §7, D622 §9: an other video watched before linking, its file filed anew as a film, was never
// at Trakt: the offer sends the carried watch once, as the film, at the time it was watched.
func TestOffer_AWatchCarriedFromAnOtherVideoToAFilmIsSentOnceAtItsTime(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.seedOtherVideo(t)
	watched := fixture.clock.Now()
	fixture.watchedByPlay(t, otherVideo)
	fixture.clock.Advance(time.Hour)
	fixture.fileAnew(t, otherVideoFile, filmFiledAnew, "movie", "movie", "121")
	fixture.link(t)
	fixture.answerOffer(t, true)
	fixture.ticks(t, 6)
	entries := fixture.fake.entries()
	if len(entries) != 1 || entries[0].title.tmdb != 121 || !entries[0].watchedAt.Equal(watched.Truncate(time.Minute)) {
		t.Errorf("Trakt holds %v; want the film once, at the other video's watch %v", entries, watched)
	}
}

// D622 §9: a play migration 0110 made "carried", a title's own, is history the offer sends.
func TestOffer_APlayTheUpgradeCarriedIsSent(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	watched := fixture.clock.Now().UnixMilli()
	storetest.ExecRaw(t, fixture.database.Path(),
		fmt.Sprintf(`INSERT INTO work_play (user_id, work_id, played_at_ms, how) VALUES (%d, %d, %d, 'carried')`,
			person, film, watched),
		fmt.Sprintf(`INSERT INTO work_watched (user_id, work_id, watched_at_ms) VALUES (%d, %d, %d)`,
			person, film, watched))
	fixture.clock.Advance(time.Hour)
	fixture.link(t)
	fixture.answerOffer(t, true)
	fixture.ticks(t, 6)
	if entries := fixture.fake.entries(); len(entries) != 1 || entries[0].title.tmdb != 101 {
		t.Errorf("Trakt holds %v; want the film's carried play", entries)
	}
}
