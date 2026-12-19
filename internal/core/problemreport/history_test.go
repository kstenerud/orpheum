// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/problemreport"
)

// The player's history is plain text: a line of an indented code block a moment, in numbers and
// words, its why scrubbed in the shareable form as free text and never read as Markdown or HTML;
// and the playback says its route in words (D761 §2, §6).
func TestRender_ThePlayersHistoryIsPlainTextScrubbedAndThePlaybackSaysItsRoute(t *testing.T) {
	t.Parallel()
	report := fixture()
	report.Playback.Route = "householdRelay"
	report.Playback.History = []problemreport.Moment{
		{
			AgoMs: 12_300, AheadMs: 8_200, Kind: "chunk", Track: "picture", Rung: 2, Bytes: 412_345,
			FetchMs: 1_234, MadeWaitMs: 2_500,
		},
		{AgoMs: 12_000, AheadMs: 8_000, Kind: "chunk", Track: "sound", Bytes: 1_000, FetchMs: 8},
		{
			AgoMs: 9_000, AheadMs: 1_000, Kind: "switch", Rung: 0, LinkKbps: 640,
			Why: "ceiling 2 to 0: " + title + " at " + filePath + "\n## injected </details><script>x</script>",
		},
		{AgoMs: 500, Kind: "waiting"},
	}
	shareable := shareable(t, report).Whole
	if !strings.Contains(sectionOf(t, shareable, "## The playback"), "| Route | through the household's relay |") {
		t.Errorf("the playback does not say its route:\n%s", sectionOf(t, shareable, "## The playback"))
	}
	section := sectionOf(t, shareable, "### The player's last ten minutes")
	for _, unsaid := range []string{title, filePath} {
		if strings.Contains(section, unsaid) {
			t.Errorf("the shareable form's history says %q:\n%s", unsaid, section)
		}
	}
	if strings.Count(shareable, "</details>") != 1 || strings.Contains(shareable, "<script>") ||
		strings.Contains(shareable, "\n## injected") {
		t.Errorf("a switch's why is read as Markdown or HTML, or breaks its line:\n%s", shareable)
	}
	for _, want := range []string{
		"    -12.3 s, 8.2 s ahead: picture chunk at rung 2, 412345 bytes in 1234 ms (2673 kb/s), " +
			"after 2500 ms being made\n",
		"    -12.0 s, 8.0 s ahead: sound chunk, 1000 bytes in 8 ms (1000 kb/s)\n",
		"    -9.0 s, 1.0 s ahead: switched to rung 0, the link 640 kb/s: ceiling 2 to 0: ",
		"    -0.5 s, 0.0 s ahead: waiting\n",
	} {
		if !strings.Contains(section, want) {
			t.Errorf("the history does not say %q:\n%s", want, section)
		}
	}
}

// A report holds the player's history as the page sent it, its newest MaxPlayerHistory, through the
// store, and its route; a report with none has no section for it (D761 §2).
func TestMake_KeepsThePlayersNewestHistoryAndAReportWithNoneHasNoSection(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	var history []problemreport.Moment
	for count := range problemreport.MaxPlayerHistory + 3 {
		history = append(history, problemreport.Moment{
			AgoMs: int64(problemreport.MaxPlayerHistory+3-count) * 1000, Kind: "chunk", Track: "sound",
			Bytes: int64(count),
		})
	}
	reportID, err := fixture.keeper.Make(t.Context(), problemreport.Request{
		UserID: fixture.userID, Words: "it waited", Page: "/watch/12",
		Playback: &problemreport.PlaybackRequest{ItemID: 12, Route: "paidRelay", History: history},
	})
	if err != nil {
		t.Fatalf("Make: %v", err)
	}
	whole := fixture.download(t, reportID, problemreport.FormFull)
	section := sectionOf(t, whole, "### The player's last ten minutes")
	for _, count := range []int{0, 2, 3, problemreport.MaxPlayerHistory + 2} {
		said, isKept := fmt.Sprintf(" %d bytes ", count), count >= 3
		if strings.Contains(section, said) != isKept {
			t.Errorf("the report holds the chunk of%s: %t; want %t", said, !isKept, isKept)
		}
	}
	if !strings.Contains(whole, "| Route | through the paid relay |") {
		t.Errorf("the report does not keep the playback's route:\n%s", sectionOf(t, whole, "## The playback"))
	}
	if none := fixture.download(t, fixture.report(t, "no history"), problemreport.FormFull); strings.Contains(
		none, "### The player's last ten minutes") {
		t.Errorf("a report with no history has a section for it:\n%s", none)
	}
}
