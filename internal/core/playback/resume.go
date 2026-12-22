// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ResumePositionMs is where the person's playback of a file starts (play-state.md), by the rule a
// title's page names its Play by (library's ResumeAtMs).
func (service *Service) ResumePositionMs(ctx context.Context, userID, fileID, durationMs int64) (int64, error) {
	stored, err := store.OrNotFound(service.database.Read().GetPlayPosition(ctx, sqlcgen.GetPlayPositionParams{
		UserID: userID, FileID: fileID,
	}))
	if errors.Is(err, store.ErrNotFound) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("read the position in file %d: %w", fileID, err)
	}
	thresholds, err := library.ReadResumeThresholds(ctx, service.settings)
	if err != nil {
		return 0, err
	}
	credits, err := library.ReadCreditsStarts(ctx, service.database.Read(), []int64{fileID})
	if err != nil {
		return 0, err
	}
	return thresholds.ResumeAtMs(stored.PositionMs, stored.PositionReadAtMs, stored.MarkedAtMs,
		credits.EndOf(fileID, durationMs, stored.IsTitleWatched == 1)), nil
}

// startPositionMs is where a playback starts before its ladder chooses its chunk: pointMs, where its
// player asked a point it alone knows (D628 §6), a Watch Together viewer's ahead of its group (D628
// §4); else where the person left the file.
func (service *Service) startPositionMs(ctx context.Context, userID, fileID, durationMs int64, pointMs *int64) (
	int64, error,
) {
	if pointMs != nil {
		return *pointMs, nil
	}
	return service.ResumePositionMs(ctx, userID, fileID, durationMs)
}

// startOnLadderInto starts the playback on its film's ladder where startOnLadder does, and says so in
// started: on a ladder it resumes at the start of the chunk the request's window chose around where it
// was left, on the chunk's keyframe, as a device decodes every frame from there to a later point
// before it shows one (D626, D628 §2). What is saved is not moved.
func (service *Service) startOnLadderInto(
	ctx context.Context, holder Holder, request Request, playback tokenPlayback, started *Started,
) error {
	var err error
	started.OnLadder, started.NotOnLadderBecause, err = service.startOnLadder(ctx, holder, request, playback,
		started.ResumePositionMs, started.FileBitRateBps/1000)
	if err != nil {
		return err
	}
	if started.OnLadder != nil {
		started.ResumePositionMs = started.OnLadder.StartsAtMs
	}
	started.IsOriginalWaitingForTheLink = isOriginalWaiting(request, started.OnLadder)
	return nil
}
