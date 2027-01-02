// SPDX-License-Identifier: AGPL-3.0-or-later

package identify

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A report that would be past its bound lists fewer of its files, and says so, rather than be
// refused or cut where it would end (D919).
func TestMarkdownWithin_ListsFewerFilesToKeepWithinTheBound(t *testing.T) {
	t.Parallel()
	work := reportedWork{name: "Brass Arena", kind: "series", libraryKind: "series"}
	files := make([]sqlcgen.ListFilesOfWorkRow, 100)
	for index := range files {
		files[index] = sqlcgen.ListFilesOfWorkRow{
			PlaceID: int64(index + 1), Filing: "main", WorkKind: "episode",
			Path: fmt.Sprintf("Brass Arena/%s %03d.mkv", strings.Repeat("a long name ", 20), index),
		}
	}
	at := time.Date(2027, 1, 2, 0, 0, 0, 0, time.UTC)
	whole := work.markdownWithin(1<<20, "test", at, files, nil)
	if strings.Contains(whole, "Only the first") || !strings.Contains(whole, " 099.mkv") {
		t.Errorf("a report within the bound:\n%s\nwant every file and no word of a cut", whole)
	}
	const most = 8000
	cut := work.markdownWithin(most, "test", at, files, nil)
	if len(cut) > most {
		t.Errorf("the report is %d bytes, want it within %d", len(cut), most)
	}
	if !strings.Contains(cut, "Only the first ") || !strings.HasSuffix(cut, "(Say here what you expected.)\n") {
		t.Errorf("a report past the bound:\n%s\nwant it to say how many files it lists, and end whole", cut)
	}
}

// Several sidecars of a kind in a folder are one line, naming each by what it does not share with
// the others, the first of them alone when there are many.
func TestNamesApart_NamesEachByWhatItDoesNotShare(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		names []string
		want  string
	}{
		{[]string{"Pilot.en", "Pilot.fr"}, "…en, …fr"},
		{[]string{"a", "b"}, "a, b"},
		{[]string{"é1", "é2"}, "…1, …2"},
		{[]string{"èa", "éa"}, "èa, éa"},
	} {
		if got := namesApart(test.names); got != test.want {
			t.Errorf("namesApart(%q) = %q, want %q", test.names, got, test.want)
		}
	}
	many := make([]string, sidecarNamesListed+4)
	for index := range many {
		many[index] = fmt.Sprintf("x.%02d", index)
	}
	if got := namesApart(many); !strings.HasSuffix(got, "…29 and 4 more") {
		t.Errorf("namesApart of %d names = %q; want the first %d and how many more", len(many), got, sidecarNamesListed)
	}
}
