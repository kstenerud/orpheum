// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/library"
)

// LibraryChangeBody is how many live files a library lists now and would not after a change, and the
// reverse, and whether people already reach it to see what it gains (D671 §6).
type LibraryChangeBody struct {
	LibraryID   int64  `json:"libraryId"`
	LibraryName string `json:"libraryName"`
	LosesCount  int    `json:"losesCount"`
	GainsCount  int    `json:"gainsCount"`
	GainsReach  bool   `doc:"It gains videos and a role reaches it already; never for a library the change makes" json:"gainsReach"` //nolint:lll // one struct tag
}

// ChangePreviewOutput is what a change to the libraries' folders would do, said before it is done
// (D671 §6). It changes nothing, and the change is never refused for what it says.
type ChangePreviewOutput struct {
	Body struct {
		Libraries        []LibraryChangeBody `doc:"Each library that would list videos it does not now, or stop listing some" json:"libraries"`                                          //nolint:lll // one struct tag
		GainsReach       bool                `doc:"A library people already reach would gain videos" json:"gainsReach"`                                                                  //nolint:lll // one struct tag
		ChangesKindCount int                 `doc:"Videos a library of another kind would list, filed anew as its kind with what was watched carried (D671 §7)" json:"changesKindCount"` //nolint:lll // one struct tag
		IsInsideOneTitle bool                `doc:"The folder lies inside a single film's or series' folder" json:"isInsideOneTitle"`                                                    //nolint:lll // one struct tag
	}
}

// registerLibraryChangePreviews registers what each change to the libraries' folders would do,
// each changing nothing (D671 §6).
func (server *Server) registerLibraryChangePreviews() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "previewCreateLibrary", Method: http.MethodPost, Path: "/libraries/preview",
		Tags: []string{tagLibraries}, Summary: "What creating a library would do, changing nothing (D671 §6)",
		Extensions: callableBy(capabilityAdmin),
	}, server.previewCreateLibrary)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "previewAddLibraryRoot", Method: http.MethodPost, Path: "/libraries/{id}/roots/preview",
		Tags: []string{tagLibraries}, Summary: "What adding a folder to a library would do, changing nothing (D671 §6)",
		Extensions: callableBy(capabilityAdmin),
	}, server.previewAddLibraryRoot)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "previewRetireLibraryRoot", Method: http.MethodPost, Path: "/libraries/{id}/roots/retire/preview",
		Tags: []string{tagLibraries}, Summary: "What retiring a library's folder would do, changing nothing (D671 §6)",
		Extensions: callableBy(capabilityAdmin),
	}, server.previewRetireLibraryRoot)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "previewGiveLibraryRoot", Method: http.MethodPost, Path: "/libraries/{id}/roots/give/preview",
		Tags:       []string{tagLibraries},
		Summary:    "What giving a library's folder to another would do, changing nothing (D671 §6)",
		Extensions: callableBy(capabilityAdmin),
	}, server.previewGiveLibraryRoot)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "previewRemoveLibrary", Method: http.MethodPost, Path: "/libraries/{id}/removal/preview",
		Tags: []string{tagLibraries}, Summary: "What removing a library would do, changing nothing (D671 §6)",
		Extensions: callableBy(capabilityAdmin),
	}, server.previewRemoveLibrary)
}

func (server *Server) previewCreateLibrary(
	ctx context.Context, input *CreateLibraryInput,
) (*ChangePreviewOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	request, err := createRequestOf(input)
	if err != nil {
		return nil, err
	}
	preview, err := dependencies.Libraries.PreviewCreate(ctx, request)
	if err != nil {
		return nil, server.createLibraryError(ctx, input, "preview creating a library", err)
	}
	return changePreviewOutput(preview), nil
}

func (server *Server) previewAddLibraryRoot(
	ctx context.Context, input *AddLibraryRootInput,
) (*ChangePreviewOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	preview, err := dependencies.Libraries.PreviewAddRoot(ctx, input.ID, input.Body.NodeName, input.Body.Path)
	return server.folderChangePreview(ctx, "preview adding a folder to a library", preview, err)
}

func (server *Server) previewRetireLibraryRoot(
	ctx context.Context, input *RootActionInput,
) (*ChangePreviewOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	preview, err := dependencies.Libraries.PreviewRetireRoot(ctx, input.ID, input.Body.NodeName, input.Body.Path)
	if err != nil {
		return nil, server.libraryError(ctx, "preview retiring a root", err)
	}
	return changePreviewOutput(preview), nil
}

func (server *Server) previewGiveLibraryRoot(
	ctx context.Context, input *GiveLibraryRootInput,
) (*ChangePreviewOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	preview, err := dependencies.Libraries.PreviewGiveRoot(ctx, input.ID, input.Body.NodeName, input.Body.Path,
		input.Body.ToLibraryID)
	return server.folderChangePreview(ctx, "preview giving a library's folder to another", preview, err)
}

func (server *Server) previewRemoveLibrary(ctx context.Context, input *LibraryInput) (*ChangePreviewOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	preview, err := dependencies.Libraries.PreviewDelete(ctx, input.ID)
	if err != nil {
		return nil, server.libraryError(ctx, "preview removing a library", err)
	}
	return changePreviewOutput(preview), nil
}

// folderChangePreview is the answer to a preview of a folder added or given: what the change itself
// would refuse of the folder is refused at body.path, as the change refuses it.
func (server *Server) folderChangePreview(
	ctx context.Context, action string, preview library.ChangePreview, err error,
) (*ChangePreviewOutput, error) {
	if errors.Is(err, library.ErrNotANodeRoot) || errors.Is(err, library.ErrRootCovered) ||
		errors.Is(err, library.ErrFolderTaken) {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.path", err.Error())
	}
	if err != nil {
		return nil, server.libraryError(ctx, action, err)
	}
	return changePreviewOutput(preview), nil
}

func changePreviewOutput(preview library.ChangePreview) *ChangePreviewOutput {
	output := &ChangePreviewOutput{}
	output.Body.Libraries = make([]LibraryChangeBody, 0, len(preview.Libraries))
	for _, change := range preview.Libraries {
		output.Body.Libraries = append(output.Body.Libraries, LibraryChangeBody{
			LibraryID: change.LibraryID, LibraryName: change.LibraryName,
			LosesCount: change.LosesCount, GainsCount: change.GainsCount, GainsReach: change.GainsReach,
		})
	}
	output.Body.GainsReach = preview.GainsReach
	output.Body.ChangesKindCount = preview.ChangesKindCount
	output.Body.IsInsideOneTitle = preview.IsInsideOneTitle
	return output
}
