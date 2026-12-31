// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"slices"

	"github.com/kstenerud/orpheum/internal/core/subtitles"
)

// Listed is a playback's tracks as a cast's remote lists them, each as its facts and never a label
// (D905 §1): the file's audio tracks the castee can switch to, and its subtitles that have a key. On
// a ladder those are the tracks it has a rendition of, as a receiver keeps them
// (web/apps/cast-receiver's sound-panel.ts); played direct, every one of the file's, as a browser
// receiver asks for the film again onto its ladder for one (ladder-sound.ts's useOwnTrackChoice), and a
// Chromecast never plays direct (its receiverFormats name no container). Kept from its
// start, which a subtitle fetched later starts again (start-window.ts's restartMidPlay), so they
// are the playback's whole life.
type Listed struct {
	// FileID is the file the playback plays.
	FileID      int64
	AudioTracks []AudioTrack
	Subtitles   []subtitles.Track
}

// listedOf is what a remote lists of a playback of fileID started as started says.
func listedOf(fileID int64, started Started) Listed {
	listed := Listed{FileID: fileID}
	for _, track := range started.AudioTracks {
		if started.OnLadder == nil || hasRendition(started.Tracks.Sounds, track.AudioTrackIndex) {
			listed.AudioTracks = append(listed.AudioTracks, track)
		}
	}
	for _, track := range started.Subtitles {
		if track.StreamID != 0 || track.IsFetched() {
			listed.Subtitles = append(listed.Subtitles, track)
		}
	}
	return listed
}

// hasRendition is whether the ladder's sounds have a standard mix of the file's audio track
// audioTrackIndex, one a player switches to: the rule ladder-sound.ts's ladderAudioRenditionIndex
// finds one by.
func hasRendition(sounds []SoundTrack, audioTrackIndex int) bool {
	return slices.ContainsFunc(sounds, func(each SoundTrack) bool {
		return !each.IsOriginal && !each.IsBoosted && each.AudioTrackIndex == audioTrackIndex
	})
}

// ListedOf is what a remote lists of the playback playbackID, while it plays; false for one that
// ended or never was.
func (service *Service) ListedOf(playbackID int64) (Listed, bool) {
	return service.tokens.listedOf(playbackID)
}

// listedOf is what a remote lists of the playback playbackID, while it plays.
func (all *tokens) listedOf(playbackID int64) (Listed, bool) {
	all.mutex.Lock()
	defer all.mutex.Unlock()
	for _, known := range all.playbackByToken {
		if known.playbackID == playbackID {
			return known.listed, true
		}
	}
	return Listed{}, false
}
