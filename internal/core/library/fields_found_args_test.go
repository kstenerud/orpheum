// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"encoding/json"
	"testing"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// A field sample a core before D783 §7 queued, its place as atMs, still samples at that place, and
// one queued now writes the place as positionMs alone.
func TestFieldSampleArgs_AnOlderJobsPlaceStillReads(t *testing.T) {
	t.Parallel()
	for written, want := range map[string]int64{`{"atMs":10000}`: 10_000, `{"positionMs":20000}`: 20_000} {
		var read fieldSampleArgs
		if err := strictjson.Unmarshal([]byte(written), &read); err != nil {
			t.Fatalf("read %s: %v", written, err)
		}
		if read.PositionMs != want {
			t.Errorf("read %s: at %d ms; want %d", written, read.PositionMs, want)
		}
	}
	encoded, err := json.Marshal(fieldSampleArgs{PositionMs: 10_000})
	if err != nil {
		t.Fatal(err)
	}
	if string(encoded) != `{"positionMs":10000}` {
		t.Errorf("written: %s; want {\"positionMs\":10000}", encoded)
	}
}
