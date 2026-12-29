// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"errors"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/auth"
)

// The own password a signed-in admin gives again is refused at its field when it is not theirs, and as
// too many tries, a 429, once CheckPassword's own limit is reached (file-picker.md §10); anything else is
// left for the caller's internal error.
func TestOwnPasswordRefusal_SaysTooManyTriesAndAWrongPasswordAtItsField(t *testing.T) {
	t.Parallel()
	wrong, isAPIError := errors.AsType[*Error](ownPasswordRefusal(auth.ErrWrongPassword, "ownPassword", "check"))
	if !isAPIError || wrong.status != http.StatusUnprocessableEntity {
		t.Errorf("a wrong password: %v, want a 422 at its field", wrong)
	}
	limited, isAPIError := errors.AsType[*Error](ownPasswordRefusal(
		errors.Join(errors.New("context"), auth.ErrTooManyPasswordChecks), "password", "check"))
	if !isAPIError || limited.status != http.StatusTooManyRequests || limited.ErrorBody.Error.Code != CodeRateLimited {
		t.Errorf("too many tries: %v, want a 429 rateLimited", limited)
	}
	other := ownPasswordRefusal(errors.New("disk"), "password", "check")
	if apiError := (*Error)(nil); errors.As(other, &apiError) {
		t.Error("another failure: an API error, want it left for the caller")
	}
}
