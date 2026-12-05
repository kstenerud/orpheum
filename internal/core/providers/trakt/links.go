// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// refreshAhead is how long before its access token expires a link is refreshed: Trakt's last 7
// days (trakt-support-2026-12-02.md, Trakt's side), and a day leaves room for a server that was off.
const refreshAhead = 24 * time.Hour

// refreshRetry is how long a refresh that failed for Trakt being unreachable waits to be tried
// again: one person's link never has the server ask every tick (plans/trakt.md, finding 1).
const refreshRetry = 10 * time.Minute

// slowDownStep is how much longer a poll waits after Trakt asks for fewer (RFC 8628 §3.5).
const slowDownStep = 5 * time.Second

// Kind is what a person's card shows of their link.
type Kind string

// The kinds of a person's link.
const (
	// KindOff is a server whose admin turned Trakt off: a link is kept, and nothing is sent.
	KindOff Kind = "off"
	// KindNone is no link.
	KindNone Kind = "none"
	// KindPending is a code shown, waiting to be entered at trakt.tv.
	KindPending Kind = "pending"
	// KindLinked is a working link.
	KindLinked Kind = "linked"
	// KindNeedsLinkingAgain is a link whose tokens Trakt refused (finding 10).
	KindNeedsLinkingAgain Kind = "needsLinkingAgain"
	// KindExpired is a code not entered in time.
	KindExpired Kind = "expired"
	// KindFailed is a link that could not be made, for Failure's reason.
	KindFailed Kind = "failed"
)

// The reasons a link could not be made.
const (
	FailureDenied       = "denied"
	FailureAccountLimit = "accountLimit"
	FailureTrakt        = "trakt"
)

// State is a person's link as their card shows it. UserCode and VerificationURL are for that person
// alone; the device's own code is never in it.
type State struct {
	Kind            Kind
	UserCode        string
	VerificationURL string
	ExpiresAt       time.Time
	AccountName     string
	Failure         string
	// HistoryOffer is how a linked person answered the offer at linking (OfferAsked and the rest);
	// empty for anyone else.
	HistoryOffer string
	// Problem is what is wrong with Trakt for everyone, as Problem says it.
	Problem Problem
}

// ErrOff is a link asked of a server whose admin turned Trakt off.
var ErrOff = errors.New("trakt: turned off on this server")

// Sealer seals a link's tokens for its row; secrets.Store is one.
type Sealer interface {
	SealBoundValue(identity string, value secrets.Value) ([]byte, error)
	OpenBoundValue(identity string, sealed []byte) (secrets.Value, error)
}

// Settings reads the admin's switch; settings.Service is one.
type Settings interface {
	Bool(ctx context.Context, key settings.Key) (bool, error)
}

// pending is a started link the server polls Trakt about. It is held in memory alone: a restart
// forgets it, and its person starts again (plans/trakt.md, stage a).
type pending struct {
	device          secrets.Value
	userCode        string
	verificationURL string
	expiresAt       time.Time
	nextPoll        time.Time
	interval        time.Duration
	// hasFailed is whether a poll of it failed, said once (guarded by ticking).
	hasFailed bool
}

// Links is every person's link to their own Trakt account: started, polled, refreshed and ended
// here (D610; plans/trakt.md, stage a). It is the trakt_link table's one writer.
type Links struct {
	client   *Client
	database *store.Database
	sealer   Sealer
	settings Settings
	clock    clock.Clock
	logger   *slog.Logger

	mutex sync.Mutex
	// pendingByUser is each person's one started link (guarded by mutex).
	pendingByUser map[int64]*pending
	// endedByUser is a started link that ended without linking, until its person starts or
	// cancels again, or the server restarts (guarded by mutex).
	endedByUser map[int64]State

	// ticking keeps to one Tick at a time, so a link is polled or refreshed by one request at once:
	// a refresh token is spent by its first use.
	ticking sync.Mutex
	// refreshRetryAt is when a link whose refresh failed is tried again (guarded by ticking).
	refreshRetryAt map[int64]time.Time
	// sending is what is still to send of what was played, held under ticking (scrobble.go).
	sending *sending
	// importing is what is read from each person's Trakt, held under ticking (watched_in.go).
	importing *importing
	// health is whether Trakt answers this server at all (health.go).
	health health
	// clockApart is how far this server's clock is from Trakt's (clock_apart.go).
	clockApart clockApart
}

// NewLinks is the links of the people of database, linked through client.
func NewLinks(
	client *Client, database *store.Database, sealer Sealer, settingsReader Settings, clockSource clock.Clock,
	logger *slog.Logger,
) *Links {
	links := &Links{
		client: client, database: database, sealer: sealer, settings: settingsReader, clock: clockSource,
		logger: logger, pendingByUser: map[int64]*pending{}, endedByUser: map[int64]State{},
		refreshRetryAt: map[int64]time.Time{}, sending: newSending(), importing: newImporting(),
	}
	client.watchDates(links.noteTraktDate)
	return links
}

func (links *Links) isOn(ctx context.Context) (bool, error) {
	on, err := links.settings.Bool(ctx, settings.ShouldUseTrakt)
	if err != nil {
		return false, fmt.Errorf("read whether Trakt is on: %w", err)
	}
	return on, nil
}

// Start starts a person's link: Trakt's code for them to enter at its address. A link they had
// started is replaced.
func (links *Links) Start(ctx context.Context, userID int64) (State, error) {
	if on, err := links.isOn(ctx); err != nil || !on {
		return State{}, errors.Join(err, ErrOff)
	}
	if links.problem() == ProblemAppRefused {
		return State{}, ErrAppRefused // asked again by Tick alone, at its wait
	}
	started, err := links.client.StartDevice(ctx)
	if err == nil || errors.Is(err, ErrAppRefused) {
		// Learnt at once, so the card and Needs attention say it; Trakt not answering is not asked
		// again here, on the person's request, but by Tick.
		links.noteAnswer(ctx, err)
	}
	if err != nil {
		return State{}, fmt.Errorf("start a Trakt link: %w", err)
	}
	if !isTraktAddress(started.VerificationURL) {
		return State{}, errors.New("start a Trakt link: Trakt named an address that is not trakt.tv's")
	}
	now := links.clock.Now()
	link := &pending{
		device: started.Device, userCode: started.UserCode, verificationURL: started.VerificationURL,
		expiresAt: now.Add(started.ExpiresIn), nextPoll: now.Add(started.Interval), interval: started.Interval,
	}
	links.mutex.Lock()
	links.pendingByUser[userID] = link
	delete(links.endedByUser, userID)
	links.mutex.Unlock()
	return link.state(), nil
}

// isTraktAddress is an https address at trakt.tv, the one place a person is sent to enter their
// code (plans/trakt.md, finding 10).
func isTraktAddress(address string) bool {
	parsed, err := url.Parse(address)
	if err != nil || parsed.Scheme != "https" || parsed.User != nil {
		return false
	}
	host := parsed.Hostname()
	return host == "trakt.tv" || strings.HasSuffix(host, ".trakt.tv")
}

func (link *pending) state() State {
	return State{
		Kind: KindPending, UserCode: link.userCode, VerificationURL: link.verificationURL, ExpiresAt: link.expiresAt,
	}
}

// State is a person's link as their card shows it.
func (links *Links) State(ctx context.Context, userID int64) (State, error) {
	on, err := links.isOn(ctx)
	if err != nil {
		return State{}, err
	}
	if !on {
		return State{Kind: KindOff}, nil
	}
	state, err := links.linkState(ctx, userID)
	state.Problem, _ = links.Problem()
	return state, err
}

// linkState is a person's link while Trakt is on, without what is wrong with Trakt.
func (links *Links) linkState(ctx context.Context, userID int64) (State, error) {
	links.mutex.Lock()
	link, isPending := links.pendingByUser[userID]
	ended, hasEnded := links.endedByUser[userID]
	links.mutex.Unlock()
	if isPending {
		return link.state(), nil
	}
	row, err := store.OrNotFound(links.database.Read().GetTraktLink(ctx, userID))
	if errors.Is(err, store.ErrNotFound) {
		if hasEnded {
			return ended, nil
		}
		return State{Kind: KindNone}, nil
	}
	if err != nil {
		return State{}, fmt.Errorf("read a Trakt link: %w", err)
	}
	if row.NeedsLinkAgain != 0 {
		return State{Kind: KindNeedsLinkingAgain, AccountName: row.AccountName, HistoryOffer: row.HistoryOffer}, nil
	}
	return State{Kind: KindLinked, AccountName: row.AccountName, HistoryOffer: row.HistoryOffer}, nil
}

// Cancel forgets a person's started link, and how one ended.
func (links *Links) Cancel(userID int64) {
	links.mutex.Lock()
	delete(links.pendingByUser, userID)
	delete(links.endedByUser, userID)
	links.mutex.Unlock()
}

// Unlink ends a person's link: its access token revoked at Trakt, then its row deleted whatever
// Trakt answered, so a person who unlinks is unlinked here. Whether Trakt revoked it is
// isRevoked; while Trakt is off nothing is sent, so nothing is revoked.
func (links *Links) Unlink(ctx context.Context, userID int64) (isRevoked bool, err error) {
	links.Cancel(userID)
	links.ticking.Lock()
	defer links.ticking.Unlock()
	row, err := store.OrNotFound(links.database.Read().GetTraktLink(ctx, userID))
	if errors.Is(err, store.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read a Trakt link: %w", err)
	}
	on, err := links.isOn(ctx)
	if err != nil {
		return false, err
	}
	if on && links.problem() == ProblemNone {
		// Trakt down: unlinked here at once, the token left to expire at Trakt.
		isRevoked = links.revoke(ctx, userID, row.AccessToken)
	}
	if err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return ForgetLinkOf(ctx, queries, userID)
	}); err != nil {
		return false, fmt.Errorf("forget a Trakt link: %w", err)
	}
	links.logger.InfoContext(ctx, "a person unlinked Trakt",
		slogx.EventKey, "traktUnlinked", "userId", userID, "isRevokeTaken", isRevoked)
	return isRevoked, nil
}

func (links *Links) revoke(ctx context.Context, userID int64, sealed []byte) bool {
	access, err := links.sealer.OpenBoundValue(identity(userID, "access"), sealed)
	if err != nil {
		links.logger.WarnContext(ctx, "a Trakt link's token cannot be opened to revoke it",
			slogx.EventKey, "traktRevokeUnopened",
			"userId", userID, "err", err)
		return false
	}
	if err := links.client.Revoke(ctx, access); err != nil {
		links.logger.WarnContext(ctx, "Trakt did not revoke an unlinked link",
			slogx.EventKey, "traktRevokeFailed", "userId", userID, "err", err)
		return false
	}
	return true
}

// ForgetLinkOf deletes a person's link, what their Trakt is still to be told, what was kept of
// their titles there and the entries their plays referenced, keeping the plays (D622 section 12),
// in the caller's transaction: their removal, which the server's wiring has Unlink first, so Trakt
// is told (auth.Forget). A write to Trakt goes with the play it names (0111's cascade), so it runs
// before or after playback.ForgetWatchingOf alike.
func ForgetLinkOf(ctx context.Context, queries *sqlcgen.Queries, userID int64) error {
	if err := playback.ForgetTraktWritesOf(ctx, queries, userID); err != nil {
		return fmt.Errorf("forget user %d's link to Trakt: %w", userID, err)
	}
	// Their plays stay, live and retired, and forget the entries at Trakt they referenced.
	if err := playback.ForgetTraktEntriesOf(ctx, queries, userID); err != nil {
		return fmt.Errorf("forget user %d's link to Trakt: %w", userID, err)
	}
	if err := queries.DeleteTraktWorksOfUser(ctx, userID); err != nil {
		return fmt.Errorf("delete what was kept of a Trakt link's titles: %w", err)
	}
	if err := queries.DeleteTraktShowsOfUser(ctx, userID); err != nil {
		return fmt.Errorf("delete what was kept of a Trakt link's shows: %w", err)
	}
	if err := queries.DeleteTraktPlays(ctx, userID); err != nil {
		return fmt.Errorf("delete the history read from a Trakt link: %w", err)
	}
	if err := queries.DeleteTraktLink(ctx, userID); err != nil {
		return fmt.Errorf("delete a Trakt link: %w", err)
	}
	return nil
}

// identity is what a link's token is sealed for: its row and which token, so neither opens as the
// other nor as another person's.
func identity(userID int64, which string) string {
	return "trakt_link:" + strconv.FormatInt(userID, 10) + ":" + which
}

// Tick polls Trakt about every started link whose interval has passed, ends those whose code
// expired, refreshes every link whose access token expires within refreshAhead, and sends what
// was played and what waits in each person's queue (scrobbleDue). While Trakt is off it sends
// nothing and empties the queue, so nothing done meanwhile is sent later (emptyQueue).
func (links *Links) Tick(ctx context.Context) {
	links.ticking.Lock()
	defer links.ticking.Unlock()
	if on, err := links.isOn(ctx); err != nil || !on {
		links.emptyQueue(ctx)
		return
	}
	links.sending.isEmptied = false
	if links.isDown(ctx) {
		// No person's request while Trakt is down: started links run out, starts and pauses
		// played meanwhile are dropped, and what became watched waits in the database.
		links.pollDue(ctx, false)
		links.readPlays(ctx)
		clear(links.sending.queued)
		return
	}
	links.pollDue(ctx, true)
	links.refreshDue(ctx)
	links.scrobbleDue(ctx)
	links.importDue(ctx)
}

// Run ticks at every tick until ctx ends.
func (links *Links) Run(ctx context.Context, ticks <-chan time.Time) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticks:
			links.Tick(ctx)
		}
	}
}

// pollDue ends every started link whose code expired, and polls those due when canPoll.
func (links *Links) pollDue(ctx context.Context, canPoll bool) {
	now := links.clock.Now()
	due := map[int64]*pending{}
	links.mutex.Lock()
	for userID, link := range links.pendingByUser {
		switch {
		case !now.Before(link.expiresAt):
			delete(links.pendingByUser, userID)
			links.endedByUser[userID] = State{Kind: KindExpired}
		case canPoll && !now.Before(link.nextPoll):
			due[userID] = link
		}
	}
	links.mutex.Unlock()
	for userID, link := range due {
		if links.problem() != ProblemNone {
			return
		}
		links.poll(ctx, userID, link)
	}
}

func (links *Links) poll(ctx context.Context, userID int64, link *pending) {
	tokens, err := links.client.PollToken(ctx, link.device)
	now := links.clock.Now()
	var ended State
	isDown := links.noteAnswer(ctx, err)
	switch {
	case isDown && links.problem() == ProblemAppRefused:
		ended = State{Kind: KindFailed, Failure: FailureTrakt}
	case isDown:
		// Polled again once Trakt answers, until the code expires; said once, by health.
		links.reschedule(userID, link, now.Add(link.interval))
		return
	case err == nil:
		ended = links.keep(ctx, userID, link, tokens)
	case errors.Is(err, ErrPending):
		links.reschedule(userID, link, now.Add(link.interval))
		return
	case errors.Is(err, ErrSlowDown):
		link.interval += slowDownStep
		links.reschedule(userID, link, now.Add(link.interval))
		return
	case errors.Is(err, ErrCodeExpired):
		ended = State{Kind: KindExpired}
	case errors.Is(err, ErrDenied):
		ended = State{Kind: KindFailed, Failure: FailureDenied}
	case errors.Is(err, ErrAccountLimit):
		ended = State{Kind: KindFailed, Failure: FailureAccountLimit}
	case errors.Is(err, ErrInvalidCode), errors.Is(err, ErrCodeUsed):
		ended = State{Kind: KindFailed, Failure: FailureTrakt}
	default:
		// Trakt failing this poll alone: polled again after the interval, until the code expires,
		// said once a link.
		if !link.hasFailed {
			link.hasFailed = true
			links.logger.WarnContext(ctx, "a Trakt link's poll failed",
				slogx.EventKey, "traktPollFailed", "userId", userID, "err", err)
		}
		links.reschedule(userID, link, now.Add(link.interval))
		return
	}
	links.mutex.Lock()
	defer links.mutex.Unlock()
	if links.pendingByUser[userID] != link {
		// Cancelled or started again while Trakt answered.
		return
	}
	delete(links.pendingByUser, userID)
	if ended.Kind != KindLinked {
		links.endedByUser[userID] = ended
		links.logger.InfoContext(ctx, "a started Trakt link ended without linking",
			slogx.EventKey, "traktLinkEnded", "userId", userID, "kind", ended.Kind, "failure", ended.Failure)
	}
}

func (links *Links) reschedule(userID int64, link *pending, at time.Time) {
	links.mutex.Lock()
	defer links.mutex.Unlock()
	if links.pendingByUser[userID] == link {
		link.nextPoll = at
	}
}

// keep stores a link Trakt made, once it is still wanted; one cancelled while Trakt answered is
// revoked at once.
func (links *Links) keep(ctx context.Context, userID int64, link *pending, tokens Tokens) State {
	links.mutex.Lock()
	isWanted := links.pendingByUser[userID] == link
	links.mutex.Unlock()
	if !isWanted {
		if err := links.client.Revoke(ctx, tokens.Access); err != nil {
			links.logger.WarnContext(ctx, "Trakt did not revoke a cancelled link",
				slogx.EventKey, "traktCancelledRevokeFailed", "userId", userID, "err", err)
		}
		return State{Kind: KindNone}
	}
	name, err := links.client.AccountName(ctx, tokens.Access)
	links.noteAnswer(ctx, err)
	if err != nil {
		links.logger.WarnContext(ctx, "Trakt did not name a linked account",
			slogx.EventKey, "traktAccountNameFailed", "userId", userID, "err", err)
		return State{Kind: KindFailed, Failure: FailureTrakt}
	}
	if err := links.store(ctx, userID, tokens, name, links.clock.Now()); err != nil {
		links.logger.ErrorContext(ctx, "a Trakt link could not be stored",
			slogx.EventKey, "traktLinkStoreFailed", "userId", userID, "err", err)
		return State{Kind: KindFailed, Failure: FailureTrakt}
	}
	links.logger.InfoContext(ctx, "a person linked their Trakt account",
		slogx.EventKey, "traktLinked", "userId", userID)
	return State{Kind: KindLinked}
}

func (links *Links) store(
	ctx context.Context, userID int64, tokens Tokens, accountName string, linkedAt time.Time,
) error {
	access, err := links.sealer.SealBoundValue(identity(userID, "access"), tokens.Access)
	if err != nil {
		return fmt.Errorf("seal a Trakt token: %w", err)
	}
	refresh, err := links.sealer.SealBoundValue(identity(userID, "refresh"), tokens.Refresh)
	if err != nil {
		return fmt.Errorf("seal a Trakt token: %w", err)
	}
	now := links.clock.Now()
	writeErr := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if err := queries.SetTraktLink(ctx, sqlcgen.SetTraktLinkParams{
			UserID: userID, AccessToken: access, RefreshToken: refresh,
			ExpiresAt: now.Add(tokens.ExpiresIn).UnixMilli(), AccountName: accountName, LinkedAt: linkedAt.UnixMilli(),
		}); err != nil {
			return fmt.Errorf("store a Trakt link: %w", err)
		}
		return nil
	})
	if writeErr != nil {
		return fmt.Errorf("store a Trakt link: %w", writeErr)
	}
	return nil
}

func (links *Links) refreshDue(ctx context.Context) {
	before := links.clock.Now().Add(refreshAhead).UnixMilli()
	due, err := links.database.Read().ListTraktLinksDueForRefresh(ctx, before)
	if err != nil {
		links.logger.ErrorContext(ctx, "the Trakt links to refresh cannot be read",
			slogx.EventKey, "traktRefreshListFailed", "err", err)
		return
	}
	now := links.clock.Now()
	for _, userID := range due {
		if retryAt, isWaiting := links.refreshRetryAt[userID]; isWaiting && now.Before(retryAt) {
			continue
		}
		links.refresh(ctx, userID)
		if links.problem() != ProblemNone {
			return // Trakt went down: the rest wait until it answers
		}
	}
}

// refresh trades a link's refresh token for new tokens, kept with the account name it had. A
// refused one marks the link as needing linking again; Trakt unreachable leaves it for the next.
func (links *Links) refresh(ctx context.Context, userID int64) {
	row, err := store.OrNotFound(links.database.Read().GetTraktLink(ctx, userID))
	if err != nil {
		links.logger.ErrorContext(ctx, "a Trakt link to refresh cannot be read",
			slogx.EventKey, "traktRefreshReadFailed", "userId", userID, "err", err)
		return
	}
	refreshToken, err := links.sealer.OpenBoundValue(identity(userID, "refresh"), row.RefreshToken)
	if err == nil {
		var tokens Tokens
		tokens, err = links.client.Refresh(ctx, refreshToken)
		if links.noteAnswer(ctx, err) {
			return // tried again once Trakt answers; said once, by health
		}
		if err == nil {
			delete(links.refreshRetryAt, userID)
			if storeErr := links.store(
				ctx, userID, tokens, row.AccountName, time.UnixMilli(row.LinkedAt),
			); storeErr != nil {
				links.logger.ErrorContext(ctx, "a refreshed Trakt link could not be stored",
					slogx.EventKey, "traktRefreshStoreFailed",
					"userId", userID, "err", storeErr)
				links.refreshRetryAt[userID] = links.clock.Now().Add(refreshRetry)
			}
			return
		}
	}
	if !errors.Is(err, ErrRefused) && !errors.Is(err, secrets.ErrBoundUnopened) {
		wait := refreshRetry
		if limited := (*outbound.RateLimitedError)(nil); errors.As(err, &limited) {
			wait = max(wait, limited.RetryAfter)
		}
		if _, isFailing := links.refreshRetryAt[userID]; !isFailing {
			links.logger.WarnContext(ctx, "a Trakt link's refresh failed",
				slogx.EventKey, "traktRefreshFailed", "userId", userID, "retryIn", wait.String(), "err", err)
		}
		links.refreshRetryAt[userID] = links.clock.Now().Add(wait)
		return
	}
	delete(links.refreshRetryAt, userID)
	links.markNeedsLinkingAgain(ctx, userID, err)
}

// markNeedsLinkingAgain ends a link Trakt refused, or whose token cannot be opened: nothing is
// sent for the person, and their card asks them to link again (plans/trakt.md, finding 1).
func (links *Links) markNeedsLinkingAgain(ctx context.Context, userID int64, cause error) {
	links.logger.InfoContext(ctx, "a Trakt link needs linking again",
		slogx.EventKey, "traktNeedsLinkingAgain", "userId", userID, "err", cause)
	if err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.MarkTraktLinkNeedsLinkAgain(ctx, userID)
	}); err != nil {
		links.logger.ErrorContext(ctx, "a Trakt link could not be marked",
			slogx.EventKey, "traktMarkFailed", "userId", userID, "err", err)
	}
}
