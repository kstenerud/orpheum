// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

import (
	"net/url"
	"strconv"
)

// PathBytesFolderNames is the node byte socket's route for a page of the paths of the folders in
// its roots, for an admin's folder search, whose text never leaves the client (file-picker.md §6).
// It is answered outside every queue, as a listing is, and keeps nothing between pages but the
// folders' reads, which outlive the page that asked.
const PathBytesFolderNames = "/bytes/v1/folder-names"

// The folder names' query parameters: the last path the page before gave, absent for the first, and
// how many paths a page gives at most.
const (
	QueryCursor = "cursor"
	QueryLimit  = "limit"
)

// FolderNamesMost is how many paths a page gives at most, its limit when the request says none
// (file-picker.md §6).
const FolderNamesMost = 2000

// FolderNamesRequest asks for a page of the folders' paths: those after Cursor, the last path the
// page before gave, or from the start when it is empty; at most Limit of them, FolderNamesMost when
// it is 0.
type FolderNamesRequest struct {
	Cursor string
	Limit  int
}

// Target is the page's path and query on the byte socket.
func (request FolderNamesRequest) Target() string {
	query := url.Values{}
	if request.Cursor != "" {
		query.Set(QueryCursor, request.Cursor)
	}
	if request.Limit > 0 {
		query.Set(QueryLimit, strconv.Itoa(request.Limit))
	}
	if len(query) == 0 {
		return PathBytesFolderNames
	}
	return PathBytesFolderNames + "?" + query.Encode()
}

// FolderNamesPage is a page of the paths of the folders in the node's roots, each root a result
// itself and then its folders depth first, names compared one by one in byte order; no link, no
// hidden folder, no name that is not UTF-8 and no folder a scan skips (file-picker.md §6).
type FolderNamesPage struct {
	Paths []string `json:"paths"`
	// NextCursor is the cursor of the page after: the last path given, or the cursor asked with when
	// it gave none; empty when IsDone.
	NextCursor string `json:"nextCursor,omitempty"`
	// UnreadCount is how many folders this page could not read below, a stalled disk's among them,
	// each counted on one page alone; not to be counted from a page that IsWaiting.
	UnreadCount int `json:"unreadCount"`
	// IsDone says every root has been walked: there is no page after.
	IsDone bool `json:"isDone"`
	// IsWaiting says the page got no further because a folder's read is still running: it gives no
	// path, and its cursor is the one asked with, to be asked again at once.
	IsWaiting bool `json:"isWaiting"`
}
