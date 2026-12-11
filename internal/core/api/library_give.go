// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/library"
)

// GiveLibraryRootInput is a library's live folder an admin gives to another library (D671 §8).
type GiveLibraryRootInput struct {
	AuthorizationHeader
	ID   int64 `path:"id"`
	Body struct {
		NodeName    string `doc:"The node's configured name" json:"nodeName" minLength:"1"`
		Path        string `doc:"One of the library's live folders" json:"path" minLength:"1"`
		ToLibraryID int64  `doc:"The library it is given to" json:"toLibraryId"`
	}
}

func (server *Server) registerLibraryGive() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "giveLibraryRoot", Method: http.MethodPost, Path: "/libraries/{id}/roots/give",
		Tags: []string{tagLibraries}, DefaultStatus: http.StatusAccepted,
		Summary:    "Give a library's folder to another library, nothing retired and nothing scanned again (D671 §8)", //nolint:lll // one summary
		Extensions: callableBy(capabilityAdmin),
	}, server.giveLibraryRoot)
}

func (server *Server) giveLibraryRoot(ctx context.Context, input *GiveLibraryRootInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	err = dependencies.Libraries.GiveRoot(ctx, input.ID, input.Body.NodeName, input.Body.Path, input.Body.ToLibraryID)
	if errors.Is(err, library.ErrRootCovered) || errors.Is(err, library.ErrFolderTaken) {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.path", err.Error())
	}
	if err != nil {
		return nil, server.libraryError(ctx, "give a library's folder to another", err)
	}
	return &struct{}{}, nil
}
