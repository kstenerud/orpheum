// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"encoding/json"
	"os"
	"testing"
)

// creditsVectors are testdata/credits-rule.json, the vectors the web SDK's twins of CreditsStartOf
// and FileEnd.believesItsCredits read too (up-next-lead.test.ts).
type creditsVectors struct {
	CreditsStart []struct {
		Name           string    `json:"name"`
		Segments       []Segment `json:"segments"`
		CreditsStartMs *int64    `json:"creditsStartMs"`
	} `json:"creditsStart"`
	Believed []struct {
		Name                   string `json:"name"`
		DurationMs             int64  `json:"durationMs"`
		CreditsStartMs         *int64 `json:"creditsStartMs"`
		BelievedCreditsStartMs *int64 `json:"believedCreditsStartMs"`
	} `json:"believed"`
}

func readCreditsVectors(t *testing.T) creditsVectors {
	t.Helper()
	data, err := os.ReadFile("testdata/credits-rule.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors creditsVectors
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if len(vectors.CreditsStart) == 0 || len(vectors.Believed) == 0 {
		t.Fatalf("the credits vectors = %+v; want cases of each rule", vectors)
	}
	return vectors
}

// D615 §1: a file's credits start at its latest credits segment's start, where it has one, as the
// web SDK's creditsStartOf says of the same vectors.
func TestCreditsStartOf_IsTheSharedVectors(t *testing.T) {
	t.Parallel()
	for _, vector := range readCreditsVectors(t).CreditsStart {
		startMs, isKnown := CreditsStartOf(vector.Segments)
		if want := vector.CreditsStartMs; isKnown != (want != nil) || (want != nil && startMs != *want) {
			t.Errorf("%s: CreditsStartOf = %d, %t; want %v", vector.Name, startMs, isKnown, want)
		}
	}
}

// D615 §4: credits said to start before half of a file of known length are not believed, as the web
// SDK's believedCreditsStartMs says of the same vectors.
func TestFileEndBelievesItsCredits_IsTheSharedVectors(t *testing.T) {
	t.Parallel()
	for _, vector := range readCreditsVectors(t).Believed {
		end := FileEnd{DurationMs: vector.DurationMs, HasCredits: vector.CreditsStartMs != nil}
		if vector.CreditsStartMs != nil {
			end.CreditsStartMs = *vector.CreditsStartMs
		}
		if got, want := end.believesItsCredits(), vector.BelievedCreditsStartMs != nil; got != want {
			t.Errorf("%s: believesItsCredits = %t; want %t", vector.Name, got, want)
		}
	}
}
