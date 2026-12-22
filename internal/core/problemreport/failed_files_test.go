// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport_test

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/problemreport"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/rowstest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// failedWithNames are two files that failed, their errors naming the first file's path as the
// database holds it, a path it does not hold, and a library by its name.
func failedWithNames() []problemreport.FailedFile {
	return []problemreport.FailedFile{
		{
			FileID: 7, What: "scan", Kind: "read_through", Version: "v0.9.0", Count: 3,
			Error:   "ffmpeg: /m/x.mkv: Invalid data found; tried /elsewhere/z.mkv in grandmas shelf",
			FirstAt: keeperStart.Add(-time.Hour), LastAt: keeperStart.Add(-time.Minute),
		},
		{FileID: 8, What: "pictures", Error: "no frame", Count: 1},
	}
}

// failedFilesKeeper is a keeper whose list of files that failed is failed, over a database holding
// file 7 at /m/x.mkv and a library named grandmas shelf.
func failedFilesKeeper(t *testing.T, failed []problemreport.FailedFile) (*problemreport.Keeper, *store.Database) {
	t.Helper()
	database := storetest.OpenMigrated(t)
	storetest.ExecRaw(t, database.Path(),
		rowstest.Node(rowstest.NodeSpec{ID: 1}),
		rowstest.File(rowstest.FileSpec{ID: 7, NodeID: 1, Path: "/m/x.mkv"}),
		`INSERT INTO library (name, kind, metadata_source, change_detection, check_every_hours, is_writable,
			created_at_ms)
		 VALUES ('grandmas shelf', 'movie', 'tmdb', 'manual', 6, 0, 1)`)
	fake := &fakeNodes{
		lines: map[int64][]slogx.Line{}, failures: map[int64]error{}, connections: map[int64]nodes.Connection{},
	}
	return problemreport.NewKeeper(problemreport.Parts{
		Database: database, Clock: clocktest.NewFake(keeperStart), Version: "v0.9.0", NodeLogs: fake, Connections: fake,
		FailedFiles: func(context.Context) ([]problemreport.FailedFile, error) { return failed, nil },
		Logger:      slog.New(slog.DiscardHandler),
	}), database
}

// namesNothing fails the test when words hold a path or name of failedWithNames' errors.
// The names are of letters no tag has: a tag is hexadecimal, and one ending in "a" would hold "a.mkv".
func namesNothing(t *testing.T, where, words string) {
	t.Helper()
	for _, name := range []string{"/m/x.mkv", "x.mkv", "/elsewhere", "z.mkv", "grandmas shelf"} {
		if strings.Contains(words, name) {
			t.Errorf("%s names %q:\n%s", where, name, words)
		}
	}
}

// D583 §5: a problem report holds the files that failed, by id, their errors' paths and names tagged
// in the shareable form.
func TestMake_AReportHoldsTheFilesThatFailedAndTheShareableFormNamesNoPath(t *testing.T) {
	t.Parallel()
	keeper, database := failedFilesKeeper(t, failedWithNames())
	userID := storetest.InsertUser(t, database, "danielle", "admin")
	reportID, err := keeper.Make(t.Context(), problemreport.Request{UserID: userID, Words: "it stalls"})
	if err != nil {
		t.Fatal(err)
	}
	rendered, err := keeper.Download(t.Context(), reportID, problemreport.Options{Form: problemreport.FormShareable})
	if err != nil {
		t.Fatal(err)
	}
	shareable := rendered.Whole
	for _, held := range []string{
		"## The files that failed",
		"| file 7 | scan (read_through) | 3 | 2026-", "| v0.9.0 | ffmpeg: path:", "Invalid data found",
		"| file 8 | pictures | 1 | - | - | - | no frame |",
	} {
		if !strings.Contains(shareable, held) {
			t.Errorf("the shareable report does not hold %q:\n%s", held, shareable)
		}
	}
	namesNothing(t, "the shareable report", shareable)
}

// A report made while no file has failed has no such section.
func TestMake_AReportOfAServerWhereNothingFailedHasNoSectionForIt(t *testing.T) {
	t.Parallel()
	keeper, database := failedFilesKeeper(t, nil)
	userID := storetest.InsertUser(t, database, "danielle", "admin")
	reportID, err := keeper.Make(t.Context(), problemreport.Request{UserID: userID, Words: "it stalls"})
	if err != nil {
		t.Fatal(err)
	}
	rendered, err := keeper.Download(t.Context(), reportID, problemreport.Options{Form: problemreport.FormShareable})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(rendered.Whole, "files that failed") {
		t.Errorf("a report with no file that failed has a section for them:\n%s", rendered.Whole)
	}
}

// A report holds at most MaxFailedFiles of them, and says how many it left out.
func TestMake_AReportHoldsTheFirstFilesThatFailedAndSaysHowManyItLeftOut(t *testing.T) {
	t.Parallel()
	var failed []problemreport.FailedFile
	for id := range int64(problemreport.MaxFailedFiles + 3) {
		failed = append(failed, problemreport.FailedFile{FileID: 1000 + id, What: "sound", Error: "no sound", Count: 1})
	}
	keeper, database := failedFilesKeeper(t, failed)
	userID := storetest.InsertUser(t, database, "danielle", "admin")
	reportID, err := keeper.Make(t.Context(), problemreport.Request{UserID: userID, Words: "it stalls"})
	if err != nil {
		t.Fatal(err)
	}
	rendered, err := keeper.Download(t.Context(), reportID, problemreport.Options{Form: problemreport.FormShareable})
	if err != nil {
		t.Fatal(err)
	}
	last := fmt.Sprintf("| file %d |", 1000+problemreport.MaxFailedFiles-1)
	past := fmt.Sprintf("| file %d |", 1000+problemreport.MaxFailedFiles)
	if !strings.Contains(rendered.Whole, last) || strings.Contains(rendered.Whole, past) ||
		!strings.Contains(rendered.Whole, "*3 more files that failed are left out.*") {
		t.Errorf("the report does not hold the first %d and say it left out 3:\n%s",
			problemreport.MaxFailedFiles, rendered.Whole)
	}
}

// D583 §4: what an admin copies for a report of a file names the file by its id, with what failed,
// the version, the times and the count, and no path or name.
func TestFailedFileReports_NameTheFileByItsIDAndNoPathOrName(t *testing.T) {
	t.Parallel()
	keeper, _ := failedFilesKeeper(t, nil)
	texts, err := keeper.FailedFileReports(t.Context(), failedWithNames())
	if err != nil {
		t.Fatal(err)
	}
	if len(texts) != 2 {
		t.Fatalf("texts = %q, want one for each file", texts)
	}
	for _, held := range []string{
		"File 7: scan (read_through) failed\n", "Orpheum version: v0.9.0\n", "Times: 3\n",
		"First: 2026-", "Last: 2026-", "Error: ffmpeg: path:", "Invalid data found",
	} {
		if !strings.Contains(texts[0], held) {
			t.Errorf("the first text does not hold %q:\n%s", held, texts[0])
		}
	}
	namesNothing(t, "the copied text", texts[0])
	want := "File 8: pictures failed\nOrpheum version: -\nTimes: 1\nFirst: -\nLast: -\nError: no frame"
	if texts[1] != want {
		t.Errorf("the second text =\n%s\nwant\n%s", texts[1], want)
	}
}

// D583 §4: FFmpeg's account of a file holds what the file says of itself, its title among it, which
// names the film as its path does and which no list of names holds; the copied text drops each such
// value and keeps those that say how the file was made (the test Fire TV's walk of VQ440,
// 2026-11-29: a title tag in the text copied on staging).
func TestFailedFileReports_DropWhatTheFileSaysOfItselfInFFmpegsAccount(t *testing.T) {
	t.Parallel()
	keeper, _ := failedFilesKeeper(t, nil)
	dump := strings.Join([]string{
		"ffmpeg: exit status 1: Input #0, matroska,webm, from 'input':",
		"  Metadata:",
		"    title           : Sintel by a ripper",
		"    encoder         : libebml v1.4.2",
		"    creation_time   : 2020-01-02T03:04:05.000000Z",
		"  Duration: 00:14:48.03, start: 0.000000, bitrate: 2000 kb/s",
		"  Chapters:",
		"    Chapter #0:0: start 0.000000, end 60.000000",
		"      Metadata:",
		"        title           : The dragon wakes",
		"  Stream #0:0(eng): Video: h264 (High), yuv420p, 1920x818",
		"      Metadata:",
		"        BPS-eng         : 1999",
		"        handler_name    : Sintel video",
		"        A_TAG_OF_SIXTEEN: Sintel again",
		"                        : and its second line",
		"Conversion failed: title : this is no tag of the file",
	}, "\n")
	texts, err := keeper.FailedFileReports(t.Context(), []problemreport.FailedFile{
		{FileID: 7, What: "scan", Error: dump, Count: 1},
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"Sintel", "ripper", "dragon", "second line"} {
		if strings.Contains(texts[0], name) {
			t.Errorf("the copied text holds %q, which the file said of itself:\n%s", name, texts[0])
		}
	}
	for _, held := range []string{
		"    title           : [dropped]\n", "encoder         : libebml v1.4.2",
		"creation_time   : 2020-01-02T03:04:05", "Duration: 00:14:48.03", "Chapter #0:0: start 0.000000",
		"Stream #0:0(eng): Video: h264", "BPS-eng         : 1999",
		"Conversion failed: title : this is no tag of the file",
	} {
		if !strings.Contains(texts[0], held) {
			t.Errorf("the copied text does not hold %q:\n%s", held, texts[0])
		}
	}
}
