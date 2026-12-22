// SPDX-License-Identifier: AGPL-3.0-or-later

package strangerreport

import (
	"bytes"
	"encoding/json"
	"os"
	"strconv"
	"testing"
	"time"
)

// takerAt is a taker of the routes / and /welcome/<step> keeping its reports in folder, on a clock
// that moves only when the test moves *clockAt.
func takerAt(t *testing.T, folder *os.Root, clockAt *time.Time) *Taker {
	t.Helper()
	taker, err := New(Config{
		Now:    func() time.Time { return *clockAt },
		Wait:   func(time.Duration) <-chan time.Time { return nil },
		Folder: folder,
		Routes: []string{`^/$`, `^/welcome/[a-z]+(-[a-z]+)*/?$`},
	})
	if err != nil {
		t.Fatal(err)
	}
	return taker
}

// temporaryFolder is a folder of the test's own, as a server's own folder is handed to a taker.
func temporaryFolder(t *testing.T) *os.Root {
	t.Helper()
	folder, err := os.OpenRoot(t.TempDir()) //nolint:forbidigo // a test's own temporary folder, no media root
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if closeErr := folder.Close(); closeErr != nil {
			t.Error(closeErr)
		}
	})
	return folder
}

// takeNumbered takes count reports from one site, each a site's limit apart, the message of each its
// number from first, every one keeping the rules.
func takeNumbered(t *testing.T, taker *Taker, clockAt *time.Time, first, count int) {
	t.Helper()
	for index := first; index < first+count; index++ {
		*clockAt = clockAt.Add(31 * time.Second)
		body, err := json.Marshal(map[string]any{"code": unknownCode, "page": "/", "message": strconv.Itoa(index)})
		if err != nil {
			t.Fatal(err)
		}
		taker.Take(t.Context(), "203.0.113.7", body)
	}
}

// fileLines are the lines of name in folder, none when it is missing.
func fileLines(t *testing.T, folder *os.Root, name string) [][]byte {
	t.Helper()
	held, err := folder.ReadFile(name)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	return bytes.SplitAfter(bytes.TrimSuffix(held, []byte("\n")), []byte("\n"))
}

// Each report kept is one line of the current file, of mode 0600, and nothing else is written there
// (D591 §2).
func TestTaker_EachReportKeptIsALineOfTheCurrentFile(t *testing.T) {
	t.Parallel()
	folder := temporaryFolder(t)
	clockAt := time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC)
	taker := takerAt(t, folder, &clockAt)
	takeNumbered(t, taker, &clockAt, 0, 3)
	taker.Take(t.Context(), "203.0.113.8", []byte(`{"page":"/"}`))
	lines := fileLines(t, folder, CurrentFile)
	if len(lines) != 3 {
		t.Fatalf("%d lines for 3 reports kept: %q", len(lines), lines)
	}
	var report Report
	if err := json.Unmarshal(lines[2], &report); err != nil || report.Message != "2" || report.Page != "/" ||
		report.ReceivedAtMs != clockAt.UnixMilli() {
		t.Errorf("the last line is %s (%v)", lines[2], err)
	}
	info, err := folder.Stat(CurrentFile)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != fileMode {
		t.Errorf("the current file has mode %v, want 0600", info.Mode().Perm())
	}
}

// Past FileMost the current file starts again, what it held becoming the previous file's and the
// previous file's discarded: never more than two files, and the newest across both read back, the
// oldest first (D591 §2).
func TestTaker_TheCurrentFileStartsAgainPastAMebibyteAndTheOlderIsDiscarded(t *testing.T) {
	t.Parallel()
	folder := temporaryFolder(t)
	clockAt := time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC)
	taker := takerAt(t, folder, &clockAt)
	takeNumbered(t, taker, &clockAt, 0, 1)
	lineSize := len(fileLines(t, folder, CurrentFile)[0])
	perFile := FileMost / lineSize
	takeNumbered(t, taker, &clockAt, 1, 3*perFile)
	entries, err := os.ReadDir(folder.Name())
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 2 {
		t.Fatalf("%d files, not 2: %v", len(entries), entries)
	}
	for _, name := range []string{CurrentFile, PreviousFile} {
		info, statErr := folder.Stat(name)
		if statErr != nil {
			t.Fatal(statErr)
		}
		if info.Size() > FileMost || info.Mode().Perm() != fileMode {
			t.Errorf("%s is %d bytes, mode %v", name, info.Size(), info.Mode().Perm())
		}
	}
	previous := fileLines(t, folder, PreviousFile)
	var oldest Report
	if err = json.Unmarshal(previous[0], &oldest); err != nil {
		t.Fatal(err)
	}
	if number, atoiErr := strconv.Atoi(oldest.Message); atoiErr != nil || number < perFile {
		t.Errorf("the previous file starts at report %d: the oldest were not discarded", number)
	}
	current := fileLines(t, folder, CurrentFile)
	newest, err := taker.Newest(len(current) + 2)
	if err != nil {
		t.Fatal(err)
	}
	last := 3 * perFile
	if len(newest) != len(current)+2 || newest[len(newest)-1].Message != strconv.Itoa(last) ||
		newest[0].Message != strconv.Itoa(last-len(current)-1) {
		t.Errorf("the newest %d are %q to %q", len(newest), newest[0].Message, newest[len(newest)-1].Message)
	}
}

// Only the newest reports are read back, the oldest first, and a line that is not a report, as a
// write cut short leaves, is passed over (D591 §2).
func TestTaker_OnlyTheNewestAreKept(t *testing.T) {
	t.Parallel()
	folder := temporaryFolder(t)
	clockAt := time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC)
	taker := takerAt(t, folder, &clockAt)
	takeNumbered(t, taker, &clockAt, 0, 55)
	file, err := folder.OpenFile(CurrentFile, os.O_WRONLY|os.O_APPEND, fileMode)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = file.WriteString(`{"at":"2026-`); err != nil {
		t.Fatal(err)
	}
	if err = file.Close(); err != nil {
		t.Fatal(err)
	}
	reports, err := taker.Newest(50)
	if err != nil {
		t.Fatal(err)
	}
	if len(reports) != 50 || reports[0].Message != "5" || reports[49].Message != "54" {
		t.Errorf("kept %d, the oldest %q", len(reports), reports[0].Message)
	}
}

// A report a taker before D786 kept, its time under "at" as a date string, reads back as received
// then, as one kept since, under "receivedAtMs", does (D786 §4, D783 §7).
func TestTaker_AReportKeptBeforeTheRenameReadsBack(t *testing.T) {
	t.Parallel()
	folder := temporaryFolder(t)
	clockAt := time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC)
	lines := `{"at":"2026-11-29T11:00:00Z","code":"unknown","message":"older","page":"/"}` + "\n" +
		`{"receivedAtMs":1796386500000,"code":"unknown","message":"newer","page":"/"}` + "\n"
	if err := folder.WriteFile(CurrentFile, []byte(lines), fileMode); err != nil {
		t.Fatal(err)
	}
	reports, err := takerAt(t, folder, &clockAt).Newest(10)
	if err != nil {
		t.Fatal(err)
	}
	olderAt := time.Date(2026, time.November, 29, 11, 0, 0, 0, time.UTC).UnixMilli()
	if len(reports) != 2 || reports[0].ReceivedAtMs != olderAt || reports[1].ReceivedAtMs != 1796386500000 {
		t.Errorf("kept %+v; want the older received at %d and the newer at 1796386500000", reports, olderAt)
	}
}

// What one taker wrote a taker made again on the same folder reads back and writes after, as a
// server's restart finds its reports (D591 §2).
func TestTaker_ARestartKeepsWhatWasWritten(t *testing.T) {
	t.Parallel()
	folder := temporaryFolder(t)
	clockAt := time.Date(2026, time.November, 29, 12, 0, 0, 0, time.UTC)
	takeNumbered(t, takerAt(t, folder, &clockAt), &clockAt, 0, 2)
	again := takerAt(t, folder, &clockAt)
	takeNumbered(t, again, &clockAt, 2, 1)
	reports, err := again.Newest(10)
	if err != nil {
		t.Fatal(err)
	}
	if len(reports) != 3 || reports[0].Message != "0" || reports[2].Message != "2" {
		t.Errorf("after a restart, kept %+v", reports)
	}
}
