// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"time"
)

// EndAtStop ends every playback live as the core stops cleanly, each saying so on its "a playback
// ended" line, so a playback cut off by a restart reads apart from one its player left without a
// word. One idle past its time ends idle, as the next request would have found it; where the idle
// period cannot be read, every one ends as the core stopped. Called once no request can start another
// (cmd/orpheum's stop path).
func (service *Service) EndAtStop(ctx context.Context) {
	idle, err := service.tokenIdleExpiry(ctx)
	if err != nil {
		idle = 0
	}
	service.tokens.endAll(service.clock.Now(), idle)
}

// endAll forgets every playback: those idle for longer than idle, when idle is not zero, as idled
// out, the rest as the core stopped.
func (all *tokens) endAll(now time.Time, idle time.Duration) {
	all.mutex.Lock()
	defer all.unlock()
	for token, known := range all.playbackByToken {
		var idledOutAt time.Time
		if idle > 0 && now.Sub(known.lastUsedAt) > idle {
			idledOutAt = known.lastUsedAt.Add(idle)
		}
		all.forget(token, known, idledOutAt)
	}
}
