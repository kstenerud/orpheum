// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// framesOf are the frames a report says its player showed and dropped since its last, nil where its
// browser counts none.
func framesOf(totalFrames, droppedFrames *int64) *playback.FramesShown {
	if totalFrames == nil || droppedFrames == nil {
		return nil
	}
	return &playback.FramesShown{Total: *totalFrames, Dropped: *droppedFrames}
}

// droppedFramesLoggedAbove is the share of a report's frames that, dropped, is logged: a smooth
// playback drops none, and one frame in a ten-second report of 24 fps film (240 frames) is 0.4%,
// which no one sees, while three or more are a visible stutter. A justified constant: it chooses only
// what the log says, nothing the player does.
const droppedFramesLoggedAbove = 0.01

// logDroppedFrames says where a player dropped more than droppedFramesLoggedAbove of the frames it
// showed since its last report, with how many of how many, so a burst of stutter shows in the log
// near when it happened (the owner, 2026-10-28). Fewer are said at debug, for a stutter of a frame
// here and there that a person saw all the same (the owner, 2026-12-06); the playback's ended line
// counts every one (playback.FramesShown).
func (server *Server) logDroppedFrames(
	ctx context.Context, reporter reporter, totalFrames, droppedFrames *int64, positionMs int64,
) {
	if totalFrames == nil || droppedFrames == nil || *totalFrames <= 0 ||
		*droppedFrames <= 0 {
		return
	}
	if float64(*droppedFrames) <= droppedFramesLoggedAbove*float64(*totalFrames) {
		server.logger.DebugContext(ctx, "a player dropped a few frames",
			append(reporter.logAttributes(), slogx.EventKey, "framesDroppedFew",
				"positionMs", positionMs, "droppedFrames", *droppedFrames, "totalFrames", *totalFrames)...)
		return
	}
	server.logger.InfoContext(ctx, "a player dropped frames",
		append(reporter.logAttributes(), slogx.EventKey, "framesDropped",
			"positionMs", positionMs, "droppedFrames", *droppedFrames, "totalFrames", *totalFrames)...)
}

// logFramesNotCounted says at info, once a playback, the first report of it that counted no frames,
// and how: absent, its browser counting none, or a total of none while its position moved on
// (playback.FramesNotCounted). An Android TV's cast receiver's playbacks ended frameReports=0 while a
// Chromecast's counted, and nothing said whether its reports carried no count or counted none
// (production, 2026-12-07).
func (server *Server) logFramesNotCounted(
	ctx context.Context, reporter reporter, notCounted playback.FramesNotCounted, positionMs int64,
) {
	if notCounted == playback.FramesCounted {
		return
	}
	server.logger.InfoContext(ctx, "a player's report counted no frames",
		append(reporter.logAttributes(), slogx.EventKey, "framesNotCounted",
			"frameCounts", string(notCounted), "positionMs", positionMs)...)
}
