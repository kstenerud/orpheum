// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
)

// FolderInput asks for one folder of a library, of any kind (D539 §7).
type FolderInput struct {
	AuthorizationHeader
	ID     int64  `path:"id"`
	Folder string `doc:"Its path below the library's folders, as a listed folder's path says it; absent for their top" maxLength:"4096" query:"folder"` //nolint:lll // one struct tag
	Sort   string `doc:"The order its videos come in" enum:"recorded,name,fileName,added" query:"sort" required:"true"`
	// A page holds the folder's folders first, then its videos: limit of them in all (D432 §3); with
	// no limit, the whole folder in one answer (D475).
	PageOrWholeInput
	Order string `doc:"The way the sort runs, as GET /titles takes it" enum:"ascending,descending" query:"order"`
}

// LibraryFolderNamesInput asks for a page of Browse's search in a library: its folders' paths after
// the cursor, the last path the page before gave (file-picker.md §12). Its limit is its own, as
// NodeFolderNamesInput's is.
type LibraryFolderNamesInput struct {
	AuthorizationHeader
	ID     int64  `path:"id"`
	Cursor string `doc:"The last path the page before gave, as it gave it; empty for the first page" maxLength:"4096" query:"cursor"` //nolint:lll // one struct tag
	Limit  int    `default:"2000" doc:"The most paths a page gives" maximum:"2000" minimum:"1" query:"limit"`                         //nolint:lll // one struct tag
}

// LibraryFolderNamesOutput is a page of Browse's search in a library.
type LibraryFolderNamesOutput struct {
	Body struct {
		Paths      []string `doc:"The library's folders' paths, as GET /libraries/{id}/folders takes its folder: every folder its folders list, at any depth, depth first, names in byte order one by one; read from the server's database, no disk" json:"paths"` //nolint:lll // one struct tag
		NextCursor string   `doc:"The cursor of the next page: the last path given; absent once done" json:"nextCursor,omitempty"`                                                                                                                                 //nolint:lll // one struct tag
		IsDone     bool     `doc:"Every folder has been given" json:"isDone"`
	}
}

// SubfolderBody is a folder in a folder.
type SubfolderBody struct {
	Name       string `json:"name"`
	Path       string `doc:"What GET /libraries/{id}/folders takes as its folder" json:"path"`
	VideoCount int64  `doc:"How many videos it holds, in the folders inside it too" json:"videoCount"`
}

// FolderVideoBody is a video file directly in a library's folder (D539 §7).
type FolderVideoBody struct {
	FileID int64  `doc:"The file, as POST /playback takes it" json:"fileId"`
	Name   string `doc:"Its file's name" json:"name"`
	// Title is absent for a file filed as no title, which is played by its fileId all the same.
	Title            *FolderVideoTitleBody `doc:"The title it is filed as; absent for none" json:"title,omitempty"`
	DurationMs       int64                 `doc:"Its length, where its probe knows it" json:"durationMs,omitempty"`
	ResumePositionMs int64                 `doc:"Where the person's playback of it starts, as POST /playback's resumePositionMs says it, absent at its start" json:"resumePositionMs,omitempty"` //nolint:lll // one struct tag
}

// FolderVideoTitleBody is the title a folder's video file is filed as, named as a list's entry names
// one.
type FolderVideoTitleBody struct {
	ID   int64  `json:"id"`
	Kind string `enum:"film,episode,extra,other" json:"kind"`
	Name string `json:"name"`
	Year *int64 `json:"year,omitempty"`
	// IdentificationState is unidentified for a film whose match was not found, which keeps its title
	// all the same.
	IdentificationState string `doc:"How it was identified: unidentified for a file whose match was not found" json:"identificationState"` //nolint:lll // one struct tag
}

// FolderOutput is one folder of a library: the folders in it, and its own videos. An other library's
// are its titles, each one's file in videos at the same index; any other library's are its video
// files, in videos alone, matched or not, titles empty (D539 §7).
type FolderOutput struct {
	Body struct {
		Folder     string            `doc:"Its path below the library's folders; empty at their top" json:"folder"`
		Subfolders []SubfolderBody   `json:"subfolders"`
		Titles     []ItemEntryBody   `doc:"An other library's videos in the folder, in the order asked for; empty for any other library" json:"titles"`                                                                 //nolint:lll // one struct tag
		Videos     []FolderVideoBody `doc:"The video files in the folder, in the order asked for: an other library's, each its title's at the same index in titles; any other library's, matched or not" json:"videos"` //nolint:lll // one struct tag
		NextCursor string            `doc:"The next page's cursor; absent on the last" json:"nextCursor,omitempty"`
	}
}

func (server *Server) registerLibraryBrowsing() {
	tags := []string{tagBrowse}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getLibraryFolder", Method: http.MethodGet, Path: "/libraries/{id}/folders",
		Summary:    "One folder of a library of any kind: the folders in it, and its videos (D349, D539)",
		Tags:       tags,
		Extensions: callableBy(capabilityBrowse),
	}, server.getLibraryFolder)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getLibraryFolderNames", Method: http.MethodGet, Path: "/libraries/{id}/folder-names",
		Summary:    "A page of a library's folders' paths, for Browse's search (file-picker.md §12)",
		Tags:       tags,
		Extensions: callableBy(capabilityBrowse),
	}, server.getLibraryFolderNames)
}

// listReach is the libraries a list holds: the one libraryID names, which the person must reach;
// else, 0, every one they reach. None is left out of it: the Films and Series pages, which a person
// left libraries out of, are gone (D722).
func listReach(principal auth.Principal, libraryID int64) (auth.Reach, error) {
	if libraryID == 0 {
		return principal.Reach, nil
	}
	narrowed, isReached := principal.Reach.Narrowed(libraryID)
	if !isReached {
		return auth.Reach{}, newError(http.StatusNotFound, CodeNotFound, "no such library")
	}
	return narrowed, nil
}

// isEveryListKind is whether a list names every kind there is, and no other.
func isEveryListKind(kinds []library.ListKind) bool {
	named := slices.Clone(kinds)
	slices.Sort(named)
	every := library.ListKinds()
	slices.Sort(every)
	return slices.Equal(slices.Compact(named), every)
}

// homeReach is the libraries Home's rows draw on: every one the person reaches less those they left
// out of Home (D366 §5). An item two libraries reach is on it while either is left in, as each list
// holds an item any library of its reach reaches (D363 §6).
func (server *Server) homeReach(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (auth.Reach, error) {
	leftOut, err := dependencies.Preferences.LeftOutOfHome(ctx, principal.UserID)
	if err != nil {
		return auth.Reach{}, server.logInternalError(ctx, "read the libraries a person left out of Home", err)
	}
	return server.reachWithout(ctx, dependencies, principal, leftOut)
}

// reachWithout is the libraries the person reaches less those leftOut names.
func (server *Server) reachWithout(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, leftOut []int64,
) (auth.Reach, error) {
	if len(leftOut) == 0 {
		return principal.Reach, nil
	}
	live, err := dependencies.Browser.LiveLibraryIDs(ctx)
	if err != nil {
		return auth.Reach{}, server.logInternalError(ctx, "list the libraries", err)
	}
	return principal.Reach.Without(leftOut, live), nil
}

func (server *Server) getLibraryFolder(ctx context.Context, input *FolderInput) (*FolderOutput, error) {
	dependencies, principal, err := server.requireBrowsing(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	_, offset, err := decodeCursor(input.Cursor)
	if err != nil || offset < 0 {
		return nil, errBadCursor()
	}
	folder, err := dependencies.Browser.Folder(ctx, library.FolderQuery{
		LibraryID: input.ID, Path: input.Folder, Sort: input.Sort, Order: input.Order, Reach: principal.Reach,
		UserID: principal.UserID, Offset: offset, Limit: input.Limit,
	})
	if err != nil {
		return nil, server.libraryError(ctx, "read a library's folder", err)
	}
	output := &FolderOutput{}
	output.Body.Folder = folder.Path
	output.Body.Subfolders = make([]SubfolderBody, 0, len(folder.Subfolders))
	for _, subfolder := range folder.Subfolders {
		output.Body.Subfolders = append(output.Body.Subfolders, SubfolderBody{
			Name: subfolder.Name, Path: subfolder.Path, VideoCount: subfolder.VideoCount,
		})
	}
	output.Body.Titles = make([]ItemEntryBody, 0, len(folder.Entries))
	nodeName := server.nodeNamer(ctx, dependencies)
	for _, entry := range folder.Entries {
		output.Body.Titles = append(output.Body.Titles, itemEntryBody(entry, nodeName))
	}
	output.Body.Videos = make([]FolderVideoBody, 0, len(folder.Videos))
	for _, video := range folder.Videos {
		output.Body.Videos = append(output.Body.Videos, folderVideoBody(video))
	}
	// A folder is read whole and sorted afresh for each page, so its cursor is how many of its
	// folders and videos the pages before gave.
	given := len(folder.Subfolders) + len(folder.Videos)
	output.Body.NextCursor = nextCursorOf(given, input.Limit, func() string {
		return library.EncodeCursor(nil, offset+int64(given))
	})
	return output, nil
}

// getLibraryFolderNames reaches and refuses as getLibraryFolder does: a library the person does not
// reach is one that does not exist.
func (server *Server) getLibraryFolderNames(
	ctx context.Context, input *LibraryFolderNamesInput,
) (*LibraryFolderNamesOutput, error) {
	dependencies, principal, err := server.requireBrowsing(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	page, err := dependencies.Browser.FolderPaths(ctx, library.FolderPathsQuery{
		LibraryID: input.ID, Reach: principal.Reach, Cursor: input.Cursor, Limit: input.Limit,
	})
	if err != nil {
		return nil, server.libraryError(ctx, "read a library's folders' paths", err)
	}
	output := &LibraryFolderNamesOutput{}
	output.Body.Paths, output.Body.NextCursor, output.Body.IsDone = page.Paths, page.NextCursor, page.IsDone
	return output, nil
}

// folderVideoBody is a folder's video file as the API says it.
func folderVideoBody(video library.FolderVideo) FolderVideoBody {
	body := FolderVideoBody{
		FileID: video.FileID, Name: video.Name, DurationMs: video.DurationMs, ResumePositionMs: video.ResumeAtMs,
	}
	if title := video.Title; title != nil {
		body.Title = &FolderVideoTitleBody{
			ID: title.ID, Kind: saidKind(title.Kind), Name: title.Name, Year: title.Year,
			IdentificationState: title.IdentificationState,
		}
	}
	return body
}
