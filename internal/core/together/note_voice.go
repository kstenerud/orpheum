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
