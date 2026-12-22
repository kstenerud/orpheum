// SPDX-License-Identifier: AGPL-3.0-or-later

package problemreport

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// FailedFile is one row of the admin's list of files that failed (D583), as a report holds it: the
// file by its id alone, never its title, path or name.
type FailedFile struct {
	FileID int64
	// What failed of it: play, scan, pictures, subtitles or sound.
	What string
	// Kind is the kind of work that failed; empty where none is kept.
	Kind string
	// Error is the failure's words as kept, scrubbed like any free text: a path may be in them.
	Error string
	// Version is the Orpheum version it failed on; empty where none is kept.
	Version string
	// FirstAt and LastAt are when it first and last failed; zero where no time is kept.
	FirstAt, LastAt time.Time
	// Count is how many times it failed.
	Count int64
}

// MaxFailedFiles is how many files that failed a report holds, the first it is given: a library
// whose every file failed must not make a report nobody can post.
const MaxFailedFiles = 100

// gatheredFailedFile is a FailedFile as a report's gathering keeps it.
type gatheredFailedFile struct {
	FileID          int64  `json:"fileId"`
	What            string `json:"what"`
	Kind            string `json:"kind,omitempty"`
	Error           string `json:"error"`
	Version         string `json:"version,omitempty"`
	FirstFailedAtMs int64  `json:"firstFailedAtMs,omitempty"`
	LastFailedAtMs  int64  `json:"lastFailedAtMs,omitempty"`
	Count           int64  `json:"count"`
}

// UnmarshalJSON reads a file that failed as a report's gathering writes it, or as a core before this
// one wrote it, its times then firstAtMs and lastAtMs (D783 §7). The older reading goes after one
// release.
func (gathered *gatheredFailedFile) UnmarshalJSON(data []byte) error {
	type written gatheredFailedFile
	var read struct {
		written
		FirstAtMs *int64 `json:"firstAtMs"`
		LastAtMs  *int64 `json:"lastAtMs"`
	}
	if err := strictjson.Unmarshal(data, &read); err != nil {
		return fmt.Errorf("read a report's file that failed: %w", err)
	}
	*gathered = gatheredFailedFile(read.written)
	gathered.FirstFailedAtMs = strictjson.WrittenOrOlder(gathered.FirstFailedAtMs, read.FirstAtMs)
	gathered.LastFailedAtMs = strictjson.WrittenOrOlder(gathered.LastFailedAtMs, read.LastAtMs)
	return nil
}

// gatherFailedFiles is the list as a report gathers it: at most MaxFailedFiles, and how many more
// there were.
func gatherFailedFiles(files []FailedFile) (gathered []gatheredFailedFile, leftOut int) {
	if len(files) > MaxFailedFiles {
		files, leftOut = files[:MaxFailedFiles], len(files)-MaxFailedFiles
	}
	for _, each := range files {
		kept := gatheredFailedFile{
			FileID: each.FileID, What: each.What, Kind: each.Kind, Error: each.Error, Version: each.Version,
			Count: each.Count,
		}
		if !each.LastAt.IsZero() {
			kept.FirstFailedAtMs, kept.LastFailedAtMs = each.FirstAt.UnixMilli(), each.LastAt.UnixMilli()
		}
		gathered = append(gathered, kept)
	}
	return gathered, leftOut
}

func (gathered gatheredFailedFile) failedFile() FailedFile {
	file := FailedFile{
		FileID: gathered.FileID, What: gathered.What, Kind: gathered.Kind, Error: gathered.Error,
		Version: gathered.Version, Count: gathered.Count,
	}
	if gathered.LastFailedAtMs != 0 {
		file.FirstAt = time.UnixMilli(gathered.FirstFailedAtMs).UTC()
		file.LastAt = time.UnixMilli(gathered.LastFailedAtMs).UTC()
	}
	return file
}

// failedFileModel is a file that failed, its error made safe.
type failedFileModel struct {
	file FailedFile
	said text
}

// work is what failed and, where it is kept, the kind of work: "scan (read_through)".
func (file FailedFile) work() string {
	if file.Kind == "" {
		return file.What
	}
	return file.What + " (" + file.Kind + ")"
}

// when is a time of a failure, or a dash where none is kept.
func when(at time.Time) string {
	if at.IsZero() {
		return "-"
	}
	return at.UTC().Format(time.RFC3339)
}

// orDash is words, or a dash for none.
func orDash(words string) string {
	if words == "" {
		return "-"
	}
	return words
}

func (built *model) failedFilesSection(out *strings.Builder) {
	if len(built.failedFiles) == 0 {
		return
	}
	writeLines(out, "## The files that failed", "",
		"| File | What failed | Times | First | Last | Version | Error |",
		"| --- | --- | --- | --- | --- | --- | --- |")
	for _, each := range built.failedFiles {
		file := each.file
		fmt.Fprintf(out, "| file %d | %s | %d | %s | %s | %s | %s |\n", file.FileID, cell(file.work()), file.Count,
			when(file.FirstAt), when(file.LastAt), cell(orDash(file.Version)), cell(each.said.read(built.options)))
	}
	writeLines(out, "")
	if built.failedFilesLeftOut > 0 {
		writeLines(out, fmt.Sprintf("*%d more files that failed are left out.*", built.failedFilesLeftOut), "")
	}
}

// FailedFileReports is what an admin copies for a report of each of files (D583 §4): the file's id,
// what failed, how often and when, the version, and the error scrubbed as a shareable report's free
// text is, so no title, path or name the server knows, and no absolute path at all, is in it. Each
// call tags with a salt of its own.
func (keeper *Keeper) FailedFileReports(ctx context.Context, files []FailedFile) ([]string, error) {
	report := Report{Salt: NewSalt()}
	if err := AddKnown(ctx, keeper.parts.Database, keeper.house(), &report); err != nil {
		return nil, err
	}
	builder := newBuilder(report)
	builder.collecting = false
	texts := make([]string, 0, len(files))
	for _, file := range files {
		lines := []string{
			fmt.Sprintf("File %d: %s failed", file.FileID, file.work()),
			"Orpheum version: " + orDash(file.Version),
			fmt.Sprintf("Times: %d", file.Count),
			"First: " + when(file.FirstAt),
			"Last: " + when(file.LastAt),
			"Error: " + builder.freeText(file.Error).read(Options{Form: FormShareable}),
		}
		texts = append(texts, strings.Join(lines, "\n"))
	}
	return texts, nil
}
