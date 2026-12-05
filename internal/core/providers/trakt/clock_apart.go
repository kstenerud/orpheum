// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"sync"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// clockApartWarned is how far this server's clock may be from Trakt's, by the Date of Trakt's
// answers, before the admin is warned: a play sent late carries this server's time, so a clock
// further off dates it wrongly at Trakt (D622 settled list).
const clockApartWarned = 2 * time.Minute

// clockApart is how far this server's clock was from Trakt's at Trakt's last dated answer, while it
// is more than clockApartWarned. A restart forgets it, and the next answer learns it again.
type clockApart struct {
	mutex   sync.Mutex
	isApart bool
	// by is this server's time less Trakt's, ahead positive, while isApart.
	by time.Duration
}

// noteTraktDate learns from date, the Date of an answer of Trakt's, how far this server's clock is
// from Trakt's. It is logged once as it goes past clockApartWarned and once as it comes back within.
func (links *Links) noteTraktDate(ctx context.Context, date time.Time) {
	apart := links.clock.Now().Sub(date)
	isApart := apart.Abs() > clockApartWarned
	links.clockApart.mutex.Lock()
	wasApart := links.clockApart.isApart
	links.clockApart.isApart, links.clockApart.by = isApart, 0
	if isApart {
		links.clockApart.by = apart
	}
	links.clockApart.mutex.Unlock()
	seconds := int64(apart / time.Second)
	switch {
	case isApart && !wasApart:
		links.logger.WarnContext(ctx, "this server's clock is more than two minutes from Trakt's: "+
			"plays sent late are dated by it", slogx.EventKey, "traktClockApart", "seconds", seconds)
	case !isApart && wasApart:
		links.logger.InfoContext(ctx, "this server's clock is within two minutes of Trakt's again",
			slogx.EventKey, "traktClockTogether", "seconds", seconds)
	}
}

// ClockApart is how far this server's clock is from Trakt's, ahead positive, and whether that is
// more than clockApartWarned, as Trakt's last dated answer said.
func (links *Links) ClockApart() (time.Duration, bool) {
	links.clockApart.mutex.Lock()
	defer links.clockApart.mutex.Unlock()
	return links.clockApart.by, links.clockApart.isApart
}
