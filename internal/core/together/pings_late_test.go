// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"strings"
	"testing"
	"time"
)

// A ping heard 22 s further from the one before than its device sent it is logged, with both gaps,
// so a link that held a remote's press is told from a page that sent it late (the owner's
// Chromecast, staging, 2026-12-31); one on time is not, nor the first after a page loaded again,
// its clock begun anew.
func TestHub_LogsAPingThatReachedTheCoreLate(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	device, _ := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	ping := func(tMono int64) {
		stage.hub.Handle(t.Context(), device, Inbound{Type: MessagePing, TMono: tMono})
	}
	ping(1_000)
	stage.clock.Advance(15 * time.Second)
	ping(16_000) // on time
	stage.clock.Advance(37 * time.Second)
	ping(31_000) // sent 15 s after the last, heard 37 s after
	stage.clock.Advance(15 * time.Second)
	ping(400) // a page loaded again
	var late []string
	for line := range strings.Lines(stage.logs.String()) {
		if strings.Contains(line, "logEvent=pingsLate") {
			late = append(late, line)
		}
	}
	if len(late) != 1 {
		t.Fatalf("logged %d late pings, want 1:\n%s", len(late), stage.logs)
	}
	for _, want := range []string{"sentApartMs=15000", "heardApartMs=37000", "lateMs=22000", "role=panel"} {
		if !strings.Contains(late[0], want) {
			t.Errorf("the late ping's line %q does not say %s", late[0], want)
		}
	}
}
