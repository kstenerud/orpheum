// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// ownSoundTracksOf are the file's audio tracks, by their place among them, a device of formats plays
// as they are, which the top of the file's ladder plays copied (D368 §1, D336 §1).
func ownSoundTracksOf(probe nodeproto.Probe, formats decide.PlayableFormats) []int {
	var tracks []int
	for index, stream := range decide.AudioStreams(probe) {
		if decide.PlaysAsItIs(stream, formats) {
			tracks = append(tracks, index)
		}
	}
	return tracks
}

// ownSoundTracksAt are the file's audio tracks a device of formats playing sound at soundRange plays
// copied on the top of the file's ladder (ownSoundTracksOf): none at a narrowed range, whose every
// sound the server makes compressed (D336 §2, §5).
func ownSoundTracksAt(probe nodeproto.Probe, formats decide.PlayableFormats, soundRange preferences.SoundRange) []int {
	if soundRange != preferences.SoundRangeFull {
		return nil
	}
	return ownSoundTracksOf(probe, formats)
}

// nodeSoundRange is a device's range as its node makes it: the full range its zero value, so a sound
// at it is named and made as before the range was (D336 §2, §5).
func nodeSoundRange(soundRange preferences.SoundRange) nodeproto.SoundRange {
	switch soundRange {
	case preferences.SoundRangeLight:
		return nodeproto.SoundRangeLight
	case preferences.SoundRangeNight:
		return nodeproto.SoundRangeNight
	case preferences.SoundRangeFull:
	}
	return nodeproto.SoundRangeFull
}
