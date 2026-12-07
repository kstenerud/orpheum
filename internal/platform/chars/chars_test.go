// SPDX-License-Identifier: AGPL-3.0-or-later

package chars

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// textVector is one of testdata/characters.json's texts, which web/packages/sdk's
// characters.test.ts reads too: its piece so many times, its characters, and how many of its pieces
// a cut to most keeps from its start (last, from its end, is the web's alone: the core cuts no text
// from its end).
type textVector struct {
	Name       string `json:"name"`
	Piece      string `json:"piece"`
	Times      int    `json:"times"`
	Characters int    `json:"characters"`
	Most       int    `json:"most"`
	First      int    `json:"first"`
}

func readVectors(t *testing.T) []textVector {
	t.Helper()
	data, err := os.ReadFile("testdata/characters.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors struct {
		Texts []textVector `json:"texts"`
	}
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if len(vectors.Texts) == 0 {
		t.Fatal("testdata/characters.json holds no texts")
	}
	return vectors.Texts
}

// A text's characters are counted as the web counts them, by the vectors both read: a CJK letter or
// one outside the Basic Multilingual Plane is one character, not its three or four bytes.
func TestCount_CountsAsTheSharedVectorsSay(t *testing.T) {
	t.Parallel()
	for _, vector := range readVectors(t) {
		text := strings.Repeat(vector.Piece, vector.Times)
		if got := Count(text); got != vector.Characters {
			t.Errorf("%s: Count = %d; want %d", vector.Name, got, vector.Characters)
		}
		wantAtMost := vector.Characters <= vector.Most
		if got := AtMost(text, vector.Most); got != wantAtMost {
			t.Errorf("%s: AtMost(%d) = %t; want %t", vector.Name, vector.Most, got, wantAtMost)
		}
	}
}

// A text is cut to its first characters as the web cuts it, by the vectors both read, whole
// characters only.
func TestFirst_CutsAsTheSharedVectorsSay(t *testing.T) {
	t.Parallel()
	for _, vector := range readVectors(t) {
		text := strings.Repeat(vector.Piece, vector.Times)
		if got, want := First(text, vector.Most), strings.Repeat(vector.Piece, vector.First); got != want {
			t.Errorf("%s: First(%d) kept %d characters; want %d", vector.Name, vector.Most, Count(got), Count(want))
		}
	}
}
