// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/bounded"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Problem is what is wrong with Trakt for everyone on this server, as the admin's Needs attention
// and each person's card say it: nothing, Trakt not answering, or Trakt refusing this server's app.
type Problem string

// The problems Trakt can have for the whole server.
const (
	ProblemNone         Problem = ""
	ProblemNotAnswering Problem = "notAnswering"
	ProblemAppRefused   Problem = "appRefused"
)

// notAnsweringShownAfter is how long Trakt must have stopped answering before it is said: a blip
// passes unseen, and what became watched meanwhile is sent once it answers.
const notAnsweringShownAfter = 15 * time.Minute

// probeReused is how long Answers saying Trakt takes the app stands for the next person whose token
// is refused, so one dead registration costs one probe, not one a person.
const probeReused = time.Minute

// health is Trakt's state for the whole server: while it does not answer, or refuses this server's
// app, no person's request is made, and it is asked by Answers alone at a wait that doubles from
// firstBackoff to longestBackoff. It is logged once as it begins and once as it ends. A restart
// forgets it, and the first request learns it again.
type health struct {
	mutex     sync.Mutex
	problem   Problem
	since     time.Time
	nextTryAt time.Time
	wait      time.Duration
	// probedAt is when Answers last said Trakt answers and takes the app.
	probedAt time.Time
}

// isOutage is err saying Trakt did not answer as Trakt: not reached, timed out, a 5xx, an answer
// too long or not its JSON. A 4xx or a 429 is Trakt answering.
func isOutage(err error) bool {
	if errors.Is(err, outbound.ErrUnavailable) || errors.Is(err, bounded.ErrTooLarge) ||
		errors.Is(err, errGarbled) {
		return true
	}
	var failed *outbound.StatusFailedError
	return errors.As(err, &failed) && failed.IsServerFailure()
}

// Problem is what is wrong with Trakt for everyone, as it is said, and since when: Trakt not
// answering only once it has lasted notAnsweringShownAfter.
func (links *Links) Problem() (Problem, time.Time) {
	links.health.mutex.Lock()
	defer links.health.mutex.Unlock()
	if links.health.problem == ProblemNotAnswering &&
		links.clock.Now().Sub(links.health.since) < notAnsweringShownAfter {
		return ProblemNone, time.Time{}
	}
	return links.health.problem, links.health.since
}

// problem is what is wrong with Trakt now, said or not yet.
func (links *Links) problem() Problem {
	links.health.mutex.Lock()
	defer links.health.mutex.Unlock()
	return links.health.problem
}

// noteAnswer learns from err, the result of a person's request to Trakt, whether Trakt is down for
// everyone, and is whether it is: then its caller leaves the person as they were. A failure that
// could be everyone's (not answering, the app or a token refused) is asked of Answers first, so a
// failure of one request or one person's token stays theirs, and a dead registration ends no one's
// link. A request that worked ends any problem.
func (links *Links) noteAnswer(ctx context.Context, err error) bool {
	switch {
	case err == nil:
		links.end(ctx)
		return false
	case !errors.Is(err, ErrAppRefused) && !errors.Is(err, ErrRefused) && !isOutage(err):
		return false // Trakt answered: a 4xx, a 429, a title it does not know
	case links.problem() != ProblemNone:
		return true
	}
	links.health.mutex.Lock()
	probedAt := links.health.probedAt
	links.health.mutex.Unlock()
	if !probedAt.IsZero() && links.clock.Now().Sub(probedAt) < probeReused {
		return false
	}
	return links.probe(ctx) != nil
}

// open begins problem, or keeps it open with its wait doubled, and Trakt's own wait for a 429;
// logged only as it begins or changes.
func (links *Links) open(ctx context.Context, problem Problem, cause error) {
	links.health.mutex.Lock()
	defer links.health.mutex.Unlock()
	now := links.clock.Now()
	if links.health.problem == ProblemNone {
		links.health.since = now
	}
	links.health.wait = min(max(2*links.health.wait, firstBackoff), longestBackoff)
	wait := links.health.wait
	if limited := (*outbound.RateLimitedError)(nil); errors.As(cause, &limited) {
		wait = max(wait, limited.RetryAfter)
	}
	links.health.nextTryAt = now.Add(wait)
	links.health.probedAt = time.Time{}
	if links.health.problem == problem {
		return
	}
	links.health.problem = problem
	if problem == ProblemAppRefused {
		links.logger.ErrorContext(ctx, "Trakt refuses this server's app: no one can link or sync until a "+
			"release carries a new one", slogx.EventKey, "traktAppRefused", "err", cause)
		return
	}
	links.logger.WarnContext(ctx, "Trakt is not answering: nothing is sent or read until it does",
		slogx.EventKey, "traktNotAnswering", "err", cause)
}

// end ends a problem Trakt had, logged once.
func (links *Links) end(ctx context.Context) {
	links.health.mutex.Lock()
	defer links.health.mutex.Unlock()
	if links.health.problem == ProblemNone {
		return
	}
	links.logger.InfoContext(ctx, "Trakt answers again", slogx.EventKey, "traktAnswersAgain",
		"problem", string(links.health.problem), "lasted", links.clock.Now().Sub(links.health.since).String())
	links.health.problem, links.health.since, links.health.wait = ProblemNone, time.Time{}, 0
}

// isDown is whether Trakt is down for everyone, after asking it again once its wait has passed.
// Only Tick asks, under ticking.
func (links *Links) isDown(ctx context.Context) bool {
	links.health.mutex.Lock()
	problem, nextTryAt := links.health.problem, links.health.nextTryAt
	links.health.mutex.Unlock()
	if problem == ProblemNone {
		return false
	}
	if links.clock.Now().Before(nextTryAt) {
		return true
	}
	return links.probe(ctx) != nil
}

// probe asks Answers whether Trakt answers and takes the app, and is its answer: a 200 ends any
// problem; a refusal of the client id is the app refused; anything else, a 429 included, is Trakt
// not answering this server, asked again after the wait.
func (links *Links) probe(ctx context.Context) error {
	err := links.client.Answers(ctx)
	switch {
	case err == nil:
		links.end(ctx)
		links.health.mutex.Lock()
		links.health.probedAt = links.clock.Now()
		links.health.mutex.Unlock()
		return nil
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return err // this server stopping, not Trakt
	case errors.Is(err, ErrAppRefused):
		links.open(ctx, ProblemAppRefused, err)
	default:
		links.open(ctx, ProblemNotAnswering, err)
	}
	return err
}
