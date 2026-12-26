// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// TestBuild_LogsWhatTheRaisesWillRedoAndForHowManyFiles: at a start, each kind of work files owe is
// logged once, with what it is, the version wanted, why it was raised and how many files owe it; a
// kind no file owes logs nothing, and one whose count fails is warned of without ending the start
// (D649 §6).
func TestBuild_LogsWhatTheRaisesWillRedoAndForHowManyFiles(t *testing.T) {
	t.Parallel()
	var logged bytes.Buffer
	counting := func(count int, err error) func(context.Context) (int, error) {
		return func(context.Context) (int, error) { return count, err }
	}
	logOwedWork(t.Context(), slog.New(slog.NewJSONHandler(&logged, nil)), raises.Set{}, []raises.OwedWork{
		{Kind: raises.Probe, CountFiles: counting(12, nil)},
		{Kind: raises.Trickplay, CountFiles: counting(0, nil)},
		{Kind: raises.QualityRecipe, CountFiles: counting(0, errors.New("the database is shut"))},
	})
	owed := testutil.LinesWith(logged.String(), "raisesOwed")
	if len(owed) != 1 {
		t.Fatalf("logged %s; want the probe's owed work alone", logged.String())
	}
	newest := raises.Since(raises.Probe, raises.Newest(raises.Probe)-1)
	for _, want := range []string{
		`"work":"probe"`, `"files":12`, `"version":` + strconv.Itoa(raises.Newest(raises.Probe)),
		`"what":` + quoted(t, raises.What(raises.Probe)), `"why":` + quoted(t, newest[0].Why),
	} {
		if !strings.Contains(owed[0], want) {
			t.Errorf("logged %s; want %s in it", owed[0], want)
		}
	}
	if uncounted := testutil.LinesWith(logged.String(), "raisesOwedUncounted"); len(uncounted) != 1 ||
		!strings.Contains(uncounted[0], "qualityRecipe") || !strings.Contains(uncounted[0], `"level":"WARN"`) {
		t.Errorf("logged %s; want the quality recipe's failed count warned of", logged.String())
	}
}

// quoted is text as a JSON log line holds it.
func quoted(t *testing.T, text string) string {
	t.Helper()
	var line bytes.Buffer
	encoder := json.NewEncoder(&line)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(text); err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(line.String())
}

// TestOwedWork_EachKindWhoseFilesAreChosenByTheRaisesIsCounted: a start counts the files owing each
// kind of derived work whose owner chooses its files by the raises (D649 §6); chunk stores are made
// at play, so none owes them.
func TestOwedWork_EachKindWhoseFilesAreChosenByTheRaisesIsCounted(t *testing.T) {
	t.Parallel()
	var kinds []raises.Kind
	for _, work := range owedWork(&Services{}) {
		kinds = append(kinds, work.Kind)
	}
	want := []raises.Kind{
		raises.Trickplay, raises.TrickplayRecipe, raises.Probe, raises.RepeatsMeasurement, raises.FrameStillRecipe,
		raises.LoudnessRecipe,
	}
	if !slices.Equal(kinds, want) {
		t.Errorf("owedWork counts %v; want %v", kinds, want)
	}
}

// TestLogOwedWork_NamesTheVersionAndWhyOfTheRaisesInForce: the owed line names the version and why
// of the raise in force, the assembly's raises, not the shipped one's (D649 §6).
func TestLogOwedWork_NamesTheVersionAndWhyOfTheRaisesInForce(t *testing.T) {
	t.Parallel()
	raised, err := raises.Set{}.Raised(raises.Probe, raises.Raise{
		Version: raises.Newest(raises.Probe) + 1, Why: "a test's probe of every file", Reads: raises.ReadsMedia,
	})
	if err != nil {
		t.Fatal(err)
	}
	var logged bytes.Buffer
	logOwedWork(t.Context(), slog.New(slog.NewJSONHandler(&logged, nil)), raised, []raises.OwedWork{
		{Kind: raises.Probe, CountFiles: func(context.Context) (int, error) { return 3, nil }},
	})
	owed := testutil.LinesWith(logged.String(), "raisesOwed")
	if len(owed) != 1 {
		t.Fatalf("logged %s; want the probe's owed work alone", logged.String())
	}
	for _, want := range []string{
		`"version":` + strconv.Itoa(raises.Newest(raises.Probe)+1), `"why":"a test's probe of every file"`,
	} {
		if !strings.Contains(owed[0], want) {
			t.Errorf("logged %s; want %s in it", owed[0], want)
		}
	}
}
