// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/identify"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
)

const tagLibraries = "Libraries"

// RootBody is one of a library's roots, and whether its files are available (D208).
type RootBody struct {
	NodeName string `json:"nodeName"`
	RootPath string `json:"rootPath"`
	// LastScanOutcome is the last scan's: complete, partial (it could not read somewhere, held
	// removals back or left files for later, and a follow-up reads the rest, D669 §4), unreadable or
	// withheld; empty before the first.
	LastScanOutcome string `enum:"complete,partial,unreadable,withheld," json:"lastScanOutcome"`
	LastScanAtMs    int64  `json:"lastScanAtMs,omitempty"`
	WithheldReason  string `doc:"Why the last scan's removals wait for an admin" json:"withheldReason,omitempty"`
	// MissingMountPaths are the mount points inside the root whose disk a scan found missing
	// (D208): each is the path POST /libraries/{id}/mounts/gone takes.
	MissingMountPaths []string `doc:"Mount points inside the root whose disk a scan found missing; each is what POST /libraries/{id}/mounts/gone takes (D208)" json:"missingMountPaths"` //nolint:lll // one struct tag
	// Scan is the root's scan in progress, absent when none is (D236 §2).
	Scan *RootScanBody `json:"scan,omitempty"`
	// Watch is whether the root's node watches it for changes, absent until the node has said
	// (D272 §9).
	Watch *RootWatchBody `json:"watch,omitempty"`
	// IsNotGivenToNode is a folder its node was not given: no root the node names holds it, so it is
	// not scanned until one does (D241 §2).
	IsNotGivenToNode bool `doc:"Whether the folder's node was not given it: no root the node names holds it, so it is not scanned until one does (D241 §2)" json:"isNotGivenToNode,omitempty"` //nolint:lll // one struct tag
	// Waiting is the removals its last scan holds back for the admin, absent when none wait; Offline
	// the folder and disks inside it scans found missing, the longest offline first; Unread what its
	// scans could not read (D277, D832 §4–5).
	Waiting *RootWaitingBody  `json:"waiting,omitempty"`
	Offline []RootOfflineBody `json:"offline,omitempty"`
	Unread  []UnreadBody      `json:"unread,omitempty"`
	// NodeUID and NodeGID are the account its node reads as, absent until the node has said: whom to
	// make an unread file readable to.
	NodeUID *int `json:"nodeUid,omitempty"`
	NodeGID *int `json:"nodeGid,omitempty"`
}

// RootWatchBody is whether a node watches a root's folders for changes, and when it does not, why;
// the node's own words for why are its log's (D671 §11).
type RootWatchBody struct {
	IsWatching bool `json:"isWatching"`
	// Cause is why the root is not watched, empty while it is: the node's cause, or, of a watched
	// library's folder its node has said nothing of, the core's: nodeNotConnected, nodeHasNotSaid.
	Cause string `enum:"networkFilesystem,watchLimit,unavailable,unreadable,nodeNotConnected,nodeHasNotSaid," json:"cause"` //nolint:lll // one struct tag
	// FolderAbove is, of a root watched by the watch of another library's folder above it, that folder.
	FolderAbove *WatchFolderAboveBody `json:"folderAbove,omitempty"`
}

// WatchFolderAboveBody is another library's folder above a root, whose watch covers it (D671 §11).
type WatchFolderAboveBody struct {
	RootPath    string `json:"rootPath"`
	LibraryName string `json:"libraryName"`
}

// RootScanBody is how far a root's scan in progress is (D236 §2): listing the root, then reading
// the files it found new or changed; and whether one more runs after it, asked for meanwhile
// (D236 §3).
type RootScanBody struct {
	IsListed            bool  `doc:"Whether the root's listing is in; before it, the scan is listing" json:"isListed"`
	ListedCount         int64 `doc:"The files the listing found" json:"listedCount"`
	ToExamineCount      int64 `doc:"Of them, those new or changed, to read" json:"toExamineCount"`
	ExaminedCount       int64 `doc:"Of those, read" json:"examinedCount"`
	IsAnotherScanQueued bool  `doc:"Whether one more scan runs after this one" json:"isAnotherScanQueued"`
}

// LibraryBody is a library: its three answers (D184), and for an admin its roots and its files
// counted by filing.
type LibraryBody struct {
	ID                 int64            `json:"id"`
	Name               string           `json:"name"`
	Kind               string           `enum:"film,series,other" json:"kind"`
	MetadataSource     string           `enum:"nfoThenTmdb,tmdb,nfo" json:"metadataSource"`
	ChangeDetection    string           `enum:"watch,interval,manual" json:"changeDetection"`
	CheckEveryHours    int64            `doc:"Hours between checks, kept whatever changeDetection is; used for interval (D541)" json:"checkEveryHours"` //nolint:lll // one struct tag
	IsWritable         bool             `json:"isWritable"`
	CreatedAtMs        int64            `json:"createdAtMs"`
	TitleCount         *int64           `doc:"How many films, series and other videos it holds, as its page lists them: only when asked (titleCounts, D723 §5)" json:"titleCount,omitempty"` //nolint:lll // one struct tag
	Roots              []RootBody       `json:"roots,omitempty"`
	FileCountsByFiling map[string]int64 `doc:"Live files by filing (D163)" json:"fileCountsByFiling,omitempty"`
	// Rescan is, for an admin, how far its rescans in progress are; absent when none is (D357 §5).
	Rescan *LibraryRescanBody `json:"rescan,omitempty"`
}

// LibrariesOutput lists libraries.
type LibrariesOutput struct {
	Body struct {
		Libraries []LibraryBody `json:"libraries"`
	}
}

// CreateLibraryInput is a new library: the three questions answered (D184), and its folders, each a
// root its node configured or a folder inside one (D107, D359): as folders, on one node or several
// (file-picker.md §7), or as the roots of one node by nodeName and rootPaths. One form, never both.
type CreateLibraryInput struct {
	AuthorizationHeader
	Body struct {
		Name string `json:"name"            minLength:"1"`
		// Kind: films, series, both, or other videos, neither films nor series, never identified
		// online (D349).
		Kind string `enum:"film,series,other" json:"kind"`
		// MetadataSource: NFO files where present, TMDB for the rest; TMDB only; NFO files only. Asked
		// of every kind but other, which takes NFO files only and is not asked (D184, D349).
		MetadataSource  string                 `enum:"nfoThenTmdb,tmdb,nfo" json:"metadataSource,omitempty" required:"false"` //nolint:lll // one struct tag
		ChangeDetection string                 `enum:"watch,interval,manual" json:"changeDetection"`
		CheckEveryHours *int64                 `doc:"Hours between checks, 1 to 168 (a week), kept whatever changeDetection is and used for interval; absent, newLibraryDefaultScanEveryHours (D541)" json:"checkEveryHours,omitempty" maximum:"168" minimum:"1"` //nolint:lll // one struct tag
		IsWritable      bool                   `doc:"May the server write beside the media" json:"isWritable"`
		Folders         []NewLibraryFolderBody `doc:"The library's folders, each on its node (file-picker.md §7); absent where nodeName and rootPaths are given" json:"folders,omitempty" minItems:"1" required:"false"` //nolint:lll // one struct tag
		NodeName        string                 `doc:"The node's configured name, with rootPaths; absent where folders are given" json:"nodeName,omitempty" required:"false"`                                             //nolint:lll // one struct tag
		RootPaths       []string               `doc:"The node's configured roots, or folders inside them (D359), with nodeName; absent where folders are given" json:"rootPaths,omitempty" required:"false"`             //nolint:lll // one struct tag
	}
}

// NewLibraryFolderBody is one folder of a new library: its node's configured name and its path there.
type NewLibraryFolderBody struct {
	NodeName string `doc:"The node's configured name" json:"nodeName" minLength:"1"`
	Path     string `doc:"A root the node configured, or a folder inside one (D359)" json:"path" minLength:"1"`
}

// CreatedOutput names what was created.
type CreatedOutput struct {
	Body struct {
		ID int64 `json:"id"`
	}
}

// ChangeDetectionInput chooses again how a library notices changes (D184).
type ChangeDetectionInput struct {
	AuthorizationHeader
	ID   int64 `path:"id"`
	Body struct {
		ChangeDetection string `enum:"watch,interval,manual" json:"changeDetection"`
		CheckEveryHours *int64 `doc:"Hours between checks, 1 to 168 (a week), kept whatever changeDetection is and used for interval; absent, those the library has (D541)" json:"checkEveryHours,omitempty" maximum:"168" minimum:"1"` //nolint:lll // one struct tag
	}
}

// LibraryInput names one library.
type LibraryInput struct {
	AuthorizationHeader
	ID int64 `path:"id"`
}

// ScanOutput says how many roots were asked to scan, and how many were not, their node not given them.
type ScanOutput struct {
	Body struct {
		// AskedRootCount is how many roots' nodes were asked; a root whose node is away scans on
		// its return.
		AskedRootCount int `json:"askedRootCount"`
		// NotGivenRootCount is how many of the library's folders were not asked, their node not given
		// them (RootBody.IsNotGivenToNode), so it could only refuse them.
		NotGivenRootCount int `doc:"How many of the library's folders were not scanned, their media node not given them" json:"notGivenRootCount"` //nolint:lll // one struct tag
	}
}

// RootActionInput names a root, or a mount point inside one, of a library, by node and path.
type RootActionInput struct {
	AuthorizationHeader
	ID   int64 `path:"id"`
	Body struct {
		NodeName string `doc:"The node's configured name" json:"nodeName" minLength:"1"`
		Path     string `doc:"For removals, the root's path; for a disk gone, the mount point's, one of its root's missingMountPaths" json:"path" minLength:"1"` //nolint:lll // one struct tag
	}
}

// RescanOutput says whether the root was asked to scan now.
type RescanOutput struct {
	Body struct {
		// IsScanning is false when the root's node is away; the approval waits for its next scan.
		IsScanning bool `json:"isScanning"`
	}
}

// RetireNodeInput names a node an admin retires, by its name in the path (D416 §7).
type RetireNodeInput struct {
	AuthorizationHeader
	Name string `doc:"The node's configured name" minLength:"1" path:"name"`
}

// RetiredOutput says what a retire took out of the library (D231 §7).
type RetiredOutput struct {
	Body struct {
		// TombstonedFileCount is how many live files became tombstones, their history kept.
		TombstonedFileCount int `json:"tombstonedFileCount"`
		// UncoveredFileCount is how many live files no library covers any more: kept with what was
		// learned and watched, for a library over their folder to find again (D363 §10).
		UncoveredFileCount int `json:"uncoveredFileCount"`
		// CancelledJobCount is how many queued, waiting or running jobs of theirs were cancelled.
		CancelledJobCount int `json:"cancelledJobCount"`
	}
}

func retiredOutput(retired library.Retired) *RetiredOutput {
	output := &RetiredOutput{}
	output.Body.TombstonedFileCount = retired.TombstonedFileCount
	output.Body.UncoveredFileCount = retired.UncoveredFileCount
	output.Body.CancelledJobCount = retired.CancelledJobCount
	return output
}

// FilesInput pages through what the scanner saw.
type FilesInput struct {
	AuthorizationHeader
	Filing  string `enum:"listed,extra,attached,skipped,errored,unidentified," query:"filing"`
	Library int64  `doc:"One library's files alone; absent for every library's" minimum:"0" query:"library"`
	Cursor  string `doc:"From the previous page's nextCursor" query:"cursor"`
	Limit   int64  `maximum:"500" minimum:"1" query:"limit" required:"true"`
}

// ErrorDetailBody is why the node could not read a file, as the platform said it (D163).
type ErrorDetailBody struct {
	Text            string `doc:"The platform's words"                        json:"text"`
	OwnerUID        int    `json:"ownerUid"`
	GroupGID        int    `json:"groupGid"`
	ModeText        string `doc:"The file's mode, as ls shows it: -rw-------" json:"modeText"`
	OccurrenceCount int    `doc:"How often the node met it"                   json:"occurrenceCount"`
}

// FileBody is one file as the scanner saw it (D163).
type FileBody struct {
	ID            int64            `json:"id"`
	LibraryID     int64            `json:"libraryId"`
	Path          string           `json:"path"`
	Filing        string           `json:"filing"`
	FilingReason  *string          `json:"filingReason,omitempty"`
	ErrorDetail   *ErrorDetailBody `json:"errorDetail,omitempty"`
	SizeBytes     *int64           `json:"sizeBytes,omitempty"`
	FirstSeenAtMs int64            `json:"firstSeenAtMs"`
	LastSeenAtMs  int64            `json:"lastSeenAtMs"`
}

// FilesOutput is one page of files.
type FilesOutput struct {
	Body struct {
		Files      []FileBody `json:"files"`
		NextCursor string     `doc:"The next page's cursor; absent on the last" json:"nextCursor,omitempty"`
	}
}

func (server *Server) registerLibraries() {
	tags := []string{tagLibraries}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "createLibrary", Method: http.MethodPost, Path: "/libraries", DefaultStatus: http.StatusCreated,
		Summary: "Create a library over folders on its nodes, and scan them", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.createLibrary)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listNodes", Method: http.MethodGet, Path: "/nodes",
		Summary: "The nodes, and the roots each connected one configured, for a new library", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.listNodes)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listLibraries", Method: http.MethodGet, Path: "/libraries",
		Summary: "The libraries; an admin also sees their roots and files by filing", Tags: tags,
		Extensions: callableBy(capabilityBrowse),
	}, server.listLibraries)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setLibraryChangeDetection", Method: http.MethodPut, Path: "/libraries/{id}/change-detection",
		Summary: "Choose again how a library notices changes: watching, checking every so many hours, or when asked",
		Tags:    tags, DefaultStatus: http.StatusNoContent,
		Extensions: callableBy(capabilityAdmin),
	}, server.setLibraryChangeDetection)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "scanLibrary", Method: http.MethodPost, Path: "/libraries/{id}/scan",
		DefaultStatus: http.StatusAccepted, Summary: "Ask a library's nodes to scan it", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.scanLibrary)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listFiles", Method: http.MethodGet, Path: "/files",
		Summary: "What the scanner saw: every file with its filing and reason (D163)", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.listFiles)
	server.registerLibraryRetirements(tags)
	server.registerRescans()
	server.registerLibraryFolders()
	server.registerFolderLikeness()
	server.registerFolderNames()
	server.registerRepoints()
	server.registerLibraryGive()
	server.registerLibraryChangePreviews()
}

// registerLibraryRetirements registers what removes or moves a library's roots, files and nodes.
func (server *Server) registerLibraryRetirements(tags []string) {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "approveLibraryRemovals", Method: http.MethodPost, Path: "/libraries/{id}/roots/removals",
		DefaultStatus: http.StatusAccepted, Tags: tags,
		Summary:    "Approve a root's withheld removals; its next scan removes what it does not see (D208)",
		Extensions: callableBy(capabilityAdmin),
	}, server.approveLibraryRemovals)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "markLibraryMountGone", Method: http.MethodPost, Path: "/libraries/{id}/roots/mount-gone",
		DefaultStatus: http.StatusAccepted, Tags: tags,
		Summary:    "Say a disk missing from a mount point in a root is gone; its files are removed (D208)",
		Extensions: callableBy(capabilityAdmin),
	}, server.markLibraryMountGone)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "retireLibraryRoot", Method: http.MethodPost, Path: "/libraries/{id}/roots/retire", Tags: tags,
		Summary:    "Retire a root for good: its files become tombstones and their work is cancelled (D231 §7)",
		Extensions: callableBy(capabilityAdmin),
	}, server.retireLibraryRoot)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "retireFile", Method: http.MethodPost, Path: "/files/{id}/retire", Tags: tags,
		Summary:    "Retire one file that cannot be read now: it becomes a tombstone, its history kept (D241 §5)",
		Extensions: callableBy(capabilityAdmin),
	}, server.retireFile)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "removeLibrary", Method: http.MethodDelete, Path: "/libraries/{id}", Tags: tags,
		Summary:    "Delete a library: its titles are hidden with their history, its work cancelled (D231 §7)",
		Extensions: callableBy(capabilityAdmin),
	}, server.removeLibrary)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "retireNode", Method: http.MethodPost, Path: "/nodes/{name}/retire", Tags: tags,
		Summary:    "Retire a node for good: its roots are retired and its work is cancelled (D231 §7)",
		Extensions: callableBy(capabilityAdmin),
	}, server.retireNode)
}

func (server *Server) createLibrary(ctx context.Context, input *CreateLibraryInput) (*CreatedOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	request, err := createRequestOf(input)
	if err != nil {
		return nil, err
	}
	id, err := dependencies.Libraries.Create(ctx, request)
	if err != nil {
		return nil, server.createLibraryError(ctx, input, "create a library", err)
	}
	output := &CreatedOutput{}
	output.Body.ID = id
	return output, nil
}

// createRequestOf is the library a create asks for, as the library service takes it.
func createRequestOf(input *CreateLibraryInput) (library.CreateRequest, error) {
	body := input.Body
	body.Kind = keptKind(body.Kind)
	metadataSource, err := metadataSourceOf(body.Kind, keptValue(body.MetadataSource))
	if err != nil {
		return library.CreateRequest{}, err
	}
	asked, err := askedFoldersOf(input)
	if err != nil {
		return library.CreateRequest{}, err
	}
	return library.CreateRequest{
		Asked: asked, NewLibrary: library.NewLibrary{
			Name: body.Name, Kind: body.Kind, MetadataSource: metadataSource,
			ChangeDetection: body.ChangeDetection, CheckEveryHours: body.CheckEveryHours, IsWritable: body.IsWritable,
		},
	}, nil
}

// askedFoldersOf are the folders a create asks for, in either of its forms: folders, or one node's
// rootPaths. Both forms, or neither, are refused at body.folders (file-picker.md §7).
func askedFoldersOf(input *CreateLibraryInput) ([]library.AskedFolder, error) {
	body := input.Body
	isOneNode := body.NodeName != "" || len(body.RootPaths) > 0
	switch {
	case isOneNode == (len(body.Folders) > 0):
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.folders",
			"give the library's folders, or one node's nodeName and rootPaths, not both")
	case len(body.Folders) > 0:
		asked := make([]library.AskedFolder, 0, len(body.Folders))
		for _, folder := range body.Folders {
			asked = append(asked, library.AskedFolder{NodeName: folder.NodeName, Path: folder.Path})
		}
		return asked, nil
	case body.NodeName == "":
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.nodeName",
			"nodeName names the node whose rootPaths are given")
	case len(body.RootPaths) == 0:
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.rootPaths",
			"rootPaths are the folders of the node nodeName names")
	}
	asked := make([]library.AskedFolder, 0, len(body.RootPaths))
	for _, path := range body.RootPaths {
		asked = append(asked, library.AskedFolder{NodeName: body.NodeName, Path: path})
	}
	return asked, nil
}

// createLibraryError is the refusal of a create, or of its preview: a folder refused is named by its
// place in folders, body.folders[1].path, and a node not connected there by body.folders[1].nodeName,
// naming it (file-picker.md §7); any other, and a refusal of the rootPaths form, is libraryError's.
func (server *Server) createLibraryError(
	ctx context.Context, input *CreateLibraryInput, action string, err error,
) error {
	refusal, isRefusal := errors.AsType[*library.FolderRefusedError](err)
	if !isRefusal || len(input.Body.Folders) == 0 {
		return server.libraryError(ctx, action, err)
	}
	// The folder's field, after body.folders: "[1].path".
	field := func(name string) string { return fmt.Sprintf("[%d].%s", refusal.Index, name) }
	if errors.Is(err, library.ErrNodeNotConnected) {
		nodeName := input.Body.Folders[refusal.Index].NodeName
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.folders"+field("nodeName"),
			fmt.Sprintf("the node %q is not connected, so its folders are not known", nodeName))
	}
	if errors.Is(err, library.ErrNotANodeRoot) || errors.Is(err, library.ErrFolderTaken) {
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.folders"+field("path"), err.Error())
	}
	return server.libraryError(ctx, action, err)
}

// metadataSourceOf is a new library's metadata source: the one asked of it (D184), or for an other
// library NFO files, as it is never identified online and is not asked (D349).
func metadataSourceOf(kind, asked string) (string, error) {
	switch {
	case kind == library.LibraryKindOther && asked != "" && asked != library.MetadataSourceNFO:
		return "", invalidRequestAt(http.StatusUnprocessableEntity, "body.metadataSource",
			"an other library is never identified online: it takes NFO files only")
	case kind == library.LibraryKindOther:
		return library.MetadataSourceNFO, nil
	case asked == "":
		return "", invalidRequestAt(http.StatusUnprocessableEntity, "body.metadataSource",
			"metadataSource is asked of every library but an other one (D184)")
	}
	return asked, nil
}

// NodeBody is one node, and the roots it configured when it is connected (D107), with the user it
// reads them as (file-picker.md §4). What else it says about itself is This machine's (D225).
type NodeBody struct {
	Name        string         `json:"name"`
	IsConnected bool           `doc:"Whether it is connected now: polling for its commands, or heard within nodeSilentAfterSeconds" json:"isConnected"` //nolint:lll // one struct tag
	RootPaths   []string       `doc:"Its configured roots; empty while it is not connected" json:"rootPaths"`
	Roots       []NodeRootBody `doc:"Every root it configured, those it opened and then those it could not, as its hello named them; empty while it is not connected" json:"roots"` //nolint:lll // one struct tag
	UID         *int           `doc:"The user id it reads its roots as; absent while it is not connected" json:"uid,omitempty"`                                                     //nolint:lll // one struct tag
	GID         *int           `doc:"The group id it reads its roots as; absent while it is not connected" json:"gid,omitempty"`                                                    //nolint:lll // one struct tag
}

// NodeRootBody is one root a node configured, and whether it opened it.
type NodeRootBody struct {
	Path     string `json:"path"`
	IsOpen   bool   `doc:"Whether the node opened it when it started; one that did not, a disk not mounted among them, lists nothing until the node starts again" json:"isOpen"` //nolint:lll // one struct tag
	IsSystem bool   `doc:"Whether it is the node's system folder, which the server's system videos are made into (D435 §4)" json:"isSystem"`                                     //nolint:lll // one struct tag
}

// NodesOutput is every enrolled node.
type NodesOutput struct {
	Body struct {
		Nodes []NodeBody `json:"nodes"`
	}
}

func (server *Server) listNodes(ctx context.Context, input *AuthorizationHeader) (*NodesOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	nodes, err := dependencies.Libraries.NodeRoots(ctx)
	if err != nil {
		return nil, server.libraryError(ctx, "list nodes", err)
	}
	output := &NodesOutput{}
	output.Body.Nodes = make([]NodeBody, 0, len(nodes))
	for _, node := range nodes {
		body := NodeBody{Name: node.Name, IsConnected: node.IsConnected, RootPaths: node.Roots, Roots: []NodeRootBody{}}
		if facts, isFound := dependencies.NodeReports.Facts(node.Name); node.IsConnected && isFound {
			body.Roots, body.UID, body.GID = nodeRootsOf(facts.Hello), &facts.Hello.UID, &facts.Hello.GID
		}
		output.Body.Nodes = append(output.Body.Nodes, body)
	}
	return output, nil
}

// nodeRootsOf are the roots a node's hello named: those it opened, and then those it could not.
func nodeRootsOf(hello nodeproto.Hello) []NodeRootBody {
	roots := make([]NodeRootBody, 0, len(hello.RootPaths)+len(hello.UnopenedRootPaths))
	for _, path := range hello.RootPaths {
		roots = append(roots, NodeRootBody{Path: path, IsOpen: true, IsSystem: path == hello.SystemFolder})
	}
	for _, path := range hello.UnopenedRootPaths {
		roots = append(roots, NodeRootBody{Path: path, IsSystem: path == hello.SystemFolder})
	}
	return roots
}

// ListLibrariesInput asks for the libraries the person reaches, and, for the admin's Libraries page,
// how many titles each holds.
type ListLibrariesInput struct {
	AuthorizationHeader
	HasTitleCounts bool `doc:"Also how many titles each holds, as the admin's Libraries page shows it: counted for this read alone (D723 §5)" query:"titleCounts"` //nolint:lll // one struct tag
}

func (server *Server) listLibraries(ctx context.Context, input *ListLibrariesInput) (*LibrariesOutput, error) {
	dependencies, principal, err := server.requireBrowsing(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	libraries, err := server.librariesBody(ctx, dependencies, principal, input.HasTitleCounts)
	if err != nil {
		return nil, err
	}
	output := &LibrariesOutput{}
	output.Body.Libraries = libraries
	return output, nil
}

// LibraryReachedBody is a library as the shell's read lists it: what the navigation lists it by,
// and nothing that costs a read of its own (D723 §5).
type LibraryReachedBody struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Kind string `enum:"film,series,other" json:"kind"`
}

// librariesReachedBody is the libraries the person reaches, as the shell's read of /me says them
// (D723 §5): in GET /libraries' order, read in one statement.
func (server *Server) librariesReachedBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) ([]LibraryReachedBody, error) {
	reached, err := dependencies.Libraries.Reached(ctx, principal.Reach)
	if err != nil {
		return nil, server.libraryError(ctx, "list the libraries reached", err)
	}
	libraries := make([]LibraryReachedBody, 0, len(reached))
	for _, each := range reached {
		libraries = append(libraries, LibraryReachedBody{ID: each.ID, Name: each.Name, Kind: saidKind(each.Kind)})
	}
	return libraries, nil
}

// librariesBody is the libraries the person reaches, as GET /libraries says them: their roots and
// scans only where an admin administers, and how many titles each holds only where hasTitleCounts,
// as counting them is three statements a library (D723 §5).
func (server *Server) librariesBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, hasTitleCounts bool,
) ([]LibraryBody, error) {
	summaries, err := dependencies.Libraries.List(ctx, principal.Reach)
	if err != nil {
		return nil, server.libraryError(ctx, "list libraries", err)
	}
	var rescans map[int64]identify.RescanProgress
	var states rootStates
	if server.administersHere(ctx, principal) {
		if rescans, err = dependencies.Rescans.Progress(ctx); err != nil {
			return nil, server.logInternalError(ctx, "list the rescans", err)
		}
		if states, err = server.readRootStates(ctx, dependencies); err != nil {
			return nil, err
		}
	}
	libraries := make([]LibraryBody, 0, len(summaries))
	for _, summary := range summaries {
		body := LibraryBody{
			ID: summary.ID, Name: summary.Name, Kind: saidKind(summary.Kind),
			MetadataSource:  saidValue(summary.MetadataSource),
			ChangeDetection: summary.ChangeDetection,
			CheckEveryHours: library.HoursBetweenChecks(summary.CheckEveryHours),
			IsWritable:      summary.IsWritable == 1,
			CreatedAtMs:     summary.CreatedAtMs,
		}
		if hasTitleCounts {
			count, countErr := dependencies.Browser.CountTitles(ctx, auth.LibrariesOnly(summary.ID))
			if countErr != nil {
				return nil, server.libraryError(ctx, "count a library's titles", countErr)
			}
			body.TitleCount = &count
		}
		// Roots are shown where the admin administers, never from away (the Plex-chain review's T2).
		if server.administersHere(ctx, principal) {
			body.FileCountsByFiling = summary.FileCountByFiling
			body.Rescan = rescanBodyOf(rescans, summary.ID)
			for _, root := range summary.Roots {
				body.Roots = append(body.Roots, RootBody{
					NodeName: root.NodeName, RootPath: root.NodePath,
					LastScanOutcome: root.Outcome(),
					LastScanAtMs:    ptr.ValueOrZero(root.LastScanAtMs),
					WithheldReason:  ptr.ValueOrZero(root.WithheldReason), MissingMountPaths: root.MissingMountPaths,
					Scan: scanBodyOf(root.Scan), Watch: watchBodyOf(root.Watch, root.WatchFolderAbove),
					IsNotGivenToNode: root.IsNotGivenToNode,
				})
			}
			states.fill(dependencies, summary.ID, body.Roots)
		}
		libraries = append(libraries, body)
	}
	return libraries, nil
}

// watchBodyOf is a root's watch as the API says it, or nil before its node has said.
func watchBodyOf(watch *nodeproto.RootWatch, above *library.FolderOfLibrary) *RootWatchBody {
	if watch == nil {
		return nil
	}
	body := &RootWatchBody{IsWatching: watch.IsWatching, Cause: string(watch.Cause)}
	if above != nil {
		body.FolderAbove = &WatchFolderAboveBody{RootPath: above.RootPath, LibraryName: above.LibraryName}
	}
	return body
}

// scanBodyOf is a root's scan in progress as the API says it, or nil for none.
func scanBodyOf(progress *library.ScanProgress) *RootScanBody {
	if progress == nil {
		return nil
	}
	return &RootScanBody{
		IsListed: progress.IsListed, ListedCount: progress.ListedCount, ToExamineCount: progress.ToExamineCount,
		ExaminedCount: progress.ExaminedCount, IsAnotherScanQueued: progress.IsAnotherScanQueued,
	}
}

func (server *Server) scanLibrary(ctx context.Context, input *LibraryInput) (*ScanOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	asked, err := dependencies.Libraries.Scan(ctx, input.ID)
	if err != nil {
		return nil, server.libraryError(ctx, "scan a library", err)
	}
	output := &ScanOutput{}
	output.Body.AskedRootCount = asked.Asked
	output.Body.NotGivenRootCount = asked.NotGiven
	return output, nil
}

func (server *Server) approveLibraryRemovals(ctx context.Context, input *RootActionInput) (*RescanOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	isScanning, err := dependencies.Libraries.ApproveRemovals(ctx, input.ID, input.Body.NodeName, input.Body.Path)
	if err != nil {
		return nil, server.libraryError(ctx, "approve removals", err)
	}
	output := &RescanOutput{}
	output.Body.IsScanning = isScanning
	return output, nil
}

func (server *Server) markLibraryMountGone(ctx context.Context, input *RootActionInput) (*RescanOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	isScanning, err := dependencies.Libraries.ForgetMount(ctx, input.ID, input.Body.NodeName, input.Body.Path)
	if err != nil {
		return nil, server.libraryError(ctx, "forget a mount", err)
	}
	output := &RescanOutput{}
	output.Body.IsScanning = isScanning
	return output, nil
}

func (server *Server) retireLibraryRoot(ctx context.Context, input *RootActionInput) (*RetiredOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	retired, err := dependencies.Libraries.RetireRoot(ctx, input.ID, input.Body.NodeName, input.Body.Path)
	if err != nil {
		return nil, server.libraryError(ctx, "retire a root", err)
	}
	return retiredOutput(retired), nil
}

func (server *Server) retireFile(ctx context.Context, input *ItemInput) (*RetiredOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	retired, err := dependencies.Libraries.RetireFile(ctx, input.ID)
	if err != nil {
		return nil, server.libraryError(ctx, "retire a file", err)
	}
	return retiredOutput(retired), nil
}

func (server *Server) setLibraryChangeDetection(ctx context.Context, input *ChangeDetectionInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	body := input.Body
	err = dependencies.Libraries.SetChangeDetection(ctx, input.ID, body.ChangeDetection, body.CheckEveryHours)
	if err != nil {
		return nil, server.libraryError(ctx, "set a library's change detection", err)
	}
	return &struct{}{}, nil
}

func (server *Server) removeLibrary(ctx context.Context, input *LibraryInput) (*RetiredOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	retired, err := dependencies.Libraries.Delete(ctx, input.ID)
	if err != nil {
		return nil, server.libraryError(ctx, "delete a library", err)
	}
	return retiredOutput(retired), nil
}

func (server *Server) retireNode(ctx context.Context, input *RetireNodeInput) (*RetiredOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	retired, err := dependencies.Libraries.RetireNode(ctx, input.Name)
	if err != nil {
		return nil, server.libraryError(ctx, "retire a node", err)
	}
	return retiredOutput(retired), nil
}

func (server *Server) listFiles(ctx context.Context, input *FilesInput) (*FilesOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	query := library.FilesQuery{Cursor: input.Cursor, Limit: input.Limit}
	if input.Library != 0 {
		query.LibraryID = &input.Library
	}
	if input.Filing != "" {
		query.Filing = &input.Filing
	}
	page, err := dependencies.Libraries.Files(ctx, query)
	if err != nil {
		return nil, server.libraryError(ctx, "list files", err)
	}
	output := &FilesOutput{}
	output.Body.Files = make([]FileBody, 0, len(page.Files))
	output.Body.NextCursor = page.NextCursor
	for _, row := range page.Files {
		file := FileBody{
			ID: row.ID, LibraryID: row.LibraryID, Path: row.Path, Filing: row.Filing,
			FilingReason: row.FilingReason, SizeBytes: row.SizeBytes,
			FirstSeenAtMs: row.FirstSeenAtMs, LastSeenAtMs: row.LastSeenAtMs,
		}
		if row.ErrorDetailJSON != nil {
			detail, err := library.DecodeErrorDetail(*row.ErrorDetailJSON)
			if err != nil {
				return nil, server.libraryError(ctx, "list files", err)
			}
			file.ErrorDetail = &ErrorDetailBody{
				Text: detail.Text, OwnerUID: detail.OwnerUID, GroupGID: detail.GroupGID, ModeText: detail.ModeText,
				OccurrenceCount: detail.OccurrenceCount,
			}
		}
		output.Body.Files = append(output.Body.Files, file)
	}
	return output, nil
}

// libraryError maps the library package's refusals, an admin's and a browsing person's, to API
// errors. Every handler that calls library answers through it, so a refusal always leaves with
// one code and one message.
func (server *Server) libraryError(ctx context.Context, action string, err error) error {
	switch {
	case errors.Is(err, library.ErrNoItem):
		return newError(http.StatusNotFound, CodeNotFound, "no such title or series")
	case errors.Is(err, library.ErrBadCursor):
		return errBadCursor()
	case errors.Is(err, library.ErrNoLibrary):
		return newError(http.StatusNotFound, CodeNotFound, "no such library")
	case errors.Is(err, library.ErrNoNode):
		return newError(http.StatusNotFound, CodeNotFound, "no such node")
	case errors.Is(err, library.ErrNameTaken):
		return newError(http.StatusConflict, CodeConflict, "a library with that name already exists")
	case errors.Is(err, library.ErrNodeNotConnected):
		return newError(http.StatusServiceUnavailable, CodeNodeSilent,
			"the node has not connected since the server started, so its roots are not known")
	case errors.Is(err, library.ErrNotANodeRoot), errors.Is(err, library.ErrRootCovered),
		errors.Is(err, library.ErrFolderTaken): // a new library's
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.rootPaths", err.Error())
	case errors.Is(err, library.ErrNoSuchRoot): // a root's answer names it by path
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.path", err.Error())
	case errors.Is(err, library.ErrNothingWithheld), errors.Is(err, library.ErrMountNotMissing),
		errors.Is(err, library.ErrFileReadable):
		return newError(http.StatusConflict, CodeConflict, err.Error())
	case errors.Is(err, library.ErrNoFile):
		return newError(http.StatusNotFound, CodeNotFound, "no such file")
	case errors.Is(err, library.ErrNoSuchSort): // recorded and fileName are other videos' alone
		return invalidRequestAt(http.StatusUnprocessableEntity, "query.sort", err.Error())
	}
	return server.logInternalError(ctx, action, err)
}
