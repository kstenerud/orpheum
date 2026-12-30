// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"time"

	"github.com/kstenerud/orpheum/internal/core/artwork"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/resourceuse"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// raiseInterestEvery is how often the work of interest is raised and released: a bound on how late
// a page opened raises its work, short against a person's look of tens of seconds; a few cache.db
// writes a tick, for the few films people play and look at.
const raiseInterestEvery = 5 * time.Second

// settingReader reads a length-of-time setting: settings.Service.
type settingReader interface {
	Duration(ctx context.Context, key settings.Key) (time.Duration, error)
}

// lengthOrStarting is a loop's wait, read afresh each time so a change takes effect at the next
// one; when it cannot be read, the loop goes on at the setting's starting value and says so.
func lengthOrStarting(ctx context.Context, config settingReader, key settings.Key, logger *slog.Logger) time.Duration {
	return settings.DurationOrStarting(ctx, config, key, logger)
}

// startBackgroundLoops starts a runner for every kind of job, the sweeps that derive their work
// (at start, on their timers, after each pass and when a destination comes back, D231 §3), and
// the artwork cache's upkeep. They run until the returned stop is called.
func startBackgroundLoops(ctx context.Context, opened openedServices, logger *slog.Logger) (stop func(), err error) {
	core := opened.core
	artworkRetrySchedule, err := artwork.RetrySchedule(ctx, opened.settings)
	if err != nil {
		return nil, err
	}
	if err := core.Exchanges.Load(ctx); err != nil {
		return nil, err
	}
	if err := core.Scans.Resume(ctx); err != nil {
		return nil, err
	}
	joinQueueToExchanges(core.Queue, core.Exchanges)
	loopsContext, cancel := context.WithCancel(ctx)
	loops := &neededLoops{ctx: loopsContext, logger: logger, clock: clock.System{}}
	for _, running := range core.KindRunners(artworkRetrySchedule) {
		// A runner looks for due jobs each second, and at once when the queue wakes it (a new job, an
		// unparked destination), so the tick only catches a retry coming due.
		name := "jobRunner " + string(running.Kind)
		loops.start(name, everyTick(time.Second, func(ctx context.Context, tick <-chan time.Time) {
			if err := running.Runner.Run(ctx, tick); err != nil {
				logger.ErrorContext(ctx, "a job queue stopped",
					slogx.EventKey, "jobQueueStopped", "kind", string(running.Kind), "err", err)
			}
		}))
	}
	// A node lists the work it holds at each of its status ticks, renewing each attempt's lease; a
	// lapsed lease is looked for every silenceCheckEvery.
	loops.start("nodeLeases", everyTick(silenceCheckEvery, core.Exchanges.Watch))
	core.AddSweeps(logger)
	loops.start("sweeps", core.Queue.Sweeping)
	loops.start("demoteUnwanted", everyTick(demoteUnwantedEvery, func(ctx context.Context, tick <-chan time.Time) {
		demoteUnwanted(ctx, core.Queue, core.Exchanges, tick, logger)
	}))
	if core.Interest != nil {
		loops.start("raiseInterest", everyTick(raiseInterestEvery, core.Interest.Run))
	}
	if core.API.Trakt != nil {
		// A started Trakt link is polled at Trakt's interval and a link refreshed near its expiry; the
		// tick only looks for what is due (D610).
		loops.start("trakt", everyTick(time.Second, core.API.Trakt.Run))
	}
	loops.start("pruneFinished", everyTick(pruneFinishedEvery, func(ctx context.Context, tick <-chan time.Time) {
		pruneFinished(ctx, core.Queue, tick, logger)
	}))
	startUpkeep(opened, loops, logger)
	loops.start("discovery", opened.discovery.Run)
	loops.start("portMapping", opened.portMapping.Run)
	return func() { cancel(); loops.group.Wait() }, nil
}

// neededLoops are the loops the core needs while it runs: each restarted after a panic, after a
// growing wait, called afresh so its ticker and the state it builds are new (guard.Loop).
type neededLoops struct {
	ctx    context.Context //nolint:containedctx // the loops' one lifetime, which each loop is started in
	logger *slog.Logger
	clock  guard.Clock // the system's, or a test's
	group  guard.Group
}

// start starts the loop named name, guarded.
func (loops *neededLoops) start(name string, loop func(context.Context)) {
	loops.group.Loop(loops.ctx, loops.logger, loops.clock, name, loop)
}

// everyTick is a loop given a ticker of its own at every, made each time the loop starts and stopped
// as it returns, so a restarted loop never shares its ticker with the one that panicked.
func everyTick(every time.Duration, loop func(context.Context, <-chan time.Time)) func(context.Context) {
	return func(ctx context.Context) {
		ticker := time.NewTicker(every)
		defer ticker.Stop()
		loop(ctx, ticker.C)
	}
}

// startUpkeep starts, on loops, the loops that keep things tidy until ctx ends: the artwork
// cache's ceiling, the sessions' remembered uses written in batches (D303 §4), who is asking read
// again within a second of a write from outside the server (D893 §1), the players' share of
// the server's upload (D286 §5), Watch Together's links and sessions past their lifetimes (D346),
// the casts whose castee is silent for together.CastSilentAfter (D555 §3), the
// record of what the core and each node use of their machines, each minute (internal/core/resourceuse;
// a minute's ticker no test waits out, VQ257), and the problem reports past their 60 days, deleted as
// the core starts and each hour after (D524 §4).
func startUpkeep(opened openedServices, loops *neededLoops, logger *slog.Logger) {
	dependencies := opened.core.API
	loops.start("artworkCacheUpkeep", func(ctx context.Context) {
		maintainArtworkCache(ctx, dependencies.Artwork, opened.settings, logger)
	})
	loops.start("sessionUses", func(ctx context.Context) {
		writeSessionUses(ctx, dependencies.Auth, opened.settings, logger)
	})
	loops.start("outsideWrites", everyTick(auth.OutsideWritesEvery, func(ctx context.Context, tick <-chan time.Time) {
		dependencies.Auth.FollowOutsideWrites(ctx, tick, logger)
	}))
	loops.start("uploadLog", everyTick(uploadLogEvery, func(ctx context.Context, tick <-chan time.Time) {
		dependencies.Playback.WatchUpload(ctx, tick, logger)
	}))
	loops.start("uploadShare", everyTick(uploadKeptEvery, func(ctx context.Context, tick <-chan time.Time) {
		dependencies.Playback.KeepUnderShare(ctx, tick, logger)
	}))
	loops.start("togetherLifetimes", everyTick(togetherStaleEvery, func(ctx context.Context, tick <-chan time.Time) {
		endStaleTogether(ctx, dependencies.Together, opened.settings, tick, logger)
	}))
	loops.start("castsGone", everyTick(castsGoneEvery, func(ctx context.Context, tick <-chan time.Time) {
		endGoneCasts(ctx, dependencies.Live, dependencies.Together, dependencies.Auth, tick, logger)
	}))
	loops.start("resourceUse", everyTick(resourceuse.Every, dependencies.ResourceUse.Run))
	loops.start("problemReportsExpire", everyTick(problemReportsExpireEvery, dependencies.ProblemReports.Expiring))
}

// problemReportsExpireEvery is how often the problem reports past their 60 days are deleted
// (D524 §4): a report listed or downloaded past them is hidden already, so an hour late costs nothing.
const problemReportsExpireEvery = time.Hour

// uploadLogEvery is how often what the server's players need of its upload is logged while anyone
// plays: the chunks' speed window, over which a few chunks of each playback arrive (D286 §5).
const uploadLogEvery = 20 * time.Second

// uploadKeptEvery is how often the server's players' qualities are lowered or raised to keep within
// its upload: about a chunk's time, so a player told at its next chunk has moved before the next look
// (D286 §5).
const uploadKeptEvery = 5 * time.Second

// silenceCheckEvery is how often the work given to nodes is looked at for a lapsed lease: a bound on
// how late a silence is noticed, against a lease of thirty seconds or more (internal/core/nodes
// leaseFor); a look reads memory alone.
const silenceCheckEvery = time.Second

// demoteUnwantedEvery is how often the jobs no person waits for any more are looked for: a bound
// on how late, past its "wanted until", play-driven work falls to background priority. It is half
// playPriorityKeptSeconds' shortest, so even at that a job is demoted at most half its keeping
// late; one cache.db query a tick, which finds nothing most of the time.
const demoteUnwantedEvery = 5 * time.Second

// demoteUnwanted gives the jobs no person waits for any more background priority at each tick, and
// tells the node holding each one given to it (D234 §3, S87), until ctx ends.
func demoteUnwanted(
	ctx context.Context, queue *jobs.Queue, exchanges *nodes.Exchanges, tick <-chan time.Time, logger *slog.Logger,
) {
	var failing slogx.Failing // said once a minute while it lasts, not every 5 s (the audit of 2026-10-25, C12)
	for {
		var tickedAt time.Time
		select {
		case <-ctx.Done():
			return
		case tickedAt = <-tick:
		}
		demoted, err := queue.DemoteUnwanted(ctx)
		if err != nil {
			if isSaid, lasting := failing.Fail(tickedAt); isSaid {
				logger.WarnContext(ctx, "could not demote the jobs no one waits for; trying again",
					append([]any{"err", err, slogx.EventKey, "demoteFailed"}, lasting...)...)
			}
			continue
		}
		if isEnded, lasted := failing.Succeed(tickedAt); isEnded {
			logger.InfoContext(ctx, "the jobs no one waits for are demoted again",
				append([]any{slogx.EventKey, "waitlessJobsDemoteRecovered"}, lasted...)...)
		}
		for _, job := range demoted {
			if job.IsAssigned {
				exchanges.Reprioritize(ctx, job.ID, jobs.PriorityShownInterest)
			}
		}
		if len(demoted) > 0 {
			logger.InfoContext(ctx, "jobs no one waits for any more fell to the shown-interest priority",
				slogx.EventKey, "waitlessJobsDemoted",
				"jobCount", len(demoted))
		}
	}
}

// pruneFinishedEvery is how often the jobs that ended long enough ago are forgotten: hours against a
// month's keeping (finishedJobsKeptDays).
const pruneFinishedEvery = time.Hour

// pruneFinished forgets, at each tick, the jobs that ended longer ago than finishedJobsKeptDays
// (D233 §8), until ctx ends.
func pruneFinished(ctx context.Context, queue *jobs.Queue, tick <-chan time.Time, logger *slog.Logger) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick:
		}
		pruned, err := queue.PruneFinished(ctx)
		if err != nil {
			logger.WarnContext(ctx, "could not forget the jobs that ended; trying again",
				slogx.EventKey, "endedJobsForgetFailed", "err", err)
			continue
		}
		if pruned > 0 {
			logger.InfoContext(ctx, "forgot the jobs that ended long ago",
				slogx.EventKey, "endedJobsForgotten", "jobCount", pruned)
		}
	}
}

// joinQueueToExchanges has the queue tell the exchanges with the nodes what it settles of a job whose
// work a node holds (cancelled, overdue, given up for its losses), and say in its view where each
// node last said its work is.
func joinQueueToExchanges(queue *jobs.Queue, exchanges *nodes.Exchanges) {
	queue.OnCancel(exchanges.Cancelled)
	queue.OnOverdue(exchanges.Overdue)
	queue.OnLossesGivenUp(exchanges.LossesGivenUp)
	queue.SetReportedProgress(reportedProgressOf(exchanges))
}

// reportedProgressOf has the job view say where the node holding each assigned job's work last said it is
// (D240 §6).
func reportedProgressOf(exchanges *nodes.Exchanges) jobs.ReportedProgress {
	return func(jobID int64) (string, bool) {
		word, isSaid := exchanges.ReportedProgressOf(jobID)
		return string(word), isSaid
	}
}
