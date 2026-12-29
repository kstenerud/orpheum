// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	corenodes "github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// Refusals an admin's request can meet.
var (
	// ErrNoLibrary is a library that does not exist or was removed.
	ErrNoLibrary = errors.New("no such library")
	// ErrNodeNotConnected is a node that has not said hello since the server started, so its
	// roots are not known.
	ErrNodeNotConnected = errors.New("the node has not connected since the server started")
	// ErrNotANodeRoot is a library folder that is neither a root the node configured nor a folder
	// inside one by a clean path (D107, D359 §1).
	ErrNotANodeRoot = errors.New("neither one of the node's configured roots nor a folder inside one")
	// ErrNoSuchRoot is a root the library does not cover.
	ErrNoSuchRoot = errors.New("the library has no such root")
	// ErrNothingWithheld is a root whose removals are not waiting for the admin.
	ErrNothingWithheld = errors.New("no removals wait for the admin at that root")
	// ErrMountNotMissing is a path that is not a mount boundary known to be missing.
	ErrMountNotMissing = errors.New("not a disk known to be missing from a mount point in the library")
)

// Nodes is what the admin service asks of the node channel: the roots a connected node named, by
// name (D207), and removing a node an admin retired.
type Nodes interface {
	NodeConnections
	ConnectedNodeRoots(ctx context.Context, name string) (int64, []string, bool)
	RemoveNode(ctx context.Context, nodeID int64) error
	// RootWatches are whether a node watches each library folder it was given, by folder, as its last
	// status said (D272 §9).
	RootWatches(nodeID int64) map[string]nodeproto.RootWatch
	// WatchedFoldersChanged says the library folders the nodes watch may have changed: a library made,
	// deleted or set to watch or not, or a folder added, moved or retired. Each connected node is told
	// its folders at once (ScanSchedule.WatchedFolders).
	WatchedFoldersChanged()
}

// ScanRequests are how an admin asks for a root's scan, or of a folder in it, and sees those in
// progress: Scans (D240, D272 §9).
type ScanRequests interface {
	Request(ctx context.Context, nodeID int64, root string, priority int64) error
	RequestUnder(ctx context.Context, nodeID int64, root, scope string, priority int64) error
	RequestReadingAgain(
		ctx context.Context, nodeID int64, root, scope string, readAgain ReadAgain, priority int64,
	) error
	RequestDiscarding(
		ctx context.Context, nodeID int64, root, scope string, readAgain ReadAgain, priority int64,
	) error
	InProgress(ctx context.Context) (map[ScanRoot]ScanProgress, error)
}

// Admin is what an admin does with libraries: create one, list them, ask for a scan, and see
// what the scanner saw (D163, D184), and retire a root, a node or a library (D231 §7).
type Admin struct {
	database   *store.Database
	clock      clock.Clock
	nodes      Nodes
	scans      ScanRequests
	retirement Retirement
	// settings are where it reads its settings (UseSettings); nil reads their starting values.
	settings AdminSettings
	// folderLister lists a node's folders (ListFoldersThrough); nil lists none (D359 §2).
	folderLister FolderLister
	// folderListingWait is how long a listing is waited on; zero is folderListingWait's, a test's
	// shorter.
	folderListingWait time.Duration
	// likenessWait is how long a likeness lists folders in all; zero is likenessWait's, a test's
	// shorter.
	likenessWait time.Duration
	// folderNamer asks for a page of a node's folders' paths, the folder search's (NameFoldersThrough);
	// nil answers every node not answering (file-picker.md §6).
	folderNamer FolderNamer
	// folderNamesWait is how long a page of the folder search is waited on; zero is folderNamesWait's,
	// a test's shorter.
	folderNamesWait time.Duration
	// folderNamesTurns are the nodes' turns at the folder search, a page at a time on each.
	folderNamesTurns folderNamesTurns
	// logger is where it logs (UseLogger); nil logs nothing.
	logger *slog.Logger
	// olderProbes is how far the files an older probe read have been asked read again
	// (ReadAgainOlderProbes).
	olderProbes olderProbesRead
	// raises are the raises it reads the probe's versions from (UseRaises); the zero Set is the
	// shipped ones.
	raises raises.Set
	// probeReads queues the reads of a probe from its output alone (UseProbeReads); nil reads every
	// file a probe raise concerns again by a scan.
	probeReads LookQueue
	// owePass asks for a library's identification pass (OwePassesBy); nil asks for none.
	owePass func(libraryID int64)
	// cache is where it records when a file no library owns may lose its cached data (UseCache); nil
	// records nothing.
	cache *store.Cache
}

// NewAdmin returns the admin service; scans is how it asks for a scan, and retirement what a retire
// asks of other packages.
func NewAdmin(
	database *store.Database, clockSource clock.Clock, nodes Nodes, scans ScanRequests, retirement Retirement,
) *Admin {
	return &Admin{database: database, clock: clockSource, nodes: nodes, scans: scans, retirement: retirement}
}

// NodeRoots is one enrolled node, and the roots its last hello named when it is connected: what
// a new library's roots are chosen from (D107; audit-2026-09-25, proposal 5).
type NodeRoots struct {
	ID          int64
	Name        string
	IsConnected bool
	Roots       []string
}

// NodeRoots is every enrolled node, by name, with the roots of those connected.
func (admin *Admin) NodeRoots(ctx context.Context) ([]NodeRoots, error) {
	enrolled, err := admin.database.Read().ListLiveNodes(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the nodes: %w", err)
	}
	listed := make([]NodeRoots, 0, len(enrolled))
	for _, node := range enrolled {
		_, roots, connected := admin.nodes.ConnectedNodeRoots(ctx, node.Name)
		if roots == nil {
			roots = []string{}
		}
		listed = append(listed, NodeRoots{ID: node.ID, Name: node.Name, IsConnected: connected, Roots: roots})
	}
	return listed, nil
}

// AskedFolder is a folder a new library is asked to cover: its node's name, and its path there.
type AskedFolder struct {
	NodeName string
	Path     string
}

// CreateRequest is a library an admin asks for: the three questions answered (D184), and the folders
// asked, on one node or several (file-picker.md §7). Its NewLibrary's Folders are made from Asked.
type CreateRequest struct {
	NewLibrary
	Asked []AskedFolder
}

// FolderRefusedError is the refusal of one folder a new library asked for, by its place among those asked
// (file-picker.md §7), so the API can name it there; Err is why.
type FolderRefusedError struct {
	Index int
	Err   error
}

func (refusal *FolderRefusedError) Error() string { return refusal.Err.Error() }

func (refusal *FolderRefusedError) Unwrap() error { return refusal.Err }

// askedOnNode is the folders a new library asked for on one node, each with its place among all those
// asked, and those it keeps once newLibraryFolders has judged them.
type askedOnNode struct {
	nodeID   int64
	nodeName string
	paths    []string
	indexes  []int
	kept     []string
}

// Create adds a library over folders of one node or several, each one of its node's configured roots
// or a folder inside one (D107, D359 §1, file-picker.md §7), in one write, then asks each node to scan
// its folders. Every node must be connected, or nothing is made. Another library's folders may be
// above or below them, never at one (D363 §1, D671 §1–2); one beneath another of its own on its node
// adds nothing, and is left out.
func (admin *Admin) Create(ctx context.Context, request CreateRequest) (int64, error) {
	library, nodesAsked, err := admin.libraryToCreate(ctx, request)
	if err != nil {
		return 0, err
	}
	var id int64
	var forgotten []jobs.Destination
	err = admin.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var createErr error
		if id, createErr = create(ctx, queries, admin.clock, library); createErr != nil {
			return createErr
		}
		for _, folder := range library.Folders {
			within, forgetErr := forgetRootsNowWithin(ctx, queries, folder.NodeID, folder.Path)
			if forgetErr != nil {
				return forgetErr
			}
			forgotten = append(forgotten, within...)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	for _, asked := range nodesAsked {
		admin.nestedLeftOut(ctx, asked.nodeID, asked.nodeName, asked.paths, asked.kept)
	}
	admin.watchedFoldersChanged()
	admin.unownedChanged(ctx)
	if len(forgotten) > 0 {
		if _, err := admin.retirement.Work.CancelRetired(ctx, jobs.RetiredWork{Destinations: forgotten}); err != nil {
			return id, fmt.Errorf("forget the folders now within the library's: %w", err)
		}
	}
	for _, folder := range library.Folders {
		if err := admin.scans.Request(ctx, folder.NodeID, folder.Path, jobs.PriorityPersonsRequest); err != nil {
			return id, err
		}
	}
	return id, nil
}

// libraryToCreate is the library a request asks for, as Create writes it: every node of its folders
// connected, its name not taken, its folders those it reads, and its hours between checks; with the
// folders asked on each node, and those kept there.
func (admin *Admin) libraryToCreate(ctx context.Context, request CreateRequest) (NewLibrary, []askedOnNode, error) {
	nodesAsked, err := admin.askedByNode(ctx, request.Asked)
	if err != nil {
		return NewLibrary{}, nil, err
	}
	// A name taken is said before the folders are judged; Create asks again as it writes.
	if takenErr := refuseTakenName(ctx, admin.database.Read(), textindex.Line(request.Name)); takenErr != nil {
		return NewLibrary{}, nil, takenErr
	}
	library := request.NewLibrary
	library.Folders = nil
	for index := range nodesAsked {
		asked := &nodesAsked[index]
		if asked.kept, err = admin.foldersToCreate(ctx, *asked); err != nil {
			return NewLibrary{}, nil, err
		}
		for _, path := range asked.kept {
			library.Folders = append(library.Folders, NodeFolder{NodeID: asked.nodeID, Path: path})
		}
	}
	hours, err := hoursToStart(ctx, admin.settings, library.CheckEveryHours)
	if err != nil {
		return NewLibrary{}, nil, err
	}
	library.CheckEveryHours = &hours
	return library, nodesAsked, nil
}

// askedByNode is the folders asked, by node in the order each node is first named, once every node
// named is connected: one that is not refuses them all, as a FolderRefusedError of its first folder, naming
// the node (file-picker.md §7).
func (admin *Admin) askedByNode(ctx context.Context, folders []AskedFolder) ([]askedOnNode, error) {
	var nodesAsked []askedOnNode
	for index, folder := range folders {
		onNode := slices.IndexFunc(nodesAsked, func(asked askedOnNode) bool {
			return asked.nodeName == folder.NodeName
		})
		if onNode < 0 {
			nodeID, _, connected := admin.nodes.ConnectedNodeRoots(ctx, folder.NodeName)
			if !connected {
				return nil, &FolderRefusedError{
					Index: index, Err: fmt.Errorf("node %q: %w", folder.NodeName, ErrNodeNotConnected),
				}
			}
			nodesAsked = append(nodesAsked, askedOnNode{nodeID: nodeID, nodeName: folder.NodeName})
			onNode = len(nodesAsked) - 1
		}
		nodesAsked[onNode].paths = append(nodesAsked[onNode].paths, folder.Path)
		nodesAsked[onNode].indexes = append(nodesAsked[onNode].indexes, index)
	}
	return nodesAsked, nil
}

// foldersToCreate are the folders a new library gets of those asked on one node: each a folder the
// node may serve, none another library's, and none beneath another asked there (D359 §1, D671 §1–2);
// folders on two nodes never nest. A folder refused is a FolderRefusedError by its place among all asked.
func (admin *Admin) foldersToCreate(ctx context.Context, asked askedOnNode) ([]string, error) {
	for at, path := range asked.paths {
		if _, err := admin.libraryFolderOn(ctx, asked.nodeName, path); err != nil {
			return nil, &FolderRefusedError{Index: asked.indexes[at], Err: err}
		}
	}
	kept, err := admin.newLibraryFolders(ctx, asked.nodeID, asked.nodeName, asked.paths)
	if refusal, isRefusal := errors.AsType[*FolderRefusedError](err); isRefusal {
		refusal.Index = asked.indexes[refusal.Index]
	}
	return kept, err
}

// SetChangeDetection chooses again how a library notices changes: "watch", "interval" every
// checkEveryHours, or "manual" (D184); hours given are kept whatever it notices changes by, and nil
// keeps those it has (D541 §1). The next scan schedule, and the watcher's next notice, follow it
// (D272 §1, §9). The schema's checks refuse an answer outside the closed set.
func (admin *Admin) SetChangeDetection(
	ctx context.Context, libraryID int64, changeDetection string, checkEveryHours *int64,
) error {
	err := admin.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		changed, err := queries.SetLibraryChangeDetection(ctx, sqlcgen.SetLibraryChangeDetectionParams{
			ChangeDetection: changeDetection, CheckEveryHours: checkEveryHours, ID: libraryID,
		})
		if err != nil {
			return fmt.Errorf("set library %d's change detection: %w", libraryID, err)
		}
		if changed == 0 {
			return fmt.Errorf("library %d: %w", libraryID, ErrNoLibrary)
		}
		return nil
	})
	if err != nil {
		return err
	}
	admin.watchedFoldersChanged() // a library that watches no more has its folders' watches stopped
	return nil
}

// Summary is a library with its roots' states and its files counted by filing.
type Summary struct {
	sqlcgen.ListLibrariesRow
	Roots             []RootSummary
	FileCountByFiling map[string]int64
}

// RootSummary is a root's last scan, the one in progress, if one is, and the mount points inside it
// whose disk a scan found missing: each is what ForgetMount takes, when the admin says that disk is
// gone (D208).
type RootSummary struct {
	sqlcgen.ListLibraryRootStatesRow
	Scan              *ScanProgress
	MissingMountPaths []string
	// Watch is whether the root's node watches it for changes, absent until the node has said
	// (D272 §9).
	Watch *nodeproto.RootWatch
	// IsNotGivenToNode is a library folder its node was not given: no root its hello names holds it,
	// so it is not scanned until one does (notGivenFolders).
	IsNotGivenToNode bool
	// WatchFolderAbove is, of a folder watched by the watch of another library's folder above it, that
	// folder and its library (D671 §11); nil otherwise.
	WatchFolderAbove *FolderOfLibrary
}

// FolderOfLibrary is a live library folder, by its path on its node, and its library's name.
type FolderOfLibrary struct {
	RootPath    string
	LibraryName string
}

// The causes the core gives itself for a watched library's folder its node has said nothing of
// (D671 §11), beside those the node gives (nodeproto.WatchCause).
const (
	// WatchCauseNodeNotConnected is a folder whose node is not connected.
	WatchCauseNodeNotConnected nodeproto.WatchCause = "nodeNotConnected"
	// WatchCauseNodeHasNotSaid is a folder whose node is connected and has not said whether it can
	// watch it.
	WatchCauseNodeHasNotSaid nodeproto.WatchCause = "nodeHasNotSaid"
)

// changeDetectionWatch is the change detection of a library its nodes watch for changes (D272 §9).
const changeDetectionWatch = "watch"

// Outcome is how the root's last scan ended: complete, partial, unreadable or withheld; empty before
// its first. A partial scan is stored as a complete one marked partial (D669 §4).
func (root RootSummary) Outcome() string {
	outcome := ptr.ValueOrZero(root.LastScanOutcome)
	if outcome == outcomeComplete && ptr.ValueOrZero(root.IsLastScanPartial) == 1 {
		return outcomePartial
	}
	return outcome
}

// List is every live library reach reaches, by name (D243 §4).
func (admin *Admin) List(ctx context.Context, reach auth.Reach) ([]Summary, error) {
	queries := admin.database.Read()
	libraries, err := queries.ListLibraries(ctx)
	if err != nil {
		return nil, fmt.Errorf("list libraries: %w", err)
	}
	scanning, err := admin.scans.InProgress(ctx)
	if err != nil {
		return nil, err
	}
	notGiven, err := notGivenFolders(ctx, queries)
	if err != nil {
		return nil, err
	}
	summaries := make([]Summary, 0, len(libraries))
	for _, library := range libraries {
		if !reach.Reaches(&library.ID) {
			continue
		}
		roots, err := rootSummaries(ctx, queries, library.ID)
		if err != nil {
			return nil, err
		}
		for index := range roots {
			admin.sayHowRootIs(&roots[index], scanning, notGiven)
			isWatched := library.ChangeDetection == changeDetectionWatch
			if watchErr := admin.sayHowRootIsWatched(ctx, &roots[index], isWatched); watchErr != nil {
				return nil, watchErr
			}
		}
		counts, err := queries.CountLibraryFilings(ctx, library.ID)
		if err != nil {
			return nil, fmt.Errorf("count library %d's files: %w", library.ID, err)
		}
		filings := map[string]int64{}
		for _, count := range counts {
			filings[count.Filing] = count.Files
		}
		summaries = append(summaries, Summary{ListLibrariesRow: library, Roots: roots, FileCountByFiling: filings})
	}
	return summaries, nil
}

// Reached is every live library reach reaches, by name, in List's order, with none of what List
// adds of each: in one statement, as the shell's read says them (D723 §5).
func (admin *Admin) Reached(ctx context.Context, reach auth.Reach) ([]sqlcgen.ListLibrariesRow, error) {
	libraries, err := admin.database.Read().ListLibraries(ctx)
	if err != nil {
		return nil, fmt.Errorf("list libraries: %w", err)
	}
	reached := make([]sqlcgen.ListLibrariesRow, 0, len(libraries))
	for _, library := range libraries {
		if reach.Reaches(&library.ID) {
			reached = append(reached, library)
		}
	}
	return reached, nil
}

// ReachedByName are the ids of the live libraries reach reaches, by name, in List's order: what a
// person's order of libraries is made complete from (D722 §4).
func (admin *Admin) ReachedByName(ctx context.Context, reach auth.Reach) ([]int64, error) {
	libraries, err := admin.Reached(ctx, reach)
	if err != nil {
		return nil, err
	}
	reached := make([]int64, 0, len(libraries))
	for _, library := range libraries {
		reached = append(reached, library.ID)
	}
	return reached, nil
}

// sayHowRootIs fills in a root's scan in progress, whether its node was not given it, and whether its
// node watches it.
func (admin *Admin) sayHowRootIs(root *RootSummary, scanning map[ScanRoot]ScanProgress, notGiven map[ScanRoot]bool) {
	if progress, isScanning := scanning[ScanRoot{NodeID: root.NodeID, RootPath: root.ScanRootPath}]; isScanning {
		root.Scan = &progress
	}
	root.IsNotGivenToNode = notGiven[ScanRoot{NodeID: root.NodeID, RootPath: root.NodePath}]
}

// sayHowRootIsWatched fills in whether a root's node watches it: as the node said of it, or of the
// other library's folder above it, whose watch covers it (D363 §2), naming that folder (D671 §11);
// and, of a watched library's folder its node has said nothing of, why, in the core's words: its node
// not connected, or not yet saying.
func (admin *Admin) sayHowRootIsWatched(ctx context.Context, root *RootSummary, isLibraryWatched bool) error {
	watches := admin.nodes.RootWatches(root.NodeID)
	if watch, isSaid := watchOf(watches, root.NodePath); isSaid {
		root.Watch = &watch
		return nil
	}
	if watch, isSaid := watchOf(watches, root.ScanRootPath); isSaid {
		root.Watch = &watch
		name, err := admin.database.Read().GetLiveFolderLibraryName(ctx, sqlcgen.GetLiveFolderLibraryNameParams{
			NodeID: root.NodeID, RootPath: root.ScanRootPath,
		})
		if err != nil {
			return fmt.Errorf("read the library of the folder above %s: %w", root.NodePath, err)
		}
		root.WatchFolderAbove = &FolderOfLibrary{RootPath: root.ScanRootPath, LibraryName: name}
		return nil
	}
	if !isLibraryWatched {
		return nil
	}
	cause := WatchCauseNodeHasNotSaid
	if connection, _ := admin.nodes.NodeConnection(ctx, root.NodeID); connection != corenodes.Connected {
		cause = WatchCauseNodeNotConnected
	}
	root.Watch = &nodeproto.RootWatch{RootPath: root.NodePath, Cause: cause}
	return nil
}

// rootSummaries are a library's roots, each with its missing mounts.
func rootSummaries(ctx context.Context, queries *sqlcgen.Queries, libraryID int64) ([]RootSummary, error) {
	roots, err := queries.ListLibraryRootStates(ctx, libraryID)
	if err != nil {
		return nil, fmt.Errorf("list library %d's roots: %w", libraryID, err)
	}
	summaries := make([]RootSummary, 0, len(roots))
	for _, root := range roots {
		mounts, err := queries.ListRootMounts(ctx, sqlcgen.ListRootMountsParams{
			NodeID: root.NodeID, RootPath: root.ScanRootPath,
		})
		if err != nil {
			return nil, fmt.Errorf("list the mounts under %s: %w", root.NodePath, err)
		}
		missing := []string{}
		for _, mount := range mounts {
			if mount.IsPresent == 0 {
				missing = append(missing, mount.MountPath)
			}
		}
		summaries = append(summaries, RootSummary{ListLibraryRootStatesRow: root, MissingMountPaths: missing})
	}
	return summaries, nil
}

// ScanAsked is what a person's Scan of a library asked for: how many of its roots' nodes were asked
// to scan them, and how many of its folders were not, their node not given them (rescan).
type ScanAsked struct {
	Asked    int
	NotGiven int
}

// Scan asks each root's node to scan it, and reports how many roots were asked. A root whose
// node is not connected is skipped: it scans when the node says hello, where shouldScanOnNodeHello
// says so. A folder its node was not given is skipped and counted apart (rescan).
func (admin *Admin) Scan(ctx context.Context, libraryID int64) (ScanAsked, error) {
	roots, err := admin.libraryRoots(ctx, libraryID)
	if err != nil {
		return ScanAsked{}, err
	}
	var scanAsked ScanAsked
	for _, root := range roots {
		answer, err := admin.rescan(ctx, root, nil, false)
		if err != nil {
			return scanAsked, err
		}
		switch answer {
		case rescanAsked:
			scanAsked.Asked++
		case rescanNotGiven:
			scanAsked.NotGiven++
		case rescanNodeAway:
		}
	}
	return scanAsked, nil
}

// ScanReadingAgain asks, as Scan does, for a scan of every root of a library that reads every file
// again, changed on disk or not, and compares each probe with the one kept: a full rescan's (D392
// §2); isDiscarding, one that also throws out everything made of every file, whatever differs, a
// rescan's that discards what was made (D535 §6). It says how many roots it asked.
func (admin *Admin) ScanReadingAgain(ctx context.Context, libraryID int64, isDiscarding bool) (int, error) {
	roots, err := admin.libraryRoots(ctx, libraryID)
	if err != nil {
		return 0, err
	}
	asked := 0
	for _, root := range roots {
		answer, err := admin.rescan(ctx, root, readEverythingAgain(), isDiscarding)
		if err != nil {
			return asked, err
		}
		if answer == rescanAsked {
			asked++
		}
	}
	return asked, nil
}

// FilesQuery pages through what the scanner saw (D163).
type FilesQuery struct {
	LibraryID *int64
	Filing    *string
	Cursor    string // the page before's NextCursor; empty for the first
	Limit     int64
}

// FilesPage is one page of live files, by id, and the cursor of the next when it is full.
type FilesPage struct {
	Files      []sqlcgen.ListFilesPageRow
	NextCursor string
}

// Files is one page of live files, by id, behind the same opaque cursor as the browse lists.
func (admin *Admin) Files(ctx context.Context, query FilesQuery) (FilesPage, error) {
	key, afterID, err := DecodeCursor(query.Cursor)
	if err != nil || len(key) != 0 || afterID < 0 {
		return FilesPage{}, ErrBadCursor
	}
	rows, err := admin.database.Read().ListFilesPage(ctx, sqlcgen.ListFilesPageParams{
		AfterID: afterID, LibraryID: query.LibraryID, Filing: query.Filing, MaxRows: query.Limit,
	})
	if err != nil {
		return FilesPage{}, fmt.Errorf("list files: %w", err)
	}
	page := FilesPage{Files: rows}
	if int64(len(rows)) == query.Limit && len(rows) > 0 {
		page.NextCursor = EncodeCursor(nil, rows[len(rows)-1].ID)
	}
	return page, nil
}

// ApproveRemovals is the admin saying a root's withheld removals are real (D208 §3): its next
// complete scan removes what it does not see without waiting again. The root is scanned now if
// its node is connected; it reports whether it was.
func (admin *Admin) ApproveRemovals(ctx context.Context, libraryID int64, nodeName, path string) (bool, error) {
	root, err := admin.findRoot(ctx, libraryID, nodeName, path)
	if err != nil {
		return false, err
	}
	if root.LastScanOutcome == nil || *root.LastScanOutcome != outcomeWithheld {
		return false, fmt.Errorf("%s on %s: %w", path, nodeName, ErrNothingWithheld)
	}
	err = admin.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		_, approveErr := queries.ApproveRootRemovals(ctx, sqlcgen.ApproveRootRemovalsParams{
			NodeID: root.NodeID, RootPath: root.ScanRootPath,
		})
		return approveErr
	})
	if err != nil {
		return false, fmt.Errorf("approve %s's removals: %w", path, err)
	}
	answer, err := admin.rescan(ctx, root, nil, false)
	return answer == rescanAsked, err
}

// ForgetMount is the admin saying a disk missing from a mount point inside a root is gone for
// good: its boundary is forgotten and the root's removals approved, so the next complete scan
// removes its files (D208).
func (admin *Admin) ForgetMount(ctx context.Context, libraryID int64, nodeName, mountPath string) (bool, error) {
	nodeID, err := admin.libraryNodeIDByName(ctx, libraryID, nodeName)
	if err != nil {
		return false, err
	}
	mount, err := store.OrNotFound(admin.database.Read().GetRootMount(ctx, sqlcgen.GetRootMountParams{
		NodeID: nodeID, MountPath: mountPath,
	}))
	if errors.Is(err, store.ErrNotFound) || (err == nil && mount.IsPresent != 0) {
		return false, fmt.Errorf("%s on %s: %w", mountPath, nodeName, ErrMountNotMissing)
	}
	if err != nil {
		return false, fmt.Errorf("read the mount %s: %w", mountPath, err)
	}
	root, err := admin.findRootScannedUnder(ctx, libraryID, nodeName, mount.RootPath)
	if err != nil {
		return false, fmt.Errorf("%s on %s: %w", mountPath, nodeName, ErrMountNotMissing)
	}
	err = admin.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		forget := sqlcgen.ForgetMissingRootMountParams{NodeID: nodeID, MountPath: mountPath}
		if _, forgetErr := queries.ForgetMissingRootMount(ctx, forget); forgetErr != nil {
			return fmt.Errorf("forget the mount: %w", forgetErr)
		}
		// Gone for good is no longer waited for: its files are removed by the next scan (D328).
		if clearErr := clearPlace(ctx, queries, nodeID, mountPath); clearErr != nil {
			return clearErr
		}
		approve := sqlcgen.ApproveRootRemovalsParams{NodeID: nodeID, RootPath: mount.RootPath}
		if _, approveErr := queries.ApproveRootRemovals(ctx, approve); approveErr != nil {
			return fmt.Errorf("approve the root's removals: %w", approveErr)
		}
		return nil
	})
	if err != nil {
		return false, fmt.Errorf("forget %s: %w", mountPath, err)
	}
	answer, err := admin.rescan(ctx, root, nil, false)
	return answer == rescanAsked, err
}

// libraryRoots are a live library's roots with their states.
func (admin *Admin) libraryRoots(ctx context.Context, libraryID int64) ([]sqlcgen.ListLibraryRootStatesRow, error) {
	queries := admin.database.Read()
	if _, err := store.OrNotFound(queries.GetLibrary(ctx, libraryID)); errors.Is(err, store.ErrNotFound) {
		return nil, fmt.Errorf("library %d: %w", libraryID, ErrNoLibrary)
	} else if err != nil {
		return nil, fmt.Errorf("read library %d: %w", libraryID, err)
	}
	roots, err := queries.ListLibraryRootStates(ctx, libraryID)
	if err != nil {
		return nil, fmt.Errorf("list library %d's roots: %w", libraryID, err)
	}
	return roots, nil
}

// findRoot is one of a library's roots, by its node's name and its path.
func (admin *Admin) findRoot(
	ctx context.Context, libraryID int64, nodeName, path string,
) (sqlcgen.ListLibraryRootStatesRow, error) {
	roots, err := admin.libraryRoots(ctx, libraryID)
	if err != nil {
		return sqlcgen.ListLibraryRootStatesRow{}, err
	}
	for _, root := range roots {
		if root.NodeName == nodeName && root.NodePath == path {
			return root, nil
		}
	}
	return sqlcgen.ListLibraryRootStatesRow{}, fmt.Errorf("%s on %s: %w", path, nodeName, ErrNoSuchRoot)
}

// findRootScannedUnder is the library's root on the named node that the scan of scanRootPath reads: at
// it, or beneath it (D363 §2).
func (admin *Admin) findRootScannedUnder(
	ctx context.Context, libraryID int64, nodeName, scanRootPath string,
) (sqlcgen.ListLibraryRootStatesRow, error) {
	roots, err := admin.libraryRoots(ctx, libraryID)
	if err != nil {
		return sqlcgen.ListLibraryRootStatesRow{}, err
	}
	for _, root := range roots {
		if root.NodeName == nodeName && root.ScanRootPath == scanRootPath {
			return root, nil
		}
	}
	return sqlcgen.ListLibraryRootStatesRow{}, fmt.Errorf("%s on %s: %w", scanRootPath, nodeName, ErrNoSuchRoot)
}

// libraryNodeIDByName is the id of the named node, which must hold one of the library's roots.
func (admin *Admin) libraryNodeIDByName(ctx context.Context, libraryID int64, nodeName string) (int64, error) {
	roots, err := admin.libraryRoots(ctx, libraryID)
	if err != nil {
		return 0, err
	}
	for _, root := range roots {
		if root.NodeName == nodeName {
			return root.NodeID, nil
		}
	}
	return 0, fmt.Errorf("node %s: %w", nodeName, ErrNoSuchRoot)
}

// rescanAnswer is what a person's ask for a root's scan came to (rescan).
type rescanAnswer int

const (
	rescanNodeAway rescanAnswer = iota // its node is not connected: it scans on the node's hello
	rescanAsked                        // its node was asked
	rescanNotGiven                     // its node was not given the folder (notGivenFolders)
)

// rescan asks for a root's scan, if its node is connected and was given the folder, and says which:
// one reading again what readAgain names, and, isDiscarding, throwing out everything made of it (D535
// §6). A folder its node was not given is skipped, as the schedule skips it (ScanSchedule.QueueDue):
// the node could only refuse its listing, warned of by the node and failed as a job, where the
// folder's warning sign already says it (D241 §2; the owner, 2026-12-07).
func (admin *Admin) rescan(
	ctx context.Context, root sqlcgen.ListLibraryRootStatesRow, readAgain ReadAgain, isDiscarding bool,
) (rescanAnswer, error) {
	notGiven, err := notGivenFolders(ctx, admin.database.Read())
	if err != nil {
		return rescanNodeAway, err
	}
	if notGiven[ScanRoot{NodeID: root.NodeID, RootPath: root.NodePath}] {
		return rescanNotGiven, nil
	}
	nodeID, _, connected := admin.nodes.ConnectedNodeRoots(ctx, root.NodeName)
	if !connected || nodeID != root.NodeID {
		return rescanNodeAway, nil
	}
	switch {
	case len(readAgain) > 0 && isDiscarding:
		err = admin.scans.RequestDiscarding(ctx, nodeID, root.NodePath, wholeRoot, readAgain,
			jobs.PriorityPersonsRequest)
	case len(readAgain) > 0:
		err = admin.scans.RequestReadingAgain(ctx, nodeID, root.NodePath, wholeRoot, readAgain,
			jobs.PriorityPersonsRequest)
	default:
		err = admin.scans.Request(ctx, nodeID, root.NodePath, jobs.PriorityPersonsRequest)
	}
	if err != nil {
		return rescanNodeAway, err
	}
	return rescanAsked, nil
}
