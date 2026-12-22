// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// switchSettings is the admin's switch.
type switchSettings struct {
	mutex sync.Mutex
	isOn  bool
}

func (switched *switchSettings) Bool(_ context.Context, key settings.Key) (bool, error) {
	if key != settings.ShouldUseTrakt {
		return false, errors.New("an unexpected setting")
	}
	switched.mutex.Lock()
	defer switched.mutex.Unlock()
	return switched.isOn, nil
}

func (switched *switchSettings) set(isOn bool) {
	switched.mutex.Lock()
	defer switched.mutex.Unlock()
	switched.isOn = isOn
}

// lockedBuffer is a log the test reads while the links write it.
type lockedBuffer struct {
	mutex  sync.Mutex
	buffer bytes.Buffer
}

func (locked *lockedBuffer) Write(text []byte) (int, error) {
	locked.mutex.Lock()
	defer locked.mutex.Unlock()
	return locked.buffer.Write(text) //nolint:wrapcheck // a test's buffer
}

func (locked *lockedBuffer) String() string {
	locked.mutex.Lock()
	defer locked.mutex.Unlock()
	return locked.buffer.String()
}

type linksFixture struct {
	links    *Links
	fake     *fakeTrakt
	clock    *clocktest.Fake
	settings *switchSettings
	log      *lockedBuffer
	database *store.Database
}

const person = int64(1)

func newLinksFixture(t *testing.T) linksFixture {
	t.Helper()
	database := storetest.OpenMigrated(t)
	storetest.ExecRaw(t, database.Path(), `INSERT INTO user (id, name, role_id, created_at_ms) VALUES (1, 'owner',
		1, 1)`)
	key, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	now := clocktest.NewFake(time.Date(2026, 12, 4, 12, 0, 0, 0, time.UTC))
	fake := newFakeTrakt(t)
	switched := &switchSettings{isOn: true}
	log := &lockedBuffer{}
	sealer := secrets.NewStore(database, key, now, rand.Reader, nil)
	links := NewLinks(fake.client(t), database, sealer, switched, now,
		slog.New(slog.NewTextHandler(log, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() {
		tokens := []string{fakeDeviceCode, fakeAccessToken, fakeRefreshToken, fakeNewAccess, fakeNewRefresh}
		for _, token := range tokens {
			if strings.Contains(log.String(), token) {
				t.Errorf("the log holds a Trakt code or token:\n%s", log.String())
			}
		}
	})
	return linksFixture{links: links, fake: fake, clock: now, settings: switched, log: log, database: database}
}

func (fixture linksFixture) state(t *testing.T) State {
	t.Helper()
	state, err := fixture.links.State(t.Context(), person)
	if err != nil {
		t.Fatal(err)
	}
	return state
}

// link starts a person's link and has Trakt answer its first poll with the tokens.
func (fixture linksFixture) link(t *testing.T) {
	t.Helper()
	if _, err := fixture.links.Start(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	fixture.clock.Advance(6 * time.Second)
	fixture.links.Tick(t.Context())
	if state := fixture.state(t); state.Kind != KindLinked {
		t.Fatalf("after Trakt answered the tokens, the link is %+v; want linked", state)
	}
}

// A started link shows its person the code and trakt.tv's address, and is polled no sooner than
// Trakt's interval; while the code is not entered it stays pending; once it is, the link is kept
// with its account's name, its tokens sealed.
func TestLinks_AStartedLinkIsPolledAtTheIntervalUntilTraktAnswersTheTokens(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	if state := fixture.state(t); state.Kind != KindNone {
		t.Fatalf("before linking, the link is %+v; want none", state)
	}
	started, err := fixture.links.Start(t.Context(), person)
	if err != nil {
		t.Fatal(err)
	}
	if started.Kind != KindPending || started.UserCode != "ABCD1234" ||
		started.VerificationURL != "https://auth.trakt.tv/activate" {
		t.Errorf("the started link = %+v; want pending with the code and trakt.tv's address", started)
	}
	fixture.fake.answer("/oauth/device/token", http.StatusBadRequest)
	fixture.clock.Advance(5 * time.Second)
	fixture.links.Tick(t.Context())
	if polls := len(fixture.fake.requestsTo("/oauth/device/token")); polls != 0 {
		t.Errorf("before the interval, %d polls; want none", polls)
	}
	fixture.clock.Advance(time.Second)
	fixture.links.Tick(t.Context())
	state := fixture.state(t)
	if len(fixture.fake.requestsTo("/oauth/device/token")) != 1 || state.Kind != KindPending {
		t.Errorf("at the interval, answered pending, the link is %+v; want one poll and still pending", state)
	}
	fixture.fake.answer("/oauth/device/token", http.StatusOK)
	fixture.clock.Advance(6 * time.Second)
	fixture.links.Tick(t.Context())
	if state := fixture.state(t); state.Kind != KindLinked || state.AccountName != "someone" {
		t.Errorf("once Trakt answered the tokens, the link is %+v; want linked to someone", state)
	}
	row, err := fixture.links.database.Read().GetTraktLink(t.Context(), person)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(row.AccessToken, []byte(fakeAccessToken)) ||
		bytes.Contains(row.RefreshToken, []byte(fakeRefreshToken)) {
		t.Error("the stored link holds its tokens in the clear; want them sealed")
	}
}

// Trakt asking to slow down lengthens the interval by five seconds (RFC 8628 §3.5).
func TestLinks_ASlowDownLengthensTheInterval(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	if _, err := fixture.links.Start(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	fixture.fake.answer("/oauth/device/token", http.StatusTooManyRequests)
	fixture.clock.Advance(6 * time.Second)
	fixture.links.Tick(t.Context())
	fixture.clock.Advance(6 * time.Second)
	fixture.links.Tick(t.Context())
	if polls := len(fixture.fake.requestsTo("/oauth/device/token")); polls != 1 {
		t.Errorf("6 s after a slow down, %d polls; want still 1, the interval being 11 s", polls)
	}
	fixture.clock.Advance(5 * time.Second)
	fixture.links.Tick(t.Context())
	if polls := len(fixture.fake.requestsTo("/oauth/device/token")); polls != 2 {
		t.Errorf("11 s after a slow down, %d polls; want 2", polls)
	}
}

// Each of Trakt's answers that ends a started link shows its person why.
func TestLinks_EachAnswerThatEndsALinkShowsWhy(t *testing.T) {
	t.Parallel()
	for status, want := range map[int]State{
		http.StatusNotFound: {Kind: KindFailed, Failure: FailureTrakt},
		http.StatusConflict: {Kind: KindFailed, Failure: FailureTrakt},
		http.StatusGone:     {Kind: KindExpired},
		http.StatusTeapot:   {Kind: KindFailed, Failure: FailureDenied},
		statusAccountLimit:  {Kind: KindFailed, Failure: FailureAccountLimit},
	} {
		fixture := newLinksFixture(t)
		if _, err := fixture.links.Start(t.Context(), person); err != nil {
			t.Fatal(err)
		}
		fixture.fake.answer("/oauth/device/token", status)
		fixture.clock.Advance(6 * time.Second)
		fixture.links.Tick(t.Context())
		if state := fixture.state(t); state != want {
			t.Errorf("a poll answered %d leaves the link %+v; want %+v", status, state, want)
		}
		if said := fixture.log.String(); !strings.Contains(said, "logEvent=traktLinkEnded") ||
			!strings.Contains(said, "kind="+string(want.Kind)) {
			t.Errorf("the log does not say a poll answered %d ended the link as %q:\n%s", status, want.Kind, said)
		}
		fixture.clock.Advance(6 * time.Second)
		fixture.links.Tick(t.Context())
		if polls := len(fixture.fake.requestsTo("/oauth/device/token")); polls != 1 {
			t.Errorf("after a poll answered %d, %d polls; want no more", status, polls)
		}
	}
}

// A code not entered by its expiry ends as expired, and is polled no more.
func TestLinks_ACodeNotEnteredInTimeExpires(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	if _, err := fixture.links.Start(t.Context(), person); err != nil {
		t.Fatal(err)
	}
	fixture.fake.answer("/oauth/device/token", http.StatusBadRequest)
	fixture.clock.Advance(10 * time.Minute)
	fixture.links.Tick(t.Context())
	if state := fixture.state(t); state.Kind != KindExpired {
		t.Errorf("past its expiry, the link is %+v; want expired", state)
	}
	if polls := len(fixture.fake.requestsTo("/oauth/device/token")); polls != 0 {
		t.Errorf("past its expiry, %d polls; want none", polls)
	}
}

// A person has one started link: starting again replaces it, and cancelling forgets it.
func TestLinks_OneStartedLinkPerPersonAndCancelForgetsIt(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	for range 2 {
		if _, err := fixture.links.Start(t.Context(), person); err != nil {
			t.Fatal(err)
		}
	}
	fixture.fake.answer("/oauth/device/token", http.StatusBadRequest)
	fixture.clock.Advance(6 * time.Second)
	fixture.links.Tick(t.Context())
	if polls := len(fixture.fake.requestsTo("/oauth/device/token")); polls != 1 {
		t.Errorf("two starts are polled %d times; want once, the second replacing the first", polls)
	}
	fixture.links.Cancel(person)
	fixture.clock.Advance(6 * time.Second)
	fixture.links.Tick(t.Context())
	if state := fixture.state(t); state.Kind != KindNone || len(fixture.fake.requestsTo("/oauth/device/token")) != 1 {
		t.Errorf("a cancelled link is %+v; want none, and polled no more", state)
	}
}

// A code Trakt says to enter anywhere but trakt.tv is never shown (finding 10).
func TestLinks_AnAddressNotTraktsIsRefused(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.fake.sendTo("https://example.com/activate")
	if _, err := fixture.links.Start(t.Context(), person); err == nil {
		t.Error("a start naming example.com = nil; want it refused")
	}
	if state := fixture.state(t); state.Kind != KindNone {
		t.Errorf("after a refused start, the link is %+v; want none", state)
	}
}

// A link whose access token expires within a day is refreshed, and its new tokens kept; one Trakt
// refuses needs linking again, and is not tried again.
func TestLinks_ALinkIsRefreshedBeforeItExpiresAndARefusedOneNeedsLinkingAgain(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.link(t)
	fixture.clock.Advance(5 * 24 * time.Hour)
	fixture.links.Tick(t.Context())
	if refreshes := len(fixture.fake.requestsTo("/oauth/token")); refreshes != 0 {
		t.Errorf("two days before expiry, %d refreshes; want none", refreshes)
	}
	fixture.clock.Advance(24*time.Hour + time.Minute)
	fixture.links.Tick(t.Context())
	refreshes := fixture.fake.requestsTo("/oauth/token")
	if len(refreshes) != 1 || refreshes[0].Body["refresh_token"] != fakeRefreshToken {
		t.Fatalf("within a day of expiry, refreshes %v; want one, with the refresh token", refreshes)
	}
	fixture.links.Tick(t.Context())
	if refreshes := len(fixture.fake.requestsTo("/oauth/token")); refreshes != 1 {
		t.Errorf("after a refresh, %d refreshes; want the new tokens to last", refreshes)
	}
	fixture.fake.answer("/oauth/token", http.StatusUnauthorized)
	fixture.clock.Advance(6*24*time.Hour + time.Minute)
	fixture.links.Tick(t.Context())
	refreshes = fixture.fake.requestsTo("/oauth/token")
	if len(refreshes) != 2 || refreshes[1].Body["refresh_token"] != fakeNewRefresh {
		t.Fatalf("the second refresh sent %v; want the new refresh token", refreshes)
	}
	if state := fixture.state(t); state.Kind != KindNeedsLinkingAgain || state.AccountName != "someone" {
		t.Errorf("after a refused refresh, the link is %+v; want needs linking again", state)
	}
	fixture.links.Tick(t.Context())
	if refreshes := len(fixture.fake.requestsTo("/oauth/token")); refreshes != 2 {
		t.Errorf("a link needing linking again is refreshed again: %d; want 2", refreshes)
	}
}

// A refresh that fails for Trakt being down is tried again after a while, not at every tick.
func TestLinks_ARefreshTraktFailedWaitsBeforeTheNext(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.link(t)
	fixture.fake.answer("/oauth/token", http.StatusServiceUnavailable)
	fixture.clock.Advance(6*24*time.Hour + time.Minute)
	fixture.links.Tick(t.Context())
	fixture.clock.Advance(time.Minute)
	fixture.links.Tick(t.Context())
	if refreshes := len(fixture.fake.requestsTo("/oauth/token")); refreshes != 1 {
		t.Errorf("a minute after a failed refresh, %d refreshes; want 1", refreshes)
	}
	fixture.clock.Advance(refreshRetry)
	fixture.links.Tick(t.Context())
	if state := fixture.state(t); len(fixture.fake.requestsTo("/oauth/token")) != 2 || state.Kind != KindLinked {
		t.Errorf("after the retry's wait, the link is %+v; want refreshed again and still linked", state)
	}
}

// Unlinking revokes the access token at Trakt and deletes the link, and deletes it even when Trakt
// does not answer.
func TestLinks_UnlinkRevokesAtTraktThenDeletesWhateverTraktAnswered(t *testing.T) {
	t.Parallel()
	for _, status := range []int{http.StatusOK, http.StatusServiceUnavailable} {
		fixture := newLinksFixture(t)
		fixture.link(t)
		fixture.fake.answer("/oauth/revoke", status)
		isRevoked, err := fixture.links.Unlink(t.Context(), person)
		if err != nil {
			t.Fatal(err)
		}
		revokes := fixture.fake.requestsTo("/oauth/revoke")
		if len(revokes) != 1 || revokes[0].Body["token"] != fakeAccessToken || isRevoked != (status == http.StatusOK) {
			t.Errorf("unlinking with Trakt answering %d revoked %v (%v); want the access token sent",
				status, isRevoked, revokes)
		}
		if state := fixture.state(t); state.Kind != KindNone {
			t.Errorf("after unlinking with Trakt answering %d, the link is %+v; want none", status, state)
		}
		if said := fixture.log.String(); !strings.Contains(said, "logEvent=traktUnlinked") {
			t.Errorf("the log does not say the person unlinked with Trakt answering %d:\n%s", status, said)
		}
	}
}

// With Trakt turned off, a link is kept but nothing is polled, refreshed or sent, and the card
// says Trakt is off.
func TestLinks_TraktTurnedOffKeepsLinksAndSendsNothing(t *testing.T) {
	t.Parallel()
	fixture := newLinksFixture(t)
	fixture.link(t)
	if _, err := fixture.links.Start(t.Context(), 2); err != nil {
		t.Fatal(err)
	}
	asked := fixture.fake.count()
	fixture.settings.set(false)
	if _, err := fixture.links.Start(t.Context(), person); !errors.Is(err, ErrOff) {
		t.Errorf("a start with Trakt off = %v; want ErrOff", err)
	}
	fixture.clock.Advance(7 * 24 * time.Hour)
	fixture.links.Tick(t.Context())
	if state := fixture.state(t); state.Kind != KindOff {
		t.Errorf("with Trakt off, the link is %+v; want off", state)
	}
	if isRevoked, err := fixture.links.Unlink(t.Context(), 2); err != nil || isRevoked {
		t.Errorf("unlinking no link with Trakt off = %v, %v; want nothing", isRevoked, err)
	}
	if fixture.fake.count() != asked {
		t.Errorf("with Trakt off, %d requests; want none", fixture.fake.count()-asked)
	}
	fixture.settings.set(true)
	if state := fixture.state(t); state.Kind != KindLinked {
		t.Errorf("with Trakt on again, the link is %+v; want kept", state)
	}
}
