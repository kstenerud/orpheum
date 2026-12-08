// SPDX-License-Identifier: AGPL-3.0-or-later

package artwork

import (
	"encoding/json"
	"fmt"
	"slices"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A frame still is named by the recipe it was taken by too: at the first, as a still was named
// before recipes were counted, so one taken then holds its video and none is taken again; at a
// raised recipe, a still an earlier one took holds nothing, and its video's still is taken again,
// named by the new recipe, retiring the old (D536).
func TestTake_AFrameStillTakenByAnEarlierRecipeIsTakenAgain(t *testing.T) {
	t.Parallel()
	world, stillFile := newHandleWorld(t)
	taken, takenFile := world.video(t, otherVideo)
	*stillFile = takenFile
	before := fmt.Sprintf("file:%d:5000:7", takenFile)
	if ref := frameStillRef(LocalImage{FileID: takenFile, SizeBytes: 5000, ModifiedAtMs: 7}, 1); ref != before {
		t.Errorf("a still at the first recipe is named %s; want it as before, %s", ref, before)
	}
	world.store(t, taken, sqlcgen.InsertArtworkParams{
		Kind: library.ArtStill, Source: SourceFrame, SourceRef: &before, SourceSha256: []byte{9},
	})
	if planned := world.pass(t, Found{}); len(planned) != 0 {
		t.Fatalf("planned %v at the first recipe; want nothing: the still taken before holds", planned)
	}
	world.bench.service.parts.Raises = raisedStills(t)
	if planned := world.pass(t, Found{}); !slices.Equal(planned, []int64{taken}) {
		t.Fatalf("planned %v at a raised recipe; want %d's still taken again", planned, taken)
	}
	var args artworkJobArgs
	if err := json.Unmarshal([]byte((*world.queue)[0].ArgsJSON), &args); err != nil {
		t.Fatal(err)
	}
	raised := before + ";recipe=2"
	if args.Refs[0].SourceRef != raised {
		t.Fatalf("the still asked again is named %s; want %s", args.Refs[0].SourceRef, raised)
	}
	world.bench.itemID = taken
	request := (*world.queue)[0]
	if err := world.bench.run(t, jobs.Job{
		ID: taken, Kind: request.Kind, Target: request.Target, ArgsJSON: request.ArgsJSON,
	}); err != nil {
		t.Fatal(err)
	}
	rows := world.bench.rows(t)
	if len(rows) != 1 || rows[0].SourceRef == nil || *rows[0].SourceRef != raised || rows[0].SourceSha256 == nil {
		t.Errorf("held %+v; want the still taken by the raised recipe alone, the earlier one's retired", rows)
	}
	if planned := world.pass(t, Found{}); len(planned) != 0 {
		t.Errorf("planned %v once the raised recipe's still was taken; want nothing", planned)
	}
}

// raisedStills is the shipped raises with the frame still's recipe raised once more: for the files
// whose facts match one of concerns, or for every file where none is given.
func raisedStills(t *testing.T, concerns ...raises.Concern) raises.Set {
	t.Helper()
	set, err := raises.Set{}.Raised(raises.FrameStillRecipe, raises.Raise{
		Version: raises.Newest(raises.FrameStillRecipe) + 1, Why: "a test's: stills are taken anew",
		Concerns: concerns,
	})
	if err != nil {
		t.Fatal(err)
	}
	return set
}

// D649 §1, §2: a raise of the frame still's recipe concerning one kind of picture takes again only
// the stills of the videos whose picture it concerns, named by the version raised to; the still taken
// before serves until the new one is taken and retires it, and a start counts the videos owed.
func TestTake_ARaiseTakesAgainOnlyTheStillsOfTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	world, stillFile := newHandleWorld(t)
	concerned, concernedFile := world.video(t, otherVideo)
	other, otherFile := world.video(t, otherVideo)
	storetest.ExecRaw(t, world.bench.database.Path(), fmt.Sprintf(
		`UPDATE file_probe SET probe_json = json_set(probe_json, '$.streams[2].codec', 'hevc') WHERE file_id = %d`,
		concernedFile))
	*stillFile = concernedFile
	for _, each := range []struct{ item, file int64 }{{concerned, concernedFile}, {other, otherFile}} {
		ref := fmt.Sprintf("file:%d:5000:7", each.file)
		world.store(t, each.item, sqlcgen.InsertArtworkParams{
			Kind: library.ArtStill, Source: SourceFrame, SourceRef: &ref, SourceSha256: []byte{9},
		})
	}
	world.bench.service.parts.Raises = raisedStills(t,
		raises.Concern{Facts: map[string][]string{"picture.codec": {"hevc"}}})
	if owed, err := world.bench.service.CountFilesOwingAStill(t.Context()); err != nil || owed != 1 {
		t.Errorf("CountFilesOwingAStill = %d, %v; want the HEVC video alone", owed, err)
	}
	if planned := world.pass(t, Found{}); !slices.Equal(planned, []int64{concerned}) {
		t.Fatalf("planned %v after a raise for HEVC pictures; want the HEVC video's still alone, %d",
			planned, concerned)
	}
	world.bench.itemID = concerned
	before := world.bench.rows(t)
	if len(before) != 1 || *before[0].SourceRef != fmt.Sprintf("file:%d:5000:7", concernedFile) {
		t.Fatalf("before the still is taken again, held %+v; want the old still, serving", before)
	}
	request := (*world.queue)[0]
	if err := world.bench.run(t, jobs.Job{
		ID: concerned, Kind: request.Kind, Target: request.Target, ArgsJSON: request.ArgsJSON,
	}); err != nil {
		t.Fatal(err)
	}
	raised := fmt.Sprintf("file:%d:5000:7;recipe=2", concernedFile)
	if rows := world.bench.rows(t); len(rows) != 1 || *rows[0].SourceRef != raised || rows[0].SourceSha256 == nil {
		t.Errorf("held %+v; want the still taken by the raised recipe alone, %s", rows, raised)
	}
	if planned := world.pass(t, Found{}); len(planned) != 0 {
		t.Errorf("planned %v once the HEVC video's still was taken again; want nothing", planned)
	}
}

// D649 §6: a start counts only the stills a raise owes, those of a file's present bytes taken by an
// older recipe; a video whose bytes changed since its still is owed one for that, not for the raise,
// and is not counted, though the pass takes both.
func TestCountFilesOwingAStill_CountsOnlyTheStillsARaiseOwes(t *testing.T) {
	t.Parallel()
	world, _ := newHandleWorld(t)
	raised, raisedFile := world.video(t, otherVideo)
	changed, changedFile := world.video(t, otherVideo)
	for _, each := range []struct {
		item int64
		ref  string
	}{
		{raised, fmt.Sprintf("file:%d:5000:7", raisedFile)},
		{changed, fmt.Sprintf("file:%d:4000:6", changedFile)},
	} {
		world.store(t, each.item, sqlcgen.InsertArtworkParams{
			Kind: library.ArtStill, Source: SourceFrame, SourceRef: &each.ref, SourceSha256: []byte{9},
		})
	}
	world.bench.service.parts.Raises = raisedStills(t)
	if owed, err := world.bench.service.CountFilesOwingAStill(t.Context()); err != nil || owed != 1 {
		t.Errorf("CountFilesOwingAStill = %d, %v; want the video whose still the raise owes alone", owed, err)
	}
	if planned := world.pass(t, Found{}); len(planned) != 2 {
		t.Errorf("planned %v; want both videos' stills taken again", planned)
	}
}
