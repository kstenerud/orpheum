// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"crypto/rand"
	"errors"
	"net/http"
	"path/filepath"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/store"
)

// RestorePlaceBody is a place a restore's picker offers as a shortcut, and where it is.
type RestorePlaceBody struct {
	Place     string `enum:"backups,copies" json:"place"`
	Directory string `doc:"Where the place is, on the server's machine" json:"directory"`
}

// RestorePlacesOutput is GET /backups/places' answer: each place the server has, and the endings a
// backup's name has, by which the picker takes a file to check (D888 §2).
type RestorePlacesOutput struct {
	Body struct {
		Places        []RestorePlaceBody `json:"places"`
		BackupEndings []string           `doc:"The endings a backup's name has: a file whose name has none is never checked" json:"backupEndings"` //nolint:lll // one tag
	}
}

// RestoreFolderInput names a folder on the server's machine for a restore's picker to list.
type RestoreFolderInput struct {
	AuthorizationHeader
	Path string `doc:"An absolute, clean path on the server's machine: no . or .. step, no doubled or trailing slash" query:"path" required:"true"` //nolint:lll // one tag
}

// RestoreFolderBody is a folder a restore's picker browses, anywhere the server's process can read
// (D888 §1): its folders, and its files newest first. Hidden entries, links, names not UTF-8 and a
// backup still being made are counted, never listed (D882).
type RestoreFolderBody struct {
	Path                string   `json:"path"`
	State               string   `enum:"readable,missing,failed" json:"state"`
	FailureKind         string   `doc:"Why it failed, where known: notAllowed, the server's user may not read it" enum:"notAllowed" json:"failureKind,omitempty"` //nolint:lll // one tag
	Failure             string   `doc:"Why it could not be listed, in the system's words" json:"failure,omitempty"`
	Folders             []string `doc:"The names of its folders, in byte order" json:"folders"`
	Files               []string `doc:"The names of its regular files, newest first by their modified time" json:"files"` //nolint:lll // one tag
	HiddenCount         int      `doc:"How many hidden entries it holds, never listed" json:"hiddenCount"`
	LinkCount           int      `doc:"How many links it holds, never listed" json:"linkCount"`
	UnreadableNameCount int      `doc:"How many entries it holds whose names are not UTF-8, never listed" json:"unreadableNameCount"`                             //nolint:lll // one tag
	UnlistedFileCount   int      `doc:"How many regular files it holds that are not listed: a backup still being made, or past the cut" json:"unlistedFileCount"` //nolint:lll // one tag
	IsFilesCut          bool     `doc:"Only the newest of its files are listed, for it holds more" json:"isFilesCut"`
}

// RestoreFolderOutput is GET /backups/folder's answer.
type RestoreFolderOutput struct {
	Body RestoreFolderBody
}

// CheckRestoreInput names a backup to check for a restore: its absolute path on the server's machine.
type CheckRestoreInput struct {
	AuthorizationHeader
	Body struct {
		Path string `doc:"An absolute, clean path on the server's machine, to a file whose name has a backup's ending" json:"path" minLength:"1"` //nolint:lll // one tag
	}
}

// CheckRestoreOutput is the facts of a checked backup, for the question a person answers before its
// restore, and the checkId the restore names.
type CheckRestoreOutput struct {
	Body struct {
		CheckID           string `json:"checkId"`
		Path              string `doc:"The file checked, as asked" json:"path"`
		Name              string `doc:"The file's name" json:"name"`
		SizeBytes         int64  `doc:"The bytes read" json:"sizeBytes"`
		MadeAtMs          int64  `doc:"When the file read was last written, Unix milliseconds" json:"madeAtMs"`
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
		OperationID: "listRestorePlaces", Method: http.MethodGet, Path: "/backups/places", Tags: []string{tagRunningIt},
		Summary:    "List the places a restore's picker opens at, and a backup's endings (file-picker.md §9.1, D888)",
		Extensions: callableBy(capabilityAdmin),
	}, server.listRestorePlaces)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listRestoreFolder", Method: http.MethodGet, Path: "/backups/folder", Tags: []string{tagRunningIt},
		Summary:    "List a folder on the server's machine for a restore's picker, anywhere it can read (D888)",
		Extensions: callableBy(capabilityAdmin),
	}, server.listRestoreFolder)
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

func (server *Server) listRestorePlaces(ctx context.Context, input *AuthorizationHeader) (*RestorePlacesOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return restorePlaces(dependencies), nil
}

// restorePlaces is each place a restore's picker opens at, for a caller already let through: an admin,
// or the setup code on a new server.
func restorePlaces(dependencies *Dependencies) *RestorePlacesOutput {
	output := &RestorePlacesOutput{}
	output.Body.Places = []RestorePlaceBody{}
	output.Body.BackupEndings = backup.NameEndings()
	for _, place := range []string{backup.PlaceBackups, backup.PlaceCopies} {
		folder, folderErr := dependencies.Backups.FolderOf(place)
		if errors.Is(folderErr, backup.ErrNoSuchPlace) {
			continue
		}
		output.Body.Places = append(output.Body.Places, RestorePlaceBody{Place: place, Directory: folder})
	}
	return output
}

func (server *Server) listRestoreFolder(ctx context.Context, input *RestoreFolderInput) (*RestoreFolderOutput, error) {
	if _, _, err := server.requireAdmin(ctx, input.Authorization); err != nil {
		return nil, err
	}
	listing, err := instancedir.ListFolder(input.Path)
	if err != nil {
		return nil, invalidRequestAt(http.StatusUnprocessableEntity, "query.path", err.Error())
	}
	return restoreFolder(input.Path, listing), nil
}

// restoreFolder is the answer of a folder listed for a restore's picker.
func restoreFolder(path string, listing instancedir.FolderListing) *RestoreFolderOutput {
	output := &RestoreFolderOutput{Body: RestoreFolderBody{
		Path: path, State: listing.State, Failure: listing.Failure, Folders: listing.Folders,
		Files: listing.Files, HiddenCount: listing.HiddenCount, LinkCount: listing.LinkCount,
		UnreadableNameCount: listing.UnreadableNameCount, UnlistedFileCount: listing.UnlistedFileCount,
		IsFilesCut: listing.IsFilesCut,
	}}
	if listing.IsNotAllowed {
		output.Body.FailureKind = "notAllowed"
	}
	return output
}

func (server *Server) checkRestore(ctx context.Context, input *CheckRestoreInput) (*CheckRestoreOutput, error) {
	dependencies, _, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.checkForRestore(ctx, dependencies, input.Body.Path, isFromHome(ctx))
}

// checkForRestore copies the backup at path aside and checks it, for a caller already let through;
// fromHome is whether that caller asks from home, which only says whether they may be locked out.
func (server *Server) checkForRestore(
	ctx context.Context, dependencies *Dependencies, path string, fromHome bool,
) (*CheckRestoreOutput, error) {
	check, err := dependencies.Backups.CheckBackup(ctx, path)
	if err != nil {
		if refused := checkRefusal(err); refused != nil {
			return nil, refused
		}
		return nil, server.logInternalError(ctx, "check a backup for a restore", err)
	}
	output := &CheckRestoreOutput{}
	output.Body.CheckID, output.Body.Path, output.Body.Name = check.ID, path, filepath.Base(path)
	output.Body.SizeBytes, output.Body.MadeAtMs = check.SizeBytes, check.ModifiedAt.UnixMilli()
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
	case errors.Is(err, instancedir.ErrNotAnAbsolutePath), errors.Is(err, instancedir.ErrNotAPlainName),
		errors.Is(err, instancedir.ErrBeingMade):
		return invalidRequestAt(http.StatusUnprocessableEntity, "body.path", err.Error())
	case errors.Is(err, backup.ErrNoBackupEnding):
		return newError(http.StatusUnprocessableEntity, CodeNotABackup, err.Error())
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
