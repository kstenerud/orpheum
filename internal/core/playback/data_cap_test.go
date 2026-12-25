// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/decide"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// A playback's data cap is its ceiling, told with each chunk, so a quality chosen while it plays
// reaches its player at the next chunk; where another ceiling is lower, that one is told (D850 §4).
func TestCeilingOf_IsTheDataCapWhereNothingLowerHoldsIt(t *testing.T) {
	t.Parallel()
	clock := clocktest.NewFake(time.Date(2026, 12, 25, 14, 0, 0, 0, time.UTC))
	service := uploadService(clock, 0, map[string]*tokenPlayback{
		"capped":   {fileID: 1, ladder: filmOnesLadder, dataCapKbps: 1000, lastUsedAt: clock.Now()},
		"uncapped": {fileID: 1, ladder: filmOnesLadder, lastUsedAt: clock.Now()},
	})
	if got := service.CeilingOf("capped"); got != 1000 {
		t.Errorf("a playback capped at 1000 kbit/s has a ceiling of %d; want 1000", got)
	}
	if got := service.CeilingOf("uncapped"); got != 0 {
		t.Errorf("a playback with no cap has a ceiling of %d; want none", got)
	}
}

// Under a data cap a film plays from its ladder, a wish, but for its own file chosen where the file
// is within the cap; with no cap the person's preference stands (D488 §4, D491 §4, D493).
func TestDeliveryUnderCap_IsTheLadderButForAnOriginalChosenWithinTheCap(t *testing.T) {
	t.Parallel()
	for _, each := range []struct {
		preferred         decide.Delivery
		capKbps, fileKbps int64
		want              decide.Delivery
	}{
		{"", 0, 2400, ""},
		{decide.Direct, 0, 2400, decide.Direct},
		{"", 1000, 2400, decide.HLS},
		{"", 5000, 2400, decide.HLS},
		{decide.Direct, 1000, 2400, decide.HLS},
		{decide.Direct, 2400, 2400, decide.Direct},
		{decide.Direct, 5000, 0, decide.HLS},
	} {
		if got := deliveryUnderCap(each.preferred, each.capKbps, each.fileKbps); got != each.want {
			t.Errorf("preferring %q under a cap of %d kbit/s, a file of %d: %q; want %q",
				each.preferred, each.capKbps, each.fileKbps, got, each.want)
		}
	}
}

// A start on the ladder keeps under both the upload left and the device's cap, either alone where
// the other sets no bound (D286 §5, D493).
func TestWithinDataCap_IsTheLowerOfTheUploadLeftAndTheCap(t *testing.T) {
	t.Parallel()
	for _, each := range []struct{ atMost, capKbps, want int64 }{
		{0, 0, 0}, {3000, 0, 3000}, {0, 400, 400}, {3000, 400, 400}, {300, 400, 300},
	} {
		if got := withinDataCap(each.atMost, each.capKbps); got != each.want {
			t.Errorf("with %d kbit/s of the upload left under a cap of %d: %d; want %d",
				each.atMost, each.capKbps, got, each.want)
		}
	}
}
