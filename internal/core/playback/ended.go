// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"log/slog"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Why a playback ended, as its "a playback ended" line says it: every path that forgets a token
// names one. A token is forgotten once its playback is idle past its time, or as the core stops; a
// player's leave keeps it until it idles out (Leave), so an idle
// playback whose player left, or went on to another film, ended so.
const (
	// EndedLeft is a playback whose player said it left its page, playing nothing else (D309 §7).
	EndedLeft = "left"
	// EndedReplaced is a playback whose player went on to another film (D258 §2, D309 §7).
	EndedReplaced = "replaced"
	// EndedIdle is a playback no request used for longer than its idle period, its player gone
	// without a word. Its line says how long before it idled out its last report arrived.
	EndedIdle = "idle"
	// EndedCoreStopped is a playback live as the core stopped cleanly (EndAtStop): a restart ends
	// every playback, and its player asks for a new one.
	EndedCoreStopped = "coreStopped"
)

// ended is a playback whose token was forgotten, as its line says it.
type ended struct {
	playbackID, fileID, userID, deviceID int64
	outcome                              string
	// durationMs is from its start to the last request that used it.
	durationMs int64
	// positionMs is where its last report said it was, and hasPlayed whether a report said it played:
	// a position before then is no one's (hasPlayedBy).
	positionMs int64
	hasPlayed  bool
	// lastReportAgoMs is, for an idle playback with a report, how long before it idled out its last
	// report arrived, and hasReported whether it had one: reports that stopped well before its
	// requests did read as a player frozen, ones that went on to the end as one walked away from.
	lastReportAgoMs int64
	hasReported     bool
	// longTasks is what its player's notes said of the chunks its page's long tasks excused, whose
	// notes after the first were not listed at info (sortLinkNotes).
	longTasks longTaskTally
	// frames is what its reports said of the frames it showed and dropped.
	frames frameTally
	// sends are its chunks sent to its player (ChunkSent).
	sends sendTally
}

// endedOf is the playback known, forgotten now, which idled out at idledOutAt; one forgotten with a
// zero idledOutAt, and no word of how it ended, was forgotten as the core stopped.
func endedOf(known *tokenPlayback, idledOutAt time.Time) ended {
	outcome := EndedIdle
	switch {
	case known.interest.disposition == Left:
		outcome = EndedLeft
	case known.interest.disposition == Replaced:
		outcome = EndedReplaced
	case idledOutAt.IsZero():
		outcome = EndedCoreStopped
	}
	hasReported := outcome == EndedIdle && !known.lastReportAt.IsZero() && !idledOutAt.IsZero()
	return ended{
		lastReportAgoMs: idledOutAt.Sub(known.lastReportAt).Milliseconds(), hasReported: hasReported,
		playbackID: known.playbackID, fileID: known.fileID, userID: known.userID, deviceID: known.deviceID,
		outcome: outcome, durationMs: known.lastUsedAt.Sub(known.startedAt).Milliseconds(),
		positionMs: known.positionMs, hasPlayed: known.hasPlayed, longTasks: known.longTasks,
		frames: known.frames, sends: known.sends,
	}
}

// endedLogger is how the playbacks forgotten are logged: each its "a playback ended" line.
func endedLogger(logger *slog.Logger) func(ended) {
	return func(playback ended) { logEnded(logger, playback) }
}

// logEnded says a playback ended, once, whichever path forgot it, so a playback can be put back
// together from the log, from its start ("a playback started") to its end, by its playbackId (the
// logging audit of 2026-12-01, A1). Its position is said only once a report said it played; how long
// before an idle one idled out its last report arrived, only where it had one; and the chunks its
// page's long tasks excused, how many and the longest task, only where its notes told of any: their
// notes after the first are not listed at info (the owner, 2026-12-01); and, once it played, the
// frames its reports counted, or that none did (frameTally); and the chunks sent to its player, summed
// up (sendTally, D761 §3). It is no request's line: the request that found it idle is another's.
func logEnded(logger *slog.Logger, playback ended) {
	attributes := []any{
		slogx.EventKey, "playbackEnded", "playbackId", playback.playbackID, "fileId", playback.fileID,
		"userId", playback.userID, "deviceId", playback.deviceID, "outcome", playback.outcome,
		"durationMs", playback.durationMs, "hasPlayed", playback.hasPlayed,
	}
	attributes = append(attributes, playback.sends.logAttributes()...)
	if playback.hasPlayed {
		attributes = append(attributes, "positionMs", playback.positionMs)
		attributes = append(attributes, playback.frames.logAttributes()...)
	}
	if playback.hasReported {
		attributes = append(attributes, "lastReportAgoMs", playback.lastReportAgoMs)
	}
	if playback.longTasks.excused > 0 {
		attributes = append(attributes, "excusedLongTasks", playback.longTasks.excused,
			"longestLongTaskMs", playback.longTasks.longestTaskMs)
	}
	logger.Info("a playback ended", attributes...)
}
