// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"testing"
	"time"
)

// One viewing is at Trakt once and in the history here once, across an unlink and a link again
// (2026-12-11, beside D622 §9 and §12): the entries read at the new link's first pass are tied to
// the plays here that their account already held, and only then are the plays from before linking
// queued.

// becomesAnotherAccount makes the fake's account a different one from the one linked before: none
// of the entries it held are there.
func (fake *fakeTrakt) becomesAnotherAccount() {
	fake.mutex.Lock()
	defer fake.mutex.Unlock()
	fake.state.entries[fakeAccessToken] = nil
}

// firstPassKept ticks until the first pass of a new link's Trakt is kept.
func (fixture linksFixture) firstPassKept(t *testing.T) {
	t.Helper()
	fixture.ticks(t, 8)
}

// sentThenLinkedAgain links the person, sends a play of the film, unlinks and links again an hour
// later, as another account when isAnother; the answer yes comes before the new link's first pass
// is kept, or after it when isAfterRead.
func (fixture linksFixture) sentThenLinkedAgain(t *testing.T, isAnother, isAfterRead bool) {
	t.Helper()
	fixture.link(t)
	fixture.answerOffer(t, false)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	if entries := fixture.fake.entries(); len(entries) != 1 || len(fixture.playsHere(t, film)) != 1 {
		t.Fatalf("after the play Trakt holds %v and the film's plays are %v; want the one viewing", entries,
			fixture.playsHere(t, film))
	}
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	if isAnother {
		fixture.fake.becomesAnotherAccount()
	}
	fixture.clock.Advance(time.Hour)
	fixture.link(t)
	if isAfterRead {
		fixture.firstPassKept(t)
	}
	fixture.answerOffer(t, true)
	fixture.ticks(t, 10)
}

// Linked again to the same account and answered yes, before the first read of it or after, Trakt
// holds the viewing once and the history here holds it once, its play referencing the entry; nothing
// is sent, and the offer is done.
func TestOffer_LinkingAgainToTheSameAccountSendsNothingTwice(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name        string
		mode        fakeHistoryMode
		isAfterRead bool
	}{
		{"several plays, yes before the first read", fakeSeveralPlays, false},
		{"several plays, yes after the first read", fakeSeveralPlays, true},
		{"one play, yes before the first read", fakeOnePlay, false},
		{"one play, yes after the first read", fakeOnePlay, true},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			fixture := newOfferFixture(t, test.mode)
			fixture.sentThenLinkedAgain(t, false, test.isAfterRead)
			entries := fixture.fake.entries()
			plays := fixture.playsHere(t, film)
			if len(entries) != 1 || fixture.adds() != 0 {
				t.Errorf("linked again, Trakt holds %v after %d adds; want the one viewing, sent nothing", entries,
					fixture.adds())
			}
			if got := fixture.references(t); len(plays) != 1 || len(got) != 1 || len(entries) != 1 ||
				got[0] != entryIDs(entries)[0] {
				t.Errorf("linked again, the film's plays are %v referencing %v; want the one play, referencing %v",
					plays, got, entryIDs(entries))
			}
			if offer := fixture.state(t).HistoryOffer; offer != OfferDone || fixture.waiting(t) != 0 {
				t.Errorf("linked again, the offer is %q with %d waiting; want %q", offer, fixture.waiting(t), OfferDone)
			}
		})
	}
}

// Linked again to another account, which holds none of the viewings, the plays from before linking
// are sent to it, each once, and each play here references its new entry.
func TestOffer_LinkingAgainToAnotherAccountSendsTheHistory(t *testing.T) {
	t.Parallel()
	for _, isAfterRead := range []bool{false, true} {
		fixture := newOfferFixture(t, fakeSeveralPlays)
		fixture.sentThenLinkedAgain(t, true, isAfterRead)
		entries := fixture.fake.entries()
		if len(entries) != 1 || fixture.adds() != 1 {
			t.Errorf("linked to another account (yes after the first read: %v), Trakt holds %v after %d adds; "+
				"want the film's play, sent once", isAfterRead, entries, fixture.adds())
		}
		if got := fixture.references(t); len(got) != 1 || len(entries) != 1 || got[0] != entryIDs(entries)[0] {
			t.Errorf("linked to another account, the film's plays reference %v; want the one play, referencing %v",
				got, entryIDs(entries))
		}
	}
}

// Linked for the first time to an account holding a viewing of the film another app sent, the play
// made here before linking is sent once and the one at Trakt is not sent back: each viewing is at
// Trakt once and here once. The two are never matched by time (D622 §10).
func TestOffer_AFirstLinkSendsNothingTraktHeldAlready(t *testing.T) {
	t.Parallel()
	for _, isAfterRead := range []bool{false, true} {
		fixture := newOfferFixture(t, fakeSeveralPlays)
		fixture.fake.watched("movies", filmPlay(7, fixture.clock.Now().Add(-48*time.Hour), 101))
		fixture.watchedByPlay(t, film)
		fixture.clock.Advance(time.Hour)
		fixture.link(t)
		if isAfterRead {
			fixture.firstPassKept(t)
		}
		fixture.answerOffer(t, true)
		fixture.ticks(t, 10)
		entries := fixture.fake.entries()
		got := fixture.references(t)
		if len(entries) != 2 || fixture.adds() != 1 || len(got) != 2 {
			t.Errorf("first linked (yes after the first read: %v), Trakt holds %v after %d adds and the film's "+
				"plays reference %v; want the two viewings, each once, the play here sent once", isAfterRead,
				entries, fixture.adds(), got)
		}
		if len(got) == 2 && len(entries) == 2 && (got[0] == got[1] || got[0] == "-" || got[1] == "-") {
			t.Errorf("first linked, the film's plays reference %v; want each its own entry of %v", got,
				entryIDs(entries))
		}
	}
}

// Trakt's time a play keeps after unlinking is no time of a play sent to the account linked since:
// a pause at the new account from before it is taken as any is (D622 §11).
func TestResume_APlaySentBeforeUnlinkingHoldsBackNoPauseOfAnotherAccount(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.link(t)
	fixture.answerOffer(t, false)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	sentAt := fixture.clock.Now()
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	fixture.fake.becomesAnotherAccount()
	fixture.fake.paused(filmPause(1, sentAt.Add(-time.Hour).Truncate(time.Second), 101, 40))
	fixture.clock.Advance(time.Hour)
	fixture.link(t)
	fixture.firstPassKept(t)
	if got, want := fixture.positionMsIn(t, filmFile), "400000"; got != want {
		t.Errorf("linked to another account pausing the film before the play sent to the first, the film's "+
			"position is %s; want %s", got, want)
	}
}
