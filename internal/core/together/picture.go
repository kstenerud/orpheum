// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"

	"github.com/kstenerud/orpheum/internal/platform/chars"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// PlaybackPicture is what a player shows over and of its film that its person may choose, as its
// page offers: the subtitle track showing, by the key its page names it by ("" for none), among the
// tracks the core sends its remote (PlaybackTracks, D905 §1); and whether its page offers the
// film's own file in place of its ladder (D418 §4), the one quality its person chooses. A cast's
// remote shows and changes them, the receiver carrying each choice out as its own press
// (PictureChoice; D440 §5). SubtitleOffsetMs is how far its subtitles are moved from the film, later
// when positive, as the player's subtitle timing sets it.
type PlaybackPicture struct {
	SubtitleKey      string `json:"subtitleKey,omitempty"`
	SubtitleOffsetMs int64  `json:"subtitleOffsetMs,omitempty"`
	CanPlayOriginal  bool   `json:"canPlayOriginal,omitempty"`
}

// The bounds of a picture a player may say: a subtitle key's length, in characters, not bytes, as
// a sound's (soundTrackTitleMost), far past any key's.
const (
	subtitleKeyMost = 40
	// The furthest a film's subtitles move either way, as the server keeps a file's subtitle
	// offset (the web's longestSubtitleOffsetMs, held to it by testdata/offset-bounds.json).
	subtitleOffsetMostMs = 600_000
)

// isKnown is whether a player's picture is one it may say: within the bounds.
func (picture *PlaybackPicture) isKnown() bool {
	if picture == nil {
		return true
	}
	return chars.AtMost(picture.SubtitleKey, subtitleKeyMost) && isSubtitleOffset(picture.SubtitleOffsetMs)
}

// PictureChoiceKind is what of a film's picture a choice changes.
type PictureChoiceKind string

// The choices of a film's picture.
const (
	// PictureSubtitles shows the subtitle track Key, or none for "".
	PictureSubtitles PictureChoiceKind = "subtitles"
	// PictureOriginal plays the film's own file in place of its ladder (D418 §4).
	PictureOriginal PictureChoiceKind = "original"
	// PictureSubtitleOffset moves the subtitles Ms from the film, later when positive, as the
	// player's subtitle timing does.
	PictureSubtitleOffset PictureChoiceKind = "subtitleOffset"
	// PictureSubtitleFetched says a subtitle was fetched for the film playing, which its player
	// reads its tracks again to offer (Find subtitles, D224).
	PictureSubtitleFetched PictureChoiceKind = "subtitleFetched"
)

// PictureChoice is one choice of what a film shows, made on a remote for the person's player.
type PictureChoice struct {
	Kind PictureChoiceKind `json:"kind"`
	Key  string            `json:"key,omitempty"`
	Ms   int64             `json:"ms,omitempty"`
}

// isKnown is whether a choice is one a remote may make: a known kind, a key within the bound.
func (choice *PictureChoice) isKnown() bool {
	if choice == nil {
		return false
	}
	switch choice.Kind {
	case PictureSubtitles:
		return chars.AtMost(choice.Key, subtitleKeyMost) && choice.Ms == 0
	case PictureSubtitleOffset:
		return choice.Key == "" && isSubtitleOffset(choice.Ms)
	case PictureOriginal, PictureSubtitleFetched:
		return choice.Key == "" && choice.Ms == 0
	}
	return false
}

// isSubtitleOffset is whether ms is a move of a film's subtitles a player may make, within the bound.
func isSubtitleOffset(ms int64) bool {
	return ms >= -subtitleOffsetMostMs && ms <= subtitleOffsetMostMs
}

// relayPicture passes a member's choice of what their film shows to their own other devices that
// play it, as relaySound passes a sound's (relayToOwnPlayers); a choice no remote may make is
// refused.
func (current *session) relayPicture(ctx context.Context, who *member, from *device, choice *PictureChoice) {
	if !choice.isKnown() {
		from.send(Refusal(codeInvalid, "no picture a remote may choose", 0))
		return
	}
	current.logger.InfoContext(ctx, "watch together: a remote chose its film's picture",
		append([]any{slogx.EventKey, "togetherPictureChosen"},
			append(current.deviceAttributes(who, from), "kind", string(choice.Kind), "key", choice.Key, "ms",
				choice.Ms)...)...)
	current.relayToOwnPlayers(who, from, Outbound{
		Type: MessagePicture, FromDeviceID: from.id, Picture: choice,
	})
}
