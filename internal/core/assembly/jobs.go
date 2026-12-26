// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"context"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/subtitles"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
)

// removedFilePurger deletes the files removed before a time: library.FilePurger.
type removedFilePurger interface {
	PurgeRemovedFiles(ctx context.Context, removedBefore time.Time, forgets ...library.PurgedFilesForget) (int, error)
}

// retiredPlayPurger deletes the plays retired past their keeping: playback.PlayPurger.
type retiredPlayPurger interface {
	PurgeRetiredPlays(ctx context.Context, now time.Time) (int64, error)
}

// credentialPurger deletes the credentials ended past their keeping: auth.Service.
type credentialPurger interface {
	PurgeEndedCredentials(ctx context.Context) (int, error)
}

// jobRunners are the job queue's runners: each kind, its handler, what records a failed job as
// its item's own failure (D231 §4, §10), its retry schedule when it has its own, how many of its
// jobs run at once, and the sweeps that derive its work from persistent.db (D231 §3).
type jobRunners []jobRunner

// jobRunner is one of them.
type jobRunner struct {
	kind          jobs.Kind
	handler       jobs.Handler
	recordFailure jobs.FailureRecorder
	retrySchedule []time.Duration
	concurrency   int
	// derivedBy names the sweeps that queue the kind's work again from persistent.db, or is
	// derivedByAPlay for work a play asks for, which the next play asks for again.
	derivedBy []string
	// assignee, for a kind whose work a node does, is how its jobs given to a node are resolved.
	assignee func(runner nodes.Resolver) nodes.Assignee
	// givenUp says where a job of the kind that gave up is kept: as its item's own failure, by
	// recordFailure, or by nothing, the work's sweep or next play asking again, or the job view
	// showing it. The runners test holds it to recordFailure.
	givenUp givenUpKept
}

// givenUpKept is where a job that gave up is kept.
type givenUpKept int

const (
	// A kind keptByItsItem keeps a job that gave up as its item's own failure (D231 §4, §10).
	keptByItsItem givenUpKept = iota + 1
	// A kind keptByNothing keeps nothing of its item's for a job that gave up: a measurement or a comparison
	// that gave up is asked again by the next sweep (D244 §1, D363 §2, D101), the system videos by
	// their next use (D435 §5), and a job with no item, a backup or the certificate's renewal, is its
	// own failure, which the job view shows (D243 §6, §11).
	keptByNothing
)

// derivedByAPlay names what derives the work a play asks for: a run of chunks, a subtitle's text. It
// needs no sweep, since the next play asks again (D231 §4).
func derivedByAPlay() []string { return []string{"the next play"} }

// derivedByAScanRequest names what derives a scan's work: a scan asked for by an admin, a node's
// hello or the scan schedule's sweep, which a lost scan is asked for again by (D240).
func derivedByAScanRequest() []string { return []string{"the next scan asked for"} }

// runners are the kinds of job the server works, each one at a time, the artwork retry schedule read
// by the caller: one fetch per provider; a node's job is given to its node and answered at once,
// the core holding each node to its slots and devices (D234 §7, D240 §5).
func (services *Services) runners(artworkRetrySchedule []time.Duration) jobRunners {
	return append(jobRunners{
		{
			jobs.KindFetchMetadata, services.matcher.Handle, services.matcher.RecordFailure, nil, 1,
			[]string{
				sweepFirstMatches, sweepRefreshRequests, sweepRechecks, sweepRollingRefresh, sweepPasses, sweepMissing,
				sweepRescans,
			},
			nil,
			keptByItsItem,
		},
		{
			jobs.KindMakeArtworkSizes, services.artwork.Handle, services.artwork.RecordFailure,
			artworkRetrySchedule, 1,
			[]string{sweepPasses},
			services.artwork.Assignee,
			keptByItsItem,
		},
		{
			jobs.KindExtractSubtitle, services.subtitles.HandleExtractSubtitle,
			services.subtitles.RecordExtractSubtitleFailure,
			nil, 1, derivedByAPlay(), services.subtitles.Assignee, keptByItsItem,
		},
		{
			jobs.KindConvertFetchedSubtitle, services.subtitles.HandleConvertFetchedSubtitle,
			services.subtitles.RecordConvertFetchedSubtitleFailure, nil, 1, derivedByAPlay(),
			services.subtitles.Assignee, keptByItsItem,
		},
		{
			// A read-through that gave up keeps nothing, so the next sweep asks again (D244 §1).
			jobs.KindReadThrough, services.ReadThrough.HandleReadThrough, nil, nil, 1,
			[]string{sweepReadThroughs},
			services.ReadThrough.Assignee, keptByNothing,
		},
		{
			// A run that gave up keeps FFmpeg's failure of the bytes, so they are not asked again; one
			// refused or lost keeps the sheets posted, and the next sweep resumes after them.
			jobs.KindTrickplay, services.Trickplay.HandleTrickplay, nil, nil, 1,
			[]string{sweepTrickplays},
			services.Trickplay.Assignee, keptByNothing,
		},
		{
			// A run lost is forgotten, so the next player's ask for its chunks queues another.
			jobs.KindMakeChunks, services.chunks.HandleMakeChunks, services.chunks.RecordMakeChunksFailure, nil, 1,
			derivedByAPlay(), services.chunks.Assignee,
			keptByItsItem,
		},
		{
			jobs.KindScan, services.Scans.HandleScan, services.Scans.RecordScanFailure, nil, 1,
			derivedByAScanRequest(), services.Scans.ScanAssignee,
			keptByItsItem,
		},
		{
			jobs.KindExamine, services.Scans.HandleExamine, services.Scans.RecordExamineFailure, nil, 1,
			derivedByAScanRequest(), services.Scans.ExamineAssignee,
			keptByItsItem,
		},
		{
			// A whole read that gave up keeps nothing, so the next sweep asks again (D363 §2).
			jobs.KindHashWholeFile, services.copies.HandleHashWhole, nil, nil, 1,
			[]string{sweepCopies},
			services.copies.Assignee, keptByNothing,
		},
		{
			// A comparison that gave up keeps nothing, so the next sweep asks again (D101).
			jobs.KindFindRepeats, services.repeats.HandleFindRepeats, nil, nil, 1,
			[]string{sweepRepeats},
			services.repeats.Assignee, keptByNothing,
		},
	}, append(services.fieldRunners(), services.wholeServerRunners()...)...)
}

// fieldRunners are the kinds of job that find a picture's fields: a play's sample (D676) and the
// background look at the pixels (D721), both given to the node that holds the file; and the probe read
// again from the output kept of it (D868 §2), given there too.
func (services *Services) fieldRunners() jobRunners {
	return jobRunners{
		{
			// A sample that gave up keeps nothing: the play asked once, and the scan samples too (D676 §3).
			jobs.KindSampleFields, services.fieldSamples.HandleSampleFields, nil, nil, 1,
			derivedByAPlay(), services.fieldSamples.Assignee,
			keptByNothing,
		},
		{
			// A look that ended, found something or failed, is kept by its bytes in cache.db, so the
			// next sweep leaves them out; one refused or lost keeps nothing, and the next sweep asks
			// again (D721).
			jobs.KindLookAtFields, services.fieldSamples.HandleLookAtFields, nil, nil, 1,
			[]string{sweepFieldLooks},
			services.fieldSamples.Assignee,
			keptByNothing,
		},
		{
			// A probe read again that gave up keeps nothing: the file keeps the probe it had, and the
			// next start's sweep of older probes asks again (D868 §2).
			jobs.KindReadProbe, services.probeReads.HandleReadProbe, nil, nil, 1,
			[]string{sweepOlderProbes, sweepProbeOutputs},
			services.probeReads.Assignee,
			keptByNothing,
		},
	}
}

// wholeServerRunners are the kinds of job that name no target, the server's own: none has an item
// to keep a failure as, so each keeps nothing (D243 §6, §11).
func (services *Services) wholeServerRunners() jobRunners {
	return jobRunners{
		{
			// A make that gave up keeps nothing: the next use of a video not there asks again (D435 §5).
			jobs.KindMakeSystemVideos, services.systemVideos.HandleMakeSystemVideos, nil, nil, 1,
			derivedByAPlay(), services.systemVideos.Assignee, keptByNothing,
		},
		{
			jobs.KindBackup, services.backups.HandleBackup, nil, nil, 1,
			[]string{sweepScheduledBackup},
			nil,
			keptByNothing,
		},
		{
			jobs.KindRenewCertificate, services.renewCertificate, nil, nil, 1,
			[]string{sweepCertificate},
			nil,
			keptByNothing,
		},
	}
}

// KindRunner is one runner of the job queue's, of its kind, which the composition root runs on its
// ticker.
type KindRunner struct {
	Kind   jobs.Kind
	Runner *jobs.Runner
}

// KindRunners are the runners the queue is worked by: each kind's, one for each of its jobs that may
// run at once, the artwork retry schedule read by the caller. A node's word on a job given to it is
// taken by a runner of its kind, as its handler's answer, which the exchanges are given here.
func (services *Services) KindRunners(artworkRetrySchedule []time.Duration) []KindRunner {
	var running []KindRunner
	for _, runnerSpec := range services.runners(artworkRetrySchedule) {
		if runnerSpec.assignee != nil {
			services.Exchanges.Handle(runnerSpec.kind, runnerSpec.assignee(services.newRunner(runnerSpec)))
		}
		for range runnerSpec.concurrency {
			running = append(running, KindRunner{Kind: runnerSpec.kind, Runner: services.newRunner(runnerSpec)})
		}
	}
	return running
}

// newRunner is a runner of one kind, with its retry schedule and the recording of its failures.
func (services *Services) newRunner(runnerSpec jobRunner) *jobs.Runner {
	runner := services.Queue.NewRunner(runnerSpec.kind, runnerSpec.handler)
	if runnerSpec.retrySchedule != nil {
		runner.WithRetrySchedule(runnerSpec.retrySchedule)
	}
	if runnerSpec.recordFailure != nil {
		runner.WithFailureRecorder(runnerSpec.recordFailure)
	}
	return runner
}

// The sweeps, by what they derive (D231 §3): the first match of each film and series with no
// answer yet; the refreshes people asked for that no fetch has answered; the matches an admin's
// rescans owe, each listed once its scan is over (D357); the one recheck of each
// image its source said was missing (D213 §1); the refresh of each item whose data is due (D213
// §3); every library identified again from persistent.db, each item's season listings and images
// owed from what the pass reports, as after a scan (D209 §3, D212); and the measurement of each
// video through whose bytes lack their loudness or their picture's timeline (D226 §2, D247 §10); and
// each file an older probe read, read again (D535 §2).
const (
	sweepFirstMatches         = "first matches"
	sweepMissing              = "what should have been fetched"
	sweepReconsidered         = "ambiguous matches reconsidered"
	sweepNotFoundAgain        = "titles not found searched again"
	sweepRefreshRequests      = "refreshes people asked for"
	sweepRescans              = "rescans"
	sweepRechecks             = "rechecks of missing images"
	sweepRollingRefresh       = "rolling refresh"
	sweepPasses               = "identification passes"
	sweepOwedPasses           = "identification passes owed"
	sweepReadThroughs         = "read-throughs"
	sweepTrickplays           = "the scrub bar's pictures"
	sweepFieldLooks           = "pictures looked at for woven fields"
	sweepOldTrickplays        = "scrub bar pictures of removed files"
	sweepCopies               = "copies found at a second place"
	sweepRepeats              = "seasons' intros and credits"
	sweepScheduledBackup      = "the scheduled backup"
	sweepCertificate          = "the certificate's renewal"
	sweepScheduledScans       = "the scheduled scans"
	sweepUnavailableRoots     = "the unavailable roots scanned again"
	sweepScanFollowUps        = "the follow-ups of scans that left files for later"
	sweepInvariants           = "the database's invariants"
	sweepEndedCredentials     = "ended credentials past their keeping" //nolint:gosec // G101: a sweep's name
	sweepRemovedFiles         = "removed files past their keeping"
	sweepRetiredPlays         = "plays retired past their keeping"
	sweepLostArtwork          = "images the art directory lost"
	sweepOlderProbes          = "files an older probe read"
	sweepProbeOutputs         = "files keeping no output ffprobe wrote"
	sweepParkedWhileConnected = "work parked on a connected node"
)

// scheduledScansCheckEvery is how often the scan schedule's sweep asks whether a root is due its
// scan: a bound on how late one starts, against intervals of hours, and a read of persistent.db's
// roots, nothing more.
const scheduledScansCheckEvery = 15 * time.Minute

// parkedWhileConnectedCheckEvery is how often the safety net looks for work parked on a connected
// node (nodeSweeps).
const parkedWhileConnectedCheckEvery = time.Minute

// scanFollowUpsCheckEvery is how often the sweep asks for the follow-ups scans are owed (D669): a
// bound on how late one starts, against its first half minute, and a look at what the core holds in
// memory, nothing more.
const scanFollowUpsCheckEvery = 10 * time.Second

// lostArtworkCheckEvery is how often the art directory is listed again for the images it lost while
// the core runs (D510 §2): hourly, as the derived work is, so a folder cleared or a disk swapped is
// made good within the hour; a listing of the directory and a read of the stored images' hashes,
// nothing more. A lookup that finds one gone retires it at once (D510 §1).
const lostArtworkCheckEvery = time.Hour

// purgeEndedCredentials is the ended credentials' sweep: it queues no work, and deletes those past
// their keeping.
func purgeEndedCredentials(purger credentialPurger) func(ctx context.Context) (int, error) {
	return func(ctx context.Context) (int, error) {
		if _, err := purger.PurgeEndedCredentials(ctx); err != nil {
			return 0, fmt.Errorf("purge ended credentials: %w", err)
		}
		return 0, nil
	}
}

// purgeRemovedFiles is the removed files' sweep: it queues no work, and deletes those removed more
// than removedFilesKeptDays ago, keeping what was watched of them on their versions and
// forgetting what each person chose in them and the subtitles fetched for them.
func purgeRemovedFiles(
	purger removedFilePurger, config *settings.Service, now clock.Clock,
) func(ctx context.Context) (int, error) {
	return func(ctx context.Context) (int, error) {
		kept, err := config.Duration(ctx, settings.RemovedFilesKeptDays)
		if err != nil {
			return 0, fmt.Errorf("read removedFilesKeptDays: %w", err)
		}
		_, err = purger.PurgeRemovedFiles(ctx, now.Now().Add(-kept),
			playback.FoldWatchingOfPurgedFiles, preferences.ForgetPreferencesOfPurgedFiles,
			subtitles.ForgetSubtitlesOfPurgedFiles)
		if err != nil {
			return 0, fmt.Errorf("purge removed files: %w", err)
		}
		return 0, nil
	}
}

// purgeRetiredPlays is the retired plays' sweep: it queues no work, and deletes the plays retired as
// unwatched or gone more than playback.RetiredPlaysKeptFor ago by now, keeping the superseded (D622
// settled list).
func purgeRetiredPlays(purger retiredPlayPurger, now clock.Clock) func(ctx context.Context) (int, error) {
	return func(ctx context.Context) (int, error) {
		if _, err := purger.PurgeRetiredPlays(ctx, now.Now()); err != nil {
			return 0, fmt.Errorf("purge retired plays: %w", err)
		}
		return 0, nil
	}
}

// invariantChecker checks persistent.db's invariants: store.Database.
type invariantChecker interface {
	CheckInvariants(ctx context.Context) ([]store.Violation, error)
}

// checkInvariants is the invariants' sweep: it queues no work, and logs each invariant the data no
// longer keeps as an error, with the first rows it fails at, so a fault that writes what no healthy
// server holds is named the day it starts (D303, M7): the owner's NAS gathered 80,246 empty titles
// under one series, found only when its page took 45 seconds to draw.
func checkInvariants(checker invariantChecker, logger *slog.Logger) func(ctx context.Context) (int, error) {
	return func(ctx context.Context) (int, error) {
		violations, err := checker.CheckInvariants(ctx)
		if err != nil {
			return 0, fmt.Errorf("check the database's invariants: %w", err)
		}
		for _, violation := range violations {
			logger.ErrorContext(ctx,
				"the database breaks one of its invariants: a fault wrote what no healthy server holds",
				slogx.EventKey, "databaseInvariantBroken",
				"invariant", violation.Invariant, "rows", violation.Rows)
		}
		return 0, nil
	}
}

// certificateCheckEvery is how often the certificate's sweep asks whether a renewal is due: daily,
// against a month's margin before it expires (D243 §6).
const certificateCheckEvery = 24 * time.Hour

// renewCertificate runs a renewal; a server with no public name and no discovery has none to renew.
func (services *Services) renewCertificate(ctx context.Context, job jobs.Job) error {
	if services.Certificates == nil {
		return jobs.MarkPermanent(ErrNoPublicName)
	}
	return services.Certificates.HandleRenew(ctx, job)
}

// queueCertificateRenewal asks for a renewal when one is due; none for a server with no public name.
func (services *Services) queueCertificateRenewal(ctx context.Context) (int, error) {
	if services.Certificates == nil {
		return 0, nil
	}
	return services.Certificates.QueueRenewal(ctx)
}

// scheduledBackupCheckEvery is how often the scheduled backup's sweep asks whether it is due, so an
// hourly backup comes within five minutes of its hour; a look at the backup directory, nothing
// more (D305 §2).
const scheduledBackupCheckEvery = 5 * time.Minute

// askForTheFFmpegSweeps has a node's new FFmpeg, once it forgot the failures FFmpeg made of the
// node's files, ask for the sweeps that make each again: the read-throughs, which measure loudness
// and read the picture timeline, the seasons' repeats and the scrub bar's pictures (D535 §9). A
// subtitle's text is made again when a play next wants it.
func askForTheFFmpegSweeps(sweeps sweepRequester) func() {
	return func() { sweeps.RequestSweeps(sweepReadThroughs, sweepRepeats, sweepTrickplays) }
}

// sweepsAfterAPass are the sweeps an identification pass asks for: every one but the pass's own.
func sweepsAfterAPass() []string {
	return []string{
		sweepFirstMatches, sweepRefreshRequests, sweepRechecks, sweepRollingRefresh, sweepReadThroughs, sweepRescans,
		sweepCopies, sweepRepeats, sweepOlderProbes, sweepTrickplays, sweepFieldLooks, sweepProbeOutputs,
	}
}

// AddSweeps gives the queue every sweep that derives the server's work from persistent.db (D231 §3),
// which it runs at start, on their timers, after each pass and when a destination comes back.
func (services *Services) AddSweeps(logger *slog.Logger) {
	for _, sweep := range services.sweeps(logger) {
		services.Queue.AddSweep(sweep)
	}
}

// sweeps are every sweep that derives the server's work from persistent.db (D231 §3), each queuing
// what the library's state implies of one kind's work, as its name says.
func (services *Services) sweeps(logger *slog.Logger) []jobs.Sweep {
	// The sweeps that derive first matches, the refreshes people asked for, rechecks and the
	// identification passes run as derivedWorkSweepEverySeconds says, besides at start, after
	// each pass and when a destination comes back (D231 §3).
	every := func(key settings.Key) func(ctx context.Context) time.Duration {
		return func(ctx context.Context) time.Duration {
			return settings.DurationOrStarting(ctx, services.settings, key, logger)
		}
	}
	derivedWorkEvery := every(settings.DerivedWorkSweepEverySeconds)
	return append([]jobs.Sweep{
		// Before the first matches, which queue what it returns to them.
		{Name: sweepReconsidered, Derive: services.matcher.ReconsiderAmbiguous, Every: derivedWorkEvery},
		// A few at a time, under search rules newer than they were found to match nothing under (D513 §5).
		{Name: sweepNotFoundAgain, Derive: services.matcher.SearchNotFoundAgain, Every: derivedWorkEvery},
		{Name: sweepFirstMatches, Derive: services.refresher.QueueFirstMatches, Every: derivedWorkEvery},
		{Name: sweepRefreshRequests, Derive: services.refresher.QueueRequested, Every: derivedWorkEvery},
		// An admin's rescans: each listed once its scan is over, its matches queued (D357).
		{Name: sweepRescans, Derive: services.rescans.Advance, Every: derivedWorkEvery},
		// A few files at a time, while no scan runs, each scan's end asking for the next (D535 §2).
		{Name: sweepOlderProbes, Derive: services.API.Libraries.ReadAgainOlderProbes, Every: derivedWorkEvery},
		// A little at a time, hourly and at start, never after each pass (D335 §3).
		{Name: sweepMissing, Derive: services.refresher.QueueMissing, Every: derivedWorkEvery},
		{
			Name: sweepRechecks, Every: derivedWorkEvery,
			Derive: func(ctx context.Context) (int, error) {
				due, err := services.artwork.DueRechecks(ctx)
				if err != nil {
					return 0, err
				}
				return services.refresher.QueueRechecks(ctx, due)
			},
		},
		{
			Name: sweepRollingRefresh, Derive: services.refresher.Sweep,
			Every: every(settings.MetadataRefreshCheckEveryHours),
		},
		// Before the passes, which make again what it retires (D510 §2).
		{
			Name: sweepLostArtwork, Derive: services.artwork.SweepLost,
			Every: func(context.Context) time.Duration { return lostArtworkCheckEvery },
		},
		{Name: sweepPasses, Derive: services.pass.IdentifyAll, Every: derivedWorkEvery},
		// The passes a match or a refresh left owed, one per library however many asked (D303, DL14).
		{Name: sweepOwedPasses, Derive: services.pass.IdentifyOwed, Every: derivedWorkEvery},
		{
			Name: sweepCertificate, Derive: services.queueCertificateRenewal,
			Every: func(context.Context) time.Duration { return certificateCheckEvery },
		},
		{
			Name: sweepScheduledBackup, Derive: services.backups.QueueScheduled,
			Every: func(context.Context) time.Duration { return scheduledBackupCheckEvery },
		},
		{
			Name: sweepScheduledScans, Derive: services.scanSchedule.QueueDue,
			Every: func(context.Context) time.Duration { return scheduledScansCheckEvery },
		},
		{
			Name: sweepUnavailableRoots, Derive: services.scanSchedule.RescanUnavailable,
			Every: every(settings.UnavailableRootRescanSeconds),
		},
		{
			Name: sweepScanFollowUps, Derive: services.Scans.RequestFollowUps,
			Every: func(context.Context) time.Duration { return scanFollowUpsCheckEvery },
		},
		{
			Name:   sweepRemovedFiles,
			Derive: purgeRemovedFiles(services.removedFiles, services.settings, services.clock),
			Every:  every(settings.RetentionSweepEveryHours),
		},
		{
			Name: sweepInvariants, Derive: checkInvariants(services.invariants, logger),
			Every: every(settings.InvariantsCheckEveryHours),
		},
		{
			Name: sweepReadThroughs, Derive: services.ReadThrough.QueueReadThroughs,
			Every: every(settings.ReadThroughSweepEveryHours),
		},
		// The copies a scan found are settled after the pass that follows it, and hourly with the
		// read-throughs, which read whole files too (D363 §2).
		{Name: sweepCopies, Derive: services.copies.QueueCopyChecks, Every: every(settings.ReadThroughSweepEveryHours)},
		// A season's videos not measured yet are compared after the pass that files them, and hourly
		// (D101).
		{Name: sweepRepeats, Derive: services.repeats.QueueRepeats, Every: derivedWorkEvery},
	}, slices.Concat(services.trickplaySweeps(every), services.endedSweeps(every), services.nodeSweeps())...)
}

// nodeSweeps are, each parkedWhileConnectedCheckEvery, the safety net for work parked on a node that is connected,
// which no signal answered (core-node-handoff-2026-12-08, Option C step 3); none when a test faked
// the node channel.
func (services *Services) nodeSweeps() []jobs.Sweep {
	if services.NodeChannel == nil {
		return nil
	}
	return []jobs.Sweep{{
		Name: sweepParkedWhileConnected,
		Derive: func(ctx context.Context) (int, error) {
			services.NodeChannel.UnparkParkedWhileConnected(ctx, services.Queue.ParkedDestinations())
			return 0, nil // it brings work back, and queues none
		},
		Every: func(context.Context) time.Duration { return parkedWhileConnectedCheckEvery },
	}}
}

// endedSweeps delete what ended past its keeping: credentials, and plays retired as unwatched or
// gone (D622 settled list).
func (services *Services) endedSweeps(every func(settings.Key) func(ctx context.Context) time.Duration) []jobs.Sweep {
	return []jobs.Sweep{
		{
			Name: sweepEndedCredentials, Derive: purgeEndedCredentials(services.credentials),
			Every: every(settings.RetentionSweepEveryHours),
		},
		{
			Name: sweepRetiredPlays, Derive: purgeRetiredPlays(services.retiredPlays, services.clock),
			Every: every(settings.RetentionSweepEveryHours),
		},
	}
}

// trickplaySweeps are every video's scrub-bar pictures, in the background behind every cheaper pass,
// hourly with the read-throughs, which read whole files too (trickplay.md section 4); and the
// forgetting of those of files gone, with the removed files' purge.
func (services *Services) trickplaySweeps(
	every func(settings.Key) func(ctx context.Context) time.Duration,
) []jobs.Sweep {
	return []jobs.Sweep{
		{
			Name: sweepTrickplays, Derive: services.Trickplay.QueueTrickplays,
			Every: every(settings.ReadThroughSweepEveryHours),
		},
		{
			// The looks at pictures coded progressive for woven fields (D721), as often.
			Name: sweepFieldLooks, Derive: services.fieldSamples.QueueLooks,
			Every: every(settings.ReadThroughSweepEveryHours),
		},
		{
			// The slow pass at idle keeping the output ffprobe wrote of each file probed before it was
			// kept (D868 §3), as often: the node reads each idle, never while anything plays.
			Name: sweepProbeOutputs, Derive: services.probeReads.QueueProbeOutputs,
			Every: every(settings.ReadThroughSweepEveryHours),
		},
		{
			Name: sweepOldTrickplays, Derive: services.Trickplay.ForgetTheRemoved,
			Every: every(settings.RetentionSweepEveryHours),
		},
	}
}
