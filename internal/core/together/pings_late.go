// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"context"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// eventPingsLate is the log line of a device's ping heard late (notePing).
const eventPingsLate = "pingsLate"

// pingsLateAfter is how much later than its device sent it a ping may be heard, against the ping
// before it, before the core logs it: far past a round trip's wobble, well inside the 30 s a page
// waits on two pings unanswered before it drops its connection.
const pingsLateAfter = 5 * time.Second

// pingHeard is a device's last ping: its own time on it (its tMono) and when the core heard it.
type pingHeard struct {
	tMono int64
	at    time.Time
}

// notePing logs a ping that took pingsLateAfter or more longer to reach the core than the one
// before it: sent so far apart, heard so much further apart. It tells a link that held what the
// device sent from a device that sent late: a remote's choice of a cast's sound reached the core
// 37 s after the press before it, its connection never dropped, and nothing said which of the two
// held it (the owner's Chromecast, staging, 2026-12-31). A ping whose time did not move on, a page
// loaded again with its clock begun anew, is measured from, not against.
func (current *session) notePing(ctx context.Context, who *member, from *device, tMono int64, now time.Time) {
	last := from.lastPing
	from.lastPing = pingHeard{tMono: tMono, at: now}
	if last.at.IsZero() || tMono <= last.tMono {
		return
	}
	sentApart := time.Duration(tMono-last.tMono) * time.Millisecond
	heardApart := now.Sub(last.at)
	if heardApart-sentApart < pingsLateAfter {
		return
	}
	current.logger.InfoContext(ctx, "watch together: a device's ping reached the core late",
		append(current.deviceAttributes(who, from), slogx.EventKey, eventPingsLate,
			"sentApartMs", sentApart.Milliseconds(), "heardApartMs", heardApart.Milliseconds(),
			"lateMs", (heardApart-sentApart).Milliseconds(), "role", string(from.role))...)
}
