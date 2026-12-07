// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/chars"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Playback is how a device's player plays the film, as it says in its state: the delivery, "direct"
// for the file as it is or "converted" for its ladder, the quality it plays in kb/s, and the link it
// estimated as it chose that quality, in kb/s, each 0 while unknown. The owner: "The controller side
// should get information about playback, such as the transcoding and bandwidth choices" (D371 §4).
type Playback struct {
	// PlaybackID is the player's playback, which a cast's remote puts in its problem report; 0 where
	// it does not say. Safe to tell every member: no route acts on a playback by its id but the
	// admin's, and the playback's own routes take its secret token (proposals-2026-12-02 E6).
	PlaybackID  int64  `json:"playbackId,omitempty"`
	Delivery    string `json:"delivery"`
	QualityKbps int64  `json:"qualityKbps,omitempty"`
	LinkKbps    int64  `json:"linkKbps,omitempty"`
	// Sound is how the player's film sounds, the choices its page offers, which a cast's remote shows
	// and changes (SoundChoice); nil where the player does not say.
	Sound *PlaybackSound `json:"sound,omitempty"`
	// Picture is what the player shows that its page offers to choose, its subtitles and the
	// original, which a cast's remote shows and changes (PictureChoice); nil where it does not say.
	Picture *PlaybackPicture `json:"picture,omitempty"`
}

// PlaybackSound is how a player's film sounds and what its person may choose of it, as its page
// offers: the dialogue boost, on or off, nil where the film has no boosted mix to switch to (D222,
// D336); levelling (D226); and the audio track playing among the file's own (D230 §5). A Fire TV's
// own controls are hidden while it is controlled, so its sound could only be changed after taking
// control back (the owner, VQ116's run). SoundOffsetMs is how far the device moves its sound from
// its picture, later when positive, which a remote moves for a TV that plays one of them late (the
// owner, 2026-11-06: "Put a control in watch together and cast"); nil where its page offers none.
// Channels are the levels of the sounds it mixes, each set from a cast's remote apart from the TV's
// own volume (D440 §2): the film's alone so far. FileSoundOffset is the file's own offset for the
// person (D537), which a remote shows and sets under Sound timing beside the device's; nil where
// its page offers none.
type PlaybackSound struct {
	IsBoostOn     *bool          `json:"isBoostOn,omitempty"`
	IsLevellingOn bool           `json:"isLevellingOn,omitempty"`
	AudioStreamID int64          `json:"audioStreamId,omitempty"`
	AudioTracks   []SoundTrack   `json:"audioTracks,omitempty"`
	SoundOffsetMs *int64         `json:"soundOffsetMs,omitempty"`
	Channels      []SoundChannel `json:"channels,omitempty"`
	// FileSoundOffset is the file's own sound offset as it stands for the player's person (D537).
	FileSoundOffset *FileSoundOffset `json:"fileSoundOffset,omitempty"`
	// SoundRange is the range the player's device plays sound at (D336 §2, §5), which a cast's remote
	// shows and changes (D598 §3): one of the preferences package's ranges, empty where its page offers
	// none.
	SoundRange string `json:"soundRange,omitempty"`
}

// The ranges a device plays sound at, by the names the preferences package keeps them by: the
// film's own, light compression and night mode (D336 §2, §5).
const (
	soundRangeFull  = "full"
	soundRangeLight = "light"
	soundRangeNight = "night"
)

// isSoundRange is whether soundRange names one of the ranges a device plays sound at.
func isSoundRange(soundRange string) bool {
	switch soundRange {
	case soundRangeFull, soundRangeLight, soundRangeNight:
		return true
	}
	return false
}

// FileSoundOffset is a file's own sound offset as it stands for a player's person (D537): every
// person's, an admin's, 0 for in step, and the person's own, which overrides it for them, nil while
// they keep none.
type FileSoundOffset struct {
	EveryonesMs int64  `json:"everyonesMs"`
	OwnMs       *int64 `json:"ownMs,omitempty"`
}

// isKnown is whether a file's offset is one a player may say: each within the bound.
func (offset *FileSoundOffset) isKnown() bool {
	if offset == nil {
		return true
	}
	return isSoundOffset(offset.EveryonesMs) && (offset.OwnMs == nil || isSoundOffset(*offset.OwnMs))
}

// SoundChannel is one sound a player mixes, its level and whether it is muted, as a cast's remote
// shows and sets it (D440 §2, §5): the film's (ChannelFilm), its level the film's volume from 0 to
// 1 as the player's own slider sets it.
type SoundChannel struct {
	Channel string  `json:"channel"`
	Level   float64 `json:"level,omitempty"`
	IsMuted bool    `json:"isMuted,omitempty"`
}

// ChannelFilm is the film's own sound among a player's channels.
const ChannelFilm = "film"

// soundChannelsMost is the most channels a player may say: the film and a session's voices, far
// past any session's.
const soundChannelsMost = 16

// isKnown is whether a channel is one a player mixes, at a level within its bounds.
func (channel SoundChannel) isKnown() bool {
	return channel.Channel == ChannelFilm && channel.Level >= 0 && channel.Level <= 1
}

// SoundTrack is one of a file's own audio tracks as a remote names it: its stream, its language
// (BCP 47, empty where nothing names one), its container's title, and its kind ("plain",
// "commentary" or "described").
type SoundTrack struct {
	StreamID       int64  `json:"streamId"`
	Language       string `json:"language,omitempty"`
	ContainerTitle string `json:"containerTitle,omitempty"`
	Kind           string `json:"kind,omitempty"`
}

// The bounds of a sound a player may say, far past any file's: a film's tracks, a language tag's
// length and a container title's, in characters, not bytes (the owner, 2026-12-07: "For text,
// restrict on characters not bytes"): a title of 100 CJK letters is as long as one of 100 ASCII ones.
// A receiver cuts a longer title to the bound and keeps the first soundTracksMost tracks before it
// says them (web/apps/cast-receiver's sound-panel.ts), so its remote still gets its choices; a
// playback past them is a malformed one, dropped whole.
const (
	soundTracksMost      = 32
	soundLanguageMost    = 35
	soundTrackTitleMost  = 100
	soundTrackKindPlain  = "plain"
	soundTrackCommentary = "commentary"
	soundTrackDescribed  = "described"
	// The furthest a device's sound moves from its picture either way, as a
	// device's own setting is bounded (PUT /me/devices/{id}); the player's longestSoundOffsetMs
	// reads it from testdata/offset-bounds.json too.
	soundOffsetMostMs = 2000
)

// isKnown is whether a player's sound is one it may say: within the bounds, of known kinds.
func (sound *PlaybackSound) isKnown() bool {
	if sound == nil {
		return true
	}
	if sound.AudioStreamID < 0 || len(sound.AudioTracks) > soundTracksMost {
		return false
	}
	if !sound.isTimingAndRangeKnown() || len(sound.Channels) > soundChannelsMost {
		return false
	}
	for _, channel := range sound.Channels {
		if !channel.isKnown() {
			return false
		}
	}
	for _, track := range sound.AudioTracks {
		switch track.Kind {
		case "", soundTrackKindPlain, soundTrackCommentary, soundTrackDescribed:
		default:
			return false
		}
		if track.StreamID < 0 || !chars.AtMost(track.Language, soundLanguageMost) ||
			!chars.AtMost(track.ContainerTitle, soundTrackTitleMost) {
			return false
		}
	}
	return true
}

// isTimingAndRangeKnown is whether a player's sound timings, the device's and the file's, are
// within their bounds, and its range, where it says one, is one a device plays at.
func (sound *PlaybackSound) isTimingAndRangeKnown() bool {
	if sound.SoundOffsetMs != nil && !isSoundOffset(*sound.SoundOffsetMs) {
		return false
	}
	if sound.SoundRange != "" && !isSoundRange(sound.SoundRange) {
		return false
	}
	return sound.FileSoundOffset.isKnown()
}

// SoundChoiceKind is what of a film's sound a choice changes.
type SoundChoiceKind string

// The choices of a film's sound.
const (
	// SoundBoost turns the dialogue boost on or off (IsOn).
	SoundBoost SoundChoiceKind = "boost"
	// SoundLevelling turns levelling on or off (IsOn).
	SoundLevelling SoundChoiceKind = "levelling"
	// SoundAudioTrack plays another of the file's audio tracks (StreamID).
	SoundAudioTrack SoundChoiceKind = "audioTrack"
	// SoundOffset moves the device's sound from its picture (Ms).
	SoundOffset SoundChoiceKind = "soundOffset"
	// SoundChannelLevel sets one channel's level and mute on the player (Channel, Level, IsMuted),
	// for the session alone, apart from the TV's own volume (D440 §2).
	SoundChannelLevel SoundChoiceKind = "channel"
	// SoundFileOffset keeps Ms as the person's own offset for the file playing (D537 §2), or, with
	// IsEveryones, makes it every person's, an admin's (D537 §3).
	SoundFileOffset SoundChoiceKind = "fileSoundOffset"
	// SoundRangeChoice keeps Range as the range the player's device plays sound at (D598 §3), its
	// film asked for again with its sound made at it.
	SoundRangeChoice SoundChoiceKind = "soundRange"
)

// SoundChoice is one choice of how a film sounds, made on a remote for the person's player.
type SoundChoice struct {
	Kind     SoundChoiceKind `json:"kind"`
	IsOn     bool            `json:"isOn,omitempty"`
	StreamID int64           `json:"streamId,omitempty"`
	Ms       int64           `json:"ms,omitempty"`
	Channel  string          `json:"channel,omitempty"`
	Level    float64         `json:"level,omitempty"`
	IsMuted  bool            `json:"isMuted,omitempty"`
	// IsEveryones makes a file's offset every person's (SoundFileOffset).
	IsEveryones bool `json:"isEveryones,omitempty"`
	// Range is the range chosen (SoundRangeChoice).
	Range string `json:"range,omitempty"`
}

// isKnown is whether a choice is one a remote may make: a known kind, a track by a stream, a
// channel the player mixes at a level within its bounds.
func (choice *SoundChoice) isKnown() bool {
	if choice == nil {
		return false
	}
	switch choice.Kind {
	case SoundBoost, SoundLevelling:
		return !choice.IsEveryones
	case SoundRangeChoice:
		return isSoundRange(choice.Range) && !choice.IsEveryones
	case SoundAudioTrack:
		return choice.StreamID > 0
	case SoundOffset:
		return isSoundOffset(choice.Ms) && !choice.IsEveryones
	case SoundFileOffset:
		return isSoundOffset(choice.Ms)
	case SoundChannelLevel:
		return SoundChannel{Channel: choice.Channel, Level: choice.Level, IsMuted: choice.IsMuted}.isKnown()
	}
	return false
}

// isSoundOffset is whether ms is a move of a device's sound it may make, within the bound.
func isSoundOffset(ms int64) bool {
	return ms >= -soundOffsetMostMs && ms <= soundOffsetMostMs
}

// The deliveries a player says it plays by.
const (
	DeliveryDirect    = "direct"
	DeliveryConverted = "converted"
)

// isKnown is whether a player's playback is one a device may say: a known delivery, and no negative
// quality or link.
func (playback Playback) isKnown() bool {
	return (playback.Delivery == DeliveryDirect || playback.Delivery == DeliveryConverted) &&
		playback.PlaybackID >= 0 && playback.QualityKbps >= 0 && playback.LinkKbps >= 0 &&
		playback.Sound.isKnown() && playback.Picture.isKnown()
}

// takeAside takes what a device says that moves no one's place: a note logged, its standing, a sound
// chosen for its person's player, or how it plays said alone, as a cast's receiver says it in the
// cast's session while it leads its person's Watch Together session (D434 §1).
func (current *session) takeAside(ctx context.Context, now time.Time, who *member, from *device, message Inbound) {
	switch message.Type {
	case MessageNote:
		current.logNote(ctx, now, who, from, message.Note)
	case MessageStanding:
		current.takeStanding(ctx, who, from, message.Standing)
	case MessageSound:
		current.relaySound(ctx, who, from, message.Sound)
	case MessagePicture:
		current.relayPicture(ctx, who, from, message.Picture)
	case MessagePlayback:
		from.takeState(message)
		current.sendRosterIfChanged()
	case MessageHello, MessagePing, MessageState, MessageCommand, MessageSuspend, MessageResume, MessageCastState,
		MessageRTC, MessageWelcome, MessagePong, MessageGroup, MessageRoster, MessageRejected, MessageEnded:
		// Handle takes these itself, never here.
	}
}

// relaySound passes a member's choice of their film's sound to their own other devices that play
// it, which carry it out as their own press; in a cast, to its receiver from its remote, whatever its
// part there, as the receiver that leads its person's Watch Together session is only a panel in the
// cast's (D364 §11); another member's devices are never told, and a choice no remote may make is
// refused.
func (current *session) relaySound(ctx context.Context, who *member, from *device, choice *SoundChoice) {
	if !choice.isKnown() {
		from.send(Outbound{V: ProtocolVersion, Type: MessageRejected, Code: codeInvalid})
		return
	}
	current.logger.InfoContext(ctx, "watch together: a remote chose its film's sound",
		append([]any{slogx.EventKey, "togetherSoundChosen"}, append(current.deviceAttributes(who, from),
			"kind", string(choice.Kind), "isOn", choice.IsOn, "streamId", choice.StreamID, "ms", choice.Ms,
			"channel", choice.Channel, "level", choice.Level, "isMuted", choice.IsMuted,
			"isEveryones", choice.IsEveryones, "range", choice.Range)...)...)
	current.relayToOwnPlayers(who, from, Outbound{
		V: ProtocolVersion, Type: MessageSound, FromDeviceID: from.id, Sound: choice,
	})
}

// relayToOwnPlayers sends a remote's choice, relayed, to its member's other devices that play the
// film: in a cast, to its receiver from its remote, whatever its part there, as the receiver that
// leads its person's Watch Together session is only a panel in the cast's (D364 §11); another
// member's devices are never told.
func (current *session) relayToOwnPlayers(who *member, from *device, relayed Outbound) {
	for _, each := range who.devices {
		if each.id != from.id && (each.role.plays() || current.isCast) {
			each.send(relayed)
		}
	}
}
