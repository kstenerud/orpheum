// SPDX-License-Identifier: AGPL-3.0-or-later

package store

import (
	"context"
	"fmt"
	"reflect"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// workPlayStep is the version of the step that adds a person's plays and the queue to Trakt (D622).
const workPlayStep = 110

// Step 0110 carries each watched mark as its plays (D622, stage 1B): one at its first watch, as the
// mark says it came, or "carried" where it never said; a second, "carried", at its last watch where
// it was watched twice or more and its last watch is not its first. An unwatched mark carries none,
// no play references Trakt, and every link's stamp is cleared so its history is read again.
func TestStep0110_CarriesEachMarkAsItsPlays(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	before := slices.DeleteFunc(slices.Clone(steps), func(step Step) bool { return step.Version >= workPlayStep })
	if len(before) == len(steps) {
		t.Fatalf("no step %04d", workPlayStep)
	}
	database := openTemporary(t)
	if err := database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'watchers', '')",
		"INSERT INTO user (id, name, role_id, created_at) VALUES (1, 'owner', 9, 1)",
		"INSERT INTO item (id, kind, added_at, identification_state) VALUES (1, 'movie', 1, 'identified'),"+
			" (2, 'movie', 1, 'identified'), (3, 'movie', 1, 'identified'), (4, 'movie', 1, 'identified'),"+
			" (5, 'movie', 1, 'identified'), (6, 'movie', 1, 'identified')",
		"INSERT INTO work (id, kind, runtime_ms) VALUES (1, 'movie', 1), (2, 'movie', 1), (3, 'movie', 1),"+
			" (4, 'movie', 1), (5, 'movie', 1), (6, 'movie', 1)",
		// count 0 with no source; 1 by playing; 2 by hand; 5 from Trakt; 2 whose last is its first;
		// and one marked unwatched.
		"INSERT INTO work_watched (user_id, work_id, watched_at, marked_at, play_count, last_watched_at, source)"+
			" VALUES (1, 1, 1000, NULL, 0, NULL, NULL), (1, 2, 2000, NULL, 1, 2000, 'play'),"+
			" (1, 3, 3000, 3000, 2, 3500, 'hand'), (1, 4, 4000, NULL, 5, 4900, 'trakt'),"+
			" (1, 5, 5000, NULL, 2, 5000, 'play'), (1, 6, NULL, 6000, 0, NULL, NULL)",
		"INSERT INTO trakt_link (user_id, access_token, refresh_token, expires_at, account_name, linked_at,"+
			" watched_stamp) VALUES (1, X'01', X'02', 1, 'someone', 1, '2026-12-05T00:00:00.000Z')")
	if err := database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}

	var got []string
	for _, row := range queryRows(t, database, "SELECT work_id, played_at_ms, how, "+
		"coalesce(trakt_history_id, '-') || '/' || coalesce(trakt_watched_at_ms, '-') "+
		"FROM work_play ORDER BY work_id, played_at_ms", 4) {
		got = append(got, row[0]+" "+row[1]+" "+row[2]+" "+row[3])
	}
	want := []string{
		"1 1000 carried -/-",
		"2 2000 play -/-",
		"3 3000 hand -/-", "3 3500 carried -/-",
		"4 4000 trakt -/-", "4 4900 carried -/-",
		"5 5000 play -/-",
	}
	if !slices.Equal(got, want) {
		t.Errorf("after step %04d the plays are\n%v\nwant\n%v", workPlayStep, got, want)
	}
	link := queryRows(t, database, "SELECT coalesce(watched_stamp, 'none'), history_offer FROM trakt_link", 2)
	if len(link) != 1 || link[0][0] != "none" || link[0][1] != "asked" {
		t.Errorf("after step %04d the link is %v; want its stamp cleared and the offer asked", workPlayStep, link)
	}
}

// openWithTwoPeopleAndATitle is a migrated database with people 1 and 2 and the title 1.
func openWithTwoPeopleAndATitle(t *testing.T) *Database {
	t.Helper()
	database := openMigrated(t)
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'watchers', '')",
		"INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'one', 9, 1), (2, 'two', 9, 1)",
		"INSERT INTO item (id, kind, added_at_ms, identification_state) VALUES (1, 'movie', 1, 'identified')",
		"INSERT INTO work (id, kind, runtime_ms) VALUES (1, 'movie', 1)")
	return database
}

// insertPlay adds a play of the title 1 by userID, referencing historyID at Trakt when not nil.
func insertPlay(t *testing.T, database *Database, userID int64, historyID *int64) (int64, error) {
	t.Helper()
	ctx := t.Context()
	var id int64
	err := database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var err error
		id, err = queries.InsertWorkPlay(ctx, sqlcgen.InsertWorkPlayParams{
			UserID: userID, WorkID: 1, PlayedAtMs: 1, How: "play", TraktHistoryID: historyID,
		})
		if err != nil {
			return fmt.Errorf("insert a play: %w", err)
		}
		return nil
	})
	return id, err
}

// A person holds one play an entry at Trakt: a second play of the same history id is refused, while
// plays referencing nothing yet do not collide, nor another person's play of the same id (D622
// section 4). A play is found by its entry.
func TestWorkPlay_AnEntryAtTraktIsHeldByOnePlayOfAPerson(t *testing.T) {
	t.Parallel()
	database := openWithTwoPeopleAndATitle(t)
	ctx := t.Context()
	entry := int64(77)
	for _, historyID := range []*int64{nil, nil, &entry} {
		if _, err := insertPlay(t, database, 1, historyID); err != nil {
			t.Fatalf("a play of person 1 referencing %v: %v", historyID, err)
		}
	}
	if _, err := insertPlay(t, database, 1, &entry); err == nil {
		t.Error("a second play of person 1 took the entry another of theirs references; want it refused")
	}
	other, err := insertPlay(t, database, 2, &entry)
	if err != nil {
		t.Fatalf("person 2's play of an entry id person 1 references: %v", err)
	}
	plays, err := database.Read().CountWorkPlays(ctx, sqlcgen.CountWorkPlaysParams{UserID: 1, WorkID: 1})
	if err != nil || plays != 3 {
		t.Errorf("person 1's plays: %d, %v; want 3", plays, err)
	}
	found, err := database.Read().GetWorkPlayByTraktHistoryID(ctx,
		sqlcgen.GetWorkPlayByTraktHistoryIDParams{UserID: 2, TraktHistoryID: &entry})
	if err != nil || found.ID != other {
		t.Errorf("person 2's play of entry %d: %v, %v; want play %d", entry, found.ID, err, other)
	}
}

// queuePlay adds a play of the title 1 by userID, a write to Trakt naming it, and the title's row at
// their Trakt, and returns the play.
func queuePlay(t *testing.T, database *Database, userID int64) int64 {
	t.Helper()
	ctx := t.Context()
	play, err := insertPlay(t, database, userID, nil)
	if err != nil {
		t.Fatal(err)
	}
	err = database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if _, queueErr := queries.InsertTraktWrite(ctx, sqlcgen.InsertTraktWriteParams{
			UserID: userID, WorkID: 1, Action: "add", PlayID: &play, MadeAtMs: 1, Via: "history",
		}); queueErr != nil {
			return fmt.Errorf("queue a write: %w", queueErr)
		}
		keep := sqlcgen.UpsertTraktWorkParams{UserID: userID, WorkID: 1}
		if keepErr := queries.UpsertTraktWork(ctx, keep); keepErr != nil {
			return fmt.Errorf("keep a title at Trakt: %w", keepErr)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return play
}

// A person's plays, writes and titles go with them in any order, a play taking the writes that
// name it (0111's cascade, standards/sql.md section 6), another person's staying (D622 section 12).
func TestWorkPlay_APersonsPlaysAndQueueGoWithThem(t *testing.T) {
	t.Parallel()
	database := openWithTwoPeopleAndATitle(t)
	ctx := t.Context()
	queuePlay(t, database, 1)
	queuePlay(t, database, 2)
	writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return queries.DeleteWorkPlaysOfUser(ctx, 1)
	})
	if left := queryRows(t, database, "SELECT user_id FROM trakt_write", 1); len(left) != 1 || left[0][0] != "2" {
		t.Errorf("writes after person 1's plays went: %v; want only person 2's, person 1's with their plays", left)
	}
	err := database.Write(ctx, func(queries *sqlcgen.Queries) error {
		for what, forget := range map[string]func(context.Context, int64) error{
			"writes": queries.DeleteTraktWritesOfUser, "titles": queries.DeleteTraktWorksOfUser,
		} {
			if forgetErr := forget(ctx, 1); forgetErr != nil {
				return fmt.Errorf("forget person 1's %s: %w", what, forgetErr)
			}
		}
		if forgetErr := queries.DeleteWorkPlaysOfUser(ctx, 1); forgetErr != nil {
			return fmt.Errorf("forget person 1's plays: %w", forgetErr)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"work_play", "trakt_write", "trakt_work"} {
		left := queryRows(t, database, "SELECT user_id FROM "+table, 1)
		if len(left) != 1 || left[0][0] != "2" {
			t.Errorf("%s after forgetting person 1: %v; want only person 2's", table, left)
		}
	}
}

// A write naming a play goes with it, wherever the play is deleted from (D622, settled while
// planning the build): 0110 refused the delete, and 0111 cascades it.
func TestWrites_AWriteGoesWithItsPlay(t *testing.T) {
	t.Parallel()
	database := openWithTwoPeopleAndATitle(t)
	play := queuePlay(t, database, 1)
	other := queuePlay(t, database, 1)
	writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return queries.DeleteWorkPlay(ctx, sqlcgen.DeleteWorkPlayParams{ID: play, UserID: 1})
	})
	left := queryRows(t, database, "SELECT play_id FROM trakt_write", 1)
	if len(left) != 1 || left[0][0] != fmt.Sprint(other) {
		t.Errorf("writes after play %d went: %v; want only the one naming play %d", play, left, other)
	}
}

// Step 0111 carries every write in its order, with its sequence, so the next id follows the last
// one given, and a write names its play by a cascading reference (D622 settled list).
func TestStep0111_CarriesTheQueueAndCascadesFromItsPlay(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	before := slices.DeleteFunc(slices.Clone(steps), func(step Step) bool { return step.Version >= 111 })
	if len(before) == len(steps) {
		t.Fatal("no step 0111")
	}
	database := openTemporary(t)
	if err := database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'watchers', '')",
		"INSERT INTO user (id, name, role_id, created_at) VALUES (1, 'owner', 9, 1)",
		"INSERT INTO item (id, kind, added_at, identification_state) VALUES (1, 'movie', 1, 'identified')",
		"INSERT INTO work (id, kind, runtime_ms) VALUES (1, 'movie', 1)",
		"INSERT INTO work_play (id, user_id, work_id, played_at, how) VALUES (7, 1, 1, 100, 'play')",
		"INSERT INTO trakt_write (id, user_id, work_id, action, play_id, at, progress, via, is_uncertain,"+
			" is_backfill) VALUES (40, 1, 1, 'add', 7, 100, 91.5, 'scrobble', 1, 0),"+
			" (41, 1, 1, 'remove', NULL, 200, NULL, 'history', 0, 1)",
		"DELETE FROM trakt_write WHERE id = 41")
	if err := database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	got := queryRows(t, database, "SELECT id, play_id, made_at_ms, progress_percent, via, is_uncertain, is_backfill,"+
		" coalesce(trakt_history_id, '-'), coalesce(entries_before, '-') FROM trakt_write", 9)
	want := [][]string{{"40", "7", "100", "91.5", "scrobble", "1", "0", "-", "-"}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("after step 0111 the queue is %v; want %v", got, want)
	}
	execRaw(t, database,
		"INSERT INTO trakt_write (user_id, work_id, action, made_at_ms, via) VALUES (1, 1, 'remove', 300, 'history')")
	if next := queryRows(t, database, "SELECT max(id) FROM trakt_write", 1); next[0][0] != "42" {
		t.Errorf("the next write after step 0111 is %v; want 42, the sequence carried", next)
	}
	execRaw(t, database, "DELETE FROM work_play WHERE id = 7")
	if left := queryRows(t, database, "SELECT id FROM trakt_write", 1); len(left) != 1 || left[0][0] != "42" {
		t.Errorf("after play 7 went the queue is %v; want its write gone with it", left)
	}
}

// Step 0112 carries every play, with its sequence, so the next id follows the last one given; the
// queue's reference to its play survives the rebuild, and goes with the play when it is retired;
// two live plays of a person cannot share an entry at Trakt, while a live and a retired one can
// (D622 settled list).
func TestStep0112_CarriesThePlaysAndHoldsAnEntryOnceAmongTheLive(t *testing.T) {
	t.Parallel()
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	before := slices.DeleteFunc(slices.Clone(steps), func(step Step) bool { return step.Version >= 112 })
	if len(before) == len(steps) {
		t.Fatal("no step 0112")
	}
	database := openTemporary(t)
	if err := database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'watchers', '')",
		"INSERT INTO user (id, name, role_id, created_at) VALUES (1, 'owner', 9, 1)",
		"INSERT INTO item (id, kind, added_at, identification_state) VALUES (1, 'movie', 1, 'identified')",
		"INSERT INTO work (id, kind, runtime_ms) VALUES (1, 'movie', 1)",
		"INSERT INTO work_play (id, user_id, work_id, played_at, how, trakt_history_id, trakt_watched_at)"+
			" VALUES (7, 1, 1, 100, 'play', 5, 110), (8, 1, 1, 200, 'hand', NULL, NULL),"+
			" (9, 1, 1, 300, 'trakt', 6, 300)",
		"DELETE FROM work_play WHERE id = 9",
		"INSERT INTO trakt_write (id, user_id, work_id, action, play_id, at, via)"+
			" VALUES (40, 1, 1, 'add', 8, 200, 'history')")
	if err := database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	got := queryRows(t, database, "SELECT id, played_at_ms, how, coalesce(trakt_history_id, '-'),"+
		" coalesce(trakt_watched_at_ms, '-'), coalesce(removed_at_ms, '-'), coalesce(removed_why, '-')"+
		" FROM work_play ORDER BY id", 7)
	want := [][]string{{"7", "100", "play", "5", "110", "-", "-"}, {"8", "200", "hand", "-", "-", "-", "-"}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("after step 0112 the plays are %v; want %v, live", got, want)
	}
	execRaw(t, database, "INSERT INTO work_play (user_id, work_id, played_at_ms, how) VALUES (1, 1, 400, 'hand')")
	if next := queryRows(t, database, "SELECT max(id) FROM work_play", 1); next[0][0] != "10" {
		t.Errorf("the next play after step 0112 is %v; want 10, the sequence carried", next)
	}
	if queue := queryRows(t, database, "SELECT play_id FROM trakt_write", 1); len(queue) != 1 || queue[0][0] != "8" {
		t.Errorf("after step 0112 the queue names plays %v; want play 8's write kept", queue)
	}
	if _, err := database.writer.ExecContext(t.Context(),
		"INSERT INTO work_play (user_id, work_id, played_at_ms, how, trakt_history_id) VALUES (1, 1, 500, 'trakt', 5)",
	); err == nil {
		t.Error("a second live play took entry 5 at Trakt; want it refused")
	}
	execRaw(t, database,
		"UPDATE work_play SET removed_at_ms = 600, removed_why = 'superseded' WHERE id = 7",
		"INSERT INTO work_play (user_id, work_id, played_at_ms, how, trakt_history_id) VALUES (1, 1, 500, 'trakt', 5)",
		"UPDATE work_play SET removed_at_ms = 600, removed_why = 'unwatched' WHERE id = 8")
	if live := queryRows(t, database, "SELECT id FROM live_work_play ORDER BY id", 1); !reflect.DeepEqual(live,
		[][]string{{"10"}, {"11"}}) {
		t.Errorf("the live plays are %v; want 10 and 11, retired 7 sharing its entry with 11", live)
	}
	if queue := queryRows(t, database, "SELECT id FROM trakt_write", 1); len(queue) != 0 {
		t.Errorf("after play 8 was retired the queue is %v; want its write gone with it", queue)
	}
}

// writeTrakt runs one write on the database, failing the test on an error.
func writeTrakt(t *testing.T, database *Database, write func(context.Context, *sqlcgen.Queries) error) {
	t.Helper()
	ctx := t.Context()
	err := database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if writeErr := write(ctx, queries); writeErr != nil {
			return fmt.Errorf("write: %w", writeErr)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// queueAddThenRemove queues an add and then a remove of the title 1 for person 1, and returns them.
func queueAddThenRemove(t *testing.T, database *Database) (add, remove int64) {
	t.Helper()
	progress := 92.5
	writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
		var err error
		if add, err = queries.InsertTraktWrite(ctx, sqlcgen.InsertTraktWriteParams{
			UserID: 1, WorkID: 1, Action: "add", MadeAtMs: 5, ProgressPercent: &progress, Via: "scrobble",
		}); err != nil {
			return fmt.Errorf("queue an add: %w", err)
		}
		if remove, err = queries.InsertTraktWrite(ctx, sqlcgen.InsertTraktWriteParams{
			UserID: 1, WorkID: 1, Action: "remove", MadeAtMs: 1, Via: "history", IsBackfill: 1,
		}); err != nil {
			return fmt.Errorf("queue a remove: %w", err)
		}
		return nil
	})
	return add, remove
}

// A person's writes to Trakt come out in the order made, an uncertain one marked so, and a title
// says whether an add or a remove waits for it (D622 section 8).
func TestTraktWrite_APersonsWritesComeInTheOrderMade(t *testing.T) {
	t.Parallel()
	database := openWithTwoPeopleAndATitle(t)
	ctx := t.Context()
	add, remove := queueAddThenRemove(t, database)
	waiting, err := database.Read().GetTraktWritesWaitingOfTitle(ctx,
		sqlcgen.GetTraktWritesWaitingOfTitleParams{UserID: 1, WorkID: 1})
	if err != nil || waiting.HasAdd != 1 || waiting.HasRemove != 1 {
		t.Errorf("person 1's title waits for %+v, %v; want an add and a remove", waiting, err)
	}
	none, err := database.Read().GetTraktWritesWaitingOfTitle(ctx,
		sqlcgen.GetTraktWritesWaitingOfTitleParams{UserID: 2, WorkID: 1})
	if err != nil || none.HasAdd != 0 || none.HasRemove != 0 {
		t.Errorf("person 2's title waits for %+v, %v; want nothing", none, err)
	}
	writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return queries.UpdateTraktWriteUncertain(ctx, add)
	})
	next, err := database.Read().GetNextTraktWrite(ctx, 1)
	if err != nil || next.ID != add || next.IsUncertain != 1 || next.ProgressPercent == nil {
		t.Errorf("person 1's next write: %+v, %v; want write %d, the add, uncertain", next, err, add)
	}
	writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return queries.DeleteTraktWrite(ctx, add)
	})
	next, err = database.Read().GetNextTraktWrite(ctx, 1)
	if err != nil || next.ID != remove || next.IsBackfill != 1 {
		t.Errorf("after the add, person 1's next write: %+v, %v; want write %d, the remove", next, err, remove)
	}
}

// What is kept of a title at a person's Trakt is read back as last written.
func TestTraktWork_IsReadBackAsLastWritten(t *testing.T) {
	t.Parallel()
	database := openWithTwoPeopleAndATitle(t)
	item, line, sent := int64(11), `{"plays":2}`, int64(1790000000000)
	for _, keep := range []sqlcgen.UpsertTraktWorkParams{
		{UserID: 1, WorkID: 1},
		{UserID: 1, WorkID: 1, TraktItemID: &item, Line: &line, SentTraktAtMs: &sent, IsRefused: 1},
	} {
		writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
			return queries.UpsertTraktWork(ctx, keep)
		})
	}
	got, err := database.Read().GetTraktWork(t.Context(), sqlcgen.GetTraktWorkParams{UserID: 1, WorkID: 1})
	want := sqlcgen.GetTraktWorkRow{
		TraktItemID: &item, Line: &line, SentTraktAtMs: &sent, IsRefused: 1,
	}
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Errorf("the title at person 1's Trakt: %+v, %v; want the second write", got, err)
	}
}

// A play is given the entry at Trakt that holds it, listed with it, and a title's plays go together,
// retired as gone where Trakt holds none of it (D622 settled list).
func TestWorkPlay_IsGivenItsEntryAndATitlesPlaysGoTogether(t *testing.T) {
	t.Parallel()
	database := openWithTwoPeopleAndATitle(t)
	ctx := t.Context()
	play, err := insertPlay(t, database, 1, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = insertPlay(t, database, 1, nil); err != nil {
		t.Fatal(err)
	}
	entry, traktAt := int64(5), int64(1790000000000)
	writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return queries.UpdateWorkPlayTraktEntry(ctx,
			sqlcgen.UpdateWorkPlayTraktEntryParams{
				TraktHistoryID: &entry, TraktWatchedAtMs: &traktAt, ID: play, UserID: 1,
			})
	})
	plays, err := database.Read().ListWorkPlays(ctx, sqlcgen.ListWorkPlaysParams{UserID: 1, WorkID: 1})
	if err != nil || len(plays) != 2 || plays[0].TraktHistoryID == nil || *plays[0].TraktHistoryID != entry ||
		plays[1].TraktHistoryID != nil {
		t.Fatalf("person 1's plays: %+v, %v; want the first referencing entry %d", plays, err, entry)
	}
	writeTrakt(t, database, func(ctx context.Context, queries *sqlcgen.Queries) error {
		_, retireErr := queries.RetireGoneWorkPlays(ctx, sqlcgen.RetireGoneWorkPlaysParams{
			RemovedAtMs: traktAt, UserID: 1, WorkID: 1, IsWholeTitle: 1, HistoryIdsJSON: "[]",
		})
		if retireErr != nil {
			return fmt.Errorf("retire the title's plays as gone: %w", retireErr)
		}
		return nil
	})
	left, err := database.Read().CountWorkPlays(ctx, sqlcgen.CountWorkPlaysParams{UserID: 1, WorkID: 1})
	if err != nil || left != 0 {
		t.Errorf("person 1's live plays of the title after retiring them as gone: %d, %v; want none", left, err)
	}
}

// Step 0114 drops the four columns 0108 added to work_watched, and trakt_sent and trakt_play (D622,
// stage 7): every mark is carried with its two times, watched or marked unwatched, and the dropped
// tables and columns are gone.
func TestStep0114_DropsTheOldColumnsAndKeepsTheMarks(t *testing.T) {
	t.Parallel()
	const dropStep = 114
	steps, err := Steps()
	if err != nil {
		t.Fatal(err)
	}
	before := slices.DeleteFunc(slices.Clone(steps), func(step Step) bool { return step.Version >= dropStep })
	if len(before) == len(steps) {
		t.Fatalf("no step %04d", dropStep)
	}
	database := openTemporary(t)
	if err := database.migrate(t.Context(), before, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}
	execRaw(t, database,
		"INSERT INTO role (id, name, capabilities) VALUES (9, 'watchers', '')",
		"INSERT INTO user (id, name, role_id, created_at) VALUES (1, 'owner', 9, 1)",
		"INSERT INTO item (id, kind, added_at, identification_state) VALUES (1, 'movie', 1, 'identified'),"+
			" (2, 'movie', 1, 'identified'), (3, 'movie', 1, 'identified')",
		"INSERT INTO work (id, kind, runtime_ms) VALUES (1, 'movie', 1), (2, 'movie', 1), (3, 'movie', 1)",
		"INSERT INTO work_watched (user_id, work_id, watched_at, marked_at, play_count, last_watched_at, source,"+
			" unmarked_at) VALUES (1, 1, 1000, NULL, 2, 1500, 'play', NULL),"+
			" (1, 2, 2000, 2000, 1, 2000, 'hand', NULL),"+
			" (1, 3, NULL, 3000, 0, NULL, 'hand', 3000)")
	if err := database.migrate(t.Context(), steps, testMigrateOptions(t.TempDir())); err != nil {
		t.Fatal(err)
	}

	var marks []string
	for _, row := range queryRows(t, database, "SELECT user_id, work_id, coalesce(watched_at_ms, '-'),"+
		" coalesce(marked_at_ms, '-') FROM work_watched ORDER BY work_id", 4) {
		marks = append(marks, row[0]+" "+row[1]+" "+row[2]+" "+row[3])
	}
	if want := []string{"1 1 1000 -", "1 2 2000 2000", "1 3 - 3000"}; !slices.Equal(marks, want) {
		t.Errorf("after step %04d the marks are %v; want %v", dropStep, marks, want)
	}
	columns := queryRows(t, database, "SELECT name FROM pragma_table_info('work_watched') ORDER BY cid", 1)
	want := [][]string{{"user_id"}, {"work_id"}, {"watched_at_ms"}, {"marked_at_ms"}}
	if !reflect.DeepEqual(columns, want) {
		t.Errorf("after step %04d work_watched's columns are %v; want %v", dropStep, columns, want)
	}
	gone := queryRows(t, database,
		"SELECT name FROM sqlite_schema WHERE name IN ('trakt_sent', 'trakt_play', 'work_watched_new')", 1)
	if len(gone) != 0 {
		t.Errorf("after step %04d these remain: %v; want none", dropStep, gone)
	}
}
