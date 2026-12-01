// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"log/slog"
	"time"

	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// castsGoneEvery is how often the casts whose castee is silent, or never answered, are looked for: a
// bound on how late, past together.CastSilentAfter's 20 s or together.CastUnansweredAfter, a cast ends and
// its sender is told (D555 §3, D358 §4); a look reads memory alone.
const castsGoneEvery = time.Second

// goneReceivers is what knows which guest receivers' casts are over, and tells a cast's sender it
// ended: live.Registry.
type goneReceivers interface {
	EndGuests() []live.Guest
	IsGuest(userID, deviceID int64) bool
	GuestCastsEndingIdle() []live.Cast
	End(userID, deviceID, castID int64) (live.Cast, error)
	EndHubEnded(userID, castID int64) (live.Cast, error)
}

// guestRemover removes a guest receiver's device, its sign-in with it: auth.Service.
type guestRemover interface {
	RemoveGuestReceiver(ctx context.Context, userID, deviceID int64) error
	RemoveEveryGuestReceiver(ctx context.Context, isLive func(userID, deviceID int64) bool) error
}

// castEnder ends a cast, each of its devices told why, and those whose castee is silent of itself:
// together.Hub.
type castEnder interface {
	EndCast(sessionID, userID int64, reason string) error
	EndSilentCasts() []together.EndedCast
	EndUnansweredCasts() []together.EndedCast
	EndGuestCasts(unansweredAfter, idleAfter time.Duration) []together.EndedCast
	CastIdleFor(sessionID, userID int64) (time.Duration, error)
}

// endGoneCasts ends, at each tick until ctx ends, the casts whose castee the hub heard nothing from
// for together.CastSilentAfter, by each cast's own deadline, their senders told (D555 §3), and those
// whose receiver left its question unanswered for together.CastUnansweredAfter, ended as
// unanswered by the hub too (D358 §4), and the casts to a guest receiver a device code made with nothing played for
// live.GuestIdleAfter, ended as idle (D469 §3), and a guest's casts by link by the same waits, on the
// hub's one end path (D555 §2, §5); then it removes each guest receiver whose cast is
// over, or that none was cast to in time (D465 §1). As it starts, it removes the guest receivers a stopped core left.
func endGoneCasts(
	ctx context.Context, casts goneReceivers, hub castEnder, guests guestRemover, tick <-chan time.Time,
	logger *slog.Logger,
) {
	if err := guests.RemoveEveryGuestReceiver(ctx, casts.IsGuest); err != nil {
		logger.ErrorContext(ctx, "cast: the guest receivers a stopped core left were not removed",
			slogx.EventKey, "guestReceiversLeftNotRemoved", "err", err)
	}
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick:
		}
		tellHubEnded(ctx, casts, hub.EndSilentCasts(), together.CastReceiverGone, logger)
		tellHubEnded(ctx, casts, hub.EndUnansweredCasts(), together.CastUnanswered, logger)
		for _, ended := range hub.EndGuestCasts(together.CastUnansweredAfter, live.GuestIdleAfter) {
			logger.InfoContext(ctx, "cast: a guest's cast by link ended, never answered or idle",
				slogx.EventKey, "guestLinkCastEnded",
				"castId", ended.CastID)
		}
		endIdleGuestCasts(ctx, casts, hub, logger)
		for _, guest := range casts.EndGuests() {
			if err := guests.RemoveGuestReceiver(ctx, guest.UserID, guest.DeviceID); err != nil {
				logger.ErrorContext(ctx, "cast: a guest receiver was not removed",
					slogx.EventKey, "guestReceiverRemoveFailed", "userId", guest.UserID,
					"deviceId", guest.DeviceID, "err", err)
				continue
			}
			logger.InfoContext(ctx, "cast: a guest receiver was removed, its cast over",
				slogx.EventKey, "guestReceiverRemoved", "userId", guest.UserID,
				"deviceId", guest.DeviceID)
		}
	}
}

// tellHubEnded tells the senders of the casts the hub ended, each by the registry's EndHubEnded, and
// logs each with why the hub ended it: its castee silent, or never answered.
func tellHubEnded(
	ctx context.Context, casts goneReceivers, ended []together.EndedCast, why string, logger *slog.Logger,
) {
	for _, each := range ended {
		gone, err := casts.EndHubEnded(each.UserID, each.CastID)
		if err != nil {
			continue // ended meanwhile
		}
		logger.InfoContext(ctx, "cast: the hub ended a cast", slogx.EventKey, "hubCastEnded", "why", why,
			"castId", gone.ID, "userId", gone.UserID, "to", gone.ReceiverDeviceID)
	}
}

// endIdleGuestCasts ends each cast to a guest receiver a device code made that has had nothing
// playing for live.GuestIdleAfter, as idle (D469 §3): its sender's pages are told, and the guest is
// removed with the casts' other ends.
func endIdleGuestCasts(ctx context.Context, casts goneReceivers, hub castEnder, logger *slog.Logger) {
	for _, each := range casts.GuestCastsEndingIdle() {
		idle, err := hub.CastIdleFor(each.ID, each.UserID)
		if err != nil || idle < live.GuestIdleAfter {
			continue
		}
		if _, err = casts.End(each.UserID, each.ReceiverDeviceID, each.ID); err != nil {
			continue // ended meanwhile
		}
		_ = hub.EndCast(each.ID, each.UserID, together.CastIdle) //nolint:errcheck // each is ended
		logger.InfoContext(ctx, "cast: a cast to a guest receiver ended, idle",
			slogx.EventKey, "guestCastIdleEnded", "castId", each.ID,
			"userId", each.UserID, "to", each.ReceiverDeviceID, "idleForMs", idle.Milliseconds())
	}
}
