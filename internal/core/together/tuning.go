// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// Tuning is how a device follows its group, the settings' numbers as each device is welcomed with
// them, so they are tuned while testing without a new client (D250 §1).
type Tuning struct {
	// LeaveDriftUpToMs is how far off the group's position a player is left alone.
	LeaveDriftUpToMs int64 `json:"leaveDriftUpToMs"`
	// NudgeMostPercent is the most a nudge plays faster or slower, as a percent of the group's rate.
	NudgeMostPercent int64 `json:"nudgeMostPercent"`
	// SeekDriftBeyondMs is how far off a player seeks rather than nudges.
	SeekDriftBeyondMs int64 `json:"seekDriftBeyondMs"`
	// SeekOnlyLeaveDriftUpToMs is how far off the group's position a player that corrects by seeks
	// alone is left alone: one whose rate's changes cost it more than LeaveDriftUpToMs (D268 §2).
	SeekOnlyLeaveDriftUpToMs int64 `json:"seekOnlyLeaveDriftUpToMs"`
	// ReceiverLeaveDriftUpToMs is how far off the group's position a player whose film plays on a
	// wireless receiver, AirPlay's, is left alone, nudged or sought by nothing (D522 §2); the most a
	// page's leavesDriftUpToMs is taken for as the core judges it in step (D911 §2).
	ReceiverLeaveDriftUpToMs int64 `json:"receiverLeaveDriftUpToMs"`
	// CatchUpBufferPercent is how full a player catching up aims to have its buffer when the group
	// reaches it (D250 §4).
	CatchUpBufferPercent int64 `json:"catchUpBufferPercent"`
	// SettleAfterChangeMs is how long after it starts playing, finishes a seek or changes its rate
	// a player's position is not read for drift: Safari's stands still for a moment then (D250 §7).
	SettleAfterChangeMs int64 `json:"settleAfterChangeMs"`
	// SnapSeeksBeyondMs is how far a seek must jump to be snapped to a keyframe (D285 §1): the
	// server's own, not sent; zero keeps the session's.
	SnapSeeksBeyondMs int64 `json:"-"`
	// ShouldNudgeKeepPitch is whether a nudged player's sound keeps its pitch (D250 §7).
	ShouldNudgeKeepPitch bool `json:"shouldNudgeKeepPitch"`
	// ShouldCancelMicrophoneEcho is whether the browser cancels echo on a person's microphone for
	// voice (D63: headphones need none); on Android it makes a call of it.
	ShouldCancelMicrophoneEcho bool `json:"shouldCancelMicrophoneEcho"`
	// ShouldBrowserLevelMicrophone is whether the browser's gain control and noise suppression work on a
	// person's microphone for voice.
	ShouldBrowserLevelMicrophone bool `json:"shouldBrowserLevelMicrophone"`
}
