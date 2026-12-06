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
