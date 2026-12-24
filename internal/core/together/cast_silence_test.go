// SPDX-License-Identifier: AGPL-3.0-or-later

package together_test

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/together"
)

// A cast's castee silent for CastSilentAfter has its cast ended (D555 §3), and its receiver, its
// connection lost that long, takes its film off as the core ends it (D823 §1): the span is
// testdata/cast-silence.json's, which web/packages/sdk's cast-state.test.ts reads too, so one side
// changed alone fails a test.
func TestCastSilentAfter_IsTheSpanTheReceiverTakesItsFilmOffAfter(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("testdata/cast-silence.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors struct {
		CastSilentAfterMs int64 `json:"castSilentAfterMs"`
	}
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if got := together.CastSilentAfter.Milliseconds(); got != vectors.CastSilentAfterMs {
		t.Fatalf("CastSilentAfter = %d ms; the file's is %d ms", got, vectors.CastSilentAfterMs)
	}
}
