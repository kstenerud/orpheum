// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/library"
)

// FolderLikenessInput asks how far a folder on a node is a folder that moved: "Is this the right
// folder?" (file-picker.md §5).
type FolderLikenessInput struct {
	AuthorizationHeader
	Name         string `doc:"The node the folder is on" path:"name"`
	Path         string `doc:"The folder: one of the node's configured roots, or a folder inside one, by a clean absolute path" minLength:"1" query:"path" required:"true"` //nolint:lll // one struct tag
	FromNodeName string `doc:"The node the folder that moved was on" minLength:"1" query:"fromNodeName" required:"true"`
	FromPath     string `doc:"The folder that moved, clean and absolute" minLength:"1" query:"fromPath" required:"true"`
}

// FolderLikenessBody is how far a folder holds, by name, what a folder that moved held.
type FolderLikenessBody struct {
	KnownCount   int      `doc:"How many names are known directly below the folder that moved: of its live places, or where it has none its removed ones" json:"knownCount"` //nolint:lll // one struct tag
	MatchCount   int      `doc:"How many of them the folder holds, compared in NFC" json:"matchCount"`
	MissingNames []string `doc:"A few of the known names the folder lacks, in byte order" json:"missingNames"`
	ExtraCount   int      `doc:"How many of the folder's names are not known" json:"extraCount"`
	// Inside and Above are absent where no folder there holds a known name, or none was asked.
	Inside     *FolderMatchBody `doc:"The folder directly inside it holding the most known names, where one holds any" json:"inside,omitempty"`                            //nolint:lll // one struct tag
	Above      *FolderMatchBody `doc:"The folder it is in, where its node gives it and it holds a known name" json:"above,omitempty"`                                      //nolint:lll // one struct tag
	IsComplete bool             `doc:"Every folder was listed; false when a limit was reached or a folder did not answer, the counts being of what was" json:"isComplete"` //nolint:lll // one struct tag
}

// FolderMatchBody is a folder near the one asked about, and how many known names it holds.
type FolderMatchBody struct {
	Path       string `json:"path"`
	MatchCount int    `json:"matchCount"`
}

// FolderLikenessOutput is a folder's likeness to one that moved.
type FolderLikenessOutput struct {
	Body FolderLikenessBody
}

func (server *Server) registerFolderLikeness() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getFolderLikeness", Method: http.MethodGet, Path: "/nodes/{name}/folders/likeness",
		Tags:       []string{tagLibraries},
		Summary:    "How far a folder holds, by name, what a folder that moved held; changes nothing (file-picker.md §5)", //nolint:lll // one summary
		Extensions: callableBy(capabilityAdmin),
	}, server.getFolderLikeness)
}

func (server *Server) getFolderLikeness(
	ctx context.Context, input *FolderLikenessInput,
) (*FolderLikenessOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	likeness, err := dependencies.Libraries.Likeness(ctx, library.LikenessQuery{
		NodeName: input.Name, Path: input.Path, FromNodeName: input.FromNodeName, FromPath: input.FromPath,
	})
	switch {
	case errors.Is(err, library.ErrNotAFolderPath):
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "query", err.Error())
	case errors.Is(err, library.ErrNotANodeRoot):
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "query.path", err.Error())
	case err != nil:
		return nil, server.libraryError(ctx, "compare a folder with one that moved", err)
	}
	return &FolderLikenessOutput{Body: likenessBodyOf(likeness)}, nil
}

// likenessBodyOf is a likeness as the API says it.
func likenessBodyOf(likeness library.Likeness) FolderLikenessBody {
	return FolderLikenessBody{
		KnownCount: likeness.KnownCount, MatchCount: likeness.MatchCount,
		MissingNames: append([]string{}, likeness.MissingNames...), ExtraCount: likeness.ExtraCount,
		Inside: folderMatchBodyOf(likeness.Inside), Above: folderMatchBodyOf(likeness.Above),
		IsComplete: likeness.IsComplete,
	}
}

// folderMatchBodyOf is a folder match as the API says it; nil for nil.
func folderMatchBodyOf(match *library.FolderMatch) *FolderMatchBody {
	if match == nil {
		return nil
	}
	return &FolderMatchBody{Path: match.Path, MatchCount: match.MatchCount}
}
