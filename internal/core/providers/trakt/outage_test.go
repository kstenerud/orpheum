// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"errors"
	"net"
	"net/http"
	"os"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
)

// minutes lets a minute pass, n times, ticking after each.
func (fixture linksFixture) minutes(t *testing.T, n int) {
	t.Helper()
	for range n {
		fixture.clock.Advance(time.Minute)
		fixture.links.Tick(t.Context())
	}
}

// logged is how many of the log's lines hold event.
func (fixture linksFixture) logged(event string) int {
	return strings.Count(fixture.log.String(), "logEvent="+event)
}

// While Trakt does not answer (not reached, timed out, no such host, or a 5xx to everything) no
// person's request is made: Trakt alone is asked, at a wait that doubles to an hour, said once as
// it begins and once as it ends. The person's link and what became watched are kept, and the stop
// is sent once Trakt answers again, its title's entries read first (D622 settled list).
func TestOutage_TraktNotAnsweringIsAskedAloneAndWhatWasWatchedIsSentAfter(t *testing.T) {
	t.Parallel()
	refused := &net.OpError{Op: "dial", Net: "tcp", Err: os.NewSyscallError("connect", syscall.ECONNREFUSED)}
	noHost := &net.DNSError{Err: "no such host", Name: "api.trakt.tv", IsNotFound: true}
	for name, down := range map[string]func(*fakeTrakt){
		"timed out":    func(fake *fakeTrakt) { fake.fail(os.ErrDeadlineExceeded) },
		"refused":      func(fake *fakeTrakt) { fake.fail(refused) },
		"no such host": func(fake *fakeTrakt) { fake.fail(noHost) },
		"500":          func(fake *fakeTrakt) { fake.answerAll(http.StatusInternalServerError) },
		"502":          func(fake *fakeTrakt) { fake.answerAll(http.StatusBadGateway) },
		"503":          func(fake *fakeTrakt) { fake.answerAll(http.StatusServiceUnavailable) },
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			fixture := newScrobbleFixture(t)
			fixture.watchedByPlay(t, film)
			down(fixture.fake)
			fixture.ticks(t, 30)
			fixture.minutes(t, 6*60)
			probes := len(fixture.fake.requestsTo("/genres/movies"))
			if sent := fixture.scrobbles(t); len(sent) != 0 || probes > 12 {
				t.Errorf("in 6 h of Trakt not answering, %d scrobbles and %d probes; want none, the entries"+
					" read first failing, and at most 12", len(sent), probes)
			}
			if state := fixture.state(t); state.Kind != KindLinked || state.Problem != ProblemNotAnswering {
				t.Errorf("while Trakt does not answer, the link is %+v; want linked, Trakt not answering", state)
			}
			fixture.fake.fail(nil)
			fixture.fake.answerAll(0)
			fixture.minutes(t, 60)
			fixture.ticks(t, 3)
			fixture.wantScrobbles(t, "stop movie map[imdb:tt0000101 tmdb:101] at 80")
			if state := fixture.state(t); state.Problem != ProblemNone {
				t.Errorf("once Trakt answers, the problem is %q; want none", state.Problem)
			}
			if began, ended := fixture.logged("traktNotAnswering"), fixture.logged("traktAnswersAgain"); began != 1 ||
				ended != 1 || fixture.logged("traktScrobbleFailed") != 0 {
				t.Errorf("logged %d begun, %d ended; want one each and no person's failure:\n%s",
					began, ended, fixture.log.String())
			}
		})
	}
}

// A blip shorter than notAnsweringShownAfter is not said on the card or to the admin.
func TestOutage_ABlipIsNotSaid(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.watchedByPlay(t, film)
	fixture.fake.fail(os.ErrDeadlineExceeded)
	fixture.ticks(t, 2)
	if problem, _ := fixture.links.Problem(); problem != ProblemNone {
		t.Errorf("a moment after Trakt stopped answering, the problem said is %q; want none yet", problem)
	}
	fixture.minutes(t, 16)
	if problem, _ := fixture.links.Problem(); problem != ProblemNotAnswering {
		t.Errorf("16 minutes after, the problem said is %q; want Trakt not answering", problem)
	}
}

// A 429 is Trakt asking this person to wait: without a Retry-After, the wait doubles from a second
// to the hour; with one, it is waited at least; said once. A write's later tries are history adds
// (D622 settled list).
func TestOutage_ARateLimitDoublesItsWaitAndHonoursRetryAfter(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.answer("/scrobble/stop", http.StatusTooManyRequests)
	fixture.fake.answer("/sync/history", http.StatusTooManyRequests)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 60)
	if sent := len(fixture.scrobbles(t)) + len(fixture.fake.requestsTo("/sync/history")); sent > 7 {
		t.Errorf("in a minute of 429s without Retry-After, %d sends; want a doubling wait, at most 7", sent)
	}
	probes := len(fixture.fake.requestsTo("/genres/movies"))
	if probes != 0 || fixture.logged("traktWriteFailed") != 1 {
		t.Errorf("%d probes and %d failures logged; want none and one:\n%s",
			probes, fixture.logged("traktWriteFailed"), fixture.log.String())
	}

	waited := newScrobbleFixture(t)
	waited.fake.answerWith("/scrobble/stop", http.StatusTooManyRequests, "", http.Header{"Retry-After": {"120"}})
	waited.watchedByPlay(t, film)
	waited.ticks(t, 119)
	added := make([]sentScrobble, len(waited.fake.requestsTo("/sync/history")))
	if sent := append(waited.scrobbles(t), added...); len(sent) != 1 {
		t.Errorf("within Retry-After's 120 s, %d sends; want 1", len(sent))
	}
}

// A refresh Trakt rate-limits waits Trakt's Retry-After when it is longer than refreshRetry.
func TestOutage_ARateLimitedRefreshWaitsRetryAfter(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.link(t)
	fixture.fake.answerWith("/oauth/token", http.StatusTooManyRequests, "", http.Header{"Retry-After": {"3600"}})
	fixture.clock.Advance(6*24*time.Hour + time.Minute)
	fixture.links.Tick(t.Context())
	fixture.minutes(t, 59)
	if refreshes := len(fixture.fake.requestsTo("/oauth/token")); refreshes != 1 {
		t.Errorf("within Retry-After's hour, %d refreshes; want 1", refreshes)
	}
}

// A registration Trakt deleted or blocked refuses every request whatever the token: 403, or 401 to
// the request that needs no token. No one's link ends; Trakt is said to refuse the app, once in the
// log; no link can be started, and no request is made to try; once Trakt takes the app again, what
// became watched is sent, the stop tried once Trakt answers, after its title's entries are read.
func TestOutage_ARefusedAppEndsNoLinkAndIsSaidOnce(t *testing.T) {
	t.Parallel()
	for _, status := range []int{http.StatusForbidden, http.StatusUnauthorized} {
		fixture := newScrobbleFixture(t)
		fixture.watchedByPlay(t, film)
		fixture.fake.answerAll(status)
		fixture.ticks(t, 30)
		fixture.minutes(t, 6*60)
		if state := fixture.state(t); state.Kind != KindLinked || state.Problem != ProblemAppRefused {
			t.Errorf("%d to everything: the link is %+v; want still linked, the app refused", status, state)
		}
		asked := fixture.fake.count()
		if _, err := fixture.links.Start(t.Context(), person); !errors.Is(err, ErrAppRefused) ||
			fixture.fake.count() != asked {
			t.Errorf("%d to everything: starting a link is %v, %d requests; want ErrAppRefused and none",
				status, err, fixture.fake.count()-asked)
		}
		if fixture.logged("traktAppRefused") != 1 || fixture.logged("traktNeedsLinkingAgain") != 0 {
			t.Errorf("%d to everything: want the app's refusal logged once, no link ended:\n%s",
				status, fixture.log.String())
		}
		fixture.fake.answerAll(0)
		fixture.minutes(t, 60)
		fixture.ticks(t, 3)
		if sent := fixture.scrobbles(t); len(sent) != 1 || fixture.state(t).Problem != ProblemNone {
			t.Errorf("%d then the app taken again: %d stops sent; want the one taken, none while refused",
				status, len(sent))
		}
	}
}

// A refusal of one person's token, while Trakt takes the app, ends their link alone.
func TestOutage_OnePersonsRefusedTokenEndsOnlyTheirLink(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.fake.answer("/scrobble/stop", http.StatusUnauthorized)
	fixture.watchedByPlay(t, film)
	fixture.ticks(t, 3)
	if state := fixture.state(t); state.Kind != KindNeedsLinkingAgain || state.Problem != ProblemNone {
		t.Errorf("a refused token: the link is %+v; want needs linking again, Trakt fine", state)
	}
}

// A refresh Trakt answers invalid_client is the app refused, never the person's token.
func TestOutage_ARefreshRefusingTheClientIsTheAppRefused(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	fake.answerWith("/oauth/token", http.StatusUnauthorized,
		`{"error":"invalid_client","error_description":"Client authentication failed"}`, nil)
	_, err := fake.client(t).Refresh(t.Context(), secrets.NewValue(fakeRefreshToken))
	if !errors.Is(err, ErrAppRefused) {
		t.Errorf("invalid_client: %v; want ErrAppRefused", err)
	}
	fake.answerWith("/oauth/token", http.StatusBadRequest, `{"error":"invalid_grant"}`, nil)
	if _, err := fake.client(t).Refresh(t.Context(), secrets.NewValue(fakeRefreshToken)); !errors.Is(err, ErrRefused) {
		t.Errorf("invalid_grant: %v; want ErrRefused", err)
	}
}

// Unlinking while Trakt is down unlinks here at once, asking Trakt nothing.
func TestOutage_UnlinkWhileTraktIsDownUnlinksHere(t *testing.T) {
	t.Parallel()
	fixture := newScrobbleFixture(t)
	fixture.watchedByPlay(t, film)
	fixture.fake.fail(os.ErrDeadlineExceeded)
	fixture.ticks(t, 2)
	isRevoked, err := fixture.links.Unlink(t.Context(), person)
	if err != nil || isRevoked || len(fixture.fake.requestsTo("/oauth/revoke")) != 0 {
		t.Errorf("unlinking while Trakt is down: revoked %v, %v, %d revokes; want unlinked, none asked",
			isRevoked, err, len(fixture.fake.requestsTo("/oauth/revoke")))
	}
	if state := fixture.state(t); state.Kind != KindNone {
		t.Errorf("after unlinking, the link is %+v; want none", state)
	}
}

// An answer that is not Trakt's JSON, or too long, while Trakt otherwise answers, fails that
// person's read at a doubling wait, said once, with no panic and nothing lost.
func TestOutage_AGarbledOrOverlongAnswerIsAFailureSaidOnce(t *testing.T) {
	t.Parallel()
	for name, body := range map[string]string{
		"html":     "<html><body>502 Bad Gateway</body></html>",
		"too long": `"` + strings.Repeat("x", maxResponseBytes) + `"`,
	} {
		fixture := newLinksFixture(t)
		fixture.link(t)
		fixture.fake.answerWith("/sync/last_activities", http.StatusOK, body, nil)
		fixture.minutes(t, 3*60)
		asked := len(fixture.fake.requestsTo("/sync/last_activities"))
		if asked > 10 || fixture.logged("traktReadFailed") != 1 {
			t.Errorf("%s: in 3 h, %d reads and %d failures logged; want a doubling wait, said once:\n%s",
				name, asked, fixture.logged("traktReadFailed"), fixture.log.String())
		}
		if state := fixture.state(t); state.Kind != KindLinked {
			t.Errorf("%s: the link is %+v; want still linked", name, state)
		}
	}
}

// Starting a link while Trakt does not answer fails that start, and says nothing ended.
func TestOutage_StartingWhileTraktIsNotAnsweringFails(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.fake.fail(os.ErrDeadlineExceeded)
	if _, err := fixture.links.Start(t.Context(), person); err == nil {
		t.Error("starting a link Trakt did not answer worked; want an error")
	}
	if state := fixture.state(t); state.Kind != KindNone {
		t.Errorf("after a start Trakt did not answer, the link is %+v; want none", state)
	}
}
