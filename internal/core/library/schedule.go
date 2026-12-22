// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"
	"log/slog"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/pathtree"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ScheduleSettings are the settings the scan schedule reads: settings.Service.
type ScheduleSettings interface {
	Duration(ctx context.Context, key settings.Key) (time.Duration, error)
}

// ScheduledScans are how the schedule asks for a scan, of a whole root or of a folder in it, and sees
// those in progress: Scans.
type ScheduledScans interface {
	RequestUnder(ctx context.Context, nodeID int64, root, scope string, priority int64) error
	InProgress(ctx context.Context) (map[ScanRoot]ScanProgress, error)
	ProbeAndBringBack(ctx context.Context, nodeID int64, root string) (nodeproto.PlaceProbe, bool, error)
}

// ScanSchedule asks for the scans that libraries noticing changes by themselves are due: one
// checked on an interval every check_every_hours, and a watched one every
// watchedLibraryScanEveryHours beneath its watching, which can miss a change and never says so
// (D27, D272 §1); and, when a watched library's node says something changed in a folder of its
// root, the scan of that folder (D272 §9). A library that changes only when asked is never scanned
// by it.
type ScanSchedule struct {
	database *store.Database
	scans    ScheduledScans
	settings ScheduleSettings
	clock    clock.Clock
	logger   *slog.Logger
}

// NewScanSchedule returns the scan schedule.
func NewScanSchedule(
	database *store.Database, scans ScheduledScans, scheduleSettings ScheduleSettings, clockSource clock.Clock,
	logger *slog.Logger,
) *ScanSchedule {
	return &ScanSchedule{
		database: database, scans: scans, settings: scheduleSettings, clock: clockSource, logger: logger,
	}
}

// QueueDue asks for a scan of every root that is due one, with no person waiting for it, and says
// how many it asked for. A root whose scan runs already is not asked again, nor is a library folder
// its node was not given (notGivenFolders), whose listing the node could only refuse: it was refused,
// and warned of twice by the node and once by the core, about every 16 minutes (staging, 2026-11-13).
func (schedule *ScanSchedule) QueueDue(ctx context.Context) (int, error) {
	rows, err := schedule.database.Read().ListCheckedRoots(ctx)
	if err != nil {
		return 0, fmt.Errorf("list the roots libraries check: %w", err)
	}
	notGiven, err := notGivenFolders(ctx, schedule.database.Read())
	if err != nil {
		return 0, err
	}
	watchedEvery, err := schedule.settings.Duration(ctx, settings.WatchedLibraryScanEveryHours)
	if err != nil {
		return 0, fmt.Errorf("read watchedLibraryScanEveryHours: %w", err)
	}
	running, err := schedule.scans.InProgress(ctx)
	if err != nil {
		return 0, err
	}
	asked := 0
	for _, root := range dueRoots(rows, watchedEvery, schedule.clock.Now()) {
		if _, isRunning := running[root]; isRunning || notGiven[root] {
			continue
		}
		err := schedule.scans.RequestUnder(ctx, root.NodeID, root.RootPath, wholeRoot, jobs.PriorityBackground)
		if err != nil {
			return asked, err
		}
		asked++
	}
	if asked > 0 {
		schedule.logger.InfoContext(ctx, "asked for the scans libraries are due",
			slogx.EventKey, "dueScansAsked", "count", asked)
	}
	return asked, nil
}

// RescanUnavailable asks each unavailable place of a library's root, a root or a disk mounted inside
// one, of its node, and brings back those that answer; it asks for a scan of the root of one that
// does not come back, unless its disk is not answering, a scan of the root is running, or its last
// scan ended unavailableRootRescanSeconds ago or less. It says how many it brought back or asked
// for (D233 §10, D327 §3, D328). A library folder its node was not given, and what is inside it, is
// neither asked nor scanned: only a hello that names it brings it back (D241 §2, Scans.MarkRootNamed).
// A stall asked for a scan at once, and nothing asked again once the share came back, so its films
// stayed unavailable until a restart of the node happened to (staging, 2026-10-21, the production NAS
// off).
func (schedule *ScanSchedule) RescanUnavailable(ctx context.Context) (int, error) {
	places, err := schedule.database.Read().ListUnavailablePlaces(ctx)
	if err != nil {
		return 0, fmt.Errorf("list the unavailable places: %w", err)
	}
	every, err := schedule.settings.Duration(ctx, settings.UnavailableRootRescanSeconds)
	if err != nil {
		return 0, fmt.Errorf("read unavailableRootRescanSeconds: %w", err)
	}
	running, err := schedule.scans.InProgress(ctx)
	if err != nil {
		return 0, err
	}
	now, asked, scanned := schedule.clock.Now(), 0, map[ScanRoot]bool{}
	notGiven := notGivenAmong(places)
	for _, place := range places {
		root := ScanRoot{NodeID: place.NodeID, RootPath: place.RootPath}
		if notGiven[root] {
			continue
		}
		// Its node asked first, outside every queue (D327 §3): one back is brought back at once, with
		// a scan behind it, and one not answering is not scanned, which would only wait on its disk.
		probe, isBack, err := schedule.scans.ProbeAndBringBack(ctx, place.NodeID, place.Path)
		if err != nil {
			return asked, err
		}
		if isBack {
			asked++
			continue
		}
		if probe.State == nodeproto.ProbeNotAnswering || scanned[root] {
			continue
		}
		if _, isRunning := running[root]; isRunning {
			continue
		}
		if now.Sub(time.UnixMilli(place.LastScanAtMs)) < every {
			continue
		}
		if err := schedule.scans.RequestUnder(ctx, root.NodeID, root.RootPath, wholeRoot,
			jobs.PriorityBringsBack); err != nil {
			return asked, err
		}
		scanned[root] = true
		asked++
	}
	return asked, nil
}

// WatchedFolders are the folders a node's watcher watches: each live folder on it of a live library
// that watches for changes, and nothing else, so no folder of a configured root that no library uses is
// ever walked (D272 §9, D359's amendment of 2026-10-27); one beneath another of them is watched by it,
// each place once (D363 §2). Empty, not nil, when there are none.
func (schedule *ScanSchedule) WatchedFolders(ctx context.Context, nodeID int64) ([]string, error) {
	rows, err := schedule.database.Read().ListCheckedRoots(ctx)
	if err != nil {
		return nil, fmt.Errorf("list the roots libraries check: %w", err)
	}
	folders := []string{}
	for _, row := range rows {
		isWatchedHere := row.NodeID == nodeID && row.ChangeDetection == changeDetectionWatch
		if isWatchedHere && !slices.Contains(folders, row.NodePath) {
			folders = append(folders, row.NodePath)
		}
	}
	return outermostFolders(folders), nil
}

// TakeChange is a node watcher's word that something changed under folder, relative to a root of
// the node's: what changed is scanned in each watched library folder it touches, the root's own or a
// folder inside it (D359 §4): the folder, where the folder is inside the library's, and the library's
// whole folder, where the library's is inside it. The notice is dropped where no watched library is,
// since only a watched library asked to be told (D272 §9), and in a watched folder where another
// library folder lies between it and what changed: what changed is that folder's library's, and is
// scanned only if that library watches (D671 §5). The node watches from the outermost watched folder
// (WatchedFolders), so a change inside an inner library that does not watch is still reported.
func (schedule *ScanSchedule) TakeChange(ctx context.Context, nodeID int64, root, folder string) error {
	rows, err := schedule.database.Read().ListCheckedRoots(ctx)
	if err != nil {
		return fmt.Errorf("list the roots libraries check: %w", err)
	}
	live, err := schedule.database.Read().ListLiveLibraryFolders(ctx)
	if err != nil {
		return fmt.Errorf("list the live library folders: %w", err)
	}
	changed := root
	if folder != wholeRoot {
		changed = path.Join(root, folder)
	}
	var liveOnNode []string
	for _, row := range live {
		if row.NodeID == nodeID {
			liveOnNode = append(liveOnNode, row.NodePath)
		}
	}
	var watched []libraryFolder
	for _, row := range rows {
		isWatchedHere := row.NodeID == nodeID && row.ChangeDetection == changeDetectionWatch
		if isWatchedHere && ownsTheChange(row.NodePath, changed, liveOnNode) {
			watched = append(watched, libraryFolder{nodeID: nodeID, path: row.NodePath})
		}
	}
	for _, touched := range foldersTouched(watched, changed, map[folderScope]bool{}) {
		schedule.logger.InfoContext(ctx, "a node's watcher saw a change; scanning the folder",
			slogx.EventKey, "watcherChangeScanned", "nodeId", nodeID,
			"rootId", nodes.FolderID(ctx, schedule.database, schedule.logger, nodeID, touched.folder.path),
			"isScoped", touched.scope != wholeRoot)
		schedule.logger.DebugContext(ctx, "where a node's watcher saw a change",
			slogx.EventKey, "watcherChangeScannedWhere", "nodeId", nodeID,
			"path", touched.scope, "changedUnder", root, "changedFolder", folder)
		err := schedule.scans.RequestUnder(ctx, nodeID, touched.folder.path, touched.scope, jobs.PriorityBackground)
		if err != nil {
			return err
		}
	}
	return nil
}

// ownsTheChange is whether what changed under the absolute folder changed is folder's to scan: false
// when another of the live folders on its node lies inside folder and at or above changed, which owns
// it (D671 §1, §5). A folder inside changed is scanned whole, its own places being under it.
func ownsTheChange(folder, changed string, live []string) bool {
	for _, other := range live {
		if other != folder && pathtree.IsAtOrUnder(other, folder) && pathtree.IsAtOrUnder(changed, other) {
			return false
		}
	}
	return true
}

// libraryFolder is a library's folder on its node.
type libraryFolder struct {
	nodeID int64
	path   string
}

// folderScope is a scan asked of a library folder: of the folder inside it at scope.
type folderScope struct {
	folder libraryFolder
	scope  string
}

// foldersTouched are the scans a change under the absolute folder changed asks of folders, each
// folder once (scopeOfChange), leaving out those asked already, which it marks asked: one matching
// for a watcher's change and an outside tool's path (D619).
func foldersTouched(folders []libraryFolder, changed string, asked map[folderScope]bool) []folderScope {
	var touched []folderScope
	seen := map[libraryFolder]bool{}
	for _, each := range folders {
		if seen[each] {
			continue
		}
		seen[each] = true
		scope, isTouched := scopeOfChange(each.path, changed)
		ask := folderScope{folder: each, scope: scope}
		if isTouched && !asked[ask] {
			asked[ask] = true
			touched = append(touched, ask)
		}
	}
	return touched
}

// scopeOfChange is the scope, relative to the library folder libraryFolder, that a change under the
// absolute folder changed touches: the folder itself inside the library's, the library's whole folder
// when the library's is inside it; false when neither holds the other.
func scopeOfChange(libraryFolder, changed string) (string, bool) {
	switch {
	case changed == libraryFolder:
		return wholeRoot, true
	case pathtree.IsAtOrUnder(changed, libraryFolder):
		return strings.TrimPrefix(changed, strings.TrimSuffix(libraryFolder, "/")+"/"), true
	case pathtree.IsAtOrUnder(libraryFolder, changed):
		return wholeRoot, true
	}
	return "", false
}

// leastHoursBetweenChecks is the fewest hours between a library's checks (D541 §2).
const leastHoursBetweenChecks = 1

// HoursBetweenChecks is a library's hours between checks as stored, read as the least, 1, when below
// it: a guard against a value no request could have stored reaching the database some other way, the
// owner's exception to D200 for this field alone (D541 §2).
func HoursBetweenChecks(stored int64) int64 {
	return max(stored, leastHoursBetweenChecks)
}

// dueRoots are the roots whose last scan is older than their libraries' interval, or that were
// never scanned, once each. A root two libraries check is due by the shorter interval.
func dueRoots(rows []sqlcgen.ListCheckedRootsRow, watchedEvery time.Duration, now time.Time) []ScanRoot {
	shortest := map[ScanRoot]time.Duration{}
	lastScan := map[ScanRoot]*int64{}
	var order []ScanRoot
	for _, row := range rows {
		root := ScanRoot{NodeID: row.NodeID, RootPath: row.NodePath}
		every := watchedEvery
		if row.ChangeDetection == "interval" {
			every = time.Duration(HoursBetweenChecks(row.CheckEveryHours)) * time.Hour
		}
		known, isKnown := shortest[root]
		if !isKnown {
			order = append(order, root)
			lastScan[root] = row.LastScanAtMs
		}
		if !isKnown || every < known {
			shortest[root] = every
		}
	}
	var due []ScanRoot
	for _, root := range order {
		last := lastScan[root]
		if last == nil || !now.Before(time.UnixMilli(*last).Add(shortest[root])) {
			due = append(due, root)
		}
	}
	return due
}
