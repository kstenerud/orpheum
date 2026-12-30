// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// withDisk is thirty films in the root, and two more on disk1, mounted inside it, when it is.
func withDisk(isMounted bool) []nodeproto.ScanRecord {
	var records []nodeproto.ScanRecord
	if isMounted {
		records = append(records, mountRecord("disk1", 21))
		records = append(records, inDirectory("disk1", filmRecords(2))...)
	}
	return append(records, filmRecords(30)...)
}

// retiringAdmin is the admin service over a harness, with its node channel, the work it
// cancels and its one library.
type retiringAdmin struct {
	*Admin
	nodes     *fakeNodes
	work      *fakeWork
	libraryID int64
}

func newRetiringAdmin(world *harness) retiringAdmin {
	world.t.Helper()
	nodes := &fakeNodes{id: world.nodeID, roots: []string{root}, database: world.database, clock: world.clock}
	work := &fakeWork{}
	admin := NewAdmin(world.database, world.clock, nodes, nodes, retirementOf(work))
	libraries, err := admin.List(world.t.Context(), auth.EveryLibrary())
	if err != nil || len(libraries) != 1 {
		world.t.Fatalf("List = %+v, %v", libraries, err)
	}
	return retiringAdmin{Admin: admin, nodes: nodes, work: work, libraryID: libraries[0].ID}
}

// D363 §10: a folder taken out of its library leaves what no other library covers to no one, kept
// with its history and found as it was by a library that covers it again; its work goes, its disks and
// state are forgotten, and it is scanned no more (D231 §7).
func TestRetireRoot_LeavesItsFilesToNoLibraryCancelsTheirWorkForgetsItsDisksAndScansItNoMore(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	admin := newRetiringAdmin(world)
	work, libraryID := admin.work, admin.libraryID
	world.scan(withDisk(true), true)
	world.scan(withDisk(false), true)
	before := world.liveFilesByPath()
	if _, err := admin.RetireRoot(t.Context(), libraryID, "local", "/elsewhere"); !errors.Is(err, ErrNoSuchRoot) {
		t.Errorf("retiring a root the library lacks: %v, want ErrNoSuchRoot", err)
	}
	retired, err := admin.RetireRoot(t.Context(), libraryID, "local", root)
	if err != nil || retired.TombstonedFileCount != 0 || retired.UncoveredFileCount != 32 {
		t.Fatalf("RetireRoot = %+v, %v; want all 32 files, the missing disk's too, left to no library, none removed",
			retired, err)
	}
	if live := len(world.liveFilesByPath()); live != 32 {
		t.Errorf("%d live files after the root was retired, want the 32 kept", live)
	}
	if len(work.cancelled) != 1 || len(work.cancelled[0].FileIDs) != 32 || len(work.cancelled[0].StreamIDs) == 0 {
		t.Fatalf("the work cancelled: %+v; want the 32 files' and their streams'", work.cancelled)
	}
	wantDestinations := []jobs.Destination{
		jobs.RootDestination(world.nodeID, root), jobs.RootDestination(world.nodeID, root+"/disk1"),
	}
	if got := work.cancelled[0].Destinations; !slices.Equal(got, wantDestinations) {
		t.Errorf("destinations forgotten: %v, want the root's and its disk's %v", got, wantDestinations)
	}
	libraries, err := admin.List(t.Context(), auth.EveryLibrary())
	if err != nil || len(libraries) != 1 || len(libraries[0].Roots) != 0 {
		t.Errorf("libraries after the retire: %+v, %v; want the library with no roots", libraries, err)
	}
	world.scan(filmRecords(1), true)
	if live := len(world.liveFilesByPath()); live != 32 {
		t.Errorf("%d live files after a scan of the retired root, want the 32 as they were: it is scanned no more",
			live)
	}
	if _, err := admin.RetireRoot(t.Context(), libraryID, "local", root); !errors.Is(err, ErrNoSuchRoot) {
		t.Errorf("retiring it again: %v, want ErrNoSuchRoot", err)
	}
	checkCoveredAgainAsItWas(t, world, admin, before)
}

// checkCoveredAgainAsItWas adds the retired root to the library again and scans it: each file it held
// is the file it was (D363 §10).
func checkCoveredAgainAsItWas(
	t *testing.T, world *harness, admin retiringAdmin, before map[string]sqlcgen.ListLiveFilesByNodeRow,
) {
	t.Helper()
	if err := admin.AddRoot(t.Context(), admin.libraryID, "local", root); err != nil {
		t.Fatal(err)
	}
	world.scan(withDisk(true), true)
	for path, file := range world.liveFilesByPath() {
		if was, isKnown := before[path]; isKnown && was.ID != file.ID {
			t.Errorf("%s is file %d covered again, want %d as it was", path, file.ID, was.ID)
		}
	}
}

func TestRetireNode_RetiresItsRootsCancelsItsWorkAndForgetsIt(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	admin := newRetiringAdmin(world)
	nodes, work := admin.nodes, admin.work
	world.scan(filmRecords(3), true)
	if _, err := admin.RetireNode(t.Context(), "elsewhere"); !errors.Is(err, ErrNoNode) {
		t.Errorf("retiring a node that is not enrolled: %v, want ErrNoNode", err)
	}
	retired, err := admin.RetireNode(t.Context(), "local")
	if err != nil || retired.TombstonedFileCount != 3 {
		t.Fatalf("RetireNode = %+v, %v; want its 3 files removed", retired, err)
	}
	if !slices.Equal(nodes.removed, []int64{world.nodeID}) {
		t.Errorf("nodes removed: %v, want the retired one", nodes.removed)
	}
	for _, want := range []jobs.Destination{
		jobs.RootDestination(world.nodeID, root), jobs.NodeDestination(world.nodeID),
		jobs.PreparedDirectoryDestination(world.nodeID),
	} {
		if !slices.Contains(work.cancelled[0].Destinations, want) {
			t.Errorf("destinations forgotten: %v, want %s among them", work.cancelled[0].Destinations, want)
		}
	}
	listed, err := admin.NodeRoots(t.Context())
	if err != nil || len(listed) != 0 {
		t.Errorf("nodes after the retire: %+v, %v; want none", listed, err)
	}
	if _, err := admin.RetireNode(t.Context(), "local"); !errors.Is(err, ErrNoNode) {
		t.Errorf("retiring it again: %v, want ErrNoNode", err)
	}
}

// D363 §10: deleting a library deletes no file and no item: what no other library covers is kept, its
// work cancelled, and the library and its folders are gone (D231 §7). The line saying what its
// folder left uncovered names the folder by the core's id of it, never by its path
// (proposals-2026-12-02 E1, go.md §10).
func TestDelete_RemovesTheLibraryAndItsRootsKeepsItsFilesAndCancelsTheirWork(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	admin := newRetiringAdmin(world)
	logged := &testutil.Log{}
	admin.UseLogger(slog.New(slog.NewTextHandler(logged, nil)))
	work, libraryID := admin.work, admin.libraryID
	world.scan(filmRecords(3), true)
	retired, err := admin.Delete(t.Context(), libraryID)
	if err != nil || retired.TombstonedFileCount != 0 || retired.UncoveredFileCount != 3 {
		t.Fatalf("Delete = %+v, %v; want its 3 files left to no library, none removed", retired, err)
	}
	rootID := fmt.Sprintf("rootId=%d ", world.folderID(t, root))
	line := logged.AwaitEvent(t, "libraryFolderRetired", "level=INFO", rootID, "uncoveredFileCount=3")
	if strings.Contains(line, root) {
		t.Errorf("the retired folder's line names its path: %s", line)
	}
	if live := len(world.liveFilesByPath()); live != 3 {
		t.Errorf("%d live files after the delete, want the 3 kept", live)
	}
	if libraries, err := admin.List(t.Context(), auth.EveryLibrary()); err != nil || len(libraries) != 0 {
		t.Errorf("libraries after the delete: %+v, %v; want none", libraries, err)
	}
	wantDestinations := []jobs.Destination{jobs.RootDestination(world.nodeID, root)}
	if got := work.cancelled[0].Destinations; !slices.Equal(got, wantDestinations) {
		t.Errorf("destinations forgotten: %v, want its root's", got)
	}
	world.scan(filmRecords(1), true)
	if live := len(world.liveFilesByPath()); live != 3 {
		t.Errorf("%d live files after a scan of a deleted library's root, want the 3 as they were: no library's "+
			"folder is at it", live)
	}
	if _, err := admin.Delete(t.Context(), libraryID); !errors.Is(err, ErrNoLibrary) {
		t.Errorf("deleting it again: %v, want ErrNoLibrary", err)
	}
}

func TestOffline_IsSinceTheFirstScanThatFoundARootOrDiskMissingUntilOneFindsIt(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	admin := newRetiringAdmin(world)
	world.scan(withDisk(true), true)
	world.scan(withDisk(false), true)
	diskMissingAt := world.clock.Now()
	world.scanOn(nodeproto.ScanBegin{RootPath: root, FilesystemDevice: 1}, nil, true) // another device: withheld
	rootMissingAt := world.clock.Now()
	world.scanOn(nodeproto.ScanBegin{RootPath: root, FilesystemDevice: 1}, nil, true)
	offline, err := admin.Offline(t.Context())
	if err != nil || len(offline) != 2 {
		t.Fatalf("Offline = %+v, %v; want the disk and then the root", offline, err)
	}
	disk, wholeRoot := offline[0], offline[1]
	if disk.MountPath != root+"/disk1" || !disk.Since.Equal(diskMissingAt.Truncate(time.Millisecond)) ||
		disk.NodeName != "local" || disk.LibraryName != "Films" {
		t.Errorf("the disk: %+v, want missing since %v", disk, diskMissingAt)
	}
	if wholeRoot.MountPath != "" || wholeRoot.RootPath != root || !wholeRoot.Since.Equal(rootMissingAt) {
		t.Errorf("the root: %+v, want unavailable since the first scan that withheld, %v", wholeRoot, rootMissingAt)
	}
	world.scan(withDisk(true), true)
	if offline, err := admin.Offline(t.Context()); err != nil || len(offline) != 0 {
		t.Errorf("Offline after a scan found both = %+v, %v; want none", offline, err)
	}
}

// reachHolder is the auth service as a retire sees it, counting the libraries deleted it is told of.
type reachHolder struct {
	toldCount int
}

func (holder *reachHolder) LibrariesChanged(context.Context) { holder.toldCount++ }

// D891 §2: the roles' reaches are held in memory, so a deleted library, which every role's reach
// leaves out, tells their holder once committed; a folder retired, which no reach names, does not.
func TestDelete_TellsTheReachHolderAndRetiringAFolderDoesNot(t *testing.T) {
	t.Parallel()
	world := newHarness(t)
	holder := &reachHolder{}
	nodes := &fakeNodes{id: world.nodeID, roots: []string{root}, database: world.database, clock: world.clock}
	admin := NewAdmin(world.database, world.clock, nodes, nodes, Retirement{Work: &fakeWork{}, Reaches: holder})
	libraries, err := admin.List(t.Context(), auth.EveryLibrary())
	if err != nil || len(libraries) != 1 {
		t.Fatalf("List = %+v, %v", libraries, err)
	}
	world.scan(filmRecords(1), true)
	if _, err := admin.RetireRoot(t.Context(), libraries[0].ID, "local", root); err != nil {
		t.Fatal(err)
	}
	if holder.toldCount != 0 {
		t.Errorf("a folder retired told the reach holder %d times, want none", holder.toldCount)
	}
	if _, err := admin.Delete(t.Context(), libraries[0].ID); err != nil {
		t.Fatal(err)
	}
	if holder.toldCount != 1 {
		t.Errorf("a library deleted told the reach holder %d times, want once", holder.toldCount)
	}
	if _, err := admin.Delete(t.Context(), libraries[0].ID); !errors.Is(err, ErrNoLibrary) || holder.toldCount != 1 {
		t.Errorf("a delete refused: %v, told %d times; want ErrNoLibrary and no telling", err, holder.toldCount)
	}
}
