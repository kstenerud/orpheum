// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// textBounds are testdata/text-bounds.json's bounds, the ones the pages cut to before they send, as
// their tests read them too.
type textBounds struct {
	DiagnosisTextMost    int `json:"diagnosisTextMost"`
	SoundTracksMost      int `json:"soundTracksMost"`
	SoundLanguageMost    int `json:"soundLanguageMost"`
	SoundTrackTitleMost  int `json:"soundTrackTitleMost"`
	PictureSubtitlesMost int `json:"pictureSubtitlesMost"`
	SubtitleKeyMost      int `json:"subtitleKeyMost"`
	SubtitleLabelMost    int `json:"subtitleLabelMost"`
}

// readTextBounds is testdata/text-bounds.json read into into.
func readTextBounds(t *testing.T, into any) {
	t.Helper()
	data, err := os.ReadFile("testdata/text-bounds.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, into); err != nil {
		t.Fatal(err)
	}
}

// The server's bounds are the ones the pages cut to, by the file both read.
func TestTextBounds_AreTheOnesThePagesCutTo(t *testing.T) {
	t.Parallel()
	var bounds textBounds
	readTextBounds(t, &bounds)
	want := textBounds{
		DiagnosisTextMost: diagnosisTextMost, SoundTracksMost: soundTracksMost, SoundLanguageMost: soundLanguageMost,
		SoundTrackTitleMost: soundTrackTitleMost, PictureSubtitlesMost: pictureSubtitlesMost,
		SubtitleKeyMost: subtitleKeyMost, SubtitleLabelMost: subtitleLabelMost,
	}
	if bounds != want {
		t.Errorf("testdata/text-bounds.json = %+v; the server's bounds are %+v", bounds, want)
	}
}

// A text at its bound in characters is known, whatever its letters' bytes, and one character past it
// is not: a diagnosis's error line, a sound track's title and language, a subtitle's key and name.
// Counted in bytes, a CJK title of 67 letters was refused, and with it the receiver's whole playback,
// so its remote showed no choices (the owner, 2026-12-07: "restrict on characters not bytes").
func TestTextBounds_CountCharactersNotBytes(t *testing.T) {
	t.Parallel()
	var letters struct {
		Letters []string `json:"letters"`
	}
	readTextBounds(t, &letters)
	if len(letters.Letters) == 0 {
		t.Fatal("testdata/text-bounds.json names no letters")
	}
	for _, letter := range letters.Letters {
		for _, extra := range []int{0, 1} {
			wantKnown := extra == 0
			text := func(most int) string { return strings.Repeat(letter, most+extra) }
			note := PlayerNote{Kind: NoteDiagnosis, Why: "stalled", LastError: text(diagnosisTextMost)}
			if got := note.isKnown(); got != wantKnown {
				t.Errorf("a diagnosis of %d %q: known %t; want %t", diagnosisTextMost+extra, letter, got, wantKnown)
			}
			sound := Playback{Delivery: DeliveryConverted, Sound: &PlaybackSound{AudioTracks: []SoundTrack{
				{Language: text(soundLanguageMost), ContainerTitle: text(soundTrackTitleMost)},
			}}}
			if got := sound.isKnown(); got != wantKnown {
				t.Errorf("a sound track of %d+%d %q: known %t; want %t",
					soundTrackTitleMost, extra, letter, got, wantKnown)
			}
			picture := Playback{Delivery: DeliveryConverted, Picture: &PlaybackPicture{
				SubtitleKey: text(subtitleKeyMost),
				Subtitles:   []SubtitleOption{{Key: text(subtitleKeyMost), Label: text(subtitleLabelMost)}},
			}}
			if got := picture.isKnown(); got != wantKnown {
				t.Errorf("a subtitle of %d+%d %q: known %t; want %t", subtitleLabelMost, extra, letter, got, wantKnown)
			}
		}
	}
}
