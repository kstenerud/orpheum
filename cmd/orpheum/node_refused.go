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
// machine they run on, the folder NVENC's kernels are kept in, and how a candidate is measured.
type refusedTrials struct {
	runner      encode.TrialRunner
	kernelCache string
	measure     encode.Measure
}

// tryRefusedAgain tries again, on nodeClock, each trial of choice the card refused an encode session
// (encode.TryRefusedAgain), first after firstRefusedTrialWait and then after a wait doubling up to
// longestRefusedTrialWait, until every one has a real answer: working, or failing for a reason of its
// own (D668). Each try in which one was answered hands take the choice made again. It returns once
// none is refused, or ctx ends.
func tryRefusedAgain(
	ctx context.Context, trials refusedTrials, choice encode.Choice, nodeClock clock.Clock,
	take func(encode.Choice),
) {
	wait := firstRefusedTrialWait
	for choice.IsAnyRefused() {
		if nodeClock.Sleep(ctx, wait) != nil {
			return
		}
		wait = min(2*wait, longestRefusedTrialWait)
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

// startTryingRefusedAgain starts, where the node's start found a trial its card refused an encode
// session, trying it again in the background until it has a real answer (tryRefusedAgain), and
// returns what stops that and waits for it to end.
func startTryingRefusedAgain(ctx context.Context, retaker *choiceRetaker, settings encoderSettings) func() {
	choice := retaker.detected.encoderChoice
	if !choice.IsAnyRefused() {
		return func() {}
	}
	ctx, cancel := context.WithCancel(ctx)
	measure := speedtrial.MeasureForChoice(retaker.runner, settings.clipsDir, settings.clock)
	kernelCache, _ := kernelCacheMade(settings.kernelCache) //nolint:errcheck // the start's choice warned of it
	var going sync.WaitGroup
	going.Go(func() {
		trials := refusedTrials{runner: retaker.runner, kernelCache: kernelCache, measure: measure}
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
// and by the speed trials, and its speed measured; and the node's hello said again with it, so the
// core and the System page have the answer.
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
		retaker.detected.encodeSpeedPercent = measureEncodeSpeed(ctx, retaker.runner, choice.Chosen, retaker.logger)
	}
	retaker.node.TakeHardware(hardwareReport(retaker.detected), capabilityNames(choice.Usable()))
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
