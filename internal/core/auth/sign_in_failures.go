// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"context"
	"fmt"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// A failed sign-in's trace (D861 §5): told to a listener with the name tried and the address, never
// the password, and counted on the account until its next success.

// OnSignInFailed has onFailed told of each sign-in refused for its name or password, with the name
// tried and the address it came from, never the password: a name nobody has as much as one somebody
// has (D861 §5). Set at assembly.
func (service *Service) OnSignInFailed(onFailed func(ctx context.Context, name, address string)) {
	service.onSignInFailed = onFailed
}

// recordSignInFailure counts a wrong password on userID's account, with when and from address, until
// their next sign-in, and tells of it as name tried it (D861 §5).
func (service *Service) recordSignInFailure(ctx context.Context, userID int64, name, address string) error {
	service.tellSignInFailed(ctx, name, address)
	failedAtMs := service.clock.Now().UnixMilli()
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return queries.RecordSignInFailure(ctx, sqlcgen.RecordSignInFailureParams{
			ID: userID, FailedAtMs: &failedAtMs, Address: ptr.NilIfZero(address),
		})
	})
	if err != nil {
		return fmt.Errorf("record the failed sign-in: %w", err)
	}
	return nil
}

// tellSignInFailed tells OnSignInFailed's listener, if any, that a sign-in as name from address failed.
func (service *Service) tellSignInFailed(ctx context.Context, name, address string) {
	if service.onSignInFailed != nil {
		service.onSignInFailed(ctx, name, address)
	}
}

// FailedSignIns are the sign-ins with a wrong password on an account since its last that
// succeeded (D861 §5): how many, and when and from where the last came; all zero for none.
type FailedSignIns struct {
	Count       int64
	LastAt      time.Time
	LastAddress string
}

// SignInFailures are the failed sign-ins on userID's account since its last success, or ErrNoUser.
func (service *Service) SignInFailures(ctx context.Context, userID int64) (FailedSignIns, error) {
	user, err := liveUser(ctx, service.database.Read(), userID)
	if err != nil {
		return FailedSignIns{}, err
	}
	return FailedSignIns{
		Count: user.SignInFailures, LastAt: millisecondsOrZero(user.LastSignInFailureAtMs),
		LastAddress: ptr.ValueOrZero(user.LastSignInFailureAddress),
	}, nil
}
