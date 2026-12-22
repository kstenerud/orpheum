// SPDX-License-Identifier: AGPL-3.0-or-later

package trickplay

import (
	"encoding/json"
	"testing"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// An index file a core before D783 §7 wrote, its times as doneAt, failedAt and madeAt, still reads
// with those times, and the next write keeps them with their unit alone.
func TestIndex_AnOlderFilesTimesStillRead(t *testing.T) {
	t.Parallel()
	older := `{"payloadHash":"ab","version":2,"run":{"videoStreamIndex":0,"doneAt":5,"failure":"f",` +
		`"failedAt":6,"failedOnVersion":"v1"},"sheets":[{"index":0,"sha256Hex":"cd","sizeBytes":9,` +
		`"pictureHeight":90,"madeAt":7}]}`
	var read index
	if err := strictjson.Unmarshal([]byte(older), &read); err != nil {
		t.Fatalf("read %s: %v", older, err)
	}
	if read.Run == nil || read.Run.DoneAtMs == nil || *read.Run.DoneAtMs != 5 || read.Run.FailedAtMs == nil ||
		*read.Run.FailedAtMs != 6 || len(read.Sheets) != 1 || read.Sheets[0].MadeAtMs != 7 ||
		read.Sheets[0].SizeBytes != 9 {
		t.Errorf("read %s: %+v; want done at 5, failed at 6, a sheet made at 7", older, read)
	}
	written, err := json.Marshal(read)
	if err != nil {
		t.Fatal(err)
	}
	want := `{"payloadHash":"ab","version":2,"run":{"videoStreamIndex":0,"doneAtMs":5,"failure":"f",` +
		`"failedAtMs":6,"failedOnVersion":"v1"},"sheets":[{"index":0,"sha256Hex":"cd","sizeBytes":9,` +
		`"pictureHeight":90,"madeAtMs":7}]}`
	if string(written) != want {
		t.Errorf("written: %s; want %s", written, want)
	}
}
