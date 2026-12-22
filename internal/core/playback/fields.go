// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// FieldSamples has a playing film's picture sampled for interlaced fields at a place: library.FieldSamples.
type FieldSamples interface {
	Ask(ctx context.Context, fileID, atMs int64) error
}

// droppedShareOfFields is the share of a report's frames that, dropped, has a play that copies its
// picture ask for a field sample: more than one in this many (D676 §2).
const droppedShareOfFields = 10

// isFieldsSuspected is whether a report of playback says what D676 §2 asks a field sample on: the
// play copies its film's picture, as its own bytes or as its ladder's copied picture; the report
// counted frames and more than a tenth of them were dropped; and its player had its buffer full the
// while, which a report says by holding no stall (the lead's reading, for the owner to confirm), nor
// any jump, after which a player drops frames whatever its picture.
func isFieldsSuspected(playback tokenPlayback, report Report) bool {
	if !copiesPicture(playback) || report.Frames == nil || report.Frames.Total <= 0 {
		return false
	}
	if report.Frames.Dropped*droppedShareOfFields <= report.Frames.Total || len(report.Stalls) > 0 {
		return false
	}
	return !slices.ContainsFunc(report.Events, func(event Event) bool { return event.Kind == EventSeeked })
}

// copiesPicture is whether playback plays its film's own picture: its file's bytes, or its ladder's
// copied picture.
func copiesPicture(playback tokenPlayback) bool {
	if playback.decision.Delivery == decide.Direct {
		return true
	}
	return playback.isOnLadder && chunks.IsCopiedPicture(playback.pictureStream)
}

// askFieldsOnce marks a token's playback as having asked for its field sample, and says whether this
// is its first ask: a play asks once, whatever the sample finds (D676 §3).
func (all *tokens) askFieldsOnce(token string) bool {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	known, found := all.playbackByToken[token]
	if !found || known.isFieldSampleAsked {
		return false
	}
	known.isFieldSampleAsked = true
	return true
}

// askFieldsWhereSuspected asks for a field sample of the report's playback at the place it stands,
// where the report says to (isFieldsSuspected) and the play has not asked before. A failed ask is
// logged: the report is kept whatever it is.
func (service *Service) askFieldsWhereSuspected(
	ctx context.Context, token string, playback tokenPlayback, report Report,
) {
	if service.fieldSamples == nil || !isFieldsSuspected(playback, report) || !service.tokens.askFieldsOnce(token) {
		return
	}
	logger := service.logger.With("playbackId", playback.playbackID, "fileId", playback.fileID,
		"positionMs", report.PositionMs, "framesTotal", report.Frames.Total, "framesDropped", report.Frames.Dropped)
	if err := service.fieldSamples.Ask(ctx, playback.fileID, report.PositionMs); err != nil {
		logger.WarnContext(ctx, "a play that copies its picture dropped frames, and a sample of its fields "+
			"could not be asked for", slogx.EventKey, "fieldSampleNotAsked", "err", err)
		return
	}
	logger.InfoContext(ctx, "a play that copies its picture dropped frames with its buffer full; its "+
		"picture is sampled for fields where it stands", slogx.EventKey, "fieldSampleAsked")
}

// MoveCopiesOf has every playback of a file that copies its picture told, at its next report, that it
// is gone, so its page asks for the film again where it stands and is now given its converted,
// deinterlaced twin (D676 §6): a picture just found interlaced (library.FieldSamples' Found).
func (service *Service) MoveCopiesOf(ctx context.Context, fileID int64) {
	moved := service.tokens.markMovedForFields(fileID)
	for _, playbackID := range moved {
		service.logger.InfoContext(ctx, "a play copying a picture found interlaced moves to its converted twin "+
			"at its next report", slogx.EventKey, "playMovedForFields", "playbackId", playbackID, "fileId", fileID)
	}
}

// markMovedForFields marks each playback of fileID that copies its picture to be forgotten at its
// next report (takeReport), and says their numbers.
func (all *tokens) markMovedForFields(fileID int64) []int64 {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	var moved []int64
	for _, known := range all.playbackByToken {
		if known.fileID == fileID && copiesPicture(*known) && !known.isMovedForFields {
			known.isMovedForFields = true
			moved = append(moved, known.playbackID)
		}
	}
	slices.Sort(moved)
	return moved
}
