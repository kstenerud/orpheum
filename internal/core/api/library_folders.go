// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// NodeFoldersInput names a folder on a node whose folders, and files where asked, an admin browses:
// one of the node's configured roots, or a folder inside one (D359 §2, file-picker.md §4).
type NodeFoldersInput struct {
	AuthorizationHeader
	Name           string `doc:"The node's configured name" path:"name"`
	Path           string `doc:"One of the node's configured roots, or a folder inside one, by a clean absolute path" minLength:"1" query:"path" required:"true"`                                             //nolint:lll // one struct tag
	IncludesFiles  bool   `doc:"Also the folder's files, after its folders" query:"includesFiles"`                                                                                                            //nolint:lll // one struct tag
	IncludesCounts bool   `default:"true" doc:"Also how many videos each folder holds and the folder itself holds; false counts none, for a list of many folders that shows no count" query:"includesCounts"` //nolint:lll // one struct tag
	// FileKinds and FileExtensions choose which files are listed, with includesFiles (D884 §7).
	FileKinds      []string `doc:"With includesFiles, the kinds of file it lists, comma-separated: video, a file a scan reads as a video by its name. A file is listed when it is of one of the kinds or has one of fileExtension's; neither said lists every file (D884 §7)" enum:"video" query:"fileKind"` //nolint:lll // one struct tag
	FileExtensions []string `doc:"With includesFiles, the extensions of the files it lists beside fileKind's, comma-separated, each without its dot and compared in any case; neither said lists every file (D884 §7)" pattern:"^[^./,]+$" query:"fileExtension"`                                            //nolint:lll // one struct tag
	PageOrWholeInput
}

// NodeFoldersOutput is the folders in a folder on a node, and its files where asked, or why they could
// not be listed. A page lists folders and then files: its cursor says which it ended in.
type NodeFoldersOutput struct {
	Body struct {
		Path string `json:"path"`
		// State: readable, with its folders; notAnswering, its disk or share not answering in time;
		// missing, not there; failed, any other failure, a link in its path among them.
		State   string   `enum:"readable,notAnswering,missing,failed" json:"state"`
		Folders []string `doc:"The names of the folders in it, in byte order: no link and no hidden folder" json:"folders"` //nolint:lll // one struct tag
		// Files follow the folders: a page holds files once the folders are all listed.
		Files      []string `doc:"With includesFiles, the names of the files on this page, after its folders, in byte order: regular files alone, no link, no hidden file, no socket or device; absent when none" json:"files,omitempty"` //nolint:lll // one struct tag
		IsFilesCut bool     `doc:"The node listed only the first of the folder's files, in byte order, for it holds more than it lists; its folders are never cut" json:"isFilesCut"`                                                     //nolint:lll // one struct tag
		// The names the node's user may not use are this page's alone, as VideoCounts are.
		NotAllowedFolders []string          `doc:"Those of this page's folders the node's user may not open and list, as far as the node can tell; listed all the same; absent when none (D884 §5)" json:"notAllowedFolders,omitempty"`                                                                                             //nolint:lll // one struct tag
		NotAllowedFiles   []string          `doc:"Those of this page's files the node's user may not read, as far as the node can tell; listed all the same; absent when none (D884 §5)" json:"notAllowedFiles,omitempty"`                                                                                                          //nolint:lll // one struct tag
		UnlistedFileCount int               `doc:"How many regular files it holds, neither hidden nor a name not UTF-8, that are not listed: files not asked for, of no kind or extension asked, or past the node's cut. No folders, no files and every count 0 is a folder that holds nothing (D884 §6)" json:"unlistedFileCount"` //nolint:lll // one struct tag
		Volume            *FolderVolumeBody `doc:"What the node can tell of a volume at the folder, when readable and it can tell any (D884 §6)" json:"volume,omitempty"`                                                                                                                                                           //nolint:lll // one struct tag
		// The counts are the whole folder's, whichever page.
		HiddenCount         int `doc:"How many hidden entries it holds that are not listed: folders, and files with includesFiles" json:"hiddenCount"`                              //nolint:lll // one struct tag
		LinkCount           int `doc:"How many links it holds, which are never listed" json:"linkCount"`                                                                            //nolint:lll // one struct tag
		UnreadableNameCount int `doc:"How many entries it holds whose names are not UTF-8, which are not listed: folders, and files with includesFiles" json:"unreadableNameCount"` //nolint:lll // one struct tag
		// VideoCounts covers this page's folders alone, so a page's answer stays its own.
		VideoCounts   map[string]int64 `doc:"How many videos each folder on this page holds, by its name, in it and in every folder below it, as a scan of it would read them; a folder the node did not count within its time budget is absent, never a part of its count (D539 §7)" json:"videoCounts,omitempty"` //nolint:lll // one struct tag
		OwnVideoCount *int64           `doc:"How many videos the folder itself holds, in it and in every folder below it, as a scan of it would read them; absent when the node did not count them all within its time budget, or includesCounts is false" json:"ownVideoCount,omitempty"`                          //nolint:lll // one struct tag
		Failure       string           `doc:"Why it could not be listed, in the node's words" json:"failure,omitempty"`
		// FailureKind is a field of its own, so state's enumeration stays closed to older clients.
		FailureKind    string `doc:"Why it failed, where known: notAllowed, the node's user may not read it" enum:"notAllowed" json:"failureKind,omitempty"`                                                 //nolint:lll // one struct tag
		IsStillWaiting bool   `doc:"Not answering because the server stopped waiting on the node, whose listing goes on: asked again, the answer may be there; never for a node gone" json:"isStillWaiting"` //nolint:lll // one struct tag
		NextCursor     string `doc:"The next page's cursor; absent on the last, and when read whole" json:"nextCursor,omitempty"`                                                                            //nolint:lll // one struct tag
	}
}

// FolderVolumeBody is what a node can tell of a volume at a folder (D884 §6, nodeproto.FolderVolume).
type FolderVolumeBody struct {
	IsMountPoint        bool   `doc:"A file system is mounted at the folder, by the node's own mount table; in a container, a folder bound from its host is one, empty or not" json:"isMountPoint"`                                              //nolint:lll // one struct tag
	FileSystem          string `doc:"With isMountPoint, the mounted file system's type: ext4, nfs4 and the like" json:"fileSystem,omitempty"`                                                                                                    //nolint:lll // one struct tag
	UnmountedSource     string `doc:"The volume the node's system table of volumes, /etc/fstab, names for the folder, as it names it, when none is mounted there; a node in a container reads its container's" json:"unmountedSource,omitempty"` //nolint:lll // one struct tag
	UnmountedFileSystem string `doc:"With unmountedSource, the file system type the table names for it" json:"unmountedFileSystem,omitempty"`                                                                                                    //nolint:lll // one struct tag
}

// volumeBodyOf is what the node told of a volume, as the endpoint says it; nil for nil.
func volumeBodyOf(volume *nodeproto.FolderVolume) *FolderVolumeBody {
	if volume == nil {
		return nil
	}
	return &FolderVolumeBody{
		IsMountPoint: volume.IsMountPoint, FileSystem: volume.FileSystem,
		UnmountedSource: volume.UnmountedSource, UnmountedFileSystem: volume.UnmountedFileSystem,
	}
}

// onPage are those of names that are on the page, in the page's order; nil when none.
func onPage(names, page []string) []string {
	if len(names) == 0 {
		return nil
	}
	named := make(map[string]bool, len(names))
	for _, name := range names {
		named[name] = true
	}
	var listed []string
	for _, name := range page {
		if named[name] {
			listed = append(listed, name)
		}
	}
	return listed
}

// AddLibraryRootInput is a folder an admin adds to a library: one of a node's configured roots or a
// folder inside one, which no library covers (D359 §3).
type AddLibraryRootInput struct {
	AuthorizationHeader
	ID   int64 `path:"id"`
	Body struct {
		NodeName string `doc:"The node's configured name" json:"nodeName" minLength:"1"`
		Path     string `doc:"One of the node's configured roots, or a folder inside one" json:"path" minLength:"1"`
	}
}

func (server *Server) registerLibraryFolders() {
	tags := []string{tagLibraries}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getNodeFolders", Method: http.MethodGet, Path: "/nodes/{name}/folders", Tags: tags,
		Summary:    "The folders in a node's root or a folder inside it, to choose a library folder (D359)",
		Extensions: callableBy(capabilityAdmin),
	}, server.getNodeFolders)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "addLibraryRoot", Method: http.MethodPost, Path: "/libraries/{id}/roots", Tags: tags,
		DefaultStatus: http.StatusAccepted,
		Summary:       "Add a folder to a library, and scan it (D359)",
		Extensions:    callableBy(capabilityAdmin),
	}, server.addLibraryRoot)
}

func (server *Server) getNodeFolders(ctx context.Context, input *NodeFoldersInput) (*NodeFoldersOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	listing, err := dependencies.Libraries.Folders(ctx, input.Name, nodeproto.FoldersRequest{
		Path: input.Path, IncludesFiles: input.IncludesFiles, OmitsCounts: !input.IncludesCounts,
		FileKinds: fileKindsOf(input.FileKinds), FileExtensions: input.FileExtensions,
	})
	if errors.Is(err, library.ErrNotANodeRoot) {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "query.path", err.Error())
	}
	if err != nil {
		return nil, server.libraryError(ctx, "list a node's folders", err)
	}
	after, err := decodeFolderCursor(input.Cursor)
	if err != nil {
		return nil, err
	}
	output := &NodeFoldersOutput{}
	body := &output.Body
	body.Path, body.State, body.Failure = listing.Path, string(listing.State), listing.Failure
	body.FailureKind, body.IsStillWaiting = string(listing.FailureKind), listing.IsStillWaiting
	body.IsFilesCut, body.HiddenCount, body.LinkCount = listing.IsFilesCut, listing.HiddenCount, listing.LinkCount
	body.UnreadableNameCount, body.OwnVideoCount = listing.UnreadableNameCount, listing.OwnVideoCount
	body.Folders, body.Files = folderPage(listing.FolderListing, after, input.Limit)
	body.NotAllowedFolders = onPage(listing.NotAllowedFolders, body.Folders)
	body.NotAllowedFiles = onPage(listing.NotAllowedFiles, body.Files)
	body.UnlistedFileCount, body.Volume = listing.UnlistedFileCount, volumeBodyOf(listing.Volume)
	for _, folder := range output.Body.Folders {
		if count, isCounted := listing.VideoCounts[folder]; isCounted {
			if output.Body.VideoCounts == nil {
				output.Body.VideoCounts = map[string]int64{}
			}
			output.Body.VideoCounts[folder] = count
		}
	}
	body.NextCursor = nextCursorOf(len(body.Folders)+len(body.Files), input.Limit, func() string {
		if len(body.Files) > 0 {
			return library.EncodeCursor([]byte(body.Files[len(body.Files)-1]), int64(folderCursorInFiles))
		}
		return library.EncodeCursor([]byte(body.Folders[len(body.Folders)-1]), int64(folderCursorInFolders))
	})
	return output, nil
}

// fileKindsOf are the kinds of file a request names, each one the enumeration allowed, as the node's
// request names them.
func fileKindsOf(kinds []string) []nodeproto.FileKind {
	var named []nodeproto.FileKind
	for _, kind := range kinds {
		named = append(named, nodeproto.FileKind(kind))
	}
	return named
}

// folderCursorIn says which of a folder's listing a page's cursor ended in, its id: the folders, as
// every cursor given before the listing carried files did, or the files after them.
type folderCursorIn int64

const (
	folderCursorInFolders folderCursorIn = 0
	folderCursorInFiles   folderCursorIn = 1
)

// folderCursor is where a page of a folder's listing ended: the name of its last entry, and whether
// that is among the folders or the files. The first page's is empty, in the folders.
type folderCursor struct {
	name string
	in   folderCursorIn
}

// decodeFolderCursor is a folder listing's cursor, or the refusal of one this server did not give.
func decodeFolderCursor(cursor string) (folderCursor, error) {
	name, endedIn, err := decodeCursor(cursor)
	if err != nil {
		return folderCursor{}, err
	}
	if endedIn != int64(folderCursorInFolders) && endedIn != int64(folderCursorInFiles) {
		return folderCursor{}, errBadCursor()
	}
	return folderCursor{name: string(name), in: folderCursorIn(endedIn)}, nil
}

// folderPage is a page of a folder's listing, its folders and then its files, each in byte order: at
// most limit of them all, or all of them when limit is 0 (D475), from after the entry the page before
// ended at.
func folderPage(
	listing nodeproto.FolderListing, after folderCursor, limit int64,
) (pageFolders, pageFiles []string) {
	folders, files := listing.Folders, listing.Files
	if after.in == folderCursorInFiles {
		folders, files = nil, namesAfter(files, after.name)
	} else {
		folders = namesAfter(folders, after.name)
	}
	if limit > 0 && int64(len(folders)) > limit {
		folders = folders[:limit]
	}
	if limit > 0 && int64(len(folders)+len(files)) > limit {
		files = files[:limit-int64(len(folders))]
	}
	if len(files) > 0 {
		pageFiles = append([]string{}, files...)
	}
	return append([]string{}, folders...), pageFiles
}

// namesAfter are the names, which come in byte order, after the one a page ended at, every one when
// after is "".
func namesAfter(names []string, after string) []string {
	if after == "" {
		return names
	}
	start, isFound := slices.BinarySearch(names, after)
	if isFound {
		start++
	}
	return names[start:]
}

func (server *Server) addLibraryRoot(ctx context.Context, input *AddLibraryRootInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	err = dependencies.Libraries.AddRoot(ctx, input.ID, input.Body.NodeName, input.Body.Path)
	if errors.Is(err, library.ErrNotANodeRoot) || errors.Is(err, library.ErrRootCovered) ||
		errors.Is(err, library.ErrFolderTaken) {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.path", err.Error())
	}
	if err != nil {
		return nil, server.libraryError(ctx, "add a folder to a library", err)
	}
	return &struct{}{}, nil
}
