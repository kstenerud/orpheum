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

// ownSoundTracksAt are the file's audio tracks a device of formats playing sound at soundRangeMode plays
// copied on the top of the file's ladder (ownSoundTracksOf): none at a narrowed range, whose every
// sound the server makes compressed (D336 §2, §5).
func ownSoundTracksAt(
	probe nodeproto.Probe, formats decide.PlayableFormats, soundRangeMode preferences.SoundRangeMode,
) []int {
	if soundRangeMode != preferences.SoundRangeModeFull {
		return nil
	}
	return ownSoundTracksOf(probe, formats)
}

// nodeSoundRangeMode is a device's range as its node makes it: the full range its zero value, so a sound
// at it is named and made as before the range was (D336 §2, §5).
func nodeSoundRangeMode(soundRangeMode preferences.SoundRangeMode) nodeproto.SoundRangeMode {
	switch soundRangeMode {
	case preferences.SoundRangeModeLight:
		return nodeproto.SoundRangeModeLight
	case preferences.SoundRangeModeNight:
		return nodeproto.SoundRangeModeNight
	case preferences.SoundRangeModeFull:
	}
	return nodeproto.SoundRangeModeFull
}

// ViewersSound is the sound a Watch Together viewer asks for with each playback, which no device the
// server knows keeps for a guest by link (D598 §2): the range it is made at and the dialogue boost,
// each a person's own choice on their own film (D336 §2, §5; D83).
type ViewersSound struct {
	SoundRangeMode    preferences.SoundRangeMode
	IsDialogueBoostOn bool
}

// applyTo makes started's sound the viewer's: its range, where it is one, and the boost. A nil
// sound, a person's own playback, leaves theirs as their device and preferences keep it.
func (sound *ViewersSound) applyTo(started *Started) {
	if sound == nil {
		return
	}
	if sound.SoundRangeMode.IsKnown() {
		started.SoundRangeMode = sound.SoundRangeMode
	}
	started.Preferences.IsDialogueBoostOn = sound.IsDialogueBoostOn
}
