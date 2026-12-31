// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// A report carrying the player's sound gone quiet and come back, a hole in its sound alone, a change
// of its volume and a moment its viewer opened Report a problem is logged a line each, once: the report sent again logs
// nothing more. A guest's sound went quiet for about 11 minutes, and the log said only of a 0.38 s
// hole in the sound alone (D898).
func TestReport_APlayersSoundVolumeAndMarksAreLoggedOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 61_000, 0)
	body["soundQuiets"] = []map[string]any{
		{
			"kind": "quiet", "positionMs": 58_000, "quietForMs": 2000, "decodedBytes": 912_000, "volume": 0.8,
			"audioBuffered": "40.00-58.00 58.38-90.00", "videoBuffered": "40.00-90.00",
		},
		{"kind": "back", "positionMs": 60_500, "quietForMs": 4500, "decodedBytes": 930_000, "volume": 0.8},
	}
	body["soundHoles"] = []map[string]any{{
		"positionMs": 57_000, "holeStartMs": 58_000, "holeEndMs": 58_380, "after": "seek",
		"videoBuffered": "40.00-90.00", "audioBuffered": "40.00-58.00 58.38-90.00",
	}}
	body["volumeChanges"] = []map[string]any{{
		"positionMs": 59_000, "volume": 0.5, "isMuted": true, "cause": "keyboard",
	}}
	body["problemReportsOpened"] = []map[string]any{{
		"positionMs": 61_000, "recentEvents": []string{"seek to 57.0 s -4.0 s"},
	}}
	for range 2 {
		if answer := harness.report(t, user, playing, body); answer.status != http.StatusOK {
			t.Fatalf("the report: %d %s", answer.status, answer.body)
		}
	}
	logged := harness.logs.String()
	events := []string{"soundWentQuiet", "soundCameBack", "soundHole", "volumeChanged", "problemReportOpened"}
	for _, event := range events {
		if got := strings.Count(logged, testutil.EventInJSON(event)); got != 1 {
			t.Errorf("the log has %d %s lines, want 1:\n%s", got, event, logged)
		}
	}
	for _, want := range []string{
		`"quietForMs":2000`, `"decodedBytes":912000`, `"quietForMs":4500`,
		`"holeStartMs":58000`, `"holeEndMs":58380`, `"after":"seek"`, `"audioBuffered":"40.00-58.00 58.38-90.00"`,
		`"volume":0.5`, `"isMuted":true`, `"cause":"keyboard"`,
		`"recentEvents":["seek to 57.0 s -4.0 s"]`,
	} {
		if !strings.Contains(logged, want) {
			t.Errorf("the log has no %s:\n%s", want, logged)
		}
	}
}

// A volume change of a cause the API does not name is refused, as every enum of a report is.
func TestReport_AVolumeChangeOfAnUnnamedCauseIsRefused(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	user := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	playing := harness.play(t, user, chrome(1))
	body := reportBody(1, 61_000, 0)
	body["volumeChanges"] = []map[string]any{{"positionMs": 59_000, "volume": 0.5, "isMuted": false, "cause": "ghost"}}
	if answer := harness.report(t, user, playing, body); answer.status != http.StatusUnprocessableEntity {
		t.Errorf("a cause of ghost: %d %s, want %d", answer.status, answer.body, http.StatusUnprocessableEntity)
	}
}
