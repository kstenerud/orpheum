// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// The pull (D622 §5, §7): what a linked person changed at their own Trakt comes here in two steps.
// Trakt's last activities are asked, hourly or when they open Home; only when its stamps of their
// films' and episodes' watches differ from those kept, compared for inequality alone (§10), is the
// watched list read, and only the titles whose line in it differs from the one kept, or that are
// new to it or gone from it, have their entries read. Each changed title then holds a play for each
// entry no play references, and a play referencing an entry gone is retired. The stamps are kept
// only once the whole pass has been applied, so a pass that fails is made again.

// checkInterval is how often a person's Trakt is asked whether their watching changed: what they
// do at Trakt is here within the hour (plans/trakt.md, "What a person meets" 3).
const checkInterval = time.Hour

// homeAskInterval is how often opening Home asks a person's Trakt whether anything changed, at
// most: once a minute a person (D622 settled list).
const homeAskInterval = time.Minute

// readsPerTick bounds how many requests a tick's pull makes, everyone's together.
const readsPerTick = 4

// pausedPagesMost bounds a read of a person's resume points, should Trakt answer every page alike:
// 2,000 pages of 100.
const pausedPagesMost = 2000

// importing is what the pull holds between ticks, under ticking: when each person's Trakt is next
// asked whether anything changed, each pass being made, and the titles each person's pause was sent
// of since their saved pauses were last read. A restart forgets it, and each linked person's Trakt is
// asked again at once.
type importing struct {
	checks map[int64]check
	passes map[int64]*pullPass
	home   *homeAsks
	// sentPauses is, by person, the titles a pause was sent of whose time at Trakt is still to read
	// (D622 §11 and its settled list): their saved pauses are read once, at their next request.
	sentPauses map[int64]map[int64]bool
}

// check is when a person's Trakt is next asked, for the link made at linkedAt: a new link is asked
// at once.
type check struct {
	linkedAt int64
	at       time.Time
}

// homeAsks is the people who opened Home since the last tick, each asked at most once a
// homeAskInterval. It has its own mutex: Home is served while a tick runs, and never waits on it.
type homeAsks struct {
	mutex   sync.Mutex
	askedAt map[int64]time.Time
	due     map[int64]bool
}

func newImporting() *importing {
	return &importing{
		checks: map[int64]check{}, passes: map[int64]*pullPass{},
		home:       &homeAsks{askedAt: map[int64]time.Time{}, due: map[int64]bool{}},
		sentPauses: map[int64]map[int64]bool{},
	}
}

// pauseSent notes that a pause of title was sent to userID's Trakt: their saved pauses are read once
// at their next request, and Trakt's time of it kept (D622 settled list).
func (importing *importing) pauseSent(userID, title int64) {
	if importing.sentPauses[userID] == nil {
		importing.sentPauses[userID] = map[int64]bool{}
	}
	importing.sentPauses[userID][title] = true
}

// takeSentPauses is the titles userID's pause was sent of since they were last taken.
func (importing *importing) takeSentPauses(userID int64) map[int64]bool {
	sent := importing.sentPauses[userID]
	delete(importing.sentPauses, userID)
	return sent
}

// keepSentPauses puts back titles taken, of a pass that could not be applied.
func (importing *importing) keepSentPauses(userID int64, titles map[int64]bool) {
	for title := range titles {
		importing.pauseSent(userID, title)
	}
}

// HomeOpened says userID opened Home: their Trakt is asked whether anything changed at the next
// tick, unless it was asked so in the last homeAskInterval (D622 settled list). It sends nothing
// itself and never waits on Trakt.
func (links *Links) HomeOpened(userID int64) {
	home := links.importing.home
	now := links.clock.Now()
	home.mutex.Lock()
	defer home.mutex.Unlock()
	if last, isAsked := home.askedAt[userID]; isAsked && now.Sub(last) < homeAskInterval {
		return
	}
	home.askedAt[userID] = now
	home.due[userID] = true
}

// takeHomeAsks is the people who opened Home since it was last taken.
func (links *Links) takeHomeAsks() map[int64]bool {
	home := links.importing.home
	home.mutex.Lock()
	defer home.mutex.Unlock()
	due := home.due
	home.due = map[int64]bool{}
	return due
}

// importDue makes the next request of each person whose Trakt is due one, paced with what is sent
// to them (scrobble.go): whether their watching changed, hourly or once they opened Home, and once
// it did, the next step of their pass.
func (links *Links) importDue(ctx context.Context) {
	now := links.clock.Now()
	asked := links.takeHomeAsks()
	rows, err := links.database.Read().ListTraktLinksToRead(ctx, now.UnixMilli())
	if err != nil {
		links.logger.ErrorContext(ctx, "the Trakt links to read cannot be read",
			slogx.EventKey, "traktLinksReadFailed", "err", err)
		return
	}
	linked := map[int64]bool{}
	made := 0
	for _, row := range rows {
		linked[row.UserID] = true
		if made >= readsPerTick || links.problem() != ProblemNone || now.Before(links.sending.nextAt[row.UserID]) {
			continue
		}
		pass := links.importing.passes[row.UserID]
		if pass != nil && pass.linkedAt != row.LinkedAtMs {
			pass = nil // linked anew since: its Trakt is read afresh
			delete(links.importing.passes, row.UserID)
		}
		if pass == nil && !asked[row.UserID] && !links.importing.isDue(row, now) {
			continue
		}
		links.pullNext(ctx, row, pass)
		made++
	}
	links.importing.forgetUnlinked(linked)
}

// isDue is whether a person with no pass is due a request: a pause sent to read back, linked anew,
// or their hour since Trakt was last asked passed.
func (importing *importing) isDue(row sqlcgen.ListTraktLinksToReadRow, now time.Time) bool {
	last := importing.checks[row.UserID]
	return len(importing.sentPauses[row.UserID]) > 0 || last.linkedAt != row.LinkedAtMs || !now.Before(last.at)
}

// forgetUnlinked drops the passes and the pauses to read back of the people not linked: unlinked,
// broken or expired.
func (importing *importing) forgetUnlinked(linked map[int64]bool) {
	for userID := range importing.passes {
		if !linked[userID] {
			delete(importing.passes, userID)
		}
	}
	for userID := range importing.sentPauses {
		if !linked[userID] {
			delete(importing.sentPauses, userID)
		}
	}
}

// pullNext makes a person's next request: whether their watching changed, else the next step of
// their pass, which is applied once nothing is left to read.
func (links *Links) pullNext(ctx context.Context, row sqlcgen.ListTraktLinksToReadRow, pass *pullPass) {
	userID := row.UserID
	link, err := store.OrNotFound(links.database.Read().GetTraktLink(ctx, userID))
	if err != nil {
		return // unlinked since the list was read
	}
	access, err := links.sealer.OpenBoundValue(identity(userID, "access"), link.AccessToken)
	if err != nil {
		links.afterRead(ctx, userID, err)
		return
	}
	if pass == nil && len(links.importing.sentPauses[userID]) > 0 {
		pass = newReadBackPass(row)
		links.importing.passes[userID] = pass
	}
	if pass == nil {
		links.askWhatChanged(ctx, row, access)
		return
	}
	err = pass.readNext(ctx, links, access)
	links.afterRead(ctx, userID, err)
	if err != nil {
		links.dropPass(userID) // a failed pass is made again, from its start
		return
	}
	if pass.isRead() {
		delete(links.importing.passes, userID)
		links.applyPass(ctx, userID, pass)
	}
}

// askWhatChanged asks Trakt's last activities and starts a pass when its stamps differ from those
// kept, or the matcher or the library changed since they were (D746); when none did, the person is
// asked again in checkInterval.
func (links *Links) askWhatChanged(ctx context.Context, row sqlcgen.ListTraktLinksToReadRow, access secrets.Value) {
	library, err := links.database.Read().GetTraktLibraryMark(ctx)
	if err != nil {
		links.logger.ErrorContext(ctx, "the titles Trakt can be matched to cannot be read",
			slogx.EventKey, "traktLibraryMarkFailed", "err", err)
		return
	}
	stamps, err := links.client.LastActivities(ctx, access)
	links.afterRead(ctx, row.UserID, err)
	if err != nil {
		return
	}
	links.importing.checks[row.UserID] = check{linkedAt: row.LinkedAtMs, at: links.clock.Now().Add(checkInterval)}
	if pass := newPullPass(row, stamps, readMark(library)); pass.needsList || pass.needsPauses {
		links.importing.passes[row.UserID] = pass
	}
}

// dropPass drops the person's pass, and asks their Trakt again once their wait allows: one that
// failed, or one read before a write of theirs Trakt may have taken, which it may not yet show.
func (links *Links) dropPass(userID int64) {
	delete(links.importing.passes, userID)
	delete(links.importing.checks, userID)
}

// applyPass applies a pass read whole, in one transaction, unless the person unlinked or linked
// anew while it was read: then none of it is. One that fails to apply is made again after the
// person's doubling wait.
func (links *Links) applyPass(ctx context.Context, userID int64, pass *pullPass) {
	now := links.clock.Now()
	var kept passKept
	err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		link, err := store.OrNotFound(queries.GetTraktLink(ctx, userID))
		if errors.Is(err, store.ErrNotFound) || (err == nil && link.LinkedAtMs != pass.linkedAt) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read the link: %w", err)
		}
		kept, err = links.keepPass(ctx, queries, userID, pass, now.UnixMilli())
		return err
	})
	if err != nil {
		links.importing.keepSentPauses(userID, pass.sentPauses)
		links.dropPass(userID)
		links.failed(userID, err)
		links.logger.ErrorContext(ctx, "what was read of a person's Trakt cannot be kept",
			slogx.EventKey, "traktPullKeepFailed", "userId", userID, "err", err)
		return
	}
	links.logger.InfoContext(ctx, "a person's watching was read from their Trakt",
		slogx.EventKey, "traktPulled", "userId", userID, "titlesChanged", kept.titles,
		"entriesRead", kept.entries, "resumePointsTaken", kept.resumePoints)
}

// afterRead acts on Trakt's answer to a person's request as afterSend does: the next a second on,
// the link ended for a refused token, Trakt's own wait for a 429, and a doubling wait for any other
// failure.
func (links *Links) afterRead(ctx context.Context, userID int64, err error) {
	if links.noteAnswer(ctx, err) {
		return // Trakt down for everyone: the pass is made again once it answers
	}
	switch {
	case err == nil:
		links.answered(ctx, userID)
	case errors.Is(err, ErrRefused), errors.Is(err, secrets.ErrBoundUnopened):
		delete(links.importing.passes, userID)
		links.markNeedsLinkingAgain(ctx, userID, err)
	default:
		if wait, isFirst := links.failed(userID, err); isFirst {
			links.logger.WarnContext(ctx, "a read from Trakt failed",
				slogx.EventKey, "traktReadFailed", "userId", userID, "retryIn", wait.String(), "err", err)
		}
	}
}

func orNil(id string) *string {
	if id == "" {
		return nil
	}
	return &id
}
