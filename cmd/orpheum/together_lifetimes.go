// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"time"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// togetherStaleEvery is how often Watch Together's idle sessions are ended: a bound on how late,
// against an idle end of an hour and more (D346); one look reads memory alone.
const togetherStaleEvery = time.Minute

// staleEnder ends what has outlived its lifetime: together.Hub.
type staleEnder interface {
	EndStale(ctx context.Context, lifetimes together.Lifetimes) []int64
}

// endStaleTogether ends, at each tick until ctx ends, the Watch Together sessions that have outlived
// the setting's idle end, read afresh each time (D346).
func endStaleTogether(
	ctx context.Context, hub staleEnder, config settingReader, tick <-chan time.Time, logger *slog.Logger,
) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick:
		}
		hub.EndStale(ctx, together.Lifetimes{
			Idle: lengthOrStarting(ctx, config, settings.TogetherIdleSessionEndHours, logger),
		})
	}
}
