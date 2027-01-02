// SPDX-License-Identifier: AGPL-3.0-or-later

package instancedir

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// Reports written in the same instant list by name backwards, so a page's cursor resumes in one order.
func TestListReports_ReportsWrittenTogetherListByNameBackwards(t *testing.T) {
	t.Parallel()
	directories := prepareTemporaryDirectories(t)
	names := []string{
		"filing-1-20261105T120000Z.md",
		"filing-2-20261105T120000Z.md",
		"filing-3-20261105T120000Z.md",
	}
	together := time.Date(2026, 11, 5, 12, 0, 0, 0, time.UTC)
	for _, name := range names {
		path, err := directories.WriteReport(name, []byte("report"))
		if err != nil {
			t.Fatalf("WriteReport %s: %v", name, err)
		}
		if err := os.Chtimes(path, together, together); err != nil {
			t.Fatal(err)
		}
	}
	listed, err := directories.ListReports()
	if err != nil {
		t.Fatalf("ListReports: %v", err)
	}
	got := []string{}
	for _, report := range listed {
		got = append(got, report.Name)
	}
	want := slices.Clone(names)
	slices.Reverse(want)
	if !slices.Equal(got, want) {
		t.Errorf("ListReports = %v, want %v", got, want)
	}
}

// A report past its bound is refused, written or read back, never cut: what is read back is what
// was written, whole, or an error saying why not (D919).
func TestReport_PastItsBoundIsRefusedNeverCut(t *testing.T) {
	t.Parallel()
	directories := prepareTemporaryDirectories(t)
	const name = "filed-wrongly-1-20270102T120000Z.md"
	whole := []byte(strings.Repeat("x", ReportMostBytes))
	if _, err := directories.WriteReport(name, whole); err != nil {
		t.Fatalf("WriteReport at the bound: %v; want it kept", err)
	}
	if read, err := directories.ReadReport(name); err != nil || len(read) != ReportMostBytes {
		t.Fatalf("ReadReport at the bound = %d bytes, %v; want it whole", len(read), err)
	}
	if _, err := directories.WriteReport(name, append(whole, 'x')); !errors.Is(err, ErrReportTooLarge) {
		t.Errorf("WriteReport past the bound: %v; want ErrReportTooLarge", err)
	}
	path := directories.ReportPath(name)
	if err := os.WriteFile(filepath.Clean(path), append(whole, "edited by hand"...), 0o600); err != nil {
		t.Fatal(err)
	}
	if read, err := directories.ReadReport(name); !errors.Is(err, ErrReportTooLarge) {
		t.Errorf("ReadReport of a report grown past the bound on the disk = %d bytes, %v; want ErrReportTooLarge",
			len(read), err)
	}
}
