// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// newOfferFixture is a person not yet linked, with the titles filed, whose Trakt holds the plays of
// a title as mode says.
func newOfferFixture(t *testing.T, mode fakeHistoryMode) linksFixture {
	t.Helper()
	fixture := newLinksFixture(t)
	fixture.seedTitles(t)
	fixture.fake.holdPlays(mode)
	fixture.fake.useClock(fixture.clock)
	return fixture
}

// playedBeforeLinking makes each title watched by a play, an hour apart, then links the person.
func (fixture linksFixture) playedBeforeLinking(t *testing.T, titles ...int64) {
	t.Helper()
	for _, title := range titles {
		fixture.watchedByPlay(t, title)
		fixture.clock.Advance(time.Hour)
	}
	fixture.link(t)
}

func (fixture linksFixture) answerOffer(t *testing.T, isSend bool) State {
	t.Helper()
	state, err := fixture.links.AnswerHistoryOffer(t.Context(), person, isSend)
	if err != nil {
		t.Fatal(err)
	}
	return state
}

// adds is how many history adds Trakt was sent.
func (fixture linksFixture) adds() int {
	return len(fixture.fake.requestsTo("/sync/history"))
}

// Until the person answers the offer at linking, a play made since is sent and one from before
// waits.
func TestOffer_UntilAnsweredEarlierPlaysWait(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.playedBeforeLinking(t, film)
	if offer := fixture.state(t).HistoryOffer; offer != OfferAsked {
		t.Fatalf("after linking the offer is %q; want %q", offer, OfferAsked)
	}
	fixture.watchedByPlay(t, episodeTitle)
	fixture.ticks(t, 6)
	entries := fixture.fake.entries()
	if len(entries) != 1 || entries[0].title.tvdb != 2002 || fixture.waiting(t) != 0 {
		t.Errorf("Trakt holds %v with %d waiting; want the episode played since linking alone", entries,
			fixture.waiting(t))
	}
}

// Yes sends each play from before linking, oldest first, a write a second, each play then
// referencing its entry; once none waits the offer is done.
func TestOffer_YesQueuesEarlierPlaysAndEndsDone(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.playedBeforeLinking(t, film, film, episodeTitle)
	fixture.firstPassKept(t)
	if offer := fixture.answerOffer(t, true).HistoryOffer; offer != OfferSend || fixture.waiting(t) != 3 {
		t.Fatalf("answered yes, the offer is %q with %d waiting; want %q, the three plays", offer,
			fixture.waiting(t), OfferSend)
	}
	fixture.ticks(t, 1)
	if adds := fixture.adds(); adds > 1 {
		t.Fatalf("a second after the answer Trakt was sent %d adds; want one at most, a write a second", adds)
	}
	fixture.ticks(t, 10)
	entries := fixture.fake.entries()
	if got := fixture.references(t); len(entries) != 3 || len(got) != 2 || slices.Contains(got, "-") {
		t.Errorf("Trakt holds %v and the film's plays reference %v; want the three plays, each referenced",
			entries, got)
	}
	if offer := fixture.state(t).HistoryOffer; offer != OfferDone || fixture.waiting(t) != 0 {
		t.Errorf("once sent, the offer is %q with %d waiting; want %q", offer, fixture.waiting(t), OfferDone)
	}
}

// No sends nothing from before linking; the person may still answer yes later, and then it is sent.
func TestOffer_NoSendsNothingEarlier(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.playedBeforeLinking(t, film, episodeTitle)
	if offer := fixture.answerOffer(t, false).HistoryOffer; offer != OfferDeclined {
		t.Fatalf("answered no, the offer is %q; want %q", offer, OfferDeclined)
	}
	fixture.ticks(t, 6)
	if entries := fixture.fake.entries(); len(entries) != 0 || fixture.waiting(t) != 0 {
		t.Fatalf("answered no, Trakt holds %v with %d waiting; want nothing", entries, fixture.waiting(t))
	}
	fixture.answerOffer(t, true)
	fixture.ticks(t, 6)
	if entries := fixture.fake.entries(); len(entries) != 2 || fixture.state(t).HistoryOffer != OfferDone {
		t.Errorf("asked again and answered yes, Trakt holds %v and the offer is %q; want both plays, done",
			entries, fixture.state(t).HistoryOffer)
	}
}

// Once Trakt is seen to hold one entry for a title however often it is played (a supersede), only
// the last waiting play of each title is sent.
func TestOffer_AfterASupersedeOnlyTheLastPlayOfATitleIsSent(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeOnePlay)
	fixture.playedBeforeLinking(t, film, film, episodeTitle, episodeTitle, episodeTitle)
	fixture.answerOffer(t, true)
	fixture.ticks(t, 12)
	if adds := fixture.adds(); adds != 3 {
		t.Errorf("Trakt was sent %d adds; want 3: the film's two, the second its supersede, then the "+
			"episode's last alone", adds)
	}
	if entries := fixture.fake.entries(); len(entries) != 2 || fixture.waiting(t) != 0 {
		t.Errorf("Trakt holds %v with %d waiting; want an entry a title, nothing waiting", entries,
			fixture.waiting(t))
	}
	if offer := fixture.state(t).HistoryOffer; offer != OfferDone {
		t.Errorf("the offer is %q; want %q", offer, OfferDone)
	}
}

// Unlinking keeps every play, live and retired, and how often the title was watched, and forgets
// the entries at Trakt they referenced, each keeping Trakt's time of its entry (2026-12-11); linking
// again starts from the offer.
func TestUnlink_KeepsThePlaysAndClearsTheirEntries(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeOnePlay)
	fixture.link(t)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	fixture.clock.Advance(3 * time.Hour)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	plays := fmt.Sprintf(`SELECT coalesce(removed_why, 'live'), coalesce(trakt_history_id, '-'),
		  CASE WHEN trakt_watched_at_ms IS NULL THEN '-' ELSE 'dated' END FROM work_play WHERE user_id = %d ORDER BY
			id`,
		person)
	before := storetest.QueryRaw(t, fixture.database.Path(), plays)
	if len(before) != 2 || slices.Contains(before, "live|-|-") || slices.Contains(before, "live|-|dated") {
		t.Fatalf("before unlinking the plays are %v; want two, one retired, each referencing its entry", before)
	}
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	after := storetest.QueryRaw(t, fixture.database.Path(), plays)
	if len(after) != 2 || after[1] != "live|-|dated" || after[0] == "live|-|dated" ||
		storetest.QueryRaw(t, fixture.database.Path(), `SELECT watched_at_ms IS NOT NULL FROM work_watched`)[0] != "1" {
		t.Errorf("after unlinking the plays are %v; want both kept, live and retired, referencing nothing, "+
			"dated by Trakt, the title still watched", after)
	}
	for _, play := range after {
		if play != "live|-|dated" && play != "superseded|-|dated" {
			t.Errorf("after unlinking a play is %q; want it referencing nothing, keeping Trakt's time", play)
		}
	}
	fixture.link(t)
	if offer := fixture.state(t).HistoryOffer; offer != OfferAsked {
		t.Errorf("linked again, the offer is %q; want %q", offer, OfferAsked)
	}
}

// Unlinking empties the person's queue to Trakt and what was kept of their titles there; their
// plays stay.
func TestUnlink_EmptiesThePersonsQueue(t *testing.T) {
	t.Parallel()
	fixture := newOfferFixture(t, fakeSeveralPlays)
	fixture.playedBeforeLinking(t, film, episodeTitle)
	fixture.firstPassKept(t)
	fixture.answerOffer(t, true)
	fixture.fake.answer("/sync/history", http.StatusServiceUnavailable)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 2)
	if fixture.waiting(t) != 3 {
		t.Fatalf("%d writes wait; want the two from before linking and the play since", fixture.waiting(t))
	}
	if _, err := fixture.links.Unlink(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	kept := storetest.QueryRaw(t, fixture.database.Path(), `SELECT work_id FROM trakt_work`)
	plays := storetest.QueryRaw(t, fixture.database.Path(), `SELECT id FROM live_work_play`)
	if fixture.waiting(t) != 0 || len(kept) != 0 || len(plays) != 3 {
		t.Errorf("after unlinking %d writes wait, %v kept, plays %v; want none waiting or kept, the three plays",
			fixture.waiting(t), kept, plays)
	}
}
