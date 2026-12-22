// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"maps"
	"net/http"
	"slices"
	"testing"
)

// A Watch Together guest's sound is theirs, sent with each ask for the group's film, as no device the
// server knows keeps it for a guest by link: night mode makes the film's sound on the server, as on a
// person's own film, and the dialogue boost over its surround sound converts it with its boosted mix;
// a guest who says neither hears the film as it is (D598 §2).
func TestTogetherPlayback_AGuestChoosesTheirSoundsRangeAndBoost(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.shelveSurroundFilm(t)
	opened := harness.openTogether(t, admin)
	credential := harness.joinByLink(t, admin, opened.Body.SessionID, "a friend", "Sam").Body.MembershipCredential
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, credential)
	viewer.awaitWelcome()
	putOn(host, viewer, 4)
	ask := func(sound map[string]any) response {
		t.Helper()
		body := surroundFormats()
		delete(body, "fileId")
		maps.Copy(body, sound)
		return harness.do(t, http.MethodPost, "/together/playback", credential, body)
	}
	cases := []struct {
		name    string
		sound   map[string]any
		want    rangeDecision
		atRange string
	}{
		{name: "neither said", want: rangeDecision{Delivery: "direct"}, atRange: "full"},
		{
			name: "night mode", sound: map[string]any{"soundRangeMode": "night"},
			want: rangeDecision{Delivery: "hls", NotDirectReasons: []string{"soundRangeMode"}}, atRange: "night",
		},
		{
			name: "the boost", sound: map[string]any{"isDialogueBoostOn": true},
			want: rangeDecision{Delivery: "hls", NotDirectReasons: []string{"dialogueBoost"}}, atRange: "full",
		},
	}
	for _, each := range cases {
		answer := ask(each.sound)
		var got rangeDecision
		if err := json.Unmarshal([]byte(answer.body), &got); err != nil || answer.status != http.StatusOK {
			t.Fatalf("%s: POST /together/playback = %d %s", each.name, answer.status, answer.body)
		}
		if got.Delivery != each.want.Delivery || !slices.Equal(got.NotDirectReasons, each.want.NotDirectReasons) ||
			got.Preferences.SoundRangeMode != each.atRange {
			t.Errorf("%s: %+v; want %+v at %q", each.name, got, each.want, each.atRange)
		}
	}
	if status := ask(map[string]any{"soundRangeMode": "loud"}).status; status != http.StatusUnprocessableEntity {
		t.Errorf("an unknown range: %d; want 422", status)
	}
}
