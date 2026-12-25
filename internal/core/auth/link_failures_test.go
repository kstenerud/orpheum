// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// One wrong secret makes its address wait LinkWait: an IPv6 address's whole /64 waits, another /64
// of the same /48 and another IPv4 address do not, and the wait ends on time (D778 §1, §2).
func TestLinkFailures_OneWrongSecretMakesItsAddressWaitFiveSeconds(t *testing.T) {
	t.Parallel()
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 21, 12, 0, 30, 0, time.UTC))
	failures := NewLinkFailures(fakeClock)
	if failures.IsWaiting("2001:db8:1:2::5") {
		t.Fatal("an address that gave no wrong secret waits")
	}
	failures.Fail("2001:db8:1:2::5")
	failures.Fail("192.0.2.1")
	for address, wantWaiting := range map[string]bool{
		"2001:db8:1:2::5": true, "2001:db8:1:2:ffff::9": true, "2001:db8:1:3::5": false,
		"192.0.2.1": true, "192.0.2.2": false,
	} {
		if got := failures.IsWaiting(address); got != wantWaiting {
			t.Errorf("after a wrong secret, %s waits: %v; want %v", address, got, wantWaiting)
		}
	}
	fakeClock.Advance(LinkWait - time.Millisecond)
	if !failures.IsWaiting("2001:db8:1:2::5") {
		t.Error("an address waits less than LinkWait")
	}
	fakeClock.Advance(time.Millisecond)
	if failures.IsWaiting("2001:db8:1:2::5") || failures.IsWaiting("192.0.2.1") {
		t.Error("an address still waits LinkWait after its wrong secret")
	}
}

// The core's count is every wrong secret in the last hour, from anywhere, for the Network page; it
// limits nothing (D778 §2).
func TestLinkFailures_TheCoreCountsTheHoursWrongSecretsAndLimitsNothingByThem(t *testing.T) {
	t.Parallel()
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 21, 12, 0, 0, 0, time.UTC))
	failures := NewLinkFailures(fakeClock)
	for range 12 { // one each four minutes, the last at 44
		failures.Fail("192.0.2.1")
		fakeClock.Advance(4 * time.Minute)
	}
	if got := failures.AtTheCore(); got != 12 {
		t.Errorf("the core counts %d wrong secrets in the hour; want 12", got)
	}
	if failures.IsWaiting("198.51.100.1") {
		t.Error("a new address waits for the core's count")
	}
	// At 65 minutes, the first two, at 0 and 4, have left the hour.
	fakeClock.Advance(17 * time.Minute)
	if got := failures.AtTheCore(); got != 10 {
		t.Errorf("the core counts %d wrong secrets in the hour; want 10, the first two gone", got)
	}
}
