// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestLinkNotes_ThePlayerStillWritesTheWordsAnExcusedChunkIsKnownBy holds the two ends of a note
// together: a note carries no kind, so the core knows a chunk a long task excused by the player's
// own words, and a player that words it otherwise would have every such note listed at info again
// with nothing failing.
func TestLinkNotes_ThePlayerStillWritesTheWordsAnExcusedChunkIsKnownBy(t *testing.T) {
	t.Parallel()
	path := filepath.Join("..", "..", "..", "web", "packages", "player", "src", "abr-busy.ts")
	source, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read the player's source: %v", err)
	}
	// The player builds the note from two template strings joined, the break after "busy:".
	before, after, isCut := strings.Cut(longTaskWords, ":")
	if !isCut {
		t.Fatalf("longTaskWords %q has no colon to break at", longTaskWords)
	}
	for _, want := range []string{"`" + excusedChunkWords + "${", before + ":`", "`" + after + "${"} {
		if !strings.Contains(string(source), want) {
			t.Errorf("%s no longer writes %q; the core knows an excused chunk's note by it (link_notes.go)", path, want)
		}
	}
}
