// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// NodeFolderNamesInput asks for a page of the folder search on a node: its folders' paths after the
// cursor, the last path the page before gave (file-picker.md §6). Its limit is its own, as PageInput's
// 500 is too few for a walk.
type NodeFolderNamesInput struct {
	AuthorizationHeader
	Name   string `doc:"The node's configured name" path:"name"`
	Cursor string `doc:"The last path the page before gave, as it gave it; empty for the first page" query:"cursor"` //nolint:lll // one struct tag
	Limit  int    `default:"2000" doc:"The most paths a page gives" maximum:"2000" minimum:"1" query:"limit"`        //nolint:lll // one struct tag
}

// NodeFolderNamesOutput is a page of the folder search on a node.
type NodeFolderNamesOutput struct {
	Body struct {
		Paths       []string `doc:"Folders' paths on the node: each of its roots, in byte order of their names one by one, then its folders depth first, names in byte order; no link, no hidden folder, no folder a scan skips, none past 32 levels below its root" json:"paths"` //nolint:lll // one struct tag
		NextCursor  string   `doc:"The cursor of the next page: the last path given, or the cursor asked when waiting; absent once done" json:"nextCursor,omitempty"`                                                                                                              //nolint:lll // one struct tag
		UnreadCount int      `doc:"How many folders on this page's stretch of the walk could not be read, a folder whose disk stalled among them, which ends its root's walk" json:"unreadCount"`                                                                                  //nolint:lll // one struct tag
		IsDone      bool     `doc:"The walk has given every folder" json:"isDone"`
		IsWaiting   bool     `doc:"The page got no further, a folder's read still running on the node or another page running there; ask again at once with nextCursor" json:"isWaiting"` //nolint:lll // one struct tag
	}
}

func (server *Server) registerFolderNames() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getNodeFolderNames", Method: http.MethodGet, Path: "/nodes/{name}/folder-names",
		Tags:       []string{tagLibraries},
		Summary:    "A page of a node's folders' paths, for the file picker's search (file-picker.md §6)",
		Extensions: callableBy(capabilityAdmin),
	}, server.getNodeFolderNames)
}

func (server *Server) getNodeFolderNames(
	ctx context.Context, input *NodeFolderNamesInput,
) (*NodeFolderNamesOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	page, err := dependencies.Libraries.FolderNames(ctx, input.Name,
		nodeproto.FolderNamesRequest{Cursor: input.Cursor, Limit: input.Limit})
	switch {
	case errors.Is(err, library.ErrNotANodeRoot):
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "query.cursor", err.Error())
	case errors.Is(err, library.ErrNodeNotAnswering):
		return nil, newError(http.StatusServiceUnavailable, CodeNodeSilent, "the node is not answering")
	case err != nil:
		return nil, server.libraryError(ctx, "walk a node's folders", err)
	}
	output := &NodeFolderNamesOutput{}
	output.Body.Paths, output.Body.NextCursor, output.Body.UnreadCount = page.Paths, page.NextCursor, page.UnreadCount
	output.Body.IsDone, output.Body.IsWaiting = page.IsDone, page.IsWaiting
	if output.Body.Paths == nil {
		output.Body.Paths = []string{}
	}
	return output, nil
}
