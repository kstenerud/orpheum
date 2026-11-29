// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/problemreport"
)

// sectionOf is the report's section headed heading, up to the next heading of its level.
func sectionOf(t *testing.T, whole, heading string) string {
	t.Helper()
	start := strings.Index(whole, heading+"\n")
	if start < 0 {
		t.Fatalf("the report has no %q:\n%s", heading, whole)
	}
	section := whole[start+len(heading):]
	if end := strings.Index(section, "\n## "); end >= 0 {
		section = section[:end]
	}
	return section
}

// A page's own failures are a section of plain text: each one line of an indented code block, so no
// word of the page's becomes a heading, HTML, emphasis or a link; and the shareable form scrubs them
// as free text, the full form names them (D590 §2, §3).
func TestRender_APagesOwnFailuresArePlainTextScrubbedInTheShareableForm(t *testing.T) {
	t.Parallel()
	report := fixture()
	report.ClientFailures = []problemreport.ClientFailure{
		{
			At: made.Add(-time.Minute), Code: "decode", WhatFailed: "the decoder on " + filePath,
			Text: "TypeError: " + title + " failed\n## injected heading\r\n</details><script>x</script> " +
				"[a link](https://example.com/watch?token=secret) *loud*",
		},
		{At: made.Add(-time.Second), Text: "Error: once more\u2028\u001b[31m"},
	}
	shareable := shareable(t, report).Whole
	section := sectionOf(t, shareable, "## The page's own failures")
	for _, unsaid := range []string{title, filePath, "token=secret"} {
		if strings.Contains(section, unsaid) {
			t.Errorf("the shareable form's page failures say %q:\n%s", unsaid, section)
		}
	}
	if strings.Count(shareable, "</details>") != 1 || strings.Contains(shareable, "<script>") ||
		strings.Contains(shareable, "\n## injected") || strings.Contains(shareable, "\u001b") {
		t.Errorf("a page's failure is read as Markdown or HTML, or breaks its line:\n%s", shareable)
	}
	lines := strings.Split(strings.Trim(section, "\n"), "\n")
	entries := lines[len(lines)-2:]
	if lines[len(lines)-3] != "" {
		t.Errorf("the failures do not start a code block after a blank line:\n%s", section)
	}
	for _, entry := range entries {
		if !strings.HasPrefix(entry, "    2026-11-19T09:5") {
			t.Errorf("the failure %q is not a code block's line starting with its time", entry)
		}
	}
	if !strings.Contains(entries[0], " decode TypeError: ") ||
		!strings.Contains(entries[0], "(what failed: the decoder on ") ||
		!strings.Contains(entries[1], " - Error: once more") {
		t.Errorf("the failures do not say their code, words and what failed:\n%s", section)
	}

	full := render(t, report, problemreport.Options{Form: problemreport.FormFull}).Whole
	if section := sectionOf(t, full, "## The page's own failures"); !strings.Contains(section, title) ||
		!strings.Contains(section, filePath) {
		t.Errorf("the full form's page failures do not name what the page said:\n%s", section)
	}
}

// A report holds the page's failures as it sent them, its newest MaxClientFailures, through the store,
// and a report with none has no section for them (D590 §2).
func TestMake_KeepsThePagesNewestFailuresAndAReportWithNoneHasNoSection(t *testing.T) {
	t.Parallel()
	fixture := newKeeperFixture(t)
	var failures []problemreport.ClientFailure
	for count := range problemreport.MaxClientFailures + 3 {
		failures = append(failures, problemreport.ClientFailure{
			At: keeperStart.Add(time.Duration(count) * time.Second), Code: "network",
			Text: fmt.Sprintf("Error: failure-%02d", count),
		})
	}
	reportID, err := fixture.keeper.Make(t.Context(), problemreport.Request{
		UserID: fixture.userID, Words: "it stopped", Page: "/watch/12", ClientFailures: failures,
	})
	if err != nil {
		t.Fatalf("Make: %v", err)
	}
	section := sectionOf(t, fixture.download(t, reportID, problemreport.FormFull), "## The page's own failures")
	for count := range problemreport.MaxClientFailures + 3 {
		said, isKept := fmt.Sprintf("failure-%02d", count), count >= 3
		if strings.Contains(section, said) != isKept {
			t.Errorf("the report holds %s: %t; want %t:\n%s", said, !isKept, isKept, section)
		}
	}
	if !strings.Contains(section, "    2026-11-19T12:00:22.000Z network Error: failure-22") {
		t.Errorf("the newest failure is not listed with its time and code:\n%s", section)
	}
	if none := fixture.download(t, fixture.report(t, "no failures"), problemreport.FormFull); strings.Contains(
		none, "## The page's own failures") {
		t.Errorf("a report with no page failures has a section for them:\n%s", none)
	}
}
