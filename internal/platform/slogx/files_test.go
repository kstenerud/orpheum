// SPDX-License-Identifier: AGPL-3.0-or-later

package slogx_test

import (
	"bytes"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// filing is one process's log: a text logger writing at info into output, its recent log also
// written to files.
type filing struct {
	logger *slog.Logger
	recent *slogx.Recent
	files  *slogx.RecentFiles
	output *bytes.Buffer
}

// filingLogger is a process's log whose recent log files are in folder, each up to mostBytes.
func filingLogger(t *testing.T, folder string, mostBytes int64) filing {
	t.Helper()
	files := slogx.NewRecentFiles(folder, mostBytes)
	recent := slogx.NewRecentInFiles(slogx.ProcessRecentLimits(), files)
	var output bytes.Buffer
	logger, err := slogx.NewKeeping(&output, slogx.FormatText, slog.LevelInfo, recent)
	if err != nil {
		t.Fatalf("NewKeeping: %v", err)
	}
	t.Cleanup(func() {
		if err := files.Close(); err != nil {
			t.Error(err)
		}
	})
	return filing{logger: logger, recent: recent, files: files, output: &output}
}

// readLines are the messages of the lines in the recent log file at path, in order.
func readLines(t *testing.T, path string) []string {
	t.Helper()
	recent := slogx.NewRecent(slogx.ProcessRecentLimits())
	file, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = file.Close() }() //nolint:errcheck // read only
	newest, unread, err := recent.KeepWritten(file, slogx.FormatJSON)
	if err != nil || unread != 0 {
		t.Fatalf("read %s: %d unread, %v", path, unread, err)
	}
	return messages(recent.Lines(newest))
}

// The files hold every line the recent log keeps, a debug line the info level does not write among
// them, in JSON though the log is written as text; each file the process's own (D524 §3).
func TestRecentFiles_HoldEveryLineInJSONInFilesThatAreTheProcesssAlone(t *testing.T) {
	t.Parallel()
	folder := filepath.Join(t.TempDir(), "log")
	process := filingLogger(t, folder, slogx.RecentFileMostBytes)
	logger, files, output := process.logger, process.files, process.output
	logAt(t, logger, recentStart, slog.LevelDebug, "a detail")
	logAt(t, logger, recentStart.Add(time.Second), slog.LevelInfo, "a step")
	if err := files.Close(); err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(folder, slogx.RecentFileFirst)
	if got := strings.Join(readLines(t, path), "|"); got != "a detail|a step" {
		t.Errorf("the file holds %q; want both lines, the debug one too", got)
	}
	if strings.Contains(output.String(), "a detail") {
		t.Errorf("wrote %q; want the info line alone, the level still info", output.String())
	}
	for _, each := range []struct {
		path string
		mode os.FileMode
	}{{folder, 0o700}, {path, 0o600}} {
		info, err := os.Stat(each.path)
		if err != nil {
			t.Fatal(err)
		}
		if info.Mode().Perm() != each.mode {
			t.Errorf("%s has mode %v; want %v", each.path, info.Mode().Perm(), each.mode)
		}
	}
}

// A line that would grow the file being written past its most bytes goes to the other, written
// anew: the run before stays whole in the full one, and the two together are bounded.
func TestRecentFiles_GoToTheOtherFileAtTheirMostBytes(t *testing.T) {
	t.Parallel()
	folder := t.TempDir()
	const mostBytes = 400
	process := filingLogger(t, folder, mostBytes)
	logger, files := process.logger, process.files
	for index := range 30 {
		logAt(t, logger, recentStart.Add(time.Duration(index)*time.Second), slog.LevelInfo,
			fmt.Sprintf("line %02d", index))
	}
	if err := files.Close(); err != nil {
		t.Fatal(err)
	}

	paths := slogx.RecentFilePaths(folder)
	if len(paths) != 2 {
		t.Fatalf("the folder holds %v; want both files", paths)
	}
	older, newer := readLines(t, paths[0]), readLines(t, paths[1])
	if len(newer) == 0 || newer[len(newer)-1] != "line 29" {
		t.Errorf("the newer file holds %q; want it to end with the last line", newer)
	}
	if len(older) == 0 || older[len(older)-1] >= newer[0] {
		t.Errorf("the older file holds %q, the newer %q; want the run just before the newer's", older, newer)
	}
	all := append(append([]string{}, older...), newer...)
	if len(all) >= 30 || all[0] == "line 00" {
		t.Errorf("the files hold %q; want the earliest lines gone, the files bounded", all)
	}
	for _, path := range paths {
		info, err := os.Stat(path)
		if err != nil {
			t.Fatal(err)
		}
		if info.Size() > mostBytes {
			t.Errorf("%s holds %d bytes; want no more than %d", path, info.Size(), mostBytes)
		}
	}
}

// A process started again appends to the file the last one wrote, and its Earlier are the lines
// from before its own first, the newest of them: what a report wants after a crash or a restart.
func TestRecentFiles_AppendAcrossARestartAndGiveTheLinesFromBeforeIt(t *testing.T) {
	t.Parallel()
	folder := t.TempDir()
	beforeProcess := filingLogger(t, folder, slogx.RecentFileMostBytes)
	before, beforeFiles := beforeProcess.logger, beforeProcess.files
	logAt(t, before, recentStart, slog.LevelDebug, "before one")
	logAt(t, before, recentStart.Add(time.Second), slog.LevelError, "before two")
	if err := beforeFiles.Close(); err != nil {
		t.Fatal(err)
	}

	afterProcess := filingLogger(t, folder, slogx.RecentFileMostBytes)
	after, recent, afterFiles := afterProcess.logger, afterProcess.recent, afterProcess.files
	logAt(t, after, recentStart.Add(time.Minute), slog.LevelInfo, "after")
	earlier, unread, err := recent.Earlier(10)
	if err != nil || unread != 0 {
		t.Fatalf("Earlier: %d unread, %v", unread, err)
	}
	if got := strings.Join(messages(earlier), "|"); got != "before one|before two" {
		t.Errorf("Earlier = %q; want the lines from before the restart alone", got)
	}
	newest, _, newestErr := recent.Earlier(1)
	if newestErr != nil || len(newest) != 1 || newest[0].Message != "before two" {
		t.Errorf("Earlier(1) = %v; want the newest line from before alone", messages(newest))
	}
	if err = afterFiles.Close(); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(readLines(t, filepath.Join(folder, slogx.RecentFileFirst)), "|"); got !=
		"before one|before two|after" {
		t.Errorf("the file holds %q; want the restart's line appended to those before it", got)
	}
}

// A recent log with no files gives no earlier lines.
func TestRecent_WithNoFilesGivesNoEarlierLines(t *testing.T) {
	t.Parallel()
	logger, recent, _ := keepingLogger(t, slogx.ProcessRecentLimits())
	logAt(t, logger, recentStart, slog.LevelInfo, "a step")
	if earlier, unread, err := recent.Earlier(10); len(earlier) != 0 || unread != 0 || err != nil {
		t.Errorf("Earlier = %v, %d, %v; want nothing", earlier, unread, err)
	}
}

// A file that cannot be written fails only the file: the line is logged and kept, the failure said
// once on the log as it begins and once as it ends, and the next line tries the file again.
func TestRecentFiles_AFailingWriteDoesNotFailTheLog(t *testing.T) {
	t.Parallel()
	base := t.TempDir()
	later := filepath.Join(base, "later")
	folder := filepath.Join(base, "log")
	// The folder is a link to a folder not made yet, so it can be neither made nor written.
	if err := os.Symlink(later, folder); err != nil {
		t.Fatal(err)
	}
	process := filingLogger(t, folder, slogx.RecentFileMostBytes)
	logger, recent, files, output := process.logger, process.recent, process.files, process.output
	logAt(t, logger, recentStart, slog.LevelInfo, "first")
	logAt(t, logger, recentStart.Add(time.Second), slog.LevelInfo, "second")

	written := output.String()
	if !strings.Contains(written, "msg=first") || !strings.Contains(written, "msg=second") {
		t.Errorf("wrote %q; want both lines though the file failed", written)
	}
	if count := strings.Count(written, "logEvent=recentLogFilesFailing"); count != 1 {
		t.Errorf("said the failure %d times in %q; want once", count, written)
	}
	if got := strings.Join(messages(recent.Lines(recentStart.Add(time.Minute))), "|"); !strings.Contains(got,
		"first") || !strings.Contains(got, "second") {
		t.Errorf("kept %q; want both lines", got)
	}

	if err := os.Mkdir(later, 0o700); err != nil {
		t.Fatal(err)
	}
	logAt(t, logger, recentStart.Add(2*time.Second), slog.LevelInfo, "third")
	if err := files.Close(); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(output.String(), "logEvent=recentLogFilesWritten") {
		t.Errorf("wrote %q; want the failure's end said", output.String())
	}
	if got := strings.Join(readLines(t, filepath.Join(later, slogx.RecentFileFirst)), "|"); got != "third" {
		t.Errorf("the file holds %q; want the line after the folder came back", got)
	}
}
