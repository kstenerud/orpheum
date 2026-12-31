// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"encoding/json"
	"math"
	"os"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/rtcapi"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// restOfAMessageBytes is room for the rest a message may carry beside a playback: a sound's
// channels and offsets, a state's fields.
const restOfAMessageBytes = 16 << 10

// textBounds are internal/core/together/testdata/text-bounds.json's, which the hub's own test pins to
// its constants.
type textBounds struct {
	SoundTracksMost      int `json:"soundTracksMost"`
	SoundLanguageMost    int `json:"soundLanguageMost"`
	SoundTrackTitleMost  int `json:"soundTrackTitleMost"`
	SubtitleTracksMost   int `json:"subtitleTracksMost"`
	SubtitleLanguageMost int `json:"subtitleLanguageMost"`
	SubtitleTitleMost    int `json:"subtitleTitleMost"`
	SubtitleKeyMost      int `json:"subtitleKeyMost"`
}

// readTextBounds is the hub's text bounds.
func readTextBounds(t *testing.T) textBounds {
	t.Helper()
	data, err := os.ReadFile("../together/testdata/text-bounds.json")
	if err != nil {
		t.Fatal(err)
	}
	var bounds textBounds
	if err = json.Unmarshal(data, &bounds); err != nil {
		t.Fatal(err)
	}
	return bounds
}

// wide is most letters of four bytes each, the widest a character is.
func wide(most int) string { return strings.Repeat("😀", most) }

// encoded is message JSON-encoded, as it is sent.
func encoded(t *testing.T, message any) []byte {
	t.Helper()
	data, err := json.Marshal(message)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

// playbackAtEveryBound is a device's playback at every bound the hub holds it to, each text of
// letters of four bytes.
func playbackAtEveryBound(t *testing.T) *together.Playback {
	t.Helper()
	bounds := readTextBounds(t)
	earlier := int64(-2000)
	isOn := true
	return &together.Playback{
		PlaybackID: math.MaxInt64, Delivery: together.DeliveryConverted, QualityKbps: math.MaxInt64,
		LinkKbps: math.MaxInt64,
		Sound: &together.PlaybackSound{
			IsBoostOn: &isOn, AudioStreamID: math.MaxInt64, SoundOffsetMs: &earlier, SoundRangeMode: "night",
			Channels: []together.SoundChannel{{Channel: together.ChannelFilm, Level: 0.123456789, IsMuted: true}},
		},
		Picture: &together.PlaybackPicture{
			SubtitleKey: wide(bounds.SubtitleKeyMost), SubtitleOffsetMs: -600_000, CanPlayOriginal: true,
		},
	}
}

// playbackMessageAtEveryBound is a device's playback message, JSON-encoded as it is sent, at every
// bound the hub holds it to.
func playbackMessageAtEveryBound(t *testing.T) []byte {
	t.Helper()
	// What a device sends, its type and its playback (together.Inbound's fields of them).
	type playbackMessage struct {
		Type     string             `json:"type"`
		Playback *together.Playback `json:"playback"`
	}
	return encoded(t, playbackMessage{Type: string(together.MessagePlayback), Playback: playbackAtEveryBound(t)})
}

// A device's playback at every bound the hub holds it to, each text of letters of four bytes, fits
// in one message its WebSocket reads: the bounds count characters (the owner, 2026-12-07: "If you
// need an absolute limit somewhere, make it big enough for a reasonable amount of encoding bloat"),
// and a message past maxTogetherMessageBytes closes the device's connection, which it opens again
// only to say the same.
func TestTogetherMessage_APlaybackAtEveryBoundFitsInOneMessage(t *testing.T) {
	t.Parallel()
	if message := playbackMessageAtEveryBound(t); len(message)+restOfAMessageBytes > maxTogetherMessageBytes {
		t.Errorf("a playback at every bound is %d bytes, with %d for the rest; a message is at most %d",
			len(message), restOfAMessageBytes, maxTogetherMessageBytes)
	}
}

// A device's playback at every bound, each text of letters of four bytes, fits in one message on a
// data channel too, whose rtcapi.MaxMessageBytes is the browser's and cannot be raised: at 200
// characters a title and 64 tracks and subtitles, such a playback was some 130 KB, twice what a
// channel carries (D371, amended 2026-12-07).
func TestTogetherMessage_APlaybackAtEveryBoundFitsInOneChannelMessage(t *testing.T) {
	t.Parallel()
	message := playbackMessageAtEveryBound(t)
	t.Logf("a playback at every bound is %d bytes", len(message))
	if len(message)+restOfAMessageBytes > rtcapi.MaxMessageBytes {
		t.Errorf("a playback at every bound is %d bytes, with %d for the rest; a channel's message is at most %d",
			len(message), restOfAMessageBytes, rtcapi.MaxMessageBytes)
	}
}

// A whole roster with two castees, each with its playback at every bound, fits in one message on a
// data channel: the roster carries a castee's playback alone, and no list of tracks, which each
// carried every 5 s before (D905 §1, §3).
func TestTogetherMessage_ARosterOfTwoCasteesAtEveryBoundFitsInOneChannelMessage(t *testing.T) {
	t.Parallel()
	const deviceNameMost = 64 // the hub's deviceNameMost, a member's name as long
	member := func(id int64) together.MemberView {
		device := func(id int64, playback *together.Playback) together.DeviceView {
			return together.DeviceView{
				ID: id, Role: together.RoleBoth, IsBuffering: true, Suspended: "hidden", RTTMs: math.MaxInt64,
				CannotKeepUp: &together.CannotKeepUp{LinkKbps: math.MaxInt64, LowestKbps: math.MaxInt64},
				Status:       "buffering", IsLeader: true, LeadsBecause: "hostInStep", Playback: playback,
				CastState: "playing", IsLinkPoor: true, IsCastee: playback != nil, IsSendingVoice: true,
			}
		}
		return together.MemberView{
			ID: id, Name: wide(deviceNameMost), JoinOrder: math.MaxInt32, Device: wide(deviceNameMost),
			Rights: &together.Rights{}, LostAtMs: math.MaxInt64,
			Devices: []together.DeviceView{
				device(math.MaxInt64, playbackAtEveryBound(t)), device(math.MaxInt64-1, nil),
			},
		}
	}
	roster := encoded(t, together.Outbound{
		Type: together.MessageRoster, Roster: []together.MemberView{member(math.MaxInt64), member(math.MaxInt64 - 1)},
		IsOpen: true,
	})
	t.Logf("a roster of two castees at every bound is %d bytes", len(roster))
	if len(roster) > rtcapi.MaxMessageBytes {
		t.Errorf("a roster of two castees at every bound is %d bytes; a channel's message is at most %d",
			len(roster), rtcapi.MaxMessageBytes)
	}
}

// A castee's tracks at every bound the core cuts them to, each text of letters of four bytes, fit in
// one message on a data channel, which the WebSocket's bound is past (D905 §1).
func TestTogetherMessage_TracksAtEveryBoundFitInOneChannelMessage(t *testing.T) {
	t.Parallel()
	bounds := readTextBounds(t)
	tracks := &together.PlaybackTracks{PlaybackID: math.MaxInt64}
	for range bounds.SoundTracksMost {
		tracks.AudioTracks = append(tracks.AudioTracks, together.SoundTrack{
			StreamID: math.MaxInt64, Language: wide(bounds.SoundLanguageMost),
			ContainerTitle: wide(bounds.SoundTrackTitleMost), Kind: "hearing_impaired",
		})
	}
	for range bounds.SubtitleTracksMost {
		tracks.Subtitles = append(tracks.Subtitles, together.SubtitleTrack{
			StreamID: math.MaxInt64, FetchedSubtitleID: math.MaxInt64, Language: wide(bounds.SubtitleLanguageMost),
			Title: wide(bounds.SubtitleTitleMost), IsForced: true, IsHearingImpaired: true,
		})
	}
	message := encoded(t, together.Outbound{Type: together.MessageTracks, Tracks: tracks})
	t.Logf("tracks at every bound are %d bytes", len(message))
	if len(message) > rtcapi.MaxMessageBytes || len(message) > maxTogetherMessageBytes {
		t.Errorf("tracks at every bound are %d bytes; a channel's message is at most %d, a socket's %d",
			len(message), rtcapi.MaxMessageBytes, maxTogetherMessageBytes)
	}
}
