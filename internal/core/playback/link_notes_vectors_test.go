// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"encoding/json"
	"os"
	"testing"
)

// busyNoteVectors are testdata/busy-note.json, the notes web/packages/player's busyText writes, as its
// abr-busy.test.ts reads them too.
type busyNoteVectors struct {
	Notes []struct {
		Name   string `json:"name"`
		Text   string `json:"text"`
		TaskMs int64  `json:"taskMs"`
	} `json:"notes"`
}

// The player's note of a chunk a long task excused is read back as one, with its task's length, from
// the vectors its busyText is held to: a change to the note's words on one side alone fails a test.
func TestLongTaskOf_ReadsTheSharedVectorsOfThePlayersNote(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("testdata/busy-note.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors busyNoteVectors
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if len(vectors.Notes) == 0 {
		t.Fatal("testdata/busy-note.json holds no notes")
	}
	for _, vector := range vectors.Notes {
		if taskMs, isExcused := longTaskOf(vector.Text); !isExcused || taskMs != vector.TaskMs {
			t.Errorf("%s: longTaskOf(%q) = %d, %t; want %d, true", vector.Name, vector.Text, taskMs, isExcused,
				vector.TaskMs)
		}
	}
}
