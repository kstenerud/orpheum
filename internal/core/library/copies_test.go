// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/nodes/nodestest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// copiesBench is a film found at two places of one library, its first place (file first) found before
// its second (file second), with the copies' confirmation over them and what it asks of others.
type copiesBench struct {
	*harness
	copies   *Copies
	jobs     *queuedJobs
	sent     *sentWork
	work     *fakeWork
	logs     *bytes.Buffer
	folds    [][2]int64 // the copy and its file, for each move another package was asked for
	retired  [][2]int64 // the version and the title it was retired into
	passes   []int64    // the libraries passed again
	first    int64
	second   int64
	subtitle int64 // the subtitle beside the second place
}

const (
	firstPlace  = root + "/Metropolis (1927)/Metropolis (1927).mkv"
	secondPlace = root + "/Backup/Metropolis (1927).mkv"
)

func newCopiesBench(t *testing.T) *copiesBench {
	t.Helper()
	bench := &copiesBench{
		harness: newHarness(t), jobs: &queuedJobs{}, sent: &sentWork{}, work: &fakeWork{}, logs: &bytes.Buffer{},
	}
	database := bench.database
	librarytest.Title(t, database, librarytest.TitleSpec{ID: 10, Library: bench.libraryID})
	librarytest.Title(t, database, librarytest.TitleSpec{ID: 11, Library: bench.libraryID})
	librarytest.Version(t, database, librarytest.VersionSpec{ID: 1, TitleID: 10})
	librarytest.Version(t, database, librarytest.VersionSpec{ID: 2, TitleID: 11})
	payload := []byte{0x0e}
	bench.first = librarytest.File(t, database, librarytest.FileSpec{
		LibraryID: bench.libraryID, NodeID: bench.nodeID, Path: firstPlace, SizeBytes: 100, ModifiedAtMs: 5,
		PayloadHash: payload, VersionID: 1, FirstSeenAtMs: 1,
	})
	bench.second = librarytest.File(t, database, librarytest.FileSpec{
		LibraryID: bench.libraryID, NodeID: bench.nodeID, Path: secondPlace, SizeBytes: 100, ModifiedAtMs: 7,
		PayloadHash: payload, VersionID: 2, FirstSeenAtMs: 2,
	})
	bench.subtitle = librarytest.File(t, database, librarytest.FileSpec{
		NodeID: bench.nodeID, Path: root + "/Backup/Metropolis (1927).en.srt", SidecarKind: "subtitle",
		AttachedToFile: bench.second, FirstSeenAtMs: 2,
	})
	for _, fileID := range []int64{bench.first, bench.second} {
		librarytest.Stream(t, database, librarytest.StreamSpec{BytesFile: fileID, StreamIndex: 0, Kind: "video"})
		librarytest.Probe(t, database, librarytest.ProbeSpec{FileID: fileID})
	}
	librarytest.Stream(t, database, librarytest.StreamSpec{
		BytesFile: bench.subtitle, VideoFile: bench.second, Kind: "subtitle", Codec: "subrip", Language: "en",
	})
	bench.copies = NewCopies(CopiesParts{
		Database: database, Jobs: bench.jobs, Assigner: bench.sent, Nodes: &fakeNodes{id: bench.nodeID},
		Work: bench.work,
		RetireVersion: func(_ context.Context, _ *sqlcgen.Queries, versionID, intoTitleID, _ int64) error {
			bench.retired = append(bench.retired, [2]int64{versionID, intoTitleID})
			return nil
		},
		Folds: []CopyFold{func(_ context.Context, _ *sqlcgen.Queries, fromFileID, toFileID int64) error {
			bench.folds = append(bench.folds, [2]int64{fromFileID, toFileID})
			return nil
		}},
		Passes: func(_ context.Context, libraryID int64) { bench.passes = append(bench.passes, libraryID) },
		Clock:  bench.clock, Logger: slog.New(slog.NewTextHandler(bench.logs, nil)), Version: "v0.9.0",
	})
	return bench
}

// sweep runs the copies' sweep and returns the files whose whole reads it queued.
func (bench *copiesBench) sweep() []int64 {
	bench.t.Helper()
	before := len(bench.jobs.requests)
	if _, err := bench.copies.QueueCopyChecks(bench.t.Context()); err != nil {
		bench.t.Fatal(err)
	}
	var fileIDs []int64
	for _, request := range bench.jobs.requests[before:] {
		if request.Kind == jobs.KindHashWholeFile {
			fileIDs = append(fileIDs, request.FileID)
		}
	}
	return fileIDs
}

// read runs fileID's whole read: the node is handed the file at its place, and answers sha256 at the
// size and modified time it found. The file it is handed names the file's id, which the node's lines
// of the read name, joining them to the core's (proposals-2026-12-02 E4).
func (bench *copiesBench) read(fileID int64, sha256 string, modifiedAt int64) {
	bench.t.Helper()
	job := jobs.Job{Kind: jobs.KindHashWholeFile, Target: jobs.Target{FileID: fileID}}
	if err := bench.copies.HandleHashWhole(bench.t.Context(), job); err != nil {
		bench.t.Fatal(err)
	}
	sent := bench.sent.commands[len(bench.sent.commands)-1]
	if sent.HashWhole == nil {
		bench.t.Fatalf("file %d's read sent %+v; want a whole-file read", fileID, sent)
	}
	if named := sent.HashWhole.File.FileID; named != fileID {
		bench.t.Errorf("file %d's read names file %d to the node; want its own id", fileID, named)
	}
	answer := nodeproto.WholeHash{SHA256: sha256, SizeBytes: 100, ModifiedAtMs: modifiedAt}
	if err := bench.deliver(job, answer); err != nil {
		bench.t.Fatal(err)
	}
}

// deliver answers the whole read last sent as the nodes' exchanges do (nodes.Exchanges.Deliver): the
// result is recorded by the work it echoes, then its job hears how it ended.
func (bench *copiesBench) deliver(job jobs.Job, answer nodeproto.WholeHash) error {
	bench.t.Helper()
	sent := bench.sent.commands[len(bench.sent.commands)-1]
	result := nodeproto.Result{Work: &sent.Work, WholeHash: &answer}
	if err := bench.copies.Record(bench.t.Context(), bench.nodeID, result); err != nil {
		bench.t.Fatal(err)
	}
	return bench.copies.Assignee(nil).Answer(bench.t.Context(), job, nodes.Attempt{NodeID: bench.nodeID}, result)
}

// row is a file's own filing and the file it is a copy of, as its row has them.
func (bench *copiesBench) row(fileID int64) string {
	bench.t.Helper()
	return strings.Join(storetest.QueryRaw(bench.t, bench.database.Path(),
		"SELECT "+filingWord+", CASE WHEN place.id IS NOT place.file_id THEN place.file_id ELSE 0 END, "+
			"place.removed_at_ms IS NOT NULL FROM place JOIN file ON file.id = place.file_id WHERE place.id = "+
			itoa(fileID)), "; ")
}

// checkTheFilesAlone checks that table, keyed by file_id, holds the first place's file's row alone:
// none of the copy merged into it.
func (bench *copiesBench) checkTheFilesAlone(table string) {
	bench.t.Helper()
	of := storetest.QueryRaw(bench.t, bench.database.Path(), "SELECT file_id FROM "+table)
	if !slices.Equal(of, []string{itoa(bench.first)}) {
		bench.t.Errorf("%s holds the rows of %v; want the file's alone", table, of)
	}
}

// filingWord is how a place is filed, in the words the API answers with: skipped or errored as it was
// stored, else attached for a sidecar, copy for a place holding a file found first elsewhere, and
// video (D426 section 4).
const filingWord = "CASE WHEN place.read_outcome <> 'read' THEN place.read_outcome " +
	"WHEN file.sidecar_kind IS NOT NULL THEN 'attached' " +
	"WHEN place.id IS NOT place.file_id THEN 'copy' ELSE 'video' END"

// itoa is an id as SQL and a row read back write it.
func itoa(value int64) string { return strconv.FormatInt(value, 10) }

// D363 §2: a video found at a second place whose payload a live video found before it has is a
// candidate; both are read whole (D116), and the same bytes make the second the first's place from
// then on: one file, its tracks and probe the first's, the subtitle beside the second place the file's
// track, what each kind of library filed it as, the segments a person set of it and what other
// packages held of it moved onto the file, its work cancelled and its library passed again. The merge
// is logged.
func TestCopies_AFileFoundAtASecondPlaceWithTheSameBytesIsOneFileAtTwoPlaces(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t)
	storetest.ExecRaw(t, bench.database.Path(),
		"INSERT INTO media_segment (file_id, type, start_ms, end_ms, provider, confidence_share) VALUES "+
			"("+itoa(bench.second)+", 'intro', 0, 90000, 'chapters', 1), "+
			"("+itoa(bench.second)+", 'credits', 2000000, 2100000, 'person', 1)")
	storetest.ExecRaw(t, bench.database.Path(), "INSERT INTO file_probe_output (file_id, output) VALUES "+
		"("+itoa(bench.first)+", x'1f8b'), ("+itoa(bench.second)+", x'1f8b')")
	if owed := bench.sweep(); !slices.Equal(owed, []int64{bench.first, bench.second}) {
		t.Fatalf("the sweep queued the whole reads of %v; want both places' files", owed)
	}
	same := strings.Repeat("ab", 32)
	bench.read(bench.first, same, 5)
	if got := bench.row(bench.second); got != "video|0|0" {
		t.Fatalf("with one half read, the second place's row = %s; want it a file still", got)
	}
	bench.read(bench.second, same, 7)
	if got := bench.row(bench.second); got != "copy|"+itoa(bench.first)+"|0" {
		t.Errorf("the second place's row = %s; want a copy of the first's file", got)
	}
	tracks := storetest.QueryRaw(t, bench.database.Path(),
		"SELECT bytes_file, video_file, kind FROM stream ORDER BY id")
	wantTracks := []string{
		itoa(bench.first) + "|" + itoa(bench.first) + "|video",
		itoa(bench.subtitle) + "|" + itoa(bench.first) + "|subtitle",
	}
	if !slices.Equal(tracks, wantTracks) {
		t.Errorf("the tracks = %v; want the file's own, and the subtitle beside the copy now the file's: %v",
			tracks, wantTracks)
	}
	// The copy's probe goes, and what ffprobe wrote of it with it (D868 §2); the file's are kept.
	bench.checkTheFilesAlone("file_probe")
	bench.checkTheFilesAlone("file_probe_output")
	segments := storetest.QueryRaw(t, bench.database.Path(), "SELECT file_id, type, provider FROM media_segment")
	if want := []string{itoa(bench.first) + "|credits|person"}; !slices.Equal(segments, want) {
		t.Errorf("the segments = %v; want the one a person set of the copy, now the file's: %v", segments, want)
	}
	filings := storetest.QueryRaw(t, bench.database.Path(),
		"SELECT file_id, version_id FROM file_filing ORDER BY file_id")
	if !slices.Equal(filings, []string{itoa(bench.first) + "|1"}) {
		t.Errorf("the filings = %v; want the file's alone, in its version", filings)
	}
	if want := [][2]int64{{2, 10}}; !slices.Equal(bench.retired, want) {
		t.Errorf("versions retired %v; want the copy's version into the file's title %v", bench.retired, want)
	}
	if want := [][2]int64{{bench.second, bench.first}}; !slices.Equal(bench.folds, want) {
		t.Errorf("moves asked of other packages %v; want %v", bench.folds, want)
	}
	if !slices.Equal(bench.passes, []int64{bench.libraryID}) {
		t.Errorf("libraries passed again %v; want the one covering the file", bench.passes)
	}
	if len(bench.work.cancelled) != 1 || !slices.Equal(bench.work.cancelled[0].FileIDs, []int64{bench.second}) {
		t.Errorf("work cancelled %+v; want the copy's", bench.work.cancelled)
	}
	if len(testutil.LinesWith(bench.logs.String(), "copiesMerged")) == 0 {
		t.Errorf("the log does not say the copy was merged:\n%s", bench.logs.String())
	}
	if owed := bench.sweep(); len(owed) != 0 {
		t.Errorf("the next sweep queued %v; want nothing, the copy settled", owed)
	}
}

// D363 §2: the same payload with other bytes leaves two files, which is logged, and the next sweep
// asks nothing more of them until one changes.
func TestCopies_AFileWithTheSamePayloadAndOtherBytesStaysAFileOfItsOwn(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t)
	bench.sweep()
	bench.read(bench.first, strings.Repeat("ab", 32), 5)
	bench.read(bench.second, strings.Repeat("cd", 32), 7)
	if got := bench.row(bench.second); got != "video|0|0" {
		t.Errorf("the second place's row = %s; want a file of its own", got)
	}
	if len(bench.folds) != 0 || len(bench.retired) != 0 || len(bench.work.cancelled) != 0 {
		t.Errorf("a difference moved %v, retired %v and cancelled %+v; want nothing", bench.folds, bench.retired,
			bench.work.cancelled)
	}
	if len(testutil.LinesWith(bench.logs.String(), "copiesKeptApart")) == 0 {
		t.Errorf("the log does not say the two differ:\n%s", bench.logs.String())
	}
	for _, line := range testutil.LinesWith(bench.logs.String(), "copiesKeptApart") {
		// The bench logs at INFO: the two places are named at DEBUG alone (go.md §10).
		if strings.Contains(strings.ToLower(line), "path=") || !strings.Contains(line, "fileId="+itoa(bench.second)) {
			t.Errorf("the two differing at info is %s; want them by id, with no path", line)
		}
	}
	if owed := bench.sweep(); len(owed) != 0 {
		t.Errorf("the next sweep queued %v; want nothing, the pair settled as two", owed)
	}
	storetest.ExecRaw(t, bench.database.Path(), "UPDATE place SET modified_at_ms = 9 WHERE id = "+itoa(bench.second))
	if owed := bench.sweep(); !slices.Equal(owed, []int64{bench.second}) {
		t.Errorf("after the second changed, the sweep queued %v; want its read again", owed)
	}
}

// A whole read FFmpeg could not make keeps the server's version with its failure, for the admin's list
// of files that failed (D583 §2); one that succeeds after keeps none.
func TestCopies_AWholeReadThatFailedKeepsTheVersionItFailedOn(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t)
	bench.sweep()
	answer := func(result nodeproto.WholeHash) {
		t.Helper()
		job := jobs.Job{Kind: jobs.KindHashWholeFile, Target: jobs.Target{FileID: bench.first}}
		if err := bench.copies.HandleHashWhole(t.Context(), job); err != nil {
			t.Fatal(err)
		}
		// A failure's answer may end the job as failed; what is kept is what this test reads.
		_ = bench.deliver(job, result) //nolint:errcheck // read below
	}
	kept := func() string {
		t.Helper()
		return strings.Join(storetest.QueryRaw(t, bench.database.Path(),
			"SELECT coalesce(failure, 'none'), coalesce(failed_on_version, 'none') FROM whole_file_hash "+
				"WHERE file_id = "+itoa(bench.first)), "; ")
	}
	answer(nodeproto.WholeHash{SizeBytes: 100, ModifiedAtMs: 5, Failure: "the disk went away"})
	if got := kept(); got != "the disk went away|v0.9.0" {
		t.Errorf("after a failed whole read the file's hash row = %s; want the failure on v0.9.0", got)
	}
	answer(nodeproto.WholeHash{SHA256: strings.Repeat("ab", 32), SizeBytes: 100, ModifiedAtMs: 5})
	if got := kept(); got != "none|none" {
		t.Errorf("after a whole read that succeeded the file's hash row = %s; want no failure and no version", got)
	}
}

// D363 §2: when a file's first place goes and a copy of it lives, the file moves to the copy's place,
// keeping its id and so all that is known and watched of it, and the subtitle beside the copy is the
// file's; a copy's own place going takes only that place.
func TestRemovePlace_AFilesFirstPlaceGoingLeavesItAtItsCopysPlace(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t)
	bench.sweep()
	same := strings.Repeat("ab", 32)
	bench.read(bench.first, same, 5)
	bench.read(bench.second, same, 7)
	var isGone bool
	err := bench.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
		var err error
		logger := slog.New(slog.NewTextHandler(bench.logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
		isGone, err = removePlace(t.Context(), queries, logger, bench.first, 9)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if isGone {
		t.Error("the file is gone; want it at its copy's place")
	}
	got := storetest.QueryRaw(t, bench.database.Path(),
		"SELECT place.id, place.path, "+filingWord+", "+
			"place.removed_at_ms IS NOT NULL FROM place JOIN file ON file.id = place.file_id "+
			"WHERE place.id IN ("+itoa(bench.first)+", "+
			itoa(bench.second)+") ORDER BY place.id")
	want := []string{
		itoa(bench.first) + "|" + secondPlace + "|video|0",
		itoa(bench.second) + "|" + secondPlace + "|copy|1",
	}
	if !slices.Equal(got, want) {
		t.Errorf("the rows = %v; want the file at the copy's place, the copy's row gone: %v", got, want)
	}
	attached := storetest.QueryRaw(t, bench.database.Path(),
		"SELECT attached_to_place FROM place WHERE id = "+itoa(bench.subtitle))
	if !slices.Equal(attached, []string{itoa(bench.first)}) {
		t.Errorf("the subtitle beside the copy is attached to %v; want the file", attached)
	}
	if len(testutil.LinesWith(bench.logs.String(), "placeMovedToCopy")) == 0 {
		t.Errorf("the log does not say the file moved:\n%s", bench.logs.String())
	}
	// The log says the file moved by its ids, the copy's path at DEBUG alone (go.md §10).
	testutil.RequirePathOnlyAtDebug(t, bench.logs.String(), "placeMovedToCopy", secondPlace,
		"copyId="+itoa(bench.second)+" ")
}

// D363 §2: a scan that no longer sees a file's first place nor its copy removes the file; one that
// sees the copy alone leaves the file at the copy's place.
func TestRemovePlaces_AFileWhosePlacesAllWentIsGoneAndOneWithACopyLeftIsThere(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name       string
		isCopyGone bool
		wantFirst  string // the file's path and whether it is gone
	}{
		{"both places", true, firstPlace + "|1"},
		{"the first place", false, secondPlace + "|0"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			bench := newCopiesBench(t)
			bench.sweep()
			same := strings.Repeat("ab", 32)
			bench.read(bench.first, same, 5)
			bench.read(bench.second, same, 7)
			gone := []int64{bench.first}
			if tc.isCopyGone {
				gone = append(gone, bench.second)
			}
			err := bench.database.Write(t.Context(), func(queries *sqlcgen.Queries) error {
				return removePlaces(t.Context(), queries, slog.New(slog.DiscardHandler), gone, 9)
			})
			if err != nil {
				t.Fatal(err)
			}
			got := storetest.QueryRaw(t, bench.database.Path(),
				"SELECT id, path, removed_at_ms IS NOT NULL FROM place WHERE id IN ("+itoa(bench.first)+", "+
					itoa(bench.second)+") ORDER BY place.id")
			want := []string{itoa(bench.first) + "|" + tc.wantFirst, itoa(bench.second) + "|" + secondPlace + "|1"}
			if !slices.Equal(got, want) {
				t.Errorf("with %s gone the rows are %v; want %v", tc.name, got, want)
			}
		})
	}
}

// A whole read's hash that comes after the core lost the attempt it answers, its cache.db discarded at
// a restart (node-work-design-2026-12-07 D3), is kept all the same, by the file its work names: the
// sweep does not ask for the read again. A read of a file whose payload changed since keeps nothing.
func TestCopies_AWholeReadTheCoreNoLongerHoldsIsKeptAndNotAskedAgain(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t)
	exchanges := nodestest.NewExchanges(t, nodes.ExchangeParts{Clock: bench.clock})
	exchanges.Record(nodeproto.CommandHashWhole, bench.copies.Record)
	if owed := bench.sweep(); !slices.Equal(owed, []int64{bench.first, bench.second}) {
		t.Fatalf("the sweep queued the whole reads of %v; want both places' files", owed)
	}
	deliver := func(fileID int64, payloadHash string) {
		t.Helper()
		job := jobs.Job{ID: fileID, Kind: jobs.KindHashWholeFile, Target: jobs.Target{FileID: fileID}}
		if err := bench.copies.HandleHashWhole(t.Context(), job); err != nil {
			t.Fatal(err)
		}
		sent := bench.sent.commands[len(bench.sent.commands)-1]
		sent.HashWhole.File.PayloadHash = payloadHash
		// Sealed as the core gave it, the payload's hash it named then.
		err := exchanges.Deliver(t.Context(), bench.nodeID, nodestest.Sealed(t, bench.nodeID, nodeproto.Result{
			JobID: fileID, AttemptToken: "an attempt from before the restart", Work: &sent.Work,
			WholeHash: &nodeproto.WholeHash{SHA256: strings.Repeat("ab", 32), SizeBytes: 100, ModifiedAtMs: 5},
		}))
		if err != nil {
			t.Fatal(err)
		}
	}
	deliver(bench.second, "ff")
	deliver(bench.first, "0e")
	if owed := bench.sweep(); !slices.Equal(owed, []int64{bench.second}) {
		t.Errorf("after the reads came for attempts the core no longer holds, the sweep queued %v; want only "+
			"file %d's, read when its payload was another", owed, bench.second)
	}
}

// A node that holds neither file, and was given no read, cannot record whole hashes for another
// node's two files and have the core merge them as copies: its results name work the core never
// sealed for it, so the exchanges refuse them before the copies hear of them (the API integrity
// audit, 2026-12-31, H1, whose proof this is, through the exchanges).
func TestCopies_ANodeCannotRecordAnotherNodesFilesAsCopies(t *testing.T) {
	t.Parallel()
	bench := newCopiesBench(t)
	exchanges := nodestest.NewExchanges(t, nodes.ExchangeParts{Clock: bench.clock})
	exchanges.Record(nodeproto.CommandHashWhole, bench.copies.Record)
	bench.sweep()
	stranger := bench.nodeID + 999
	for _, each := range []struct {
		fileID     int64
		modifiedAt int64
	}{{bench.first, 5}, {bench.second, 7}} {
		work := nodeproto.Work{Type: nodeproto.CommandHashWhole, HashWhole: &nodeproto.HashWhole{
			File: nodeproto.BytesFile{FileID: each.fileID, PayloadHash: "0e"},
		}}
		forged := nodeproto.Result{Work: &work, WholeHash: &nodeproto.WholeHash{
			SHA256: strings.Repeat("ab", 32), SizeBytes: 100, ModifiedAtMs: each.modifiedAt,
		}}
		// Unsealed, and with the seal the core would have given the file's own node.
		withOwnersSeal := nodestest.Sealed(t, bench.nodeID, forged)
		for _, result := range []nodeproto.Result{forged, withOwnersSeal} {
			if err := exchanges.Deliver(t.Context(), stranger, result); !errors.Is(err, nodes.ErrUnsealedWork) {
				t.Errorf("node %d's whole read of file %d, never given it, was answered %v; want ErrUnsealedWork",
					stranger, each.fileID, err)
			}
		}
	}
	if got := bench.row(bench.second); got == "copy|"+itoa(bench.first)+"|0" {
		t.Errorf("node %d, holding neither file and asked nothing, merged node %d's two files: %s",
			stranger, bench.nodeID, got)
	}
}
