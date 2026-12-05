// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"context"
	"fmt"
	"path"

	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/nodes"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/videofile"
)

// TakePaths is an outside tool's word that something changed at paths, absolute as the tool wrote
// them (D619): each is scanned as a watcher's change is (foldersTouched), in every live library
// folder of every node whatever its change detection, a file's path as the folder holding it. A
// path no library folder holds, or one not absolute, scans nothing. It says how many of the paths
// a library folder held; the paths reach the log at debug alone, and the folders by their ids.
func (schedule *ScanSchedule) TakePaths(ctx context.Context, paths []string) (int, error) {
	rows, err := schedule.database.Read().ListLiveLibraryFolders(ctx)
	if err != nil {
		return 0, fmt.Errorf("list the library folders: %w", err)
	}
	folders := make([]libraryFolder, 0, len(rows))
	for _, row := range rows {
		folders = append(folders, libraryFolder{nodeID: row.NodeID, path: row.RootPath})
	}
	held := 0
	asked := map[folderScope]bool{}
	for _, each := range paths {
		changed, isAbsolute := changedFolderOf(each)
		if !isAbsolute {
			continue
		}
		for _, folder := range folders {
			if _, isTouched := scopeOfChange(folder.path, changed); isTouched {
				held++
				break
			}
		}
		for _, touched := range foldersTouched(folders, changed, asked) {
			schedule.logger.InfoContext(ctx, "an outside tool said a library's folder changed; scanning it",
				slogx.EventKey, "outsidePathScanned", "nodeId", touched.folder.nodeID,
				"rootId", nodes.FolderID(ctx, schedule.database, schedule.logger, touched.folder.nodeID,
					touched.folder.path),
				"isScoped", touched.scope != wholeRoot)
			schedule.logger.DebugContext(ctx, "where an outside tool said a library's folder changed",
				slogx.EventKey, "outsidePathScannedWhere", "nodeId", touched.folder.nodeID,
				"path", touched.scope, "toldPath", each)
			err := schedule.scans.RequestUnder(ctx, touched.folder.nodeID, touched.folder.path, touched.scope,
				jobs.PriorityBackground)
			if err != nil {
				return held, err
			}
		}
	}
	return held, nil
}

// changedFolderOf is the absolute folder a told path names a change in: the path, cleaned, or the
// folder holding it where it names a video or a subtitle by its extension; false when the path is
// not absolute.
func changedFolderOf(told string) (string, bool) {
	if !path.IsAbs(told) {
		return "", false
	}
	cleaned := path.Clean(told)
	extension := videofile.ExtensionOf(cleaned)
	if videoExtensions()[extension] || subtitleExtensions()[extension] {
		return path.Dir(cleaned), true
	}
	return cleaned, true
}
