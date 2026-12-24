// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/backup"
)

// BackupBody is one file in the backups directory: a backup, or a copy kept before a restore or a
// migration.
type BackupBody struct {
	Name      string `json:"name"`
	SizeBytes int64  `json:"sizeBytes"`
	MadeAtMs  int64  `doc:"Unix milliseconds" json:"madeAtMs"`
}

// BackupsOutput lists the backups directory, newest first, and says where it is.
type BackupsOutput struct {
	Body BackupsOutputBody
}

// BackupsOutputBody is BackupsOutput's body, which a page's first read carries too (the client-server
// audit's finding 10).
type BackupsOutputBody struct {
	Directory string       `doc:"Where the backups are, on the server's machine" json:"directory"`
	Backups   []BackupBody `json:"backups"`
	// LastBackupAtMs is when the newest backup the server made was made, as its name says: not a copy
	// kept before a restore or a migration, which the list holds too; absent while there is none.
	LastBackupAtMs int64 `doc:"The newest backup the server made, Unix milliseconds" json:"lastBackupAtMs,omitempty"`
	// CopiesDirectory is where each backup is also written, with the server's keys, and
	// LastCopyFailure why the last copy there was not, while it was not; both absent without a
	// backup copies folder (D595 §8).
	CopiesDirectory string `doc:"Where each backup is copied, with the keys (D595)" json:"copiesDirectory,omitempty"`
	LastCopyFailure string `doc:"Why the last copy was not written (D595 §8)" json:"lastCopyFailure,omitempty"`
}

// MakeBackupInput asks for a backup now.
type MakeBackupInput struct {
	AuthorizationHeader
	Body struct {
		IncludesKey bool `doc:"Put secret.key in it, for moving to another machine (D194 §4)" json:"includesKey"`
	}
}

// MadeBackupOutput says the backup is queued: the job view shows it, and the list the backup once
// it is made (D243 §11).
type MadeBackupOutput struct {
	Status int
	Body   struct {
		IncludesKey bool `json:"includesKey"`
	}
}

func (server *Server) registerBackups() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listBackups", Method: http.MethodGet, Path: "/backups", Tags: []string{tagRunningIt},
		Summary:    "List the backups directory, newest first (D242 §5)",
		Extensions: callableBy(capabilityAdmin),
	}, server.listBackups)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "makeBackup", Method: http.MethodPost, Path: "/backups", Tags: []string{tagRunningIt},
		DefaultStatus: http.StatusAccepted,
		Summary: "Back the persistent directory up now, into the backups directory, as a job the job view " +
			"shows (D242 §5, D243 §11)",
		Extensions: callableBy(capabilityAdmin),
	}, server.makeBackup)
}

func (server *Server) listBackups(ctx context.Context, input *AuthorizationHeader) (*BackupsOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.backupsListed(ctx, dependencies)
}

// backupsListed is GET /backups' answer: where the backups are, and each one.
func (server *Server) backupsListed(ctx context.Context, dependencies *Dependencies) (*BackupsOutput, error) {
	files, err := dependencies.Backups.List()
	if err != nil {
		return nil, server.logInternalError(ctx, "list the backups", err)
	}
	output := &BackupsOutput{}
	output.Body.Directory = dependencies.Backups.Directory()
	if newest, isAny := backup.NewestOf(files); isAny {
		output.Body.LastBackupAtMs = newest.MadeAt.UnixMilli()
	}
	if copies := dependencies.Backups.CopiesDirectory(); copies != "" {
		output.Body.CopiesDirectory, output.Body.LastCopyFailure = copies, dependencies.Backups.CopyFailure()
	}
	output.Body.Backups = make([]BackupBody, 0, len(files))
	for _, file := range files {
		output.Body.Backups = append(output.Body.Backups, BackupBody{
			Name: file.Name, SizeBytes: file.SizeBytes, MadeAtMs: file.ModifiedAt.UnixMilli(),
		})
	}
	return output, nil
}

func (server *Server) makeBackup(ctx context.Context, input *MakeBackupInput) (*MadeBackupOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	err = dependencies.Backups.Request(ctx, input.Body.IncludesKey)
	if errors.Is(err, backup.ErrNoKeyToInclude) {
		return nil, newError(http.StatusConflict, CodeConflict, err.Error())
	}
	if err != nil {
		return nil, server.logInternalError(ctx, "ask for a backup", err)
	}
	output := &MadeBackupOutput{Status: http.StatusAccepted}
	output.Body.IncludesKey = input.Body.IncludesKey
	return output, nil
}
