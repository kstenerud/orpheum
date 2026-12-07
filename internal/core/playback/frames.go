// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

// FramesShown are the frames a player showed or dropped, and those of them it dropped, since its
// last report, as its browser counts them.
type FramesShown struct {
	Total   int64
	Dropped int64
}

// frameTally is what a playback's reports said of its frames, for its ended line: a stutter of a
// frame here and there is under what a report's own line says (the owner, 2026-12-06), and a
// playback whose player counts no frames must not read as one that dropped none.
type frameTally struct {
	// reports is how many reports carried a count, and reportsWithDrops how many of them a drop.
	reports          int64
	reportsWithDrops int64
	total            int64
	dropped          int64
	// mostDropped is the most frames one report said dropped.
	mostDropped int64
}

// count adds a report's frames to the tally; a report without a count adds nothing.
func (tally *frameTally) count(frames *FramesShown) {
	if frames == nil {
		return
	}
	tally.reports++
	tally.total += frames.Total
	tally.dropped += frames.Dropped
	if frames.Dropped > 0 {
		tally.reportsWithDrops++
	}
	tally.mostDropped = max(tally.mostDropped, frames.Dropped)
}

// logAttributes are the tally for a playback's ended line: how many reports counted frames, and,
// where any did, the frames, those dropped, the reports with a drop and the most one report dropped.
func (tally *frameTally) logAttributes() []any {
	if tally.reports == 0 {
		return []any{"frameReports", int64(0)}
	}
	return []any{
		"frameReports", tally.reports, "totalFrames", tally.total, "droppedFrames", tally.dropped,
		"reportsWithDroppedFrames", tally.reportsWithDrops, "mostDroppedInAReport", tally.mostDropped,
	}
}

// FramesNotCounted is how a report counted no frames, for the line that says so once a playback:
// none, the report having counted them; FramesAbsent, no count at all, its browser having none; or
// FramesZeroTotal, a count of none shown while its position moved on. An Android TV's cast receiver's
// playbacks ended frameReports=0, and nothing said which (production, 2026-12-07).
type FramesNotCounted string

// How a report counted no frames (FramesNotCounted).
const (
	FramesCounted   FramesNotCounted = ""
	FramesAbsent    FramesNotCounted = "absent"
	FramesZeroTotal FramesNotCounted = "zeroTotal"
)

// framesNotCounted is how the token's playback's report counted no frames, said only the first time
// one did for the playback; FramesCounted otherwise, and where the token is not known. A count of none
// is said only while the position moved on: hasAdvanced, the report's position past the one before.
func (all *tokens) framesNotCounted(token string, frames *FramesShown, hasAdvanced bool) FramesNotCounted {
	notCounted := FramesCounted
	switch {
	case frames == nil:
		notCounted = FramesAbsent
	case frames.Total == 0 && hasAdvanced:
		notCounted = FramesZeroTotal
	}
	all.mutex.Lock()
	defer all.mutex.Unlock()
	known, found := all.playbackByToken[token]
	if !found || notCounted == FramesCounted || known.isFramesNotCountedSaid {
		return FramesCounted
	}
	known.isFramesNotCountedSaid = true
	return notCounted
}

// countFrames adds a report's frames to its playback's tally (frameTally), where the token is known.
func (all *tokens) countFrames(token string, frames *FramesShown) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	if known, found := all.playbackByToken[token]; found {
		known.frames.count(frames)
	}
}

// FramesLogged are the frames the token's playback's reports have counted so far, as its ended line
// says them (frameTally), for the line that says its player left: its ended line comes only once it
// idles out, hours on (the owner, 2026-12-06). Nothing where the token is not known.
func (service *Service) FramesLogged(token string) []any {
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	known, found := service.tokens.playbackByToken[token]
	if !found {
		return nil
	}
	return known.frames.logAttributes()
}
