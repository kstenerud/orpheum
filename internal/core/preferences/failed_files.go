// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"context"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// axisFailedFilesLastLook is an admin's axis at the user scope: when they last looked at the list
// of files that failed, and the rows keeping no time they saw then (D583 §3).
const axisFailedFilesLastLook = "failedFilesLastLook"

// FailedFilesLastLook is an admin's last look at the list of files that failed.
type FailedFilesLastLook struct {
	// At is when they looked; zero until they have.
	At time.Time
	// UndatedKeys are the rows keeping no time that the list held then, by their keys: a time
	// cannot say whether such a row is new.
	UndatedKeys []string
}

// storedFailedFilesLastLook is a FailedFilesLastLook as its preference keeps it.
type storedFailedFilesLastLook struct {
	AtMs        int64    `json:"atMs"`
	UndatedKeys []string `json:"undatedKeys"`
}

// FailedFilesLastLook is userID's last look at the list of files that failed; the zero look until they
// have looked.
func (service *Service) FailedFilesLastLook(ctx context.Context, userID int64) (FailedFilesLastLook, error) {
	personal, err := service.database.Read().ListPreferencesAtScope(ctx, sqlcgen.ListPreferencesAtScopeParams{
		UserID: userID, Scope: scopeUser, ScopeID: 0,
	})
	if err != nil {
		return FailedFilesLastLook{}, fmt.Errorf("read user %d's preferences: %w", userID, err)
	}
	for _, preference := range personal {
		if preference.Axis != axisFailedFilesLastLook {
			continue
		}
		var stored storedFailedFilesLastLook
		if err := strictjson.Unmarshal([]byte(preference.ValueJSON), &stored); err != nil {
			return FailedFilesLastLook{}, fmt.Errorf("read user %d's %s: %w", userID, axisFailedFilesLastLook, err)
		}
		return FailedFilesLastLook{At: time.UnixMilli(stored.AtMs), UndatedKeys: stored.UndatedKeys}, nil
	}
	return FailedFilesLastLook{}, nil
}

// LookAtFailedFiles keeps that userID looks at the list of files that failed now, and saw the rows
// keeping no time that undatedKeys name; it returns the look kept.
func (service *Service) LookAtFailedFiles(
	ctx context.Context, userID int64, undatedKeys []string,
) (FailedFilesLastLook, error) {
	if undatedKeys == nil {
		undatedKeys = []string{}
	}
	look := FailedFilesLastLook{At: service.clock.Now(), UndatedKeys: undatedKeys}
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return service.set(ctx, queries, replacing,
			place{userID: userID, scope: scopeUser, axis: axisFailedFilesLastLook},
			storedFailedFilesLastLook{AtMs: look.At.UnixMilli(), UndatedKeys: undatedKeys})
	})
	if err != nil {
		return FailedFilesLastLook{}, fmt.Errorf("keep user %d's %s: %w", userID, axisFailedFilesLastLook, err)
	}
	return look, nil
}
