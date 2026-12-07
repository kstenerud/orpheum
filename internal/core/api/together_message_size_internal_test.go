// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"encoding/json"
	"math"
	"os"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/together"
)

// A device's playback at every bound the hub holds it to, each text of letters of four bytes, fits
// in one message its WebSocket reads: the bounds count characters (the owner, 2026-12-07: "If you
// need an absolute limit somewhere, make it big enough for a reasonable amount of encoding bloat"),
// and a message past maxTogetherMessageBytes closes the device's connection, which it opens again
// only to say the same. The bounds are internal/core/together/testdata/text-bounds.json's, which
// the hub's own test pins to its constants.
func TestTogetherMessage_APlaybackAtEveryBoundFitsInOneMessage(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("../together/testdata/text-bounds.json")
	if err != nil {
		t.Fatal(err)
	}
	var bounds struct {
		SoundTracksMost      int `json:"soundTracksMost"`
		SoundLanguageMost    int `json:"soundLanguageMost"`
		SoundTrackTitleMost  int `json:"soundTrackTitleMost"`
		PictureSubtitlesMost int `json:"pictureSubtitlesMost"`
		SubtitleKeyMost      int `json:"subtitleKeyMost"`
		SubtitleLabelMost    int `json:"subtitleLabelMost"`
	}
	if err = json.Unmarshal(data, &bounds); err != nil {
		t.Fatal(err)
	}
	wide := func(most int) string { return strings.Repeat("😀", most) }
	sound := &together.PlaybackSound{AudioStreamID: math.MaxInt64, SoundRange: "night"}
	for range bounds.SoundTracksMost {
		sound.AudioTracks = append(sound.AudioTracks, together.SoundTrack{
			StreamID: math.MaxInt64, Language: wide(bounds.SoundLanguageMost),
			ContainerTitle: wide(bounds.SoundTrackTitleMost), Kind: "commentary",
		})
	}
	picture := &together.PlaybackPicture{SubtitleKey: wide(bounds.SubtitleKeyMost)}
	for range bounds.PictureSubtitlesMost {
		picture.Subtitles = append(picture.Subtitles, together.SubtitleOption{
			Key: wide(bounds.SubtitleKeyMost), Label: wide(bounds.SubtitleLabelMost),
		})
	}
	// What a device sends, its type and its playback (together.Inbound's fields of them).
	type playbackMessage struct {
		Type     string             `json:"type"`
		Playback *together.Playback `json:"playback"`
	}
	message, err := json.Marshal(playbackMessage{Type: string(together.MessagePlayback), Playback: &together.Playback{
		PlaybackID: math.MaxInt64, Delivery: together.DeliveryConverted, Sound: sound, Picture: picture,
	}})
	if err != nil {
		t.Fatal(err)
	}
	// Room for the rest a message may carry: a sound's channels and offsets, a state's fields.
	const restBytes = 16 << 10
	if len(message)+restBytes > maxTogetherMessageBytes {
		t.Errorf("a playback at every bound is %d bytes, with %d for the rest; a message is at most %d",
			len(message), restBytes, maxTogetherMessageBytes)
	}
}
