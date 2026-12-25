// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"errors"
	"fmt"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// A change of key that did not complete is refused saying which of the ways it ended, so the Network
// page can say each in its own words (D618 §1): a discovery that answers no change of key, one that
// refused it, one the change did not reach, and a core not enrolled at all.
func TestRekeyRefusal_SaysWhichWayTheChangeEnded(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		err    error
		status int
		code   Code
		reason ProviderReason
	}{
		{
			"not served", discovery.ErrRekeyNotServed, http.StatusServiceUnavailable, CodeProviderError,
			ReasonNotSupported,
		},
		{
			"refused", fmt.Errorf("%w: a sequence held", discovery.ErrRekeyRefused), http.StatusServiceUnavailable,
			CodeProviderError, ReasonRefused,
		},
		{
			"unreached", errors.New("dial: connection refused"), http.StatusBadGateway, CodeProviderError,
			ReasonUnavailable,
		},
		{"not enrolled", discovery.ErrNotEnrolled, http.StatusConflict, CodeConflict, ""},
	} {
		var failure *Error
		if !errors.As(rekeyRefusal(tc.err), &failure) {
			t.Fatalf("%s: rekeyRefusal(%v) is no API error", tc.name, tc.err)
		}
		reason := ProviderReason("")
		if detail, isProvider := failure.ErrorBody.Error.Detail.(ProviderRefusalDetailBody); isProvider {
			reason = detail.Reason
		}
		if failure.GetStatus() != tc.status || failure.ErrorBody.Error.Code != tc.code || reason != tc.reason {
			t.Errorf("%s: refused %d %s (%q); want %d %s (%q)", tc.name, failure.GetStatus(),
				failure.ErrorBody.Error.Code, reason, tc.status, tc.code, tc.reason)
		}
	}
	if rekeyRefusal(nil) != nil {
		t.Error("a change that completed is refused")
	}
}
