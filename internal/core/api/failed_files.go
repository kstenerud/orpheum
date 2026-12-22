// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/failedfiles"
)

// FailedFilesOutput is GET /failed-files's answer.
type FailedFilesOutput struct {
	Body FailedFilesBody
}

// FailedFilesBody is the admin's list of files that failed (D583): one row for each file and each
// thing that failed of it, the newest failure first.
type FailedFilesBody struct {
	Files []FailedFileBody `json:"files"`
}

// FailedFileBody is one file and one thing that failed of it.
type FailedFileBody struct {
	FileID int64 `json:"fileId"`
	// Path is where the file is, for the admin's eyes: it is in no report.
	Path string `json:"path"`
	What string `enum:"play,scan,pictures,subtitles,sound" json:"what"`
	// Kind is the kind of work that failed, a job's kind; empty where the failure is kept as a fact
	// of the file, which names none.
	Kind            string `json:"kind"`
	Error           string `doc:"The newest failure's words, as kept"                                  json:"error"`
	Version         string `doc:"The server's version when it last failed; empty where none is kept"   json:"version"`
	FirstFailedAtMs int64  `doc:"When it first failed, in Unix ms; 0 where no time is kept" json:"firstFailedAtMs"`
	LastFailedAtMs  int64  `doc:"When it last failed, in Unix ms; 0 where no time is kept" json:"lastFailedAtMs"`
	Count           int64  `doc:"How many times it failed"                                             json:"count"`
	// IsUnseen is whether it failed since the asking admin last looked at the list (D583 §3).
	IsUnseen bool `json:"isUnseen"`
	// Report is what Copy for the report copies (D583 §4): the file's id, what failed, the version,
	// the times, the count and the error scrubbed as a shareable problem report is. No title, path
	// or file name.
	Report string `json:"report"`
}

// FailedFilesLastLookOutput is PUT /failed-files/last-look's answer.
type FailedFilesLastLookOutput struct {
	Body FailedFilesLastLookBody
}

// FailedFilesLastLookBody is the look kept.
type FailedFilesLastLookBody struct {
	LastLookAtMs int64 `doc:"When the admin looked, in Unix milliseconds" json:"lastLookAtMs"`
}

func (server *Server) registerFailedFiles() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getFailedFiles", Method: http.MethodGet, Path: "/failed-files",
		Summary:    "The files that failed, with what failed of each, when, how often and on which version (D583)",
		Tags:       []string{tagRunningIt},
		Extensions: callableBy(capabilityAdmin),
	}, server.getFailedFiles)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "lookAtFailedFiles", Method: http.MethodPut, Path: "/failed-files/last-look",
		Summary:    "Keep that the admin has looked at the files that failed: none is unseen until one fails (D583)",
		Tags:       []string{tagRunningIt},
		Extensions: callableBy(capabilityAdmin),
	}, server.lookAtFailedFiles)
}

func (server *Server) getFailedFiles(ctx context.Context, input *AuthorizationHeader) (*FailedFilesOutput, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	output := &FailedFilesOutput{Body: FailedFilesBody{Files: []FailedFileBody{}}}
	if dependencies.FailedFiles == nil {
		return output, nil
	}
	rows, err := dependencies.FailedFiles.List(ctx)
	if err != nil {
		return nil, server.logInternalError(ctx, "list the files that failed", err)
	}
	look, err := dependencies.Preferences.FailedFilesLastLook(ctx, principal.UserID)
	if err != nil {
		return nil, server.logInternalError(ctx, "read the admin's look at the files that failed", err)
	}
	reports, err := dependencies.ProblemReports.FailedFileReports(ctx, failedfiles.Reported(rows))
	if err != nil {
		return nil, server.logInternalError(ctx, "make the files that failed's reports", err)
	}
	for at, row := range rows {
		output.Body.Files = append(output.Body.Files, FailedFileBody{
			FileID: row.FileID, Path: row.Path, What: string(row.What), Kind: row.Kind, Error: row.Error,
			Version:         row.Version,
			FirstFailedAtMs: unixMilliOrZero(row.FirstAt), LastFailedAtMs: unixMilliOrZero(row.LastAt),
			Count: row.Count, IsUnseen: row.IsUnseen(look.LastLookAt, look.UndatedKeys), Report: reports[at],
		})
	}
	return output, nil
}

// unixMilliOrZero is at in Unix milliseconds, 0 for the zero time.
func unixMilliOrZero(at time.Time) int64 {
	if at.IsZero() {
		return 0
	}
	return at.UnixMilli()
}

func (server *Server) lookAtFailedFiles(
	ctx context.Context, input *AuthorizationHeader,
) (*FailedFilesLastLookOutput, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	var rows []failedfiles.Row
	if dependencies.FailedFiles != nil {
		if rows, err = dependencies.FailedFiles.List(ctx); err != nil {
			return nil, server.logInternalError(ctx, "list the files that failed", err)
		}
	}
	look, err := dependencies.Preferences.LookAtFailedFiles(ctx, principal.UserID, failedfiles.UndatedKeys(rows))
	if err != nil {
		return nil, server.logInternalError(ctx, "keep the admin's look at the files that failed", err)
	}
	return &FailedFilesLastLookOutput{Body: FailedFilesLastLookBody{LastLookAtMs: look.LastLookAt.UnixMilli()}}, nil
}

// failedFilesUnseen is how many files that failed the admin userID has not looked at (D583 §2).
func (server *Server) failedFilesUnseen(
	ctx context.Context, dependencies *Dependencies, userID int64,
) (int, error) {
	if dependencies.FailedFiles == nil {
		return 0, nil
	}
	rows, err := dependencies.FailedFiles.List(ctx)
	if err != nil {
		return 0, server.logInternalError(ctx, "list the files that failed", err)
	}
	look, err := dependencies.Preferences.FailedFilesLastLook(ctx, userID)
	if err != nil {
		return 0, server.logInternalError(ctx, "read the admin's look at the files that failed", err)
	}
	return failedfiles.Unseen(rows, look.LastLookAt, look.UndatedKeys), nil
}
