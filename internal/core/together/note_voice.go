// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// The kinds of note a voice device sends of its calls and its microphone.
const (
	// NoteVoiceStats is a voice call's receiver's own statistics, every ten seconds (D262 §1).
	NoteVoiceStats NoteKind = "voiceStats"
	// NoteVoiceCall is a step a voice call took, so a call that never connects says how far it got.
	NoteVoiceCall NoteKind = "voiceCall"
	// NoteVoiceOff is voice turning off, and why: the person left ("left"), or a call could not
	// connect ("unreachable"). Calls of 8 s ended with nothing to say whether a person or a failure
	// ended them (the owner's test, 2026-10-08).
	NoteVoiceOff NoteKind = "voiceOff"
	// NoteVoiceTalk is a person's microphone, while they hear voice: opened ("talking"), closed
	// ("stopped"), muted or unmuted (D281 §2, §3).
	NoteVoiceTalk NoteKind = "voiceTalk"
	// NoteVoiceRelayed is a voice call with PartnerDeviceID that asked the relay, once its attempt
	// through it connected or failed: RelayAccount says why and what came of it (D727 §5).
	NoteVoiceRelayed NoteKind = "voiceRelayed"
)

// VoiceStats is one voice call as its receiver measured it since it began: which partner, how
// far the sound came and how long the jitter buffer held it and aimed to, the share of its samples
// concealed apart from silence, packets lost, arriving too late and recovered by FEC, and the path,
// "direct" or the relay's "udp", "tcp" or "tls" (D262 §1, §4).
type VoiceStats struct {
	PartnerDeviceID      int64   `json:"partnerDeviceId"`
	RoundTripMs          int64   `json:"roundTripMs"`
	JitterBufferMs       int64   `json:"jitterBufferMs"`
	JitterBufferTargetMs int64   `json:"jitterBufferTargetMs"`
	ConcealedShare       float64 `json:"concealedShare"`
	PacketsLost          int64   `json:"packetsLost"`
	// PacketsReceived, beside PacketsLost, is the share lost; SentLossShare, the share of its own
	// voice's packets its partner last reported lost, 0 to 1: its link's sending side, which it judges
	// its link by with the round trip (D740 §10).
	PacketsReceived int64   `json:"packetsReceived"`
	SentLossShare   float64 `json:"sentLossShare"`
	PacketsLate     int64   `json:"packetsLate"`
	FECPackets      int64   `json:"fecPackets"`
	Path            string  `json:"path"`
	// ReceivedLevel and SentLevel are how loud, on average from 0 to 1, what the receiver got and
	// what its microphone sent were; Playback, how it plays what it gets: "webAudio", or its audio
	// element while Web Audio is "elementSuspended", "elementInterrupted", "elementClosed", or absent
	// ("element"); or "elementBlocked", its element refused for want of a tap while Web Audio does not
	// run, so no one hears it (the owner's test, 2026-10-11); or "webAudioElementBlocked", refused
	// while Web Audio runs, which Chrome then feeds nothing (the owner's test, 2026-12-15). A call
	// that carries silence, or plays to no one, says so (the owner's test, 2026-10-08, where an
	// iPhone and an Android phone connected and neither heard the other).
	ReceivedLevel float64 `json:"receivedLevel"`
	SentLevel     float64 `json:"sentLevel"`
	// SentKbps is the bitrate the receiver's own voice is encoded at as it says, in kbit/s, which
	// steps down as its partner reports loss (D737 §1); 0 where the browser does not say (Firefox).
	SentKbps int64  `json:"sentKbps"`
	Playback string `json:"playback"`
	// PlayedLevel is the loudest the receiver's Web Audio played of the voice since it last said, from
	// 0 to 1, after its person's volume for it, and 0 while its element plays it: Chrome's received
	// level reads 0 while Web Audio plays, so sound that arrived and went unheard said nothing of
	// whether it was played (production, 2026-11-30). Absent from a client that does not say.
	PlayedLevel float64 `json:"playedLevel,omitempty"`
	// RingLevel is what the device's Talk button's ring read of its voice going out, from 0 to 1, as
	// the call was measured: a ring that stayed still on an Android phone hosting said nothing of
	// whether it read nothing or showed nothing (the owner's test, 2026-10-11).
	RingLevel float64 `json:"ringLevel,omitempty"`
	// PartnerGain is the volume the receiver's person set for the partner's voice, 1 as it came: a
	// voice heard with its slider at 0 said nothing of whether the slider reached the call (the
	// owner's test, 2026-10-12). Absent from a client that does not say.
	PartnerGain *float64 `json:"partnerGain,omitempty"`
	// LevellingGain is the gain the page's own levelling raises its microphone by now, and
	// LevellingGainHighest its highest over the last 10 s; MicrophoneLevel, the microphone's level before
	// it, and NoiseFloor, the room's, from 0 to 1. Echo cancellation, noise suppression and gain control
	// are what the browser applied to the microphone. A pause's raised noise said nothing of whether
	// the levelling raised it (the research on the room's noise, 2026-12-04). Each absent where unsaid.
	LevellingGain        *float64 `json:"levellingGain,omitempty"`
	LevellingGainHighest *float64 `json:"levellingGainHighest,omitempty"`
	MicrophoneLevel      *float64 `json:"microphoneLevel,omitempty"`
	NoiseFloor           *float64 `json:"noiseFloor,omitempty"`
	HasEchoCancellation  *bool    `json:"hasEchoCancellation,omitempty"`
	HasNoiseSuppression  *bool    `json:"hasNoiseSuppression,omitempty"`
	HasAutoGainControl   *bool    `json:"hasAutoGainControl,omitempty"`
	// IsElementPaused is whether the voice's audio element is paused, absent where the call has none
	// yet; HasPageBeenActive, whether the page has ever had a tap or a key
	// (navigator.userActivation.hasBeenActive), absent where the browser does not say, which the log
	// says is unknown. A guest on Firefox for Android heard no voice after Join, its element not
	// refused, with nothing to say whether it played or the page had a tap (the owner, 2026-12-20).
	IsElementPaused   *bool `json:"isElementPaused,omitempty"`
	HasPageBeenActive *bool `json:"hasPageBeenActive,omitempty"`
}
