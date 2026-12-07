// SPDX-License-Identifier: AGPL-3.0-or-later

package rtcapitest

import (
	"encoding/json"
	"os"
	"testing"
)

// The test client grants the core more of an answer as often as the browser's reader does, so what
// the tests see of the core's credit is what a browser sees (the audit of 2026-10-25, R3). The
// browser's is the shared vectors' (../testdata/client-limits.json, D642).
func TestGrantEvery_IsTheBrowsersReaders(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("../testdata/client-limits.json")
	if err != nil {
		t.Fatal(err)
	}
	var browser struct {
		GrantEvery int `json:"grantEvery"`
	}
	if err := json.Unmarshal(data, &browser); err != nil {
		t.Fatal(err)
	}
	if browser.GrantEvery != grantEvery || grantEvery != 16 {
		t.Errorf("the browser's reader grants every %d messages, the test client every %d; want both 16",
			browser.GrantEvery, grantEvery)
	}
}
