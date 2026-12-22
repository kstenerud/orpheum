// SPDX-License-Identifier: AGPL-3.0-or-later

package decide

import (
	"slices"

	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// Delivery is how a file plays: its own bytes, or converted, as HLS on its ladder of chunks. It is the decision's
// answer, and the person's override of it.
type Delivery string

// The deliveries.
const (
	Direct Delivery = "direct"
	HLS    Delivery = "hls"
)

// Deliveries are every Delivery: the one list the API documents both the decision and the
// override with.
func Deliveries() []Delivery {
	return []Delivery{Direct, HLS}
}

// Profile is how a converted film's picture is converted: copied (remux) or to H.264 (cut-a §6).
type Profile string

// The profiles: the video copied, or re-encoded to H.264 at about 8 Mb/s. Both carry the audio
// as AAC stereo, standard and boosted.
const (
	Remux Profile = "remux"
	H264  Profile = "h264"
)

// Reason says why a file is not played directly (cut-a §5.2). It is shown on screen (D188).
type Reason string

// The reasons.
const (
	ReasonContainer Reason = "container"
	// ReasonAudioCodec is a sound the device cannot play as it is: its codec, or, for AAC, its
	// channels, since the menu names aac-stereo and aac-multi apart (D21, D336 §2).
	ReasonAudioCodec Reason = "audioCodec"
	// ReasonAudioTiming is a sound whose first packet alone lasts seconds, a wrong time: a player
	// taking the file's times plays it that much late, so the server makes it, starting with the
	// picture (D534 §2).
	ReasonAudioTiming Reason = "audioTiming"
	ReasonVideoCodec  Reason = "videoCodec"
	// ReasonInterlaced is a picture coded as interlaced fields (nodeproto.ProbeVideo.IsInterlaced),
	// whatever plays its codec: a browser plays it copied with a quarter of its frames dropped and
	// judder (file 3133), so the server converts it, deinterlaced, on every rung (D645).
	ReasonInterlaced Reason = "interlaced"
	ReasonBandwidth  Reason = "bandwidth"
	// ReasonDialogueBoost is the person's dialogue boost, on, over a sound of more than two channels:
	// the server makes the mix that raises its centre (D222, D336 §2).
	ReasonDialogueBoost Reason = "dialogueBoost"
	// ReasonAudioTrack is an audio track a person chose that is not the one the original starts with:
	// a browser plays the original's first, and a film converted carries every track (D217 §3, D230).
	ReasonAudioTrack Reason = "audioTrack"
	// ReasonLevellingRaise is a sound levelling raises, on a device whose player cannot raise it
	// itself: its sound through Web Audio, the one way it raises, plays later than D436's bound, so
	// the server's mix carries the raise (D436, D336 §3).
	ReasonLevellingRaise Reason = "levellingRaise"
	// ReasonSoundRangeMode is a sound the person's device plays narrowed, at light compression or night
	// mode: the server makes it, its loud passages compressed (D336 §2, §5).
	ReasonSoundRangeMode Reason = "soundRangeMode"
	ReasonUserChoice     Reason = "userChoice"
)

// Input is everything the decision reads. It holds declared capabilities and the file's own
// facts, never who is asking (D2, D103).
type Input struct {
	Probe           nodeproto.Probe
	PlayableFormats PlayableFormats
	// PreferredDelivery is a person's override of the decision (web-client.md: playback is never a
	// black box): Direct plays the original whatever it holds, HLS converts it on its ladder, and empty
	// leaves the decision its own.
	PreferredDelivery Delivery
	// IsDialogueBoostOn is whether the person plays with the dialogue boost (D83): a sound of more
	// than two channels is then made by the server, its centre raised; with it off, the sound plays
	// as it is wherever the playable formats say it can (D336 §1, §2). How the device makes sound
	// plays no part (D336 §4).
	IsDialogueBoostOn bool
	// IsRaiseTheServers is whether the sound played as it is wants raising to its level, and the
	// device asking cannot raise it itself: its sound through Web Audio, the one way its player
	// raises, plays later than D436's bound. Its ladder's sound, made with the gain, carries the raise.
	IsRaiseTheServers bool
	// SoundRangeMode is the range the person's device plays sound at (D336 §2, §5): any but the full
	// range, the zero value, is made by the server, as the boost is.
	SoundRangeMode nodeproto.SoundRangeMode
	// AudioStreamIndex is the stream index of the audio track a person chose (D230), or nil for the
	// one a player starts with, MainAudio.
	AudioStreamIndex *int
}

// Decision is the answer: how the file plays and why, and the recipe when it is prepared.
type Decision struct {
	Delivery Delivery
	Profile  Profile // empty for Direct
	// NotDirectReasons lists every axis that stopped direct play: container, video, an interlaced
	// picture, audio, bandwidth, boost, a narrowed range, a raise the device leaves to the server, the
	// chosen audio track, then a person's choice.
	NotDirectReasons []Reason
}

// Decide resolves cut-a §6's first question, whether the original plays as it is, and when it
// does not, which profile converts it: its own picture copied (remux) or not decoded (h264), on
// its ladder (D344 §1). An interlaced picture is never copied: it is converted, deinterlaced (D645).
// A disc image's title is never played as it is, whatever a person prefers: its bytes are the
// image's (D350 §4).
func Decide(input Input) Decision {
	if input.PreferredDelivery == Direct && input.Probe.Format.Disc == nil {
		return Decision{Delivery: Direct}
	}
	// Where the client is plays no part: a slow link shows itself by its stalls (D247 §11).
	reasons, videoFits := axisReasons(input)
	audio, hasAudio := playedAudio(input)
	if hasAudio {
		reasons = append(reasons, mixReasons(input, audio)...)
	}
	if main, hasMain := MainAudio(input.Probe); hasAudio && hasMain && audio.StreamIndex != main.StreamIndex {
		reasons = append(reasons, ReasonAudioTrack)
	}
	if input.PreferredDelivery == HLS {
		reasons = append(reasons, ReasonUserChoice)
	}
	if len(reasons) == 0 {
		return Decision{Delivery: Direct}
	}
	profile := Remux
	if !videoFits {
		profile = H264
	}
	return Decision{Delivery: HLS, Profile: profile, NotDirectReasons: reasons}
}

// mixReasons are the ways the person's choices change the sound of audio, the track that plays, which
// only the server can make: the boost, which changes nothing on a source with no centre channel to
// raise; a narrowed range (D336 §2, §5); and a raise the device leaves to the server (D436).
func mixReasons(input Input, audio nodeproto.ProbeStream) []Reason {
	var reasons []Reason
	if input.IsDialogueBoostOn && audio.Audio.ChannelCount > 2 {
		reasons = append(reasons, ReasonDialogueBoost)
	}
	if input.SoundRangeMode != nodeproto.SoundRangeModeFull {
		reasons = append(reasons, ReasonSoundRangeMode)
	}
	if input.IsRaiseTheServers {
		reasons = append(reasons, ReasonLevellingRaise)
	}
	return reasons
}

// axisReasons asks the playable formats' three axes of the original: its container, its picture and the
// audio track that plays. It also says whether the picture can be copied as it is: not where the
// device cannot play its codec, nor where it is interlaced, which a browser plays copied with frames
// dropped (D645).
func axisReasons(input Input) (reasons []Reason, videoFits bool) {
	container, found := ContainerOf(input.Probe.Format)
	if !found || !slices.Contains(input.PlayableFormats.Containers, container) {
		reasons = append(reasons, ReasonContainer)
	}
	videoFits = true
	video, hasVideo := MainVideo(input.Probe)
	if hasVideo {
		name, placed := videoEntry(video)
		videoFits = placed && slices.Contains(input.PlayableFormats.VideoCodecs, name)
	}
	if !videoFits {
		reasons = append(reasons, ReasonVideoCodec)
	}
	if hasVideo && video.Video.IsInterlaced() {
		reasons, videoFits = append(reasons, ReasonInterlaced), false
	}
	// The same test decides which sound a ladder's top copies (D368 §1); heard on devices, VQ86.
	if audio, present := playedAudio(input); present && !PlaysAsItIs(audio, input.PlayableFormats) {
		reasons = append(reasons, ReasonAudioCodec)
	}
	if audio, present := playedAudio(input); present && audio.Audio.FirstPacketStretchMs > 0 {
		reasons = append(reasons, ReasonAudioTiming)
	}
	return reasons, videoFits
}

// playedAudio is the audio track that plays: the one a person chose, when the file has it, or the
// one a player starts with.
func playedAudio(input Input) (nodeproto.ProbeStream, bool) {
	if input.AudioStreamIndex != nil {
		for _, stream := range input.Probe.Streams {
			if stream.Kind == streamKindAudio && stream.StreamIndex == *input.AudioStreamIndex {
				return stream, true
			}
		}
	}
	return MainAudio(input.Probe)
}
