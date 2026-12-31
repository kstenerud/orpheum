// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// ErrCannotBeMade is a chunk whose runs FFmpeg failed on the source, at the same chunk, as often as
// runFailuresToGiveUp: another run would fail the same way, so a player asking for it is told the
// film cannot play rather than asked to ask again for as long as it waits (file 15102 on the production NAS,
// 2026-10-27, its sound queued again every 4.4 s for as long as its player waited).
var ErrCannotBeMade = errors.New("FFmpeg failed on the film at this chunk each time it was made")

// runFailuresToGiveUp is how many runs of a store failing at the same chunk stop it being asked of
// its node again: the second, so a failure FFmpeg met once by chance, a read error over a network
// share, is tried again once.
const runFailuresToGiveUp = 2

// runFailure is how often runs of a store failed at one chunk, and FFmpeg's word on the last.
type runFailure struct {
	count int
	why   string
}

// failed records that a run of the store at dir failed at chunk, FFmpeg failing on the source for
// why, and returns how often runs of it have failed there.
func (tracker *runTracker) failed(dir string, chunk int, why string) int {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	if known.failureByChunk == nil {
		known.failureByChunk = map[int]*runFailure{}
	}
	failure, found := known.failureByChunk[chunk]
	if !found {
		failure = &runFailure{}
		known.failureByChunk[chunk] = failure
	}
	failure.count++
	failure.why = why
	return failure.count
}

// givenUp is FFmpeg's word on the last run of the store at dir that failed at chunk, and whether
// runs failed there often enough that no other is made (runFailuresToGiveUp).
func (tracker *runTracker) givenUp(dir string, chunk int) (why string, isGivenUp bool) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	if !known.isGivenUpLocked(chunk) {
		return "", false
	}
	return known.failureByChunk[chunk].why, true
}

// isGivenUpLocked is whether the store's runs failed at chunk often enough that no other is made
// there (givenUp), its tracker locked.
func (known *storeRuns) isGivenUpLocked(chunk int) bool {
	failure, found := known.failureByChunk[chunk]
	return found && failure.count >= runFailuresToGiveUp
}

// notGivenUpFrom is the first chunk of the store at dir, at or after from, that its runs have not
// failed at often enough to give it up (givenUp), within its grid; from itself when every one is, or
// when no player has asked for the store yet and its grid is not known.
func (tracker *runTracker) notGivenUpFrom(dir string, from int) int {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known := tracker.storeLocked(dir)
	if known.grid == nil {
		return from
	}
	for n := from; n <= known.grid.lastChunk(); n++ {
		if !known.isGivenUpLocked(n) {
			return n
		}
	}
	return from
}

// hasGivenUp is whether runs of the store at dir failed at any chunk often enough that no other is
// made there (givenUp).
func (tracker *runTracker) hasGivenUp(dir string) bool {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	known, found := tracker.storeByDir[dir]
	if !found {
		return false
	}
	for chunk := range known.failureByChunk {
		if known.isGivenUpLocked(chunk) {
			return true
		}
	}
	return false
}

// isGivenUpAhead is whether err refuses a run of the store at dir for a chunk given up on past from,
// from itself not given up on: its ensure planned the run from the first chunk not made, and that one
// cannot be made (ErrCannotBeMade). Its player is refused that chunk when it asks for it, not for the
// chunks before it, made.
func (tracker *runTracker) isGivenUpAhead(err error, dir string, from int) bool {
	if !errors.Is(err, ErrCannotBeMade) {
		return false
	}
	_, isGivenUp := tracker.givenUp(dir, from)
	return !isGivenUp
}

// recordFailure takes a run of the store at dir that FFmpeg failed on at chunk, for why, and logs
// it once its runs have failed there often enough that no other is made: what FFmpeg said is the
// reason its players are told it cannot play.
func (service *Service) recordFailure(ctx context.Context, dir string, chunk int, why string) {
	count := service.runs.failed(dir, chunk, why)
	if count == runFailuresToGiveUp {
		service.logger.WarnContext(ctx, "runs of chunks failed at the same chunk again; it is not made again "+
			"until the film is played anew, and a picture or sound copied is offered no more meanwhile, its "+
			"playbacks started anew playing the picture or sound the server makes (D500 §2)",
			slogx.EventKey, "chunkFailedAgainNotRetried",
			logKeyStoreDir, dir, "chunk", chunk, "failures", count, "why", why)
	}
}

// refuseGivenUp is ErrCannotBeMade for a run planned from chunk first of the store at dir whose runs
// failed there often enough (givenUp), forgetting the run; nil otherwise.
func (service *Service) refuseGivenUp(dir string, first int) error {
	refused := service.runs.cannotBeMade(dir, first)
	if refused != nil {
		service.runs.forget(dir, first)
	}
	return refused
}

// cannotBeMade is ErrCannotBeMade for chunk of the store at dir when its runs failed there often
// enough (givenUp), with FFmpeg's word on the last; nil otherwise.
func (tracker *runTracker) cannotBeMade(dir string, chunk int) error {
	why, isGivenUp := tracker.givenUp(dir, chunk)
	if !isGivenUp {
		return nil
	}
	return fmt.Errorf("%s chunk %d: %w: %s", dir, chunk, ErrCannotBeMade, why)
}
