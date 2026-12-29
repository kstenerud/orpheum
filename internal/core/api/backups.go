// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/secrets"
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
	// CopiesDirectory is where each backup is also written, without the server's keys, and
	// LastCopyFailure why the last copy there was not, while it was not; both absent without a
	// backup copies folder (D595 §8). IsKeysPasswordSet says whether the keys are copied beside them,
	// sealed by a password an admin chose: until one is, no keys are (D861 §4).
	CopiesDirectory   string `doc:"Where each backup is copied, without the keys" json:"copiesDirectory,omitempty"`
	LastCopyFailure   string `doc:"Why the last copy was not written (D595 §8)" json:"lastCopyFailure,omitempty"`
	IsKeysPasswordSet bool   `doc:"The keys are copied beside the backups, sealed" json:"isKeysPasswordSet"`
}

// SetKeysPasswordInput chooses the password the keys' file beside the backup copies is sealed by. It is
// write-only, and never kept: the server keeps the key it makes from it (D861 §4).
type SetKeysPasswordInput struct {
	AuthorizationHeader
	Body struct {
		Password string `json:"password" minLength:"1" writeOnly:"true"`
	}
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
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "setBackupKeysPassword", Method: http.MethodPut, Path: "/backups/keys-password",
		Tags: []string{tagRunningIt}, DefaultStatus: http.StatusNoContent,
		Summary: "Choose, or change, the password the server's keys are sealed by beside the backup copies, " +
			"and write them there again (D861 §4)",
		Extensions: callableBy(capabilityAdmin),
	}, server.setBackupKeysPassword)
}

// setBackupKeysPassword answers PUT /backups/keys-password.
func (server *Server) setBackupKeysPassword(ctx context.Context, input *SetKeysPasswordInput) (*struct{}, error) {
	password := secrets.NewValue(input.Body.Password)
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	err = dependencies.Backups.SetKeysPassword(ctx, password, &principal.UserID)
	if errors.Is(err, secrets.ErrKeysPasswordTooShort) {
		return nil, invalidRequestAt(http.StatusBadRequest, "body.password", err.Error())
	}
	if err != nil {
		return nil, server.logInternalError(ctx, "choose the keys' password", err)
	}
	return &struct{}{}, nil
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
	if newest, isAny := backup.NewestOf(files, dependencies.Backups.Zone(ctx)); isAny {
		output.Body.LastBackupAtMs = newest.MadeAt.UnixMilli()
	}
	if copies := dependencies.Backups.CopiesDirectory(); copies != "" {
		output.Body.CopiesDirectory, output.Body.LastCopyFailure = copies, dependencies.Backups.CopyFailure()
		if output.Body.IsKeysPasswordSet, err = dependencies.Backups.HasKeysPassword(ctx); err != nil {
			return nil, server.logInternalError(ctx, "read whether the keys are copied", err)
		}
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
