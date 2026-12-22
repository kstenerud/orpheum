// SPDX-License-Identifier: AGPL-3.0-or-later

package encode

import (
	"strconv"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// The two stereo mixes of a track with a centre, from 5.1 (a 7.1 source is first folded to it).
// The standard mix is ITU-R BS.775's; the boosted one raises the centre, where dialogue is, by
// 6 dB over it. "<" renormalises each side's gains to sum to one, so neither can clip. The
// boost's gain is provisional until the listening test on a television sets it (cut-a §6).
// StandardMix and StereoAsIsMix are what a stereo device hears, so internal/node/readthrough measures
// them (D226 §1).
const (
	StandardMix   = "aformat=channel_layouts=5.1,pan=stereo|FL<FL+0.707*FC+0.707*BL|FR<FR+0.707*FC+0.707*BR"
	boostedMix    = "aformat=channel_layouts=5.1,pan=stereo|FL<FL+1.414*FC+0.707*BL|FR<FR+1.414*FC+0.707*BR"
	StereoAsIsMix = "aformat=channel_layouts=stereo"
)

// MixFilter is the filter a chunk of one of a track's sounds is made with (D247 §10, D217 §3): its
// boosted mix, for a track with a centre, or its standard one, each carrying the track's levelling
// gain after the mix it was measured as (D226 §4). A track without a centre has no boosted mix; it
// is asked for its one mix.
func MixFilter(track nodeproto.SoundTrack, isBoosted bool) string {
	gain := ""
	if track.CarriedGainDB != 0 {
		gain = ",volume=" + strconv.FormatFloat(track.CarriedGainDB, 'f', 1, 64) + "dB"
	}
	switch {
	case track.ChannelCount <= 2:
		return StereoAsIsMix + gain
	case isBoosted:
		return boostedMix + gain
	default:
		return StandardMix + gain
	}
}

// The compressors that narrow a sound's range (nodeproto.SoundRangeMode). Neither D336 nor
// audio-presentation.md sets their numbers, so these are the lead's conservative choice, not the
// owner's, until a listening test on a television sets them, as the boost's gain waits for one.
// FFmpeg's acompressor is a plain feed-forward compressor: it looks at no sample ahead, so it delays
// nothing and a run's chunks join as before, and its state settles in the chunk a run is led in from
// (nodeproto.MakeChunks.LeadInMs), longer than its release. It acts after the levelling gain, so it
// meets every film at about the same level and narrows each alike. Its threshold and makeup are
// linear amplitudes:
//
//   - light compression: above -18 dBFS (0.125), 2:1, raised 3 dB (1.41) after; a passage at full
//     scale comes out 6 dB under it, dialogue at -30 dBFS 3 dB louder.
//   - night mode: above -24 dBFS (0.0625), 4:1, raised 6 dB (2) after; a passage at full scale comes
//     out 12 dB under it, dialogue at -36 dBFS 6 dB louder.
//
// Each keeps a makeup that a full-scale passage stays under once compressed; the attack lets a
// transient through for its first milliseconds.
const (
	lightCompression = "acompressor=threshold=0.125:ratio=2:attack=20:release=250:makeup=1.41"
	nightCompression = "acompressor=threshold=0.0625:ratio=4:attack=10:release=250:makeup=2"
)

// RangeFilter is what follows a sound's mix (MixFilter) to make it at its range: nothing at its full
// range, so its filters are what they were before the range was made; else its range's compressor,
// a filter of its own after a comma (D336 §2, §5).
func RangeFilter(soundRangeMode nodeproto.SoundRangeMode) string {
	switch soundRangeMode {
	case nodeproto.SoundRangeModeLight:
		return "," + lightCompression
	case nodeproto.SoundRangeModeNight:
		return "," + nightCompression
	case nodeproto.SoundRangeModeFull:
	}
	return ""
}
