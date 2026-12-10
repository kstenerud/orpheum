// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// NoRunPlanned is why a player's ask for a chunk neither made nor on its way planned no run of its
// store, as the planner judged it: what each player of its stream and of its film wanted, the chunk
// each player of the film stood on, and how a run from the chunk was judged against each player
// that jumped away from it (D353). Each such ask says it at debug (noRunPlanned), and the store keeps
// its latest, for a wait that ends with no run covering its chunk to say at warn (NoRunPlannedFor):
// a cast receiver sat black for 40 s on a chunk no run was planned for, and at info nothing said why
// (production, 2026-12-07).
type NoRunPlanned struct {
	// at is when the ask was judged; wantedChunk the chunk it asked for.
	at          time.Time
	wantedChunk int
	// streamInterests and filmInterests are as describeInterests and describeFilmInterests say them;
	// filmInterestChunks the chunk each of filmInterests stands on, in the same order.
	streamInterests, filmInterests []string
	filmInterestChunks             []int
	// jumps are how the run planned was judged against each player that jumped away from it.
	jumps []jumpJudgement
}

// Attributes are what a log says of the ask: its chunk, the interests it was judged by, and the first
// jump judged, with how many were.
func (planned NoRunPlanned) Attributes() []any {
	attributes := []any{
		"wantedChunk", planned.wantedChunk, "streamInterests", planned.streamInterests,
		"filmInterests", planned.filmInterests, "filmInterestChunks", planned.filmInterestChunks,
		"jumpsJudged", len(planned.jumps),
	}
	if len(planned.jumps) > 0 {
		attributes = append(attributes, planned.jumps[0].attributes()...)
	}
	return attributes
}

// noRunPlannedOf is how an ask for chunk wanted of stream, on grid, that planned no run was judged:
// by the interests the film's players hold now, and the jumps its wantedness judged.
func (service *Service) noRunPlannedOf(
	ctx context.Context, dir string, grid Grid, stream Stream, wanted int, jumps []jumpJudgement,
) NoRunPlanned {
	interests, _ := service.interestsOf(fileOfStore(dir))
	keptAhead, err := service.settings.Duration(ctx, settings.ChunkKeptAheadSeconds)
	if err != nil {
		keptAhead = 0 // the log says the positions all the same
	}
	chunksStoodOn := make([]int, 0, len(interests))
	for _, interest := range interests {
		chunksStoodOn = append(chunksStoodOn, grid.chunkAt(interest.PositionMs))
	}
	return NoRunPlanned{
		at: service.clock.Now(), wantedChunk: wanted,
		streamInterests:    describeInterests(stream.Name(), interests, keptAhead.Milliseconds()),
		filmInterests:      describeFilmInterests(interests, keptAhead.Milliseconds()),
		filmInterestChunks: chunksStoodOn, jumps: jumps,
	}
}

// logUnwantedAsk says, at debug, a player's ask for a chunk not made nor on its way that planned no
// run, as no player wants one from there, and what the players of its stream and of its film want:
// an init asked for from where its playback last reported, behind where its player jumped, is
// answered "ask again" until the jump's chunk starts the run (the owner's film, 2026-10-26). The
// store keeps it, its latest, for the wait it leaves uncovered (NoRunPlannedFor).
func (service *Service) logUnwantedAsk(ctx context.Context, dir string, planned NoRunPlanned) {
	service.runs.keepNoRunPlanned(dir, planned)
	service.logger.DebugContext(ctx, "planned no run of chunks: no player wants one from there",
		append([]any{slogx.EventKey, "noRunPlanned", logKeyStoreDir, dir}, planned.Attributes()...)...)
}

// NoRunPlannedFor is the latest ask for the file's chunk that planned no run of its store, judged at
// since or later, and whether there is one: why a wait for it begun at since found no run covering it.
func (service *Service) NoRunPlannedFor(file StoreFile, since time.Time) (NoRunPlanned, bool) {
	planned, isKept := service.runs.noRunPlanned(file.storeDir)
	if !isKept || planned.wantedChunk != file.runFrom || planned.at.Before(since) {
		return NoRunPlanned{}, false
	}
	return planned, true
}

// keepNoRunPlanned keeps the store's latest ask that planned no run.
func (tracker *runTracker) keepNoRunPlanned(dir string, planned NoRunPlanned) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	tracker.storeLocked(dir).lastNoRunPlanned = &planned
}

// noRunPlanned is the store's latest ask that planned no run, and whether it has one.
func (tracker *runTracker) noRunPlanned(dir string) (NoRunPlanned, bool) {
	tracker.mutex.Lock()
	defer tracker.mutex.Unlock()
	kept := tracker.storeLocked(dir).lastNoRunPlanned
	if kept == nil {
		return NoRunPlanned{}, false
	}
	return *kept, true
}
