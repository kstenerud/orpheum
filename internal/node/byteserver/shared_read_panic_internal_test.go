// SPDX-License-Identifier: AGPL-3.0-or-later

package byteserver

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// A shared read that panics answers each of its asks 500, and the place is read afresh at the next
// ask: no ask waits for ever on it, and the node goes on.
func TestSharedReads_AReadThatPanicsAnswersItsAsksAndIsReadAfresh(t *testing.T) {
	t.Parallel()
	var running sharedReads[int]
	asked := func(call *sharedRead[int]) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		answerShared(recorder, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/probe", nil), call)
		return recorder
	}
	if got := asked(running.join("/m", func() int { panic("a read's own code") })); got.Code !=
		http.StatusInternalServerError {
		t.Errorf("an ask of a read that panicked was answered %d; want 500", got.Code)
	}
	if got := asked(running.join("/m", func() int { return 7 })); got.Code != http.StatusOK ||
		got.Body.String() != "7" {
		t.Errorf("the next ask was answered %d %q; want the place read afresh, 7", got.Code, got.Body)
	}
}
