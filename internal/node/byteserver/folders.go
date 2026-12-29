// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"net/url"
	pathpkg "path"
	"slices"
	"strconv"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/diskwatch"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/platform/videofile"
	"github.com/kstenerud/orpheum/pkg/guard"
)

// serveFolders answers nodeproto.PathBytesFolders: the folders in a folder, one of the node's roots or
// a folder inside one, for an admin choosing a library folder (D359 §2): no link, even to a folder,
// and no hidden folder; and its files when asked (file-picker.md §4). It reads outside every queue,
// through the disk gate within the window a file's open has, so a share that has gone away is
// answered not answering, never waited on; and asks of the same folder and choices while a listing of
// it runs share it, as probes do. A path no root holds is refused (D107).
func (server *Server) serveFolders(writer http.ResponseWriter, request *http.Request) {
	asked, err := foldersRequestOf(request.URL.Query())
	if err != nil {
		http.Error(writer, err.Error(), http.StatusBadRequest)
		return
	}
	root, relative, isPlace := server.placeOf(asked.Path)
	if !isPlace {
		if server.logger != nil {
			server.logger.WarnContext(request.Context(), "refused to list the folders of a path no root holds",
				slogx.EventKey, "foldersListRefused",
				"rootId", server.folders.Said(request.Context(), server.logger, asked.Path))
			server.logger.DebugContext(request.Context(), "the path whose folders it refused to list",
				slogx.EventKey, "foldersListRefused", "path", asked.Path)
		}
		http.Error(writer, "the folder is not one of this node's roots or inside one", http.StatusNotFound)
		return
	}
	ctx := context.WithoutCancel(request.Context())
	// The key holds the choices, so an ask for the files never shares an answer that has none.
	key := fmt.Sprintf("%t %t %s", asked.IncludesFiles, asked.OmitsCounts, asked.Path)
	call := server.folderListings.join(key, func() nodeproto.FolderListing {
		return server.listFolders(ctx, asked, root, relative)
	})
	answerShared(writer, request, call)
}

// listFolders lists the folder asked for, relative inside root, through the disk gate keyed by the
// root: at once not answering when the root holds a reading that has not returned.
func (server *Server) listFolders(
	ctx context.Context, asked nodeproto.FoldersRequest, root *confine.MediaRoot, relative string,
) nodeproto.FolderListing {
	var startedAt time.Time
	if server.logger != nil {
		startedAt = server.clock.Now()
	}
	read := func() (confine.FolderContents, error) { return server.contents(root, relative, asked.IncludesFiles) }
	var contents confine.FolderContents
	var err error
	if server.disks == nil {
		contents, err = read()
	} else {
		operation := diskwatch.Operation{Root: root.Path(), Path: asked.Path, Window: server.openWindow}
		contents, err = diskwatch.Run(ctx, server.disks, operation, read, func(confine.FolderContents) {})
	}
	answer := nodeproto.FolderListing{Path: asked.Path}
	switch {
	case err == nil:
		answer = server.readableListing(ctx, asked, root, relative, contents)
	case errors.Is(err, diskwatch.ErrStalled) || diskwatch.IsDiskFailure(err):
		answer.State = nodeproto.ProbeNotAnswering
	case errors.Is(err, fs.ErrNotExist):
		answer.State = nodeproto.ProbeMissing
	default:
		answer.State = nodeproto.ProbeFailed
		if errors.Is(err, fs.ErrPermission) {
			answer.FailureKind = nodeproto.FolderNotAllowed
		}
	}
	if err != nil {
		answer.Failure = err.Error()
	}
	if server.logger != nil {
		server.logger.DebugContext(ctx, "listed the folders in a folder",
			slogx.EventKey, "nodeFoldersListed", "path", asked.Path, "state", answer.State,
			"folderCount", len(answer.Folders), "fileCount", len(answer.Files),
			"countedCount", len(answer.VideoCounts),
			"tookMs", server.clock.Now().Sub(startedAt).Milliseconds(),
			"failure", answer.Failure)
	}
	return answer
}

// readableListing is the answer for the folder asked for, read as contents: its folders, its files
// cut at nodeproto.FolderFilesMost, what was left out, and unless asked not to, the counts of videos.
func (server *Server) readableListing(
	ctx context.Context, asked nodeproto.FoldersRequest, root *confine.MediaRoot, relative string,
	contents confine.FolderContents,
) nodeproto.FolderListing {
	answer := nodeproto.FolderListing{
		Path: asked.Path, State: nodeproto.ProbeReadable, Folders: contents.Folders, Files: contents.Files,
		HiddenCount: contents.HiddenCount, LinkCount: contents.LinkCount,
		UnreadableNameCount: contents.UnreadableNameCount,
	}
	if len(answer.Files) > nodeproto.FolderFilesMost {
		answer.Files, answer.IsFilesCut = answer.Files[:nodeproto.FolderFilesMost], true
	}
	if asked.OmitsCounts {
		return answer
	}
	// Its own count sums its folders' counts, every one a scan of it reads, the hidden ones and those
	// whose names are not UTF-8 among them, counted after the folders listed so those come first.
	unlisted := unlistedFolders(contents)
	counts := server.countFolders(ctx, asked.Path, root, relative, slices.Concat(contents.Folders, unlisted))
	for _, folder := range contents.Folders {
		if count, isCounted := counts[folder]; isCounted {
			if answer.VideoCounts == nil {
				answer.VideoCounts = make(map[string]int64, len(contents.Folders))
			}
			answer.VideoCounts[folder] = count
		}
	}
	answer.OwnVideoCount = ownVideoCount(contents, unlisted, counts)
	return answer
}

// unlistedFolders are the folders contents holds that a scan of it reads but its listing leaves out:
// a hidden folder, or one whose name is not UTF-8, in no folder a scan skips. A link is none.
func unlistedFolders(contents confine.FolderContents) []string {
	var unlisted []string
	for _, entry := range contents.Entries {
		if entry.IsDir() && !videofile.IsSkippedFolder(entry.Name()) &&
			!slices.Contains(contents.Folders, entry.Name()) {
			unlisted = append(unlisted, entry.Name())
		}
	}
	return unlisted
}

// ownVideoCount is how many videos the folder read as contents holds, as a scan of it would read
// them: its own video files and its folders' counts, but for a folder a scan skips. Nil when a folder
// of them was not counted.
func ownVideoCount(contents confine.FolderContents, unlisted []string, counts map[string]int64) *int64 {
	var own int64
	for _, entry := range contents.Entries {
		if entry.Type().IsRegular() && videofile.IsVideo(entry.Name()) {
			own++
		}
	}
	for _, folder := range slices.Concat(contents.Folders, unlisted) {
		if videofile.IsSkippedFolder(folder) {
			continue
		}
		count, isCounted := counts[folder]
		if !isCounted {
			return nil
		}
		own += count
	}
	return &own
}

// folderCountBudget is how long a listing's counts of its folders' videos may take, all of them
// together: an admin choosing a folder waits on the listing, so a folder not counted within it is
// left uncounted rather than holding the listing up (D539 §7).
const folderCountBudget = 300 * time.Millisecond

// countFolders counts the videos in each of folders, folders in the folder at relative inside root,
// in their order, within folderCountBudget by the server's countClock: each through the disk gate,
// so a share that has gone away stops the counting, never the listing. A folder whose count failed,
// or did not end within the budget, has none, nor has any folder after the budget ran out: no count
// is ever a part of one. Nil when none was counted.
func (server *Server) countFolders(
	ctx context.Context, path string, root *confine.MediaRoot, relative string, folders []string,
) map[string]int64 {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	budget := server.countClock.NewTimer(folderCountBudget)
	defer budget.Stop()
	guard.GoCall(func() error {
		select {
		case <-budget.C():
			cancel()
		case <-ctx.Done():
		}
		return nil
	}, func(error) {})
	var counts map[string]int64
	for _, folder := range folders {
		folderRelative := pathpkg.Join(relative, folder)
		count := func() (int64, error) { return server.countVideos(ctx, root, folderRelative) }
		var videoCount int64
		var err error
		if server.disks == nil {
			videoCount, err = count()
		} else {
			operation := diskwatch.Operation{
				Root: root.Path(), Path: pathpkg.Join(path, folder), Window: server.openWindow,
			}
			videoCount, err = diskwatch.Run(ctx, server.disks, operation, count, func(int64) {})
		}
		if ctx.Err() != nil {
			break
		}
		if err == nil {
			if counts == nil {
				counts = make(map[string]int64, len(folders))
			}
			counts[folder] = videoCount
		}
	}
	return counts
}

// countVideosIn counts the videos in the folder at relative inside root and in every folder below it,
// as a scan of it would read them (videofile): a file a scan reads as a video, in no folder a scan
// skips. A link is not followed, to a file or a folder, so a count may be short of a scan's, which
// follows one that stays inside the roots, but never counts a video twice. It stops with ctx's error
// once ctx ends.
func countVideosIn(ctx context.Context, root *confine.MediaRoot, relative string) (int64, error) {
	var count int64
	var countBelow func(below string) error
	countBelow = func(below string) error {
		if err := ctx.Err(); err != nil {
			return fmt.Errorf("count the videos in %s: %w", relative, err)
		}
		entries, err := root.ReadDir(pathpkg.Join(relative, below))
		if err != nil {
			return err
		}
		for _, entry := range entries {
			name := pathpkg.Join(below, entry.Name())
			switch {
			case entry.IsDir() && !videofile.IsSkippedFolder(name):
				if err := countBelow(name); err != nil {
					return err
				}
			case entry.Type().IsRegular() && videofile.IsVideo(entry.Name()):
				count++
			}
		}
		return nil
	}
	if err := countBelow("."); err != nil {
		return 0, err
	}
	return count, nil
}

// foldersRequestOf is the request a listing's query says, nodeproto.FoldersRequest.Target's inverse:
// files left out and counts made where the query does not say, as a core of an older protocol asks.
func foldersRequestOf(query url.Values) (nodeproto.FoldersRequest, error) {
	includesFiles, err := queryBool(query, nodeproto.QueryIncludesFiles, false)
	if err != nil {
		return nodeproto.FoldersRequest{}, err
	}
	includesCounts, err := queryBool(query, nodeproto.QueryIncludesCounts, true)
	if err != nil {
		return nodeproto.FoldersRequest{}, err
	}
	return nodeproto.FoldersRequest{
		Path: query.Get(nodeproto.QueryPath), IncludesFiles: includesFiles, OmitsCounts: !includesCounts,
	}, nil
}

// queryBool is the query's parameter name read as a bool, unsaid when it is absent.
func queryBool(query url.Values, name string, unsaid bool) (bool, error) {
	if !query.Has(name) {
		return unsaid, nil
	}
	value, err := strconv.ParseBool(query.Get(name))
	if err != nil {
		return false, fmt.Errorf("the query's %s is not true or false: %w", name, err)
	}
	return value, nil
}
