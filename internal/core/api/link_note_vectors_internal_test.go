// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// linkNoteVectors are testdata/link-note-cut.json, the cuts web/packages/player's linkNoter makes of
// the same notes, as its link-estimate.test.ts reads them too: each note its letter so many times.
// Notes of characters outside the Basic Multilingual Plane are not among them: the player cuts UTF-16
// code units and linkNotesKept runes, and the two disagree there.
type linkNoteVectors struct {
	Notes []struct {
		Name   string `json:"name"`
		Letter string `json:"letter"`
		Times  int    `json:"times"`
		Kept   int    `json:"kept"`
	} `json:"notes"`
}

// A report's note on its link is cut where its player cuts it, by the vectors both read: a change to
// either side's bound alone fails a test.
func TestLinkNotesKept_CutsAsTheSharedVectorsSay(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("testdata/link-note-cut.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors linkNoteVectors
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if len(vectors.Notes) == 0 {
		t.Fatal("testdata/link-note-cut.json holds no notes")
	}
	for _, vector := range vectors.Notes {
		kept := linkNotesKept([]string{strings.Repeat(vector.Letter, vector.Times)})
		if want := strings.Repeat(vector.Letter, vector.Kept); len(kept) != 1 || kept[0] != want {
			t.Errorf("%s: linkNotesKept kept %d runes; want %d", vector.Name, len([]rune(kept[0])), vector.Kept)
		}
	}
}
