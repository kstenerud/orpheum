// SPDX-License-Identifier: AGPL-3.0-or-later

package settings

import (
	"encoding/json"
	"os"
	"testing"
)

// clientStarts are testdata/client-starts.json: what the web client and player use before they have
// read the settings, the shared vectors their own tests hold them to (D642).
type clientStarts struct {
	ReadyAheadOfNextChunkPercent int64 `json:"readyAheadOfNextChunkPercent"`
	BackgroundChangeWaits        struct {
		FirstMs   int64 `json:"firstMs"`
		LongestMs int64 `json:"longestMs"`
		FailedMs  int64 `json:"failedMs"`
	} `json:"backgroundChangeWaits"`
	LinkShareForQuality float64 `json:"linkShareForQuality"`
}

// readClientStarts reads testdata/client-starts.json.
func readClientStarts(t *testing.T) clientStarts {
	t.Helper()
	data, err := os.ReadFile("testdata/client-starts.json")
	if err != nil {
		t.Fatal(err)
	}
	var starts clientStarts
	if err := json.Unmarshal(data, &starts); err != nil {
		t.Fatal(err)
	}
	return starts
}

// A page with no client settings, a Watch Together guest's, waits by the SDK's own margin, so its
// copy is the setting's starting value, as the link share's is (the owner, 2026-10-28). The SDK's is
// the shared vectors' (testdata/client-starts.json), and the start the test's own literal.
func TestRegistry_TheWebPlayersMarginBeforeTheServerSaysIsTheReadyAheadSettingsStart(t *testing.T) {
	t.Parallel()
	const startPercent = 150
	web := readClientStarts(t).ReadyAheadOfNextChunkPercent
	if start := StartingInt(ReadyAheadOfNextChunkPercent); web != start || start != startPercent {
		t.Errorf("the web player waits for %d%% of its next chunk's load before the server says; the setting "+
			"starts at %d%%, want both %d%%", web, start, startPercent)
	}
}
