// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"

	"github.com/kstenerud/orpheum/internal/platform/chars"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A play report's sound, and the moments its viewer opened Report a problem (D898, D899): its bodies
// and its log lines, apart from report.go's other parts.

// SoundQuietBody is where a player's sound went quiet while its picture played on (Kind "quiet"): its
// browser's count of decoded sound (DecodedBytes) grew no more for QuietForMs while its position moved
// on from PositionMs, the film playing and not muted (D898 §1); or where it came back ("back"), after
// QuietForMs. Volume is the element's, 0 to 1; VideoBuffered and AudioBuffered, a chunked playback's
// picture's and sound's buffers as "from-to" ranges in seconds.
type SoundQuietBody struct {
	Kind          string  `enum:"quiet,back"        json:"kind"`
	PositionMs    int64   `json:"positionMs"        minimum:"0"`
	QuietForMs    int64   `json:"quietForMs"        minimum:"0"`
	DecodedBytes  int64   `json:"decodedBytes"      minimum:"0"`
	Volume        float64 `json:"volume"            minimum:"0" maximum:"1"`
	VideoBuffered string  `json:"videoBuffered,omitempty" maxLength:"400" required:"false"`
	AudioBuffered string  `json:"audioBuffered,omitempty" maxLength:"400" required:"false"`
}

// SoundHoleBody is a hole in a chunked player's sound buffer that its picture's buffer does not share,
// from HoleStartMs to HoleEndMs, as it found it with the video at PositionMs after a seek or a chunk
// appended (After), and both buffers then (D898 §2).
type SoundHoleBody struct {
	PositionMs    int64  `json:"positionMs"    minimum:"0"`
	HoleStartMs   int64  `json:"holeStartMs"   minimum:"0"`
	HoleEndMs     int64  `json:"holeEndMs"     minimum:"0"`
	After         string `enum:"seek,append"   json:"after"`
	VideoBuffered string `json:"videoBuffered" maxLength:"400"`
	AudioBuffered string `json:"audioBuffered" maxLength:"400"`
}

// VolumeChangeBody is a change of a player's volume or muting, settled, at PositionMs: the element's
// Volume, 0 to 1, whether it IsMuted, and its Cause, where the player can tell it: the viewer's control
// on the screen, a key, the player's own code (a muted autoplay, the levelling), or "browser" for none
// it was told of, the browser's or the system's own (D898 §3).
type VolumeChangeBody struct {
	PositionMs int64   `json:"positionMs" minimum:"0"`
	Volume     float64 `json:"volume"     minimum:"0" maximum:"1"`
	IsMuted    bool    `json:"isMuted"`
	Cause      string  `enum:"control,keyboard,player,browser" json:"cause"`
}

// ReportOpenedBody is a moment a viewer opened Report a problem from the player's ⚙, at
// PositionMs, and the player's events of the minute before, oldest first, each with how long before
// it (D898 §4).
type ReportOpenedBody struct {
	PositionMs   int64    `json:"positionMs"   minimum:"0"`
	RecentEvents []string `json:"recentEvents" maxItems:"100"`
}

// logSound says, a line each, where a player's sound went quiet while its picture played on and where
// it came back, each hole in its sound's buffer alone, and each change of its volume with its cause: a
// guest's sound went quiet for about 11 minutes, and the log said only of a hole (D898 §1–3).
func (server *Server) logSound(
	ctx context.Context, reporter reporter,
	quiets []SoundQuietBody, holes []SoundHoleBody, volumes []VolumeChangeBody,
) {
	for _, quiet := range quiets {
		attributes := append(reporter.logAttributes(),
			"positionMs", quiet.PositionMs, "quietForMs", quiet.QuietForMs, "decodedBytes", quiet.DecodedBytes,
			"volume", quiet.Volume, "videoBuffered", quiet.VideoBuffered, "audioBuffered", quiet.AudioBuffered)
		if quiet.Kind == "back" {
			server.logger.InfoContext(ctx, "a player's sound came back",
				append(attributes, slogx.EventKey, "soundCameBack")...)
			continue
		}
		server.logger.InfoContext(ctx, "a player's sound went quiet while its picture played on",
			append(attributes, slogx.EventKey, "soundWentQuiet")...)
	}
	for _, hole := range holes {
		server.logger.InfoContext(ctx, "a player's sound has a hole its picture does not",
			append(reporter.logAttributes(), slogx.EventKey, "soundHole",
				"positionMs", hole.PositionMs, "holeStartMs", hole.HoleStartMs, "holeEndMs", hole.HoleEndMs,
				"after", hole.After, "videoBuffered", hole.VideoBuffered, "audioBuffered", hole.AudioBuffered)...)
	}
	for _, volume := range volumes {
		server.logger.InfoContext(ctx, "a player's volume changed",
			append(reporter.logAttributes(), slogx.EventKey, "volumeChanged",
				"positionMs", volume.PositionMs, "volume", volume.Volume, "isMuted", volume.IsMuted,
				"cause", volume.Cause)...)
	}
}

// recentEventMostRunes is how much of each of a problem report's events the log keeps: the player's own
// bound (recentEventMost in recent-events.ts).
const recentEventMostRunes = 200

// logProblemReportsOpened says each moment a viewer opened Report a problem, with its player's events
// of the minute before, so a viewer's report has a time in the log, sent or not (D898 §4). A
// warning: a person saw a fault.
func (server *Server) logProblemReportsOpened(
	ctx context.Context, reporter reporter, opened []ReportOpenedBody,
) {
	for _, mark := range opened {
		events := make([]string, 0, len(mark.RecentEvents))
		for _, event := range mark.RecentEvents {
			events = append(events, chars.First(event, recentEventMostRunes))
		}
		server.logger.WarnContext(ctx, "a viewer opened Report a problem",
			append(reporter.logAttributes(), slogx.EventKey, "problemReportOpened",
				"positionMs", mark.PositionMs, "recentEvents", events)...)
	}
}
