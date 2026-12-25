// SPDX-License-Identifier: AGPL-3.0-or-later

package playback

import (
	"context"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/decide"
)

// Each device's quality for limited networks is kept by the core (D850 §1), and a start on a limited
// network has it applied by the core itself: the delivery the cap asks for (deliveryUnderCap) and the
// rung on the film's ladder it starts on (withinDataCap). From there the cap is part of the ceiling
// each of its chunks' answers tells its player (CeilingOf), so a cap changed while it plays holds it
// from its next chunk with no message of its own (ChangeDataCap, D850 §4). A start on a network not
// limited plays with no cap.

// dataCapOf is the cap a start plays under (D850 §1): its device's quality for limited networks where
// it is on a limited network, 0 for none where no limit was chosen, and none on a network not limited.
func (service *Service) dataCapOf(ctx context.Context, userID int64, request Request) (int64, error) {
	if !request.IsNetworkLimited {
		return 0, nil
	}
	return service.preferences.LimitedNetworkCapKbpsOf(ctx, service.database.Read(), userID, request.DeviceID)
}

// ChangeDataCap applies a change to the data saver of userID's device deviceID to its playbacks in
// progress (D850 §4): its quality for limited networks, read again, and where isNetworkLimited is not
// nil, whether it is on a limited network. Each plays under its cap from its next chunk (CeilingOf);
// its picture stays as its start decided it, so a film started on its own file is not moved to the
// ladder.
func (service *Service) ChangeDataCap(ctx context.Context, userID, deviceID int64, isNetworkLimited *bool) error {
	capKbps, err := service.preferences.LimitedNetworkCapKbpsOf(ctx, service.database.Read(), userID, deviceID)
	if err != nil {
		return err
	}
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	for _, known := range service.tokens.playbackByToken {
		if known.userID != userID || known.deviceID != deviceID {
			continue
		}
		if isNetworkLimited != nil {
			known.isNetworkLimited = *isNetworkLimited
		}
		known.dataCapKbps = 0
		if known.isNetworkLimited {
			known.dataCapKbps = capKbps
		}
	}
	return nil
}

// LadderOfDevice is the ladder of the playback userID's device deviceID started last, of those in
// progress, lowest rate first, for its data saver to be chosen from where the device shows none of
// its own, a cast's receiver (D850 §3): nil where it plays nothing, or plays the film's own file. A
// start on the film's own file, which keeps its ladder for its player to go over to, has it once its
// player has asked for a file of the ladder's chunks.
func (service *Service) LadderOfDevice(userID, deviceID int64) []chunks.Rung {
	service.tokens.mutex.Lock()
	defer service.tokens.mutex.Unlock()
	var last *tokenPlayback
	for _, known := range service.tokens.playbackByToken {
		if deviceID == 0 || known.userID != userID || known.deviceID != deviceID {
			continue
		}
		// Of two started at once, by the clock's reading, the later is the one the core numbered later.
		if last == nil || known.startedAt.After(last.startedAt) ||
			(known.startedAt.Equal(last.startedAt) && known.playbackID > last.playbackID) {
			last = known
		}
	}
	if last == nil || (last.decision.Delivery == decide.Direct && last.firstsFetched == 0) {
		return nil
	}
	return slices.Clone(last.ladder)
}

// deliveryUnderCap is the delivery a playback prefers under a data cap of capKbps, 0 for none, of a
// file whose own rate, every track of it, is fileKbps, 0 where not known (D488 §4, D491 §3, §4): the
// film's own file where the person chose it and the file is within the cap; else, under a cap, the
// ladder, whose rungs include the film's own picture; with no cap, what the person preferred. The
// ladder asked for is a wish (isWish), so a film with no ladder yet still plays its own file (D489).
func deliveryUnderCap(preferred decide.Delivery, capKbps, fileKbps int64) decide.Delivery {
	if capKbps <= 0 {
		return preferred
	}
	if preferred == decide.Direct && fileKbps > 0 && fileKbps <= capKbps {
		return decide.Direct
	}
	return decide.HLS
}

// withinDataCap is the most a start on the ladder may take, a picture's average with its sound's,
// under both what is left of the server's upload, atMostKbps (0 for no bound), and the data cap the
// start is under, capKbps (0 for none): a capped device starts on the highest rung under its cap, or the lowest,
// never above it while its player drops to it (staging, 2026-11-15: a phone capped at 400 kbit/s
// started at 2109 and had the own picture's chunks made). A start held under the cap counts as one
// held by the upload (chunks.Offer.IsHeldByUpload), its need the rung it took.
func withinDataCap(atMostKbps, capKbps int64) int64 {
	if capKbps <= 0 {
		return atMostKbps
	}
	if atMostKbps <= 0 {
		return capKbps
	}
	return min(atMostKbps, capKbps)
}
