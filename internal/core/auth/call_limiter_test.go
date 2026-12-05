// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
)

// The limits these tests count under: a few requests a minute and things an hour.
var (
	fewRequests = CallLimit{Most: 3, Window: time.Minute}
	fewThings   = CallLimit{Most: 10, Window: time.Hour}
)

// A caller's requests past their limit are refused until the oldest leaves the window, and the
// refusal says when that is; another caller is counted apart (D619).
func TestCallLimiter_RefusesRequestsPastTheLimitUntilTheOldestLeaves(t *testing.T) {
	t.Parallel()
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC))
	calls := NewCallLimiter(fakeClock)
	for index := range 3 {
		if _, isAllowed := calls.Take("192.0.2.1", fewRequests, fewThings, 1); !isAllowed {
			t.Fatalf("request %d of 3 is refused", index+1)
		}
		fakeClock.Advance(10 * time.Second)
	}
	retryAfter, isAllowed := calls.Take("192.0.2.1", fewRequests, fewThings, 1)
	if isAllowed || retryAfter != 30*time.Second {
		t.Errorf("the fourth request is allowed %v, to retry after %v; want refused, after 30s", isAllowed, retryAfter)
	}
	if _, isAllowed := calls.Take("192.0.2.2", fewRequests, fewThings, 1); !isAllowed {
		t.Error("another caller is refused for the first's requests")
	}
	fakeClock.Advance(30 * time.Second)
	if _, isAllowed := calls.Take("192.0.2.1", fewRequests, fewThings, 1); !isAllowed {
		t.Error("a request once the oldest left the window is refused")
	}
}

// Things are counted by how many a request asks: a request that would pass the limit counts
// nothing, and waits until enough of the oldest leave for all of it.
func TestCallLimiter_CountsThingsByHowManyARequestAsks(t *testing.T) {
	t.Parallel()
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC))
	calls := NewCallLimiter(fakeClock)
	many := CallLimit{Most: 100, Window: time.Minute}
	if _, isAllowed := calls.Take("192.0.2.1", many, fewThings, 4); !isAllowed {
		t.Fatal("4 things of 10 are refused")
	}
	fakeClock.Advance(10 * time.Minute)
	if _, isAllowed := calls.Take("192.0.2.1", many, fewThings, 4); !isAllowed {
		t.Fatal("8 things of 10 are refused")
	}
	retryAfter, isAllowed := calls.Take("192.0.2.1", many, fewThings, 3)
	if isAllowed || retryAfter != 50*time.Minute {
		t.Errorf("11 things of 10 are allowed %v, to retry after %v; want refused, after 50m", isAllowed, retryAfter)
	}
	if _, isRoom := calls.Take("192.0.2.1", many, fewThings, 2); !isRoom {
		t.Error("10 things of 10 are refused after a refusal that should have counted nothing")
	}
	retryAfter, isAllowed = calls.Take("192.0.2.1", many, fewThings, 11)
	if isAllowed || retryAfter != time.Hour {
		t.Errorf("more things than the limit ever holds are allowed %v, after %v; want refused, after the window",
			isAllowed, retryAfter)
	}
}
