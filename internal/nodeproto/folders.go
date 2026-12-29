// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"net/url"
	"strconv"
)

// PathBytesFolders is the node byte socket's route for the folders in a folder: one of its roots, or
// a folder inside one, for an admin choosing a library folder (D359 §2). It is answered outside every
// queue, without a slot or a reader, as a probe is.
const PathBytesFolders = "/bytes/v1/folders"

// QueryPath is the byte socket's query parameter naming a path: a file's, a place's or a folder's.
const QueryPath = "path"

// The listing's query parameters beside its path: whether it lists the folder's files too, and
// whether it counts its folders' videos. Either unsaid is a core of an older protocol's: no files,
// and counts.
const (
	QueryIncludesFiles  = "includesFiles"
	QueryIncludesCounts = "includesCounts"
)

// FolderFilesMost is how many of a folder's files a listing names at most, the first in byte order,
// saying it cut them (FolderListing.IsFilesCut); its folders are never cut (file-picker.md §4).
const FolderFilesMost = 10_000

// FoldersRequest names the folder whose folders are asked for: a clean absolute path, one of the
// node's roots as its hello named it or a folder inside one; and what the listing holds beside them.
type FoldersRequest struct {
	Path string
	// IncludesFiles lists the folder's regular files too.
	IncludesFiles bool
	// OmitsCounts counts no videos: a listing of many folders that shows no counts (file-picker.md §5).
	OmitsCounts bool
}

// Target is the listing's path and query on the byte socket.
func (request FoldersRequest) Target() string {
	query := url.Values{
		QueryPath:           {request.Path},
		QueryIncludesFiles:  {strconv.FormatBool(request.IncludesFiles)},
		QueryIncludesCounts: {strconv.FormatBool(!request.OmitsCounts)},
	}
	return PathBytesFolders + "?" + query.Encode()
}

// FolderFailureKind is the kind of failure a failed listing met, where it is one a person can act
// on, beside State, whose values stay those older clients know (file-picker.md §4).
type FolderFailureKind string

// FolderNotAllowed is a folder the node's user may not read.
const FolderNotAllowed FolderFailureKind = "notAllowed"

// FolderListing is a node's answer to a FoldersRequest. State is a probe's (ProbeState): readable with
// the folders and, asked for, the files, notAnswering when its disk did not answer in the node's
// window or its root holds a reading that has not returned, missing when the folder is not there,
// failed otherwise, a link or a file among them, since a library folder is named by its real path.
type FolderListing struct {
	Path  string     `json:"path"`
	State ProbeState `json:"state"`
	// Folders are the names of the folders in it, in byte order: no link, even to a folder, and no
	// hidden folder, whose name starts with "." (the owner, 2026-10-27), nor one whose name is not
	// UTF-8.
	Folders []string `json:"folders,omitempty"`
	// VideoCounts are how many videos each of the folders holds, by its name, in it and in every
	// folder below it, as a scan of it would read them (D539 §7): counted within a budget for the
	// whole listing, so a folder not counted in time is not here, never a part of its count.
	VideoCounts map[string]int64 `json:"videoCounts,omitempty"`
	// OwnVideoCount is how many videos the folder itself holds, in it and in every folder below it, as
	// a scan of it would read them: absent when any part of it was not counted within the budget.
	OwnVideoCount *int64 `json:"ownVideoCount,omitempty"`
	// Files are the names of its regular files, in byte order, when they were asked for: no link, no
	// hidden file, no socket, pipe or device, no name that is not UTF-8; the first FolderFilesMost.
	Files []string `json:"files,omitempty"`
	// IsFilesCut says Files are the first FolderFilesMost of more.
	IsFilesCut bool `json:"isFilesCut,omitempty"`
	// HiddenCount, LinkCount and UnreadableNameCount are the entries left out of Folders and Files,
	// each counted once (confine.FolderContents): a hidden name, a link, a name not UTF-8.
	HiddenCount         int `json:"hiddenCount,omitempty"`
	LinkCount           int `json:"linkCount,omitempty"`
	UnreadableNameCount int `json:"unreadableNameCount,omitempty"`
	// Failure says why it is not readable, for any state but readable.
	Failure string `json:"failure,omitempty"`
	// FailureKind is the failure's kind, when failed with one a person can act on: FolderNotAllowed.
	FailureKind FolderFailureKind `json:"failureKind,omitempty"`
}
