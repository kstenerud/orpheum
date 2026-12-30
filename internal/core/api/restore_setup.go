// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/backup"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// A restore onto a new server is the admin's restore (restore.go) let through by the setup code rather
// than an admin's session, while no account exists (file-picker.md §9.4): the code is in the body,
// never the address, and is checked, under its own limit, before any file is opened.

// SetupRestoreFilesInput lists the places a restore onto a new server may take a backup from.
type SetupRestoreFilesInput struct {
	Body struct {
		SetupCode string `doc:"The one-time code the server logged at start" json:"setupCode" minLength:"1" writeOnly:"true"` //nolint:lll // one tag
	}
}

// SetupCheckRestoreInput names a backup to check for a restore onto a new server: a place and a plain
// file name, never a path.
type SetupCheckRestoreInput struct {
	Body struct {
		SetupCode string `doc:"The one-time code the server logged at start" json:"setupCode" minLength:"1" writeOnly:"true"` //nolint:lll // one tag
		Place     string `enum:"backups,copies"                              json:"place"`
		Name      string `json:"name"                                        minLength:"1"`
	}
}

// SetupEndRestoreCheckInput names the check of a restore onto a new server to end.
type SetupEndRestoreCheckInput struct {
	Body struct {
		SetupCode string `doc:"The one-time code the server logged at start" json:"setupCode" minLength:"1" writeOnly:"true"` //nolint:lll // one tag
		CheckID   string `json:"checkId"                                     minLength:"1"`
	}
}

// SetupAskRestoreInput asks for the restore of a checked backup onto a new server, with the keys'
// password or the choice to go without them. There is no own password: no account exists to have one.
type SetupAskRestoreInput struct {
	Body struct {
		SetupCode    string `doc:"The one-time code the server logged at start" json:"setupCode" minLength:"1" writeOnly:"true"` //nolint:lll // one tag
		CheckID      string `json:"checkId"                                     minLength:"1"`
		KeysPassword string `json:"keysPassword,omitempty"                      writeOnly:"true"`
		WithoutKeys  bool   `json:"withoutKeys,omitempty"`
	}
}

func (server *Server) registerSetupRestore() {
	tags := []string{tagSetupAndAuth}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listSetupRestoreFiles", Method: http.MethodPost, Path: "/setup/backups/files", Tags: tags,
		Summary:    "Before the first account, list each place a restore may take a backup from (file-picker.md §9.4)",
		Extensions: callableBy(capabilityNone),
	}, server.listSetupRestoreFiles)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "checkSetupRestore", Method: http.MethodPost, Path: "/setup/backups/check", Tags: tags,
		Summary:    "Before the first account, copy a backup aside and check it for a restore (file-picker.md §9.4)",
		Extensions: callableBy(capabilityNone),
	}, server.checkSetupRestore)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "endSetupRestoreCheck", Method: http.MethodPost, Path: "/setup/backups/cancel", Tags: tags,
		DefaultStatus: http.StatusNoContent,
		Summary:       "Before the first account, end a check of a backup and remove its copy (file-picker.md §9.4)",
		Extensions:    callableBy(capabilityNone),
	}, server.endSetupRestoreCheck)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "askSetupRestore", Method: http.MethodPost, Path: "/setup/backups/restore", Tags: tags,
		DefaultStatus: http.StatusAccepted,
		Summary: "Before the first account, ask for the restore of a checked backup; the server then restarts, " +
			"or halts until started again (file-picker.md §9.4)",
		Extensions: callableBy(capabilityNone),
	}, server.askSetupRestore)
}

// setupCodesRefusal is the API's error for too many wrong setup codes, or nil for another error.
func setupCodesRefusal(err error) *Error {
	if errors.Is(err, auth.ErrTooManySetupCodes) {
		return newError(http.StatusTooManyRequests, CodeRateLimited, auth.ErrTooManySetupCodes.Error())
	}
	return nil
}

// requireSetupCode lets through a caller with the setup code while no account exists (auth's
// CheckSetupCode), before anything else is looked at.
func (server *Server) requireSetupCode(ctx context.Context, code string) (*Dependencies, error) {
	dependencies, err := server.readyDependencies()
	if err != nil {
		return nil, err
	}
	if err = dependencies.Auth.CheckSetupCode(ctx, dependencies.SetupCodes, code); err != nil {
		return nil, server.authError(ctx, "check the setup code for a restore", err)
	}
	return dependencies, nil
}

func (server *Server) listSetupRestoreFiles(
	ctx context.Context, input *SetupRestoreFilesInput,
) (*RestoreFilesOutput, error) {
	dependencies, err := server.requireSetupCode(ctx, input.Body.SetupCode)
	if err != nil {
		return nil, err
	}
	return server.restoreFiles(ctx, dependencies)
}

func (server *Server) checkSetupRestore(
	ctx context.Context, input *SetupCheckRestoreInput,
) (*CheckRestoreOutput, error) {
	dependencies, err := server.requireSetupCode(ctx, input.Body.SetupCode)
	if err != nil {
		return nil, err
	}
	return server.checkForRestore(ctx, dependencies, input.Body.Place, input.Body.Name, isFromHome(ctx))
}

func (server *Server) endSetupRestoreCheck(ctx context.Context, input *SetupEndRestoreCheckInput) (*struct{}, error) {
	dependencies, err := server.requireSetupCode(ctx, input.Body.SetupCode)
	if err != nil {
		return nil, err
	}
	return server.endCheck(ctx, dependencies, input.Body.CheckID)
}

// askSetupRestore answers POST /setup/backups/restore: the setup code, then the order, written while
// still no account exists (auth's WithNoAccount), and the setup code removed with it, so no first admin
// is made in the moment before the server restarts or halts. At the next start a restore that brought
// an account leaves no setup code, and one that did not is given a new one (auth's EnsureSetupCode).
func (server *Server) askSetupRestore(ctx context.Context, input *SetupAskRestoreInput) (*AskRestoreOutput, error) {
	keysPassword := secrets.NewValue(input.Body.KeysPassword)
	dependencies, err := server.requireSetupCode(ctx, input.Body.SetupCode)
	if err != nil {
		return nil, err
	}
	choice := backup.RestoreChoice{KeysPassword: keysPassword, WithoutKeys: input.Body.WithoutKeys}
	return server.orderRestore(ctx, dependencies, input.Body.CheckID, choice, func(write func() error) error {
		return dependencies.Auth.WithNoAccount(ctx, func() error {
			if writeErr := write(); writeErr != nil {
				return writeErr
			}
			// The order is written: a code that outlives it only leaves /setup open until the restart.
			if removeErr := dependencies.SetupCodes.Remove(); removeErr != nil {
				server.logger.ErrorContext(ctx, "the setup code was not removed with a restore's order",
					slogx.EventKey, "setupCodeNotRemoved", "err", removeErr)
			}
			return nil
		})
	})
}
