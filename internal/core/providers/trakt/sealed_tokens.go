// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// SealedTokens is the tokens the Trakt links keep sealed, as a rotation of secret.key re-seals
// them: a secrets.BoundTable.
type SealedTokens struct{}

// BoundValues is every link's two tokens, by the identity each is bound to.
func (SealedTokens) BoundValues(ctx context.Context, queries *sqlcgen.Queries) (map[string][]byte, error) {
	rows, err := queries.ListTraktLinkTokens(ctx)
	if err != nil {
		return nil, fmt.Errorf("list Trakt tokens: %w", err)
	}
	values := make(map[string][]byte, 2*len(rows))
	for _, row := range rows {
		values[identity(row.UserID, "access")] = row.AccessToken
		values[identity(row.UserID, "refresh")] = row.RefreshToken
	}
	return values, nil
}

// KeepBound writes each token re-sealed back to its link; a token not re-sealed stays as it is.
func (SealedTokens) KeepBound(ctx context.Context, queries *sqlcgen.Queries, resealed map[string][]byte) error {
	rows, err := queries.ListTraktLinkTokens(ctx)
	if err != nil {
		return fmt.Errorf("list Trakt tokens: %w", err)
	}
	for _, row := range rows {
		access, refresh := row.AccessToken, row.RefreshToken
		if sealed, isResealed := resealed[identity(row.UserID, "access")]; isResealed {
			access = sealed
		}
		if sealed, isResealed := resealed[identity(row.UserID, "refresh")]; isResealed {
			refresh = sealed
		}
		err = queries.SetTraktLinkTokens(ctx, sqlcgen.SetTraktLinkTokensParams{
			AccessToken: access, RefreshToken: refresh, UserID: row.UserID,
		})
		if err != nil {
			return fmt.Errorf("keep a Trakt link's tokens re-sealed: %w", err)
		}
	}
	return nil
}
