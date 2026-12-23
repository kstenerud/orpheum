// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"context"
	"fmt"

	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// SealedLinks is the links the grants keep sealed (keptOfLink), as a rotation of secret.key
// re-seals them: a secrets.BoundTable.
type SealedLinks struct{}

// BoundValues is every grant's sealed link, by the identity it is bound to.
func (SealedLinks) BoundValues(ctx context.Context, queries *sqlcgen.Queries) (map[string][]byte, error) {
	rows, err := queries.ListSealedGrantLinks(ctx)
	if err != nil {
		return nil, fmt.Errorf("list sealed links: %w", err)
	}
	values := make(map[string][]byte, len(rows))
	for _, row := range rows {
		values[grantIdentity(row.SecretSha256)] = row.LinkSealed
	}
	return values, nil
}

// KeepBound writes each link re-sealed back to its grant; a link not re-sealed stays as it is.
func (SealedLinks) KeepBound(ctx context.Context, queries *sqlcgen.Queries, resealed map[string][]byte) error {
	rows, err := queries.ListSealedGrantLinks(ctx)
	if err != nil {
		return fmt.Errorf("list sealed links: %w", err)
	}
	for _, row := range rows {
		sealed, isResealed := resealed[grantIdentity(row.SecretSha256)]
		if !isResealed {
			continue
		}
		err = queries.SetGrantLinkSealed(ctx, sqlcgen.SetGrantLinkSealedParams{
			LinkSealed: sealed, SecretSha256: row.SecretSha256,
		})
		if err != nil {
			return fmt.Errorf("keep a link re-sealed: %w", err)
		}
	}
	return nil
}
