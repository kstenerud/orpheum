// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"context"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// EndSignInsAfterRestore ends, in one write, every sign-in a restored backup kept: a backup holds the
// sessions of its day, those ended since among them (file-picker.md §10). It revokes every grant of
// the kinds session, cast, join, api_key, adapter and issued_secret (registration and reset links,
// and device secrets) not revoked already, after deleting their locators. A node's and a relay's
// grants stay, so the node still connects, and so do a person's own link (kind link) and an
// invitation, which a guest comes in by and an admin revokes again as easily (D890 §1). A restore
// calls it on the database it makes, before any server runs on it, so no Service is open on that
// database to be told.
func EndSignInsAfterRestore(ctx context.Context, database *store.Database, now time.Time) error {
	revokedAt := now.UnixMilli()
	err := database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if err := queries.DeleteLocatorsOfSignIns(ctx); err != nil {
			return fmt.Errorf("delete the sign-ins' locators: %w", err)
		}
		if err := queries.RevokeSignIns(ctx, &revokedAt); err != nil {
			return fmt.Errorf("revoke the sign-ins: %w", err)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("end the restored sign-ins: %w", err)
	}
	return nil
}
