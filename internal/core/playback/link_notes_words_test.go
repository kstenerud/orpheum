// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// TestLinkNotes_ThePlayerStillWritesTheWordsAnExcusedChunkIsKnownBy holds the two ends of a note
// together: a note carries no kind, so the core knows a chunk a long task excused by the player's
// own words, and a player that words it otherwise would have every such note listed at info again
// with nothing failing. The player's busyText is held to write the notes of testdata/busy-note.json
// (abr-busy.test.ts); each of them carries the words, stated here as the test's own (D642).
func TestLinkNotes_ThePlayerStillWritesTheWordsAnExcusedChunkIsKnownBy(t *testing.T) {
	t.Parallel()
	const (
		leading = "excused a chunk of "
		task    = ", the page busy: a long task of "
	)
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
		if !strings.HasPrefix(vector.Text, leading) || !strings.Contains(vector.Text, task) {
			t.Errorf("%s: the player writes %q, without the words %q … %q the core knows an excused chunk by",
				vector.Name, vector.Text, leading, task)
		}
	}
}
