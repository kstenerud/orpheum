// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"maps"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A Watch Together viewer's start asks a point ahead of its group and a window around it, and begins
// on the chunk start closest to the point within the window, else on the chunk holding the point,
// answering the place chosen; a window wider than the core takes on a side is refused, as a person's
// is (D628 §2, §4). Film 2, 20 minutes long, is cut every 10 s.
func TestTogetherPlayback_AViewersStartBeginsOnTheChunkItsPointAndWindowChoose(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.keepFilmTwoCutEvery10s(t)
	opened := harness.openTogether(t, admin)
	credential := harness.joinByLink(t, admin, opened.Body.SessionID, "a friend", "Sam").Body.MembershipCredential
	host := harness.dialTogether(t, opened.Body.MembershipCredential)
	host.awaitWelcome()
	viewer := harness.dialTogether(t, credential)
	viewer.awaitWelcome()
	putOn(host, viewer, 2)
	for _, each := range []struct {
		asked  map[string]any
		wantMs int64
		why    string
	}{
		{
			map[string]any{"startPointMs": 615_000, "startBehindMs": 2000, "startAheadMs": 8000},
			620_000,
			"the chunk start 5 s ahead, inside the window; the one 5 s behind is outside it",
		},
		{
			map[string]any{"startPointMs": 611_000, "startBehindMs": 2000, "startAheadMs": 8000},
			610_000,
			"the chunk start 1 s behind, closer than the one 9 s ahead",
		},
		{
			map[string]any{"startPointMs": 615_000, "startBehindMs": 3000, "startAheadMs": 500},
			610_000,
			"the start of the chunk holding the point, no chunk start within the window",
		},
		{map[string]any{"startPointMs": 619_700}, 610_000, "the start of the chunk holding the point, no window"},
	} {
		started := harness.viewerPlaybackAsking(t, credential, each.asked)
		var playing decision
		if err := json.Unmarshal([]byte(started.body), &playing); err != nil || started.status != http.StatusOK {
			t.Fatalf("POST /together/playback asking %v = %d %s", each.asked, started.status, started.body)
		}
		if playing.OnLadder == nil || playing.ResumePositionMs != each.wantMs {
			t.Errorf("a viewer's start asking %v begins at %d ms (on its ladder: %t); want %d, %s",
				each.asked, playing.ResumePositionMs, playing.OnLadder != nil, each.wantMs, each.why)
		}
	}
	tooWide := map[string]any{"startPointMs": 615_000, "startBehindMs": 10_001, "startAheadMs": 500}
	wantError(t, harness.viewerPlaybackAsking(t, credential, tooWide),
		http.StatusUnprocessableEntity, api.CodeInvalidRequest)
	belowZero := map[string]any{"startPointMs": -1}
	wantError(t, harness.viewerPlaybackAsking(t, credential, belowZero),
		http.StatusUnprocessableEntity, api.CodeInvalidRequest)
}

// viewerPlaybackAsking starts a viewer's playback with their credential, its body saying asked beside
// its formats, and returns the answer.
func (harness testHarness) viewerPlaybackAsking(t *testing.T, credential string, asked map[string]any) response {
	t.Helper()
	body := chrome(0)
	delete(body, "fileId")
	maps.Copy(body, asked)
	return harness.do(t, http.MethodPost, "/together/playback", credential, body)
}

// keepFilmTwoCutEvery10s keeps film 2's timeline, 20 minutes long with a keyframe every 10 s, so it is
// cut on them.
func (harness testHarness) keepFilmTwoCutEvery10s(t *testing.T) {
	t.Helper()
	keyframes := make([]string, 120)
	for n := range keyframes {
		keyframes[n] = strconv.Itoa(n * 10_000)
	}
	err := harness.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		return queries.UpsertVideoTimeline(t.Context(), sqlcgen.UpsertVideoTimelineParams{
			PayloadHash: []byte{0x0c, 0x0d}, KeyframesMsJSON: "[" + strings.Join(keyframes, ",") + "]",
			BytesInEachSecondJSON: "[" + strings.Repeat("300000,", 1199) + "300000]",
		})
	})
	if err != nil {
		t.Fatal(err)
	}
}
