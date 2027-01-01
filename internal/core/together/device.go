// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"crypto/sha256"
	"time"
)

// device is one connected client of a member.
type device struct {
	id int64
	// credentialHash is the hash of the membership credential it said hello with, by which a guest's
	// sending device's next cast replaced cuts its receiver off (D520 §1).
	credentialHash [sha256.Size]byte
	// signedInDevice is the person's device it said hello signed in as (SignedIn.DeviceID), or 0
	// for a device that said hello signed in to nothing, as a guest's by link alone.
	signedInDevice int64
	role           DeviceRole
	canSetRate     bool
	buffering      bool
	suspended      SuspendReason
	rttMs          int64
	lastPing       pingHeard // notePing
	// leavesDriftUpTo is how far off its group its page last said it leaves its player uncorrected
	// (Inbound.LeavesDriftUpToMs, D911 §1); 0 where its last state said none.
	leavesDriftUpTo time.Duration
	// hasBeenReady is whether it has once said it is ready to play: until then the roster shows it
	// loading.
	hasBeenReady bool
	// cannotKeepUp is what the device last said of a link too slow for its lowest quality (D247 §8).
	cannotKeepUp *CannotKeepUp
	// playing is whether its player last said it plays, and playerChangedAt when it last said it
	// began or stopped playing or buffering; zero until its first state.
	playing         bool
	playerChangedAt time.Time
	// standing is what its page last said it waits on.
	standing Standing
	// isLinkPoor is its own last word that its link is poor (takeLink); false until it says.
	isLinkPoor bool
	// isSendingVoice is its own last word that its voice sends (takeVoiceSending); false until it says.
	isSendingVoice bool
	// casting is the cast its browser last said it makes (takeCasting); nil for none, and until it says.
	casting *Casting
	// cast is the cast whose credential it said hello with, its castee's or its remote's, found as it
	// says anything (heardFrom); nil for any other device. saysCastState is whether it has said what
	// state that cast is in, as only its castee does, which its roster entry then shows (D555 §4).
	cast          *casting
	saysCastState bool
	// playback is how its player last said it plays the film, in a playback message: delivered as it
	// is or converted, at which quality, on what link (D371 §4); nil until it says. It is kept, since
	// a device says it only as it changes (D905 §4).
	playback *Playback
	// listed is the tracks of the playback its playback names, as the playbacks keep them (findTracks):
	// sent its session once the session's film is theirs (takeTracks); nil for none.
	listed *FoundTracks
	// tracks are the tracks of the playback it, a castee, last named, as its session was sent them
	// (takeTracks, D905 §1); nil until then, and for any other device.
	tracks *PlaybackTracks
	// runSince is the start of its current run, its place in line for the lead: when the core first
	// heard it playing or ready with the session's film since its last run ended, by the core's clock
	// at microsecond resolution; zero while it has none (D377 §2; takeRun).
	runSince time.Time
	// isPageHidden is its page's word that its browser hid it, its film paused (a locked phone): it
	// cannot lead while it is (D372 §5).
	isPageHidden bool
	// stalledSince is when its state first said it buffers while its Watch Together group played,
	// which the group does not wait for (D373 §1); zero while it plays on, and once the group stops
	// playing, its loading then the start's (takeStall).
	stalledSince time.Time
	// isSwitchingSound is whether its stall began, and has stayed, its player's refill after a seek
	// it made to switch its sound (Inbound.IsSwitchingSound), which is given soundSwitchGrace (D906).
	isSwitchingSound bool
	// playerFileID is the film its player has loaded, as its latest state said, or as it put it on
	// itself; 0 while it has none: not yet loaded, its player gone, or its film handed to a cast's
	// receiver. Only a device whose player has the session's film contends for the lead (D374 §1).
	playerFileID int64
	// hasContended is whether it has contended for the lead since it attached: its first time is its
	// arriving as a player, when the newest of the host's takes the lead (arrived, D371 §3).
	hasContended bool
	// catchingUpSince is when it, the leader, played again after a stall its group played on through
	// within the grace: until its state is in step with the group it catches up as a follower would,
	// and its states do not place the group, so no one sees a stretch twice (D374); zero otherwise.
	catchingUpSince time.Time
	// place is where its latest state put its player, and whether that is a position of its own, to
	// present should it be chosen to lead a group no one leads (D377 §4; placeByNewLeader).
	place devicePlace
	send  Sender
}

// takeState keeps what a device says of itself: a state report's buffering and round trip, the first
// that is not buffering making it one that has been ready; a suspension, or its end; its playback,
// said in a playback message alone (D905 §4), with the tracks the playbacks list for it.
func (each *device) takeState(message Inbound) {
	switch message.Type {
	case MessageState:
		each.buffering = message.IsBuffering
		each.playerFileID = message.FileID
		if !message.IsBuffering && message.FileID != 0 {
			each.hasBeenReady = true
		}
		if message.RTTMs > 0 {
			each.rttMs = message.RTTMs
		}
		each.cannotKeepUp = message.CannotKeepUp
		each.leavesDriftUpTo = time.Duration(message.LeavesDriftUpToMs) * time.Millisecond
	case MessageSuspend:
		each.suspended = message.Reason
	case MessageResume:
		each.suspended = ""
	case MessagePlayback:
		if message.Playback != nil && message.Playback.isKnown() {
			each.playback, each.listed = message.Playback, message.listed
		}
	case MessageHello, MessagePing, MessageCommand, MessageRTC, MessageNote, MessageStanding, MessageSound,
		MessagePicture, MessageCastState, MessageLink, MessageVoiceSending, MessageCasting, MessageRole, MessageWelcome,
		MessagePong, MessageGroup, MessageRoster, MessageError, MessageEnded, MessageHostMoved,
		MessageFilmTaken, MessageTracks:
	}
}
