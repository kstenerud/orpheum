// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"crypto/rand"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/store"
)

// RestoreFileBody is one regular file of a place a restore may take a backup from.
type RestoreFileBody struct {
	Name      string `json:"name"`
	SizeBytes int64  `json:"sizeBytes"`
	MadeAtMs  int64  `doc:"When the file was last written, Unix milliseconds" json:"madeAtMs"`
	Kind      string `doc:"The kind its name says: hourly, by-admin or before-restore; absent when it does not say" json:"kind,omitempty"` //nolint:lll // one tag
}

// RestorePlaceBody is a place a restore may take a backup from, where it is, and its files, newest first.
type RestorePlaceBody struct {
	Place     string            `enum:"backups,copies" json:"place"`
	Directory string            `doc:"Where the place is, on the server's machine" json:"directory"`
	Files     []RestoreFileBody `json:"files"`
}

// RestoreFilesOutput is GET /backups/files' answer: each place the server has.
type RestoreFilesOutput struct {
	Body struct {
		Places []RestorePlaceBody `json:"places"`
	}
}

// CheckRestoreInput names a backup to check for a restore: a place and a plain file name, never a path.
type CheckRestoreInput struct {
	AuthorizationHeader
	Body struct {
		Place string `enum:"backups,copies" json:"place"`
		Name  string `json:"name"     minLength:"1"`
	}
}

// CheckRestoreOutput is the facts of a checked backup, for the question a person answers before its
// restore, and the checkId the restore names.
type CheckRestoreOutput struct {
	Body struct {
		CheckID           string `json:"checkId"`
		Name              string `json:"name"`
		SizeBytes         int64  `doc:"The bytes read" json:"sizeBytes"`
		MadeBy            string `doc:"Which server made it" json:"madeBy"`
		SchemaVersion     int    `json:"schemaVersion"`
		IsDatabaseOnly    bool   `doc:"It holds the database alone" json:"isDatabaseOnly"`
		NeedsKeysPassword bool   `doc:"Its keys are sealed: restore names their password, or withoutKeys" json:"needsKeysPassword"`        //nolint:lll // one tag
		RestartsBySelf    bool   `doc:"The server starts again by itself after the restore is asked; else it halts" json:"restartsBySelf"` //nolint:lll // one tag
		Summary           string `doc:"What the restore does, in words" json:"summary"`
		// What the page says before the restore is asked, of its coming back (file-picker.md §9.3).
		IsReachChanged              bool   `doc:"After the restore the server is reached at other names or ports than now: the page may not come back by itself; open restoredAddress" json:"isReachChanged"`       //nolint:lll // one tag
		IsCertificateNewWithoutKeys bool   `doc:"Restored without its keys, the server is issued a new certificate: the page may not come back by itself; open restoredAddress" json:"isCertificateNewWithoutKeys"` //nolint:lll // one tag
		RestoredAddress             string `doc:"The address the restored server is reached at, by the settings it restores; empty when they name none" json:"restoredAddress"`                                     //nolint:lll // one tag
		MayLockOutFromAway          bool   `doc:"The restored settings have administering from away off (D866), and this admin asks from away: they may be locked out until at home" json:"mayLockOutFromAway"`     //nolint:lll // one tag
	}
}

// EndRestoreCheckInput names the check to end.
type EndRestoreCheckInput struct {
	AuthorizationHeader
	CheckID string `path:"checkId"`
}

// AskRestoreInput asks for the restore of a checked backup, by the admin's own password, and the keys'
// password or the choice to go without them. The passwords are write-only, and never kept.
type AskRestoreInput struct {
	AuthorizationHeader
	Body struct {
		CheckID      string `json:"checkId"                minLength:"1"`
		OwnPassword  string `json:"ownPassword"            minLength:"1"        writeOnly:"true"`
		KeysPassword string `json:"keysPassword,omitempty" writeOnly:"true"`
		WithoutKeys  bool   `json:"withoutKeys,omitempty"`
	}
}

// AskRestoreOutput is POST /backups/restore's answer: accepted, as the server restarts or halts once
// it is sent.
type AskRestoreOutput struct {
	Status int
	Body   struct {
		RestoreID string `json:"restoreId"`
	}
}

func (server *Server) registerRestore() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listRestoreFiles", Method: http.MethodGet, Path: "/backups/files", Tags: []string{tagRunningIt},
		Summary:    "List each place a restore may take a backup from, and its files (file-picker.md §9.2)",
		Extensions: callableBy(capabilityAdmin),
	}, server.listRestoreFiles)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "checkRestore", Method: http.MethodPost, Path: "/backups/restore/check",
		Tags:       []string{tagRunningIt},
		Summary:    "Copy a backup aside and check it for a restore, ending the check before (file-picker.md §9.2)",
		Extensions: callableBy(capabilityAdmin),
	}, server.checkRestore)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "endRestoreCheck", Method: http.MethodDelete, Path: "/backups/restore/check/{checkId}",
		Tags: []string{tagRunningIt}, DefaultStatus: http.StatusNoContent,
		Summary:    "End a check of a backup and remove its copy (file-picker.md §9.2)",
		Extensions: callableBy(capabilityAdmin),
	}, server.endRestoreCheck)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "askRestore", Method: http.MethodPost, Path: "/backups/restore", Tags: []string{tagRunningIt},
		DefaultStatus: http.StatusAccepted,
		Summary: "Ask for the restore of a checked backup; the server then restarts, or halts until started " +
			"again (file-picker.md §9.2, §9.3)",
		Extensions: callableBy(capabilityAdmin),
	}, server.askRestore)
	server.registerSetupRestore()
}

func (server *Server) listRestoreFiles(ctx context.Context, input *AuthorizationHeader) (*RestoreFilesOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.restoreFiles(ctx, dependencies)
}

// restoreFiles lists each place a restore may take a backup from, for a caller already let through: an
// admin, or the setup code on a new server.
func (server *Server) restoreFiles(ctx context.Context, dependencies *Dependencies) (*RestoreFilesOutput, error) {
	output := &RestoreFilesOutput{}
	output.Body.Places = []RestorePlaceBody{}
	for _, place := range []string{backup.PlaceBackups, backup.PlaceCopies} {
		folder, folderErr := dependencies.Backups.FolderOf(place)
		if errors.Is(folderErr, backup.ErrNoSuchPlace) {
			continue
		}
		files, listErr := instancedir.ListFilesIn(folder)
		if listErr != nil {
			return nil, server.logInternalError(ctx, "list a place to restore from", listErr)
		}
		listed := RestorePlaceBody{Place: place, Directory: folder, Files: make([]RestoreFileBody, 0, len(files))}
		for _, file := range files {
			listed.Files = append(listed.Files, RestoreFileBody{
				Name: file.Name, SizeBytes: file.SizeBytes, MadeAtMs: file.ModifiedAt.UnixMilli(),
				Kind: backup.KindOf(file.Name),
			})
		}
		output.Body.Places = append(output.Body.Places, listed)
	}
	return output, nil
}

func (server *Server) checkRestore(ctx context.Context, input *CheckRestoreInput) (*CheckRestoreOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.checkForRestore(ctx, dependencies, input.Body.Place, input.Body.Name, isFromHome(ctx))
}

// checkForRestore copies the backup name in place aside and checks it, for a caller already let through;
// fromHome is whether that caller asks from home, which only says whether they may be locked out.
func (server *Server) checkForRestore(
	ctx context.Context, dependencies *Dependencies, place, name string, fromHome bool,
) (*CheckRestoreOutput, error) {
	check, err := dependencies.Backups.CheckBackup(ctx, place, name)
	if err != nil {
		if refused := checkRefusal(err); refused != nil {
			return nil, refused
		}
		return nil, server.logInternalError(ctx, "check a backup for a restore", err)
	}
	output := &CheckRestoreOutput{}
	output.Body.CheckID, output.Body.Name, output.Body.SizeBytes = check.ID, name, check.SizeBytes
	output.Body.MadeBy, output.Body.SchemaVersion = check.Plan.MadeBy(), check.Plan.SourceState.Version
	output.Body.IsDatabaseOnly = check.Plan.IsDatabaseOnly
	output.Body.NeedsKeysPassword = check.Plan.NeedsKeysPassword()
	output.Body.RestartsBySelf, output.Body.Summary = dependencies.RestoreRestartsBySelf, check.Plan.Describe()
	output.Body.IsReachChanged, output.Body.RestoredAddress = check.Plan.IsReachChanged, check.Plan.RestoredAddress
	output.Body.IsCertificateNewWithoutKeys = check.Plan.NeedsKeysPassword() // Plan.Describe: a new certificate
	output.Body.MayLockOutFromAway = !fromHome && !check.Plan.AdministersFromAway
	return output, nil
}

// checkRefusal is the API's error for a backup a check refuses, or nil for a failure of the server's.
func checkRefusal(err error) *Error {
	switch {
	case errors.Is(err, backup.ErrCheckGone): // ended by the next check before it answered
		return newError(http.StatusNotFound, CodeCheckExpired, err.Error())
	case errors.Is(err, backup.ErrNoSuchPlace):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.place", err.Error())
	case errors.Is(err, instancedir.ErrNotAPlainName):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.name", err.Error())
	case errors.Is(err, instancedir.ErrNotFound):
		return newError(http.StatusNotFound, CodeNotFound, "there is no such file there")
	case errors.Is(err, instancedir.ErrNotAPlainFile), errors.Is(err, instancedir.ErrFileTooLarge):
		return newError(http.StatusUnprocessableEntity, CodeUnreadable, err.Error())
	case errors.Is(err, instancedir.ErrNotABackupArchive):
		return newError(http.StatusUnprocessableEntity, CodeNotABackup, err.Error())
	case errors.Is(err, backup.ErrNewerBackup):
		return newError(http.StatusUnprocessableEntity, CodeNewerOrpheum, err.Error())
	case errors.Is(err, store.ErrBeforeBaseline):
		return newError(http.StatusUnprocessableEntity, CodeTooOld, err.Error())
	case errors.Is(err, instancedir.ErrNoRoom):
		return newError(http.StatusInsufficientStorage, CodeNoRoom, err.Error())
	default:
		return nil
	}
}

func (server *Server) endRestoreCheck(ctx context.Context, input *EndRestoreCheckInput) (*struct{}, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.endCheck(ctx, dependencies, input.CheckID)
}

// endCheck ends the check checkID and removes its copy, for a caller already let through.
func (server *Server) endCheck(ctx context.Context, dependencies *Dependencies, checkID string) (*struct{}, error) {
	err := dependencies.Backups.EndCheck(checkID)
	if errors.Is(err, backup.ErrCheckGone) {
		return nil, newError(http.StatusNotFound, CodeCheckExpired, err.Error())
	}
	if err != nil {
		return nil, server.logInternalError(ctx, "end a check of a backup", err)
	}
	return &struct{}{}, nil
}

// askRestore answers POST /backups/restore: the admin's own password, through CheckPassword's limit,
// then the keys as chosen, then the order, written; once the answer is sent, the server restarts or
// halts (Dependencies.ExitForRestore).
func (server *Server) askRestore(ctx context.Context, input *AskRestoreInput) (*AskRestoreOutput, error) {
	keysPassword := secrets.NewValue(input.Body.KeysPassword)
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if err = dependencies.Auth.CheckPassword(ctx, principal.UserID, input.Body.OwnPassword); err != nil {
		return nil, ownPasswordRefusal(err, "ownPassword", "check the admin's password for a restore")
	}
	choice := backup.RestoreChoice{KeysPassword: keysPassword, WithoutKeys: input.Body.WithoutKeys}
	return server.orderRestore(ctx, dependencies, input.Body.CheckID, choice, func(write func() error) error {
		return write()
	})
}

// orderRestore writes the order to restore the check checkID as choice says, for a caller already let
// through, within guard, which runs the writing or refuses it; once the answer is sent, the server
// restarts or halts (Dependencies.ExitForRestore).
func (server *Server) orderRestore(
	ctx context.Context, dependencies *Dependencies, checkID string, choice backup.RestoreChoice,
	guard func(write func() error) error,
) (*AskRestoreOutput, error) {
	restoreID := rand.Text()
	err := guard(func() error { return dependencies.Backups.AskRestore(ctx, checkID, choice, restoreID) })
	switch {
	case errors.Is(err, auth.ErrSetupComplete):
		return nil, server.authError(ctx, "order a restore onto a new server", err)
	case errors.Is(err, backup.ErrCheckGone):
		return nil, newError(http.StatusNotFound, CodeCheckExpired, err.Error())
	case errors.Is(err, backup.ErrKeysPasswordNeeded), errors.Is(err, secrets.ErrWrongKeysPassword):
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "body.keysPassword", err.Error())
	case errors.Is(err, secrets.ErrKeysNotThisBackups):
		return nil, newError(http.StatusUnprocessableEntity, CodeKeysNotThisBackups, err.Error())
	case errors.Is(err, backup.ErrRestoreWaits):
		return nil, newError(http.StatusConflict, CodeConflict, err.Error())
	case err != nil:
		if refused := checkRefusal(err); refused != nil {
			return nil, refused
		}
		return nil, server.logInternalError(ctx, "ask for a restore", err)
	}
	if dependencies.ExitForRestore != nil {
		dependencies.ExitForRestore()
	}
	output := &AskRestoreOutput{Status: http.StatusAccepted}
	output.Body.RestoreID = restoreID
	return output, nil
}
