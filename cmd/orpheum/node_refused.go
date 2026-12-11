// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/node/agent"
	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/node/speedtrial"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/pkg/guard"
)

const (
	// The wait after its start before a node tries again the trials its card refused an encode session,
	// its sessions all open (D668): long enough for a run of another program to end.
	firstRefusedTrialWait = time.Minute
	// The longest a node waits between its tries of a refused trial, the wait doubling from the first:
	// a card busy for hours is tried four times an hour, each try one short FFmpeg run (D668).
	longestRefusedTrialWait = 15 * time.Minute
)

// refusedTrials are what a node tries its refused trials again with (encode.TryRefusedAgain): the
// machine they run on, the folder NVENC's kernels are kept in, how a candidate is measured, and the
// node's encode speed measure, which the card may have refused a session as it did a trial; nil where
// none is owed.
type refusedTrials struct {
	runner      encode.TrialRunner
	kernelCache string
	measure     encode.Measure
	speed       refusedSpeed
}

// refusedSpeed is a node's encode speed measure the card refused an encode session, its sessions all
// open, tried again as a refused trial is (D668).
type refusedSpeed interface {
	// isRefused is whether the speed measure is still owed: refused when last tried.
	isRefused() bool
	// measureAgain measures the node's encode speed again, on its encoder now, and has the node take
	// the answer.
	measureAgain(ctx context.Context)
}

// tryRefusedAgain tries again, on nodeClock, each trial of choice the card refused an encode session
// (encode.TryRefusedAgain), and the node's encode speed measure where the card refused it one
// (trials.speed), first after firstRefusedTrialWait and then after a wait doubling up to
// longestRefusedTrialWait, until every one has a real answer: working, or failing for a reason of its
// own (D668). Each try in which a trial was answered hands take the choice made again; the speed is
// measured again on a try that tried no trial, so that it is measured on the encoder chosen. It
// returns once none is refused, or ctx ends.
func tryRefusedAgain(
	ctx context.Context, trials refusedTrials, choice encode.Choice, nodeClock clock.Clock,
	take func(encode.Choice),
) {
	wait := firstRefusedTrialWait
	for choice.IsAnyRefused() || trials.isSpeedRefused() {
		if nodeClock.Sleep(ctx, wait) != nil {
			return
		}
		wait = min(2*wait, longestRefusedTrialWait)
		if !choice.IsAnyRefused() {
			trials.speed.measureAgain(ctx)
			continue
		}
		again := encode.TryRefusedAgain(ctx, trials.runner, choice, trials.kernelCache, trials.measure)
		if ctx.Err() != nil {
			return
		}
		if refusedCount(again) < refusedCount(choice) {
			take(again)
		}
		choice = again
	}
}

// isSpeedRefused is whether the node's encode speed measure is owed, the card having refused it a
// session.
func (trials refusedTrials) isSpeedRefused() bool {
	return trials.speed != nil && trials.speed.isRefused()
}

// refusedCount is how many of choice's trials the card refused an encode session.
func refusedCount(choice encode.Choice) int {
	count := 0
	for _, trial := range choice.Trials {
		if trial.IsSessionRefused {
			count++
		}
	}
	return count
}

// choiceRetaker is what a node's encoder chosen again, once a trial its card refused a session was
// tried again, changes (D668): the chunk maker's encoder, the speed trials, how fast the node
// encodes, and the hardware its hello says.
type choiceRetaker struct {
	config    Config
	runner    *execx.Runner
	hello     nodeproto.Hello
	detected  nodeCapabilities
	directory preparedDirectory
	node      *agent.Agent
	logger    *slog.Logger
}

// startTryingRefusedAgain starts, where the node's start found a trial or its speed measure its card
// refused an encode session, trying it again in the background until it has a real answer
// (tryRefusedAgain), and returns what stops that and waits for it to end.
func startTryingRefusedAgain(ctx context.Context, retaker *choiceRetaker, settings encoderSettings) func() {
	choice := retaker.detected.encoderChoice
	if !choice.IsAnyRefused() && !retaker.isRefused() {
		return func() {}
	}
	ctx, cancel := context.WithCancel(ctx)
	measure := speedtrial.MeasureForChoice(retaker.runner, settings.clipsDir, settings.clock)
	kernelCache, _ := kernelCacheMade(settings.kernelCache) //nolint:errcheck // the start's choice warned of it
	var going guard.Group
	going.Go(ctx, retaker.logger, "refusedEncoderRetry", func() {
		trials := refusedTrials{runner: retaker.runner, kernelCache: kernelCache, measure: measure, speed: retaker}
		tryRefusedAgain(ctx, trials, choice, settings.clock,
			func(again encode.Choice) { retaker.take(ctx, again) })
	})
	return func() {
		cancel()
		going.Wait()
	}
}

// take has the node use choice, its encoder chosen again (D668): its probes logged as a start's are,
// and the choice at INFO; a changed encoder taken by the chunk maker for the runs that start from now
// and by the speed trials, and its speed measured, as is a speed the card refused a measure; and the
// node's hello said again with it, so the core and the System page have the answer.
func (retaker *choiceRetaker) take(ctx context.Context, choice encode.Choice) {
	if choice.IsMeasured {
		logEncodersMeasured(ctx, choice, retaker.logger)
	}
	logProbes(ctx, choice, retaker.logger)
	retaker.logger.InfoContext(ctx, "this node chose its encoder again, a trial its card refused a session "+
		"at its start now answered",
		slogx.EventKey, "nodeEncoderChosenAgain", "chosenEncoder", choice.Chosen.Encoder,
		"chosenCard", choice.Chosen.Card, "usable", choice.Usable(),
		"hasKernelCache", choice.Chosen.KernelCache != "", "isMeasured", choice.IsMeasured)
	previous := retaker.detected.encoderChoice.Chosen
	retaker.detected.encoderChoice = choice
	if choice.Chosen != previous {
		retaker.takeEncoding(ctx, choice.Chosen)
	}
	if choice.Chosen != previous || retaker.isRefused() {
		retaker.measureSpeed(ctx)
	}
	retaker.node.TakeHardware(hardwareReport(retaker.detected), capabilityNames(choice.Usable()))
}

// measureSpeed measures the node's encode speed on its encoder now (measureEncodeSpeed), kept with
// whether the card refused the measure a session.
func (retaker *choiceRetaker) measureSpeed(ctx context.Context) {
	retaker.detected.encodeSpeedPercent, retaker.detected.isEncodeSpeedRefused = measureEncodeSpeed(
		ctx, retaker.runner, retaker.detected.encoderChoice.Chosen, retaker.logger)
}

// isRefused is whether the node's encode speed measure is owed, the card having refused it a session
// (refusedSpeed).
func (retaker *choiceRetaker) isRefused() bool { return retaker.detected.isEncodeSpeedRefused }

// measureAgain measures the node's encode speed again, the card having refused it a session, and
// where it is answered says the node's hello again with it, so the core and the System page have the
// speed (refusedSpeed, D668 §3).
func (retaker *choiceRetaker) measureAgain(ctx context.Context) {
	retaker.measureSpeed(ctx)
	if ctx.Err() != nil || retaker.isRefused() {
		return
	}
	retaker.node.TakeHardware(hardwareReport(retaker.detected),
		capabilityNames(retaker.detected.encoderChoice.Usable()))
}

// takeEncoding has the chunk maker and the speed trials take chosen, on a node that makes chunks.
func (retaker *choiceRetaker) takeEncoding(ctx context.Context, chosen encode.Encoding) {
	directory := retaker.directory
	if directory.root == nil {
		return
	}
	if err := directory.chunkMaker.TakeEncoding(chosen); err != nil {
		retaker.logger.WarnContext(ctx, "could not take the encoder chosen again; the node keeps its start's",
			slogx.EventKey, "nodeEncoderUntaken", "err", err)
		return
	}
	directory.speedTrials.swap(speedTrialsOf(retaker.config, retaker.runner, retaker.hello, chosen, directory,
		retaker.logger))
}

// nodeSpeedTrials are the node's speed trials (speedtrial.Trials) for its encoder now: those its start
// chose, or, its encoder chosen again (D668), those keyed by the new one, the old stopped.
type nodeSpeedTrials struct {
	mutex   sync.Mutex
	current *speedtrial.Trials
	// startedOn is the node's lifetime the trials were started on, nil before; trials swapped in start
	// on it.
	startedOn context.Context //nolint:containedctx // the node's lifetime, which trials swapped in run on
	isStopped bool
}

// now are the node's speed trials now.
func (trials *nodeSpeedTrials) now() *speedtrial.Trials {
	trials.mutex.Lock()
	defer trials.mutex.Unlock()
	return trials.current
}

// Start runs the trials now once, in the background, on the node's lifetime (agent.SpeedTrials).
func (trials *nodeSpeedTrials) Start(ctx context.Context) {
	trials.mutex.Lock()
	if trials.startedOn == nil {
		trials.startedOn = ctx
	}
	current := trials.current
	trials.mutex.Unlock()
	current.Start(ctx)
}

// ChunksRunStarts says a run of chunks started to the trials now (agent.SpeedTrials).
func (trials *nodeSpeedTrials) ChunksRunStarts() (ends func()) { return trials.now().ChunksRunStarts() }

// Results are the trials' now, once all have ended (agent.SpeedTrials).
func (trials *nodeSpeedTrials) Results() []nodeproto.SpeedTrial { return trials.now().Results() }

// CardCannotDecode is what the trials now found of videoCodec (chunks.NewMaker).
func (trials *nodeSpeedTrials) CardCannotDecode(videoCodec string) bool {
	return trials.now().CardCannotDecode(videoCodec)
}

// Stop ends the trials now, waited for, and starts none swapped in after.
func (trials *nodeSpeedTrials) Stop() {
	trials.mutex.Lock()
	trials.isStopped = true
	current := trials.current
	trials.mutex.Unlock()
	current.Stop()
}

// swap has next be the node's trials, the old stopped and waited for, and next started where the old
// were, unless the node's trials were stopped.
func (trials *nodeSpeedTrials) swap(next *speedtrial.Trials) {
	trials.mutex.Lock()
	previous := trials.current
	trials.current = next
	startedOn, isStopped := trials.startedOn, trials.isStopped
	trials.mutex.Unlock()
	previous.Stop()
	if isStopped {
		next.Stop()
		return
	}
	if startedOn != nil {
		next.Start(startedOn)
	}
}
