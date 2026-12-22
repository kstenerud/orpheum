// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/strangerreport"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
)

// strangersHeading is the heading of a report's section of strangers' reports.
const strangersHeading = "## Strangers' reports"

// withStrangers is fixture's keeper made again, its strangers' reports read by newest.
func (fixture *keeperFixture) withStrangers(newest func(most int) ([]strangerreport.Report, error)) {
	fixture.keeper = problemreport.NewKeeper(problemreport.Parts{
		Database: fixture.database, Clock: fixture.clock, Version: "v0.9.0", NodeLogs: fixture.nodes,
		Connections: fixture.nodes, House: func() string { return "hillhouse" }, Logger: slog.New(slog.DiscardHandler),
		Strangers: newest,
	})
}

// A report holds the newest MaxStrangerReports of the strangers' reports the core kept, the oldest
// first, each as a plain line of its code, page, version, message and trace, and says their sender is
// not known (D590 §3, D591 §2).
func TestMake_AReportHoldsTheNewestStrangersReportsOldestFirstAndSaysTheirSenderIsNotKnown(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	var kept []strangerreport.Report
	for count := range problemreport.MaxStrangerReports + 3 {
		kept = append(kept, strangerreport.Report{
			ReceivedAtMs: keeperStart.Add(time.Duration(count-100) * time.Second).UnixMilli(), Code: "unknown",
			Message: fmt.Sprintf("stranger-%02d", count), Page: "/welcome", Version: "v0.9.0",
			Trace: []strangerreport.TraceEntry{{Function: "render", File: "/assets/index-abc.js", Line: 3, Column: 9}},
		})
	}
	var asked []int
	fixture.withStrangers(func(most int) ([]strangerreport.Report, error) {
		asked = append(asked, most)
		return kept[max(0, len(kept)-most):], nil
	})
	reportID, err := fixture.keeper.Make(t.Context(), problemreport.Request{
		UserID: fixture.userID, Words: "it stopped", Page: "/watch/12",
	})
	if err != nil {
		t.Fatalf("Make: %v", err)
	}
	if len(asked) != 1 || asked[0] != problemreport.MaxStrangerReports {
		t.Errorf("the taker was asked for %v reports; want [%d]", asked, problemreport.MaxStrangerReports)
	}
	section := sectionOf(t, fixture.download(t, reportID, problemreport.FormFull), strangersHeading)
	if !strings.Contains(section, strangerreport.Sender) {
		t.Errorf("the section does not say the sender is not known:\n%s", section)
	}
	lastAt := -1
	for count := range problemreport.MaxStrangerReports + 3 {
		said, isKept := fmt.Sprintf("stranger-%02d", count), count >= 3
		where := strings.Index(section, said)
		if (where >= 0) != isKept {
			t.Errorf("the report holds %s: %t; want %t:\n%s", said, !isKept, isKept, section)
		}
		if isKept && where <= lastAt {
			t.Errorf("%s is not after the report before it: the oldest is not first:\n%s", said, section)
		}
		lastAt = max(lastAt, where)
	}
	newest := "    2026-11-19T11:59:12.000Z unknown /welcome v0.9.0 stranger-52 " +
		"(trace: render /assets/index-abc.js:3:9)"
	if !strings.Contains(section, newest+"\n") {
		t.Errorf("the newest report is not a line of its time, code, page, version, message and trace:\n%s",
			section)
	}
}

// A report of a core that kept no stranger's report has the section, saying it holds none.
func TestMake_AReportWithNoStrangersReportsSaysSo(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	fixture.withStrangers(func(int) ([]strangerreport.Report, error) { return nil, nil })
	section := sectionOf(t, fixture.download(t, fixture.report(t, "no strangers"), problemreport.FormShareable),
		strangersHeading)
	if !strings.Contains(section, "*None kept.*") || !strings.Contains(section, strangerreport.Sender) {
		t.Errorf("the section does not say none were kept, from whom:\n%s", section)
	}
}

// A core with no taker of strangers' reports still makes a report, its section saying it keeps none.
func TestMake_ACoreWithNoTakerStillMakesAReportThatSaysItKeepsNone(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t) // its keeper has no Strangers
	section := sectionOf(t, fixture.download(t, fixture.report(t, "no taker"), problemreport.FormFull),
		strangersHeading)
	if !strings.Contains(section, "*None: this core keeps no strangers' reports.*") {
		t.Errorf("the section does not say the core keeps none:\n%s", section)
	}
}

// What a stranger wrote is plain text: a line of an indented code block, escaped, so none of it is
// read as Markdown, HTML or a link, scrubbed in the shareable form as free text and named in the
// full; a report kept from before strangers' reports were gathered has no section for them.
func TestRender_AStrangersReportIsPlainTextScrubbedInTheShareableForm(t *testing.T) {
	t.Parallel()
	report := fixture()
	if shareable := shareable(t, report).Whole; strings.Contains(shareable, strangersHeading) {
		t.Errorf("a report with no strangers gathered has their section:\n%s", shareable)
	}
	report.Strangers = &problemreport.Strangers{Reports: []strangerreport.Report{{
		ReceivedAtMs: made.Add(-time.Minute).UnixMilli(), Code: "unknown", Page: "/welcome", Version: "v0.9.0",
		Message: "about " + title + " </details><script>x</script> [a link](https://example.com/?token=secret)",
	}}}
	shareable := shareable(t, report).Whole
	section := sectionOf(t, shareable, strangersHeading)
	for _, unsaid := range []string{title, "token=secret"} {
		if strings.Contains(section, unsaid) {
			t.Errorf("the shareable form's strangers' reports say %q:\n%s", unsaid, section)
		}
	}
	if strings.Count(shareable, "</details>") != 1 || strings.Contains(shareable, "<script>") {
		t.Errorf("a stranger's words are read as HTML:\n%s", shareable)
	}
	if !strings.Contains(section, "\n    2026-11-19T09:5") {
		t.Errorf("the report is not a code block's line starting with its time:\n%s", section)
	}
	full := render(t, report, problemreport.Options{Form: problemreport.FormFull}).Whole
	if section := sectionOf(t, full, strangersHeading); !strings.Contains(section, title) {
		t.Errorf("the full form's strangers' reports do not say what the stranger wrote:\n%s", section)
	}
}
