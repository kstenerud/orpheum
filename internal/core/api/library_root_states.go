// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"strings"

	"github.com/kstenerud/orpheum/internal/core/library"
)

// RootWaitingBody is a folder's removals that wait for the admin (D208 §3, D277 §2): since when, how
// many files the scan would remove and the first of them; why is the root's WithheldReason.
type RootWaitingBody struct {
	// WaitingAtMs is when the scan that waits started, in Unix milliseconds.
	WaitingAtMs int64 `json:"waitingAtMs"`
	FileCount   int   `doc:"How many files the scan would remove" json:"fileCount"`
	// FirstPaths are the first of them by path, at most scanWithheldRemovalsNamed.
	FirstPaths []string `json:"firstPaths"`
}

// RootOfflineBody is a folder, or a disk mounted inside it, that scans have found missing, and since
// when: offline never ends without an admin, who retires one, or a scan that finds it (D41, D231 §7).
type RootOfflineBody struct {
	MountPath string `doc:"The missing disk's mount point inside the folder; absent when the folder itself is offline" json:"mountPath,omitempty"` //nolint:lll // one struct tag
	// OfflineAtMs is when the first scan that found it missing ran, in Unix milliseconds.
	OfflineAtMs int64 `json:"offlineAtMs"`
}

// UnreadBody is a file or folder a scan could not read, with the platform's account of why
// (D163 §8, D277 §3); the root's NodeUID and NodeGID say whom to make it readable to.
type UnreadBody struct {
	Path string `json:"path"`
	// Code is the scan's error code: permissionDenied, say.
	Code        string          `json:"code"`
	ErrorDetail ErrorDetailBody `json:"errorDetail"`
	// FoundAtMs is when a scan first found it, in Unix milliseconds.
	FoundAtMs int64 `json:"foundAtMs"`
}

// rootKey names a library's folder on a node.
type rootKey struct {
	libraryID int64
	nodeName  string
	rootPath  string
}

// libraryNode names a library's folders on one node.
type libraryNode struct {
	libraryID int64
	nodeName  string
}

// rootStates is what waits for the admin in each library's folders, read once for GET /libraries
// (D832 §4–5): the removals held back, what is offline and what could not be read.
type rootStates struct {
	waiting map[rootKey]*RootWaitingBody
	offline map[rootKey][]RootOfflineBody
	unread  map[libraryNode][]UnreadBody
}

// readRootStates reads what waits for the admin in every library's folders.
func (server *Server) readRootStates(ctx context.Context, dependencies *Dependencies) (rootStates, error) {
	states := rootStates{
		waiting: map[rootKey]*RootWaitingBody{}, offline: map[rootKey][]RootOfflineBody{},
		unread: map[libraryNode][]UnreadBody{},
	}
	waiting, err := dependencies.Libraries.Waiting(ctx)
	if err != nil {
		return states, server.libraryError(ctx, "list what waits for the admin", err)
	}
	for _, root := range waiting {
		states.waiting[rootKey{root.LibraryID, root.NodeName, root.RootPath}] = &RootWaitingBody{
			WaitingAtMs: root.Since.UnixMilli(), FileCount: root.FileCount, FirstPaths: root.FirstPaths,
		}
	}
	offline, err := dependencies.Libraries.Offline(ctx)
	if err != nil {
		return states, server.libraryError(ctx, "list what is offline", err)
	}
	for _, missing := range offline {
		key := rootKey{missing.LibraryID, missing.NodeName, missing.RootPath}
		states.offline[key] = append(states.offline[key],
			RootOfflineBody{MountPath: missing.MountPath, OfflineAtMs: missing.Since.UnixMilli()})
	}
	unread, err := dependencies.Libraries.UnreadPaths(ctx)
	if err != nil {
		return states, server.libraryError(ctx, "list what could not be read", err)
	}
	for _, path := range unread {
		key := libraryNode{path.LibraryID, path.NodeName}
		states.unread[key] = append(states.unread[key], unreadBodyOf(path))
	}
	return states, nil
}

// unreadBodyOf is a path a scan could not read, as the API says it.
func unreadBodyOf(path library.UnreadPath) UnreadBody {
	detail := path.Detail
	return UnreadBody{
		Path: path.Path, Code: path.Code, FoundAtMs: path.Since.UnixMilli(),
		ErrorDetail: ErrorDetailBody{
			Text: detail.Text, OwnerUID: detail.OwnerUID, GroupGID: detail.GroupGID, ModeText: detail.ModeText,
			OccurrenceCount: detail.OccurrenceCount,
		},
	}
}

// fill puts into a library's roots what waits for the admin in each, and its node's uid and gid
// where the node has said them. A path not read goes to the folder holding it, the longest of them
// where folders nest, or else to the library's first folder on its node.
func (states rootStates) fill(dependencies *Dependencies, libraryID int64, roots []RootBody) {
	for index := range roots {
		root := &roots[index]
		key := rootKey{libraryID, root.NodeName, root.RootPath}
		root.Waiting = states.waiting[key]
		root.Offline = states.offline[key]
		if facts, found := dependencies.NodeReports.Facts(root.NodeName); found {
			root.NodeUID, root.NodeGID = new(facts.Hello.UID), new(facts.Hello.GID)
		}
	}
	for key, paths := range states.unread {
		if key.libraryID != libraryID {
			continue
		}
		for _, path := range paths {
			if holder := holderOf(roots, key.nodeName, path.Path); holder != nil {
				holder.Unread = append(holder.Unread, path)
			}
		}
	}
}

// holderOf is the root on nodeName that holds path, the longest where they nest; else the first on
// nodeName; nil when the library has none there.
func holderOf(roots []RootBody, nodeName, path string) *RootBody {
	var holder, first *RootBody
	for index := range roots {
		root := &roots[index]
		if root.NodeName != nodeName {
			continue
		}
		if first == nil {
			first = root
		}
		within := path == root.RootPath || strings.HasPrefix(path, strings.TrimSuffix(root.RootPath, "/")+"/")
		if within && (holder == nil || len(root.RootPath) > len(holder.RootPath)) {
			holder = root
		}
	}
	if holder == nil {
		return first
	}
	return holder
}
