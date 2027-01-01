// SPDX-License-Identifier: AGPL-3.0-or-later

package together

// How a client is told the group, its people and their devices: the views a welcome and a roster
// carry, and the device that cannot keep up.

// GroupState is the group's play state (watch-together.md, Sync): Waiting is to play, standing where
// its leader is until the leader plays (D371 §1).
type GroupState string

// The group states.
const (
	GroupIdle    GroupState = "idle"
	GroupWaiting GroupState = "waiting"
	GroupPaused  GroupState = "paused"
	GroupPlaying GroupState = "playing"
)

// GroupView is the group as a client is told it: its state, where it is, how fast, what plays, and
// the named event that made it so (D188).
type GroupView struct {
	State      GroupState `json:"state"`
	PositionMs int64      `json:"positionMs"`
	Rate       float64    `json:"rate"`
	FileID     int64      `json:"fileId"`
	// ItemID is the title FileID plays as (Played), 0 for the one it is filed as first.
	ItemID int64 `json:"itemId,omitempty"`
	// FilmName, PosterSha256 and DurationMs are what FileID is called, its poster and its length, for
	// a guest by link alone, who cannot read its title (D762); absent where unknown.
	FilmName     string `json:"filmName,omitempty"`
	PosterSha256 string `json:"posterSha256,omitempty"`
	// StillSha256 is the 16:9 picture shown in the poster's place, for a film with no poster.
	StillSha256 string `json:"stillSha256,omitempty"`
	DurationMs  int64  `json:"durationMs,omitempty"`
	// ShowName, SeasonNumber and EpisodeNumber are the second line of an episode, Year and Genres (its
	// first two) of a film, for the same guest (D787 §9); each absent where unknown.
	ShowName      string   `json:"showName,omitempty"`
	SeasonNumber  int64    `json:"seasonNumber,omitempty"`
	EpisodeNumber int64    `json:"episodeNumber,omitempty"`
	Year          int64    `json:"year,omitempty"`
	Genres        []string `json:"genres,omitempty"`
	// Event is what changed, by the member ByMemberID; a client words it (D188).
	Event      EventKind `json:"event,omitempty"`
	ByMemberID int64     `json:"byMemberId,omitempty"`
	// SeekedFromMs is where a seek jumped from; PositionMs is where it jumped to.
	SeekedFromMs int64 `json:"seekedFromMs,omitempty"`
	// IsHeldPlaying is whether a Paused group is held for want of a player, everyone's screen gone
	// while it played, and plays on from where it stands as one comes back (D375); false for a
	// person's pause, which stays paused.
	IsHeldPlaying bool `json:"isHeldPlaying,omitempty"`
}

// EventKind is what changed the group: a code a client words for its viewer, never words.
type EventKind string

// The events.
const (
	EventPlayed      EventKind = "played"
	EventPaused      EventKind = "paused"
	EventSeeked      EventKind = "seeked"
	EventChangedRate EventKind = "changedRate"
	EventChangedItem EventKind = "changedItem"
	EventStopped     EventKind = "stopped"
	// EventLeaderPlays is the group playing from where its leader plays, the leader playing after
	// the group stood for it: put on, played, sought or stalled (D371 §1).
	EventLeaderPlays EventKind = "leaderPlays"
	// EventWaitingFor is the group standing where its leader is, the leader paused by its browser, or
	// a cast's receiver stalled: the group's position is the leader's (D371 §1). A Watch Together
	// group waits for no one's stall (D373 §1).
	EventWaitingFor EventKind = "waitingFor"
	// EventEveryoneLeft is the group held Paused where it stood as its leader went with no one left
	// who can lead: every player gone, its page elsewhere or hidden (D372 §7). It keeps whether it
	// was playing (GroupView.IsHeldPlaying), which a player's return carries on (D375).
	EventEveryoneLeft EventKind = "everyoneLeft"
	// EventResumedOnReturn is a group held for want of a player, which was playing, standing where
	// it was held for the first contender back, which leads it from there (Waiting, D375 §2).
	EventResumedOnReturn EventKind = "resumedOnReturn"
)

// Rights are what a guest may do to playback, each given or withheld by the host in their link
// (D271 §4): play and pause, the position, and the episode after or before (D471 §2). Putting on
// another film, stopping it and its rate stay the host's.
type Rights struct {
	CanPlayPause bool `json:"canPlayPause"`
	CanSeek      bool `json:"canSeek"`
	CanNext      bool `json:"canNext"`
}

// everyRight is the host's rights.
func everyRight() Rights { return Rights{CanPlayPause: true, CanSeek: true, CanNext: true} }

// MemberView is one member in the roster: a person, with their devices.
type MemberView struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// JoinOrder is their place in the order the session's people joined it, from 0, the host's: kept
	// while they are in, whoever leaves, so every device gives them the same colour (D740 §2); the
	// host's 0 omitted.
	JoinOrder int  `json:"joinOrder,omitempty"`
	IsHost    bool `json:"isHost,omitempty"`
	// Rights is a guest's: what they may do to playback, none until the host gives them control, so
	// the guest's controls and the host's Can control switch follow it at once (R24, D752 §7); absent
	// for the host, who may do anything.
	Rights *Rights `json:"rights,omitempty"`
	// Device is the name of the device they joined on, as it named itself, by which every device tells
	// two people of one name apart (D742 §3); absent until such a device attaches.
	Device  string       `json:"device,omitempty"`
	Devices []DeviceView `json:"devices"`
	// LostAtMs is when their connection was lost, in milliseconds of the Unix epoch: the last device of
	// their own, no castee, went without their leaving. Kept, everyone's minutes counting from it,
	// until one is back or the session ends; absent while one is attached (D867 §1, §12).
	LostAtMs int64 `json:"lostAtMs,omitempty"`
}

// DeviceView is one of a member's devices, its role and its health.
type DeviceView struct {
	ID          int64         `json:"id"`
	Role        DeviceRole    `json:"role"`
	IsBuffering bool          `json:"isBuffering,omitempty"`
	Suspended   SuspendReason `json:"suspended,omitempty"`
	// CannotKeepUp is the device's word that even its lowest quality is beyond its link (D247 §8).
	CannotKeepUp *CannotKeepUp `json:"cannotKeepUp,omitempty"`
	// Status is where a playing device stands with its group; empty for a voice device, and for
	// one with nothing to wait on while the session plays nothing.
	Status DeviceStatus `json:"status,omitempty"`
	// IsLeader is whether the device leads the session: the screen that is the film, whose position
	// is the group's (D371 §1).
	IsLeader bool `json:"isLeader,omitempty"`
	// LeadsBecause is why the leader leads, the why of its leaderChanged log line with a gone
	// leader's goneBecause after a colon ("leaderGone:hidden"); empty for every other device. A
	// person's debug view shows it (plans: Show debug tools).
	LeadsBecause string `json:"leadsBecause,omitempty"`
	// IsCatchingUp is whether the core holds the device, the leader, catching up to its group after
	// a stall the group played on through (D374): its page follows the group until the core says it
	// is in step, and leads only then; the core alone judges (D908). False for every other device.
	IsCatchingUp bool `json:"isCatchingUp,omitempty"`
	// Playback is how the device's player says it plays the film, which a cast's remote shows
	// (D371 §4); nil until it says.
	Playback *Playback `json:"playback,omitempty"`
	// CastState is, for a cast's castee, what state its cast is in, which its remote shows (D555
	// §4); empty for every other device.
	CastState CastState `json:"castState,omitempty"`
	// IsLinkPoor is the device's own word that its link is poor (Link, D740 §10), which marks its
	// person's chip on every device.
	IsLinkPoor bool `json:"isLinkPoor,omitempty"`
	// IsCastee is whether the device is a cast's in its person's place, a TV they cast to, which
	// never counts as their presence: their status follows a device of their own (D867 §12).
	IsCastee bool `json:"isCastee,omitempty"`
	// IsSendingVoice is the device's own word that its voice sends (MessageVoiceSending), by which
	// the others' devices judge they cannot hear it (D867 §12).
	IsSendingVoice bool `json:"isSendingVoice,omitempty"`
}

// CannotKeepUp is a device whose link carries less than its lowest quality needs, with both
// numbers, which everyone in the session is told (D247 §8): LinkKbps 0 when it was not measured.
type CannotKeepUp struct {
	LinkKbps   int64 `json:"linkKbps,omitempty"`
	LowestKbps int64 `json:"lowestKbps"`
}
