// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// textBounds are testdata/text-bounds.json's bounds: the ones the pages cut to before they send, and
// the ones the core cuts a castee's tracks to, as the pages' tests read them too.
type textBounds struct {
	DiagnosisTextMost    int `json:"diagnosisTextMost"`
	SoundTracksMost      int `json:"soundTracksMost"`
	SoundLanguageMost    int `json:"soundLanguageMost"`
	SoundTrackTitleMost  int `json:"soundTrackTitleMost"`
	SubtitleTracksMost   int `json:"subtitleTracksMost"`
	SubtitleLanguageMost int `json:"subtitleLanguageMost"`
	SubtitleTitleMost    int `json:"subtitleTitleMost"`
	SubtitleKeyMost      int `json:"subtitleKeyMost"`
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

// The server's bounds are the ones the pages cut to and read the core's tracks by, by the file both
// read.
func TestTextBounds_AreTheOnesThePagesCutTo(t *testing.T) {
	t.Parallel()
	var bounds textBounds
	readTextBounds(t, &bounds)
	want := textBounds{
		DiagnosisTextMost: diagnosisTextMost, SoundTracksMost: soundTracksMost, SoundLanguageMost: soundLanguageMost,
		SoundTrackTitleMost: soundTrackTitleMost, SubtitleTracksMost: subtitleTracksMost,
		SubtitleLanguageMost: subtitleLanguageMost, SubtitleTitleMost: subtitleTitleMost,
		SubtitleKeyMost: subtitleKeyMost,
	}
	if bounds != want {
		t.Errorf("testdata/text-bounds.json = %+v; the server's bounds are %+v", bounds, want)
	}
}

// A text at its bound in characters is known, whatever its letters' bytes, and one character past it
// is not: a diagnosis's error line, a subtitle's key. Counted in bytes, a CJK title of 67 letters was
// refused, and with it the receiver's whole playback, so its remote showed no choices (the owner,
// 2026-12-07: "restrict on characters not bytes").
func TestTextBounds_CountCharactersNotBytes(t *testing.T) {
	t.Parallel()
	for _, letter := range letters(t) {
		for _, extra := range []int{0, 1} {
			wantKnown := extra == 0
			text := func(most int) string { return strings.Repeat(letter, most+extra) }
			note := PlayerNote{Kind: NoteDiagnosis, Why: "stalled", LastError: text(diagnosisTextMost)}
			if got := note.isKnown(); got != wantKnown {
				t.Errorf("a diagnosis of %d %q: known %t; want %t", diagnosisTextMost+extra, letter, got, wantKnown)
			}
			picture := Playback{
				Delivery: DeliveryConverted, Picture: &PlaybackPicture{SubtitleKey: text(subtitleKeyMost)},
			}
			if got := picture.isKnown(); got != wantKnown {
				t.Errorf("a subtitle key of %d+%d %q: known %t; want %t",
					subtitleKeyMost, extra, letter, got, wantKnown)
			}
		}
	}
}

// The core cuts a castee's tracks to the bounds, in characters, not bytes, and never drops them
// (D905 §1): a text at its bound is kept whole and one a character past it loses that character,
// whatever its letters' bytes; a list past its most keeps its first.
func TestTextBounds_TheCoreCutsTheTracksItSends(t *testing.T) {
	t.Parallel()
	for _, letter := range letters(t) {
		whole := func(most int) string { return strings.Repeat(letter, most) }
		for _, extra := range []int{0, 1} {
			past := func(most int) string { return strings.Repeat(letter, most+extra) }
			found := FoundTracks{
				AudioTracks: []SoundTrack{{
					StreamID: 1, Language: past(soundLanguageMost), ContainerTitle: past(soundTrackTitleMost),
				}},
				Subtitles: []SubtitleTrack{{
					StreamID: 2, Language: past(subtitleLanguageMost), Title: past(subtitleTitleMost),
				}},
			}
			cut := found.cut(9)
			wantSound := SoundTrack{
				StreamID: 1, Language: whole(soundLanguageMost), ContainerTitle: whole(soundTrackTitleMost),
			}
			wantSubtitle := SubtitleTrack{
				StreamID: 2, Language: whole(subtitleLanguageMost), Title: whole(subtitleTitleMost),
			}
			if cut.PlaybackID != 9 || len(cut.AudioTracks) != 1 || cut.AudioTracks[0] != wantSound ||
				len(cut.Subtitles) != 1 || cut.Subtitles[0] != wantSubtitle {
				t.Errorf("tracks of %q, %d past the bounds, are cut to %+v; want %+v and %+v",
					letter, extra, cut, wantSound, wantSubtitle)
			}
		}
	}
	many := FoundTracks{
		AudioTracks: make([]SoundTrack, soundTracksMost+1), Subtitles: make([]SubtitleTrack, subtitleTracksMost+1),
	}
	many.AudioTracks[0].StreamID, many.Subtitles[0].StreamID = 1, 2
	cut := many.cut(9)
	if len(cut.AudioTracks) != soundTracksMost || len(cut.Subtitles) != subtitleTracksMost ||
		cut.AudioTracks[0].StreamID != 1 || cut.Subtitles[0].StreamID != 2 {
		t.Errorf("%d audio tracks and %d subtitles are cut to %d and %d; want the first %d and %d",
			len(many.AudioTracks), len(many.Subtitles), len(cut.AudioTracks), len(cut.Subtitles),
			soundTracksMost, subtitleTracksMost)
	}
}

// letters are testdata/text-bounds.json's letters, each of bytes of its own count.
func letters(t *testing.T) []string {
	t.Helper()
	var read struct {
		Letters []string `json:"letters"`
	}
	readTextBounds(t, &read)
	if len(read.Letters) == 0 {
		t.Fatal("testdata/text-bounds.json names no letters")
	}
	return read.Letters
}
