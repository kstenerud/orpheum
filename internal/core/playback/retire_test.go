// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// retireWorld is a database of two people and two titles, with a fake clock, for the retirement of
// plays (D622 settled list).
type retireWorld struct {
	database     *store.Database
	clock        *clocktest.Fake
	service      *Service
	alice, bob   int64
	title, other int64
}

func newRetireWorld(t *testing.T) retireWorld {
	t.Helper()
	database := storetest.OpenMigrated(t)
	fake := clocktest.NewFake(time.UnixMilli(1_800_000_000_000))
	for _, titleID := range []int64{10, 11} {
		librarytest.Version(t, database, librarytest.VersionSpec{
			TitleID: librarytest.Title(t, database, librarytest.TitleSpec{ID: titleID}),
		})
	}
	return retireWorld{
		database: database, clock: fake, service: &Service{database: database, clock: fake},
		alice: storetest.InsertUser(t, database, "alice", "admin"),
		bob:   storetest.InsertUser(t, database, "bob", "admin"),
		title: 10, other: 11,
	}
}

// play inserts a play of userID's title as raw values, retired with why at removedAt when why is not
// "", and returns its id.
func (world retireWorld) play(t *testing.T, userID, titleID, playedAt int64, entry, why string) int64 {
	t.Helper()
	retired := "NULL, NULL"
	if why != "" {
		retired = fmt.Sprintf("%d, '%s'", world.clock.Now().UnixMilli(), why)
	}
	storetest.ExecRaw(t, world.database.Path(), fmt.Sprintf(`INSERT INTO work_play (user_id, work_id, played_at_ms, how,
	  trakt_history_id, trakt_watched_at_ms, removed_at_ms, removed_why) VALUES (%d, %d, %d, 'play', %s, %s, %s)`,
		userID, titleID, playedAt, entry, entry, retired))
	ids := storetest.QueryRaw(t, world.database.Path(), "SELECT max(id) FROM work_play")
	var id int64
	if _, err := fmt.Sscan(ids[0], &id); err != nil {
		t.Fatal(err)
	}
	return id
}

// rows are every play of the database, live or retired, as "id:played_at:entry:why".
func (world retireWorld) rows(t *testing.T) []string {
	t.Helper()
	return storetest.QueryRaw(t, world.database.Path(), `SELECT id || ':' || played_at_ms || ':' ||
	  coalesce(trakt_history_id, '-') || ':' || coalesce(removed_why, 'live') FROM work_play ORDER BY id`)
}

func (world retireWorld) write(t *testing.T, write func(ctx context.Context, queries *sqlcgen.Queries) error) {
	t.Helper()
	if err := world.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return write(t.Context(), queries)
	}); err != nil {
		t.Fatal(err)
	}
}

// A mark unwatched retires every play of the title as unwatched, kept with when, and the plays no
// longer count (D622 settled list).
func TestRetire_AMarkUnwatchedRetiresAndThePlaysNoLongerCount(t *testing.T) {
	t.Parallel()
	world := newRetireWorld(t)
	first := world.play(t, world.alice, world.title, 100, "5", "")
	second := world.play(t, world.alice, world.title, 200, "NULL", "")
	if _, err := world.service.MarkWatched(t.Context(), world.alice, []int64{world.title}, false); err != nil {
		t.Fatal(err)
	}
	count, err := world.database.Read().CountWorkPlays(t.Context(),
		sqlcgen.CountWorkPlaysParams{UserID: world.alice, WorkID: world.title})
	if err != nil || count != 0 {
		t.Errorf("after a mark unwatched the title counts %d plays, %v; want none", count, err)
	}
	want := []string{fmt.Sprintf("%d:100:5:unwatched", first), fmt.Sprintf("%d:200:-:unwatched", second)}
	if got := world.rows(t); !slices.Equal(got, want) {
		t.Errorf("after a mark unwatched the plays are %v; want %v, kept", got, want)
	}
	at := storetest.QueryRaw(t, world.database.Path(), "SELECT DISTINCT removed_at_ms FROM work_play")
	if !slices.Equal(at, []string{fmt.Sprint(world.clock.Now().UnixMilli())}) {
		t.Errorf("the plays were retired at %v; want now, %d", at, world.clock.Now().UnixMilli())
	}
}

// An Undo of a mark unwatched brings back exactly the plays the mark retired, as they were; it
// cannot bring back another person's play, another title's or a superseded one (D622 settled list).
func TestRetire_UndoBringsBackWhatTheMarkRetired(t *testing.T) {
	t.Parallel()
	world := newRetireWorld(t)
	first := world.play(t, world.alice, world.title, 100, "5", "")
	second := world.play(t, world.alice, world.title, 200, "NULL", "")
	ctx := t.Context()
	if _, err := world.service.MarkWatched(ctx, world.alice, []int64{world.title}, true); err != nil {
		t.Fatal(err)
	}
	world.clock.Advance(time.Minute)
	before, err := world.service.MarkWatched(ctx, world.alice, []int64{world.title}, false)
	if err != nil || len(before) != 1 || !slices.Equal(before[0].PlayIDs, []int64{first, second}) {
		t.Fatalf("the mark unwatched gave back %+v, %v; want plays %d and %d", before, err, first, second)
	}
	retired := world.rows(t)
	for name, playID := range map[string]int64{
		"bob's":        world.play(t, world.bob, world.title, 300, "NULL", RetiredUnwatched),
		"another's":    world.play(t, world.alice, world.other, 300, "NULL", RetiredUnwatched),
		"a superseded": world.play(t, world.alice, world.title, 300, "NULL", RetiredSuperseded),
	} {
		state := before[0]
		state.PlayIDs = []int64{first, playID}
		if err := world.service.RestoreWatched(ctx, world.alice, []WatchedState{state}); !errors.Is(err,
			ErrBadWatchedState) {
			t.Errorf("an Undo naming %s play gave %v; want ErrBadWatchedState", name, err)
		}
		if got := world.rows(t); !slices.Equal(got[:2], retired) {
			t.Errorf("after an Undo naming %s play the plays are %v; want %v, unchanged", name, got, retired)
		}
	}
	if err := world.service.RestoreWatched(ctx, world.alice, before); err != nil {
		t.Fatal(err)
	}
	want := []string{fmt.Sprintf("%d:100:5:live", first), fmt.Sprintf("%d:200:-:live", second)}
	if got := world.rows(t); !slices.Equal(got[:2], want) {
		t.Errorf("after the Undo the plays are %v; want %v, back as they were", got[:2], want)
	}
}

// A play an entry at Trakt replaced is retired as superseded and kept, past any purge (D622 settled
// list).
func TestRetire_ASupersededPlayIsKept(t *testing.T) {
	t.Parallel()
	world := newRetireWorld(t)
	older := world.play(t, world.alice, world.title, 100, "5", "")
	newer := world.play(t, world.alice, world.title, 200, "NULL", "")
	world.write(t, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return ReferenceTraktEntry(ctx, queries, world.alice, newer, TraktEntryHeld{HistoryID: 5, WatchedAt: 250},
			world.clock.Now().UnixMilli())
	})
	world.clock.Advance(RetiredPlaysKeptFor + time.Hour)
	if _, err := NewPlayPurger(world.database).PurgeRetiredPlays(t.Context(), world.clock.Now()); err != nil {
		t.Fatal(err)
	}
	want := []string{fmt.Sprintf("%d:100:5:superseded", older), fmt.Sprintf("%d:200:5:live", newer)}
	if got := world.rows(t); !slices.Equal(got, want) {
		t.Errorf("after a supersede and a purge the plays are %v; want %v", got, want)
	}
}

// An entry seen at Trakt again brings back the play retired as gone or unwatched that references it,
// as it was; a superseded play stays, and a new play holds its entry. A play whose write waits to be
// sent is never retired as gone (D622 settled list).
func TestRetire_AnEntryShowingAgainBringsItsPlayBack(t *testing.T) {
	t.Parallel()
	world := newRetireWorld(t)
	gone := world.play(t, world.alice, world.title, 100, "5", "")
	waiting := world.play(t, world.alice, world.title, 150, "NULL", "")
	superseded := world.play(t, world.alice, world.title, 200, "6", RetiredSuperseded)
	storetest.ExecRaw(t, world.database.Path(), fmt.Sprintf(`INSERT INTO trakt_write (user_id, work_id, action,
	  play_id, made_at_ms, via) VALUES (%d, %d, 'add', %d, 150, 'history')`, world.alice, world.title, waiting))
	world.write(t, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return RetireGoneFromTrakt(ctx, queries, slog.New(slog.DiscardHandler), GoneFromTrakt{
			UserID: world.alice, TitleID: world.title, IsWholeTitle: true,
		}, world.clock.Now().UnixMilli())
	})
	want := []string{
		fmt.Sprintf("%d:100:5:gone", gone), fmt.Sprintf("%d:150:-:live", waiting),
		fmt.Sprintf("%d:200:6:superseded", superseded),
	}
	if got := world.rows(t); !slices.Equal(got, want) {
		t.Fatalf("after the title went from Trakt the plays are %v; want %v", got, want)
	}
	world.write(t, func(ctx context.Context, queries *sqlcgen.Queries) error {
		for _, watch := range []TraktWatch{
			{TitleID: world.title, HistoryID: 5, WatchedAt: 900}, {TitleID: world.title, HistoryID: 6, WatchedAt: 950},
		} {
			if err := keepPlayFromTrakt(ctx, queries, world.alice, watch, nil); err != nil {
				return err
			}
		}
		return nil
	})
	want = append([]string{fmt.Sprintf("%d:100:5:live", gone)}, want[1:]...)
	want = append(want, fmt.Sprintf("%d:950:6:live", superseded+1))
	if got := world.rows(t); !slices.Equal(got, want) {
		t.Errorf("after entries 5 and 6 showed at Trakt again the plays are %v; want %v", got, want)
	}
}

// The plays retired as unwatched or gone are deleted once kept RetiredPlaysKeptFor, and a superseded
// play never (D622 settled list).
func TestRetire_UnwatchedAndGonePlaysAreDeletedAfter30DaysSupersededNever(t *testing.T) {
	t.Parallel()
	world := newRetireWorld(t)
	early := []int64{
		world.play(t, world.alice, world.title, 100, "NULL", RetiredUnwatched),
		world.play(t, world.alice, world.title, 110, "5", RetiredGone),
	}
	superseded := world.play(t, world.alice, world.title, 120, "6", RetiredSuperseded)
	world.clock.Advance(time.Hour)
	lately := world.play(t, world.alice, world.title, 130, "7", RetiredGone)
	live := world.play(t, world.alice, world.title, 140, "NULL", "")
	purger := NewPlayPurger(world.database)
	world.clock.Advance(RetiredPlaysKeptFor - time.Hour)
	if purged, err := purger.PurgeRetiredPlays(t.Context(), world.clock.Now()); err != nil || purged != 0 {
		t.Errorf("at exactly 30 days the purge deleted %d, %v; want none", purged, err)
	}
	world.clock.Advance(time.Minute)
	purged, err := purger.PurgeRetiredPlays(t.Context(), world.clock.Now())
	if err != nil || purged != int64(len(early)) {
		t.Errorf("past 30 days the purge deleted %d, %v; want %d", purged, err, len(early))
	}
	want := []string{
		fmt.Sprintf("%d:120:6:superseded", superseded), fmt.Sprintf("%d:130:7:gone", lately),
		fmt.Sprintf("%d:140:-:live", live),
	}
	if got := world.rows(t); !slices.Equal(got, want) {
		t.Errorf("after the purge the plays are %v; want %v", got, want)
	}
}

// A person's removal deletes their plays, the retired with the live (D622 settled list).
func TestRetire_APersonsRemovalDeletesTheRetiredToo(t *testing.T) {
	t.Parallel()
	world := newRetireWorld(t)
	world.play(t, world.alice, world.title, 100, "NULL", "")
	world.play(t, world.alice, world.title, 110, "5", RetiredSuperseded)
	world.play(t, world.alice, world.title, 120, "6", RetiredGone)
	kept := world.play(t, world.bob, world.title, 130, "NULL", RetiredUnwatched)
	world.write(t, func(ctx context.Context, queries *sqlcgen.Queries) error {
		return ForgetWatchingOf(ctx, queries, world.alice)
	})
	if got := world.rows(t); !slices.Equal(got, []string{fmt.Sprintf("%d:130:-:unwatched", kept)}) {
		t.Errorf("after alice's removal the plays are %v; want only bob's", got)
	}
}
