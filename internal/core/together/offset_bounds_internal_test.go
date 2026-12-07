// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"encoding/json"
	"os"
	"testing"
)

// offsetBounds are testdata/offset-bounds.json's bounds: the furthest a device's sound and a film's
// subtitles move either way, which the player's longestSoundOffsetMs and the web's
// longestSubtitleOffsetMs read from the same file in their tests (go-ts-twin-rules-2026-12-07 §3.7).
type offsetBounds struct {
	SoundOffsetMostMs    int `json:"soundOffsetMostMs"`
	SubtitleOffsetMostMs int `json:"subtitleOffsetMostMs"`
}

// The hub's offset bounds are the ones the pages move sound and subtitles within, by the file both
// read.
func TestOffsetBounds_AreTheOnesThePagesMoveWithin(t *testing.T) {
	t.Parallel()
	var bounds offsetBounds
	data, err := os.ReadFile("testdata/offset-bounds.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &bounds); err != nil {
		t.Fatal(err)
	}
	want := offsetBounds{SoundOffsetMostMs: soundOffsetMostMs, SubtitleOffsetMostMs: subtitleOffsetMostMs}
	if bounds != want {
		t.Errorf("testdata/offset-bounds.json = %+v; the hub's bounds are %+v", bounds, want)
	}
}
