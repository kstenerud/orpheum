// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"context"
)

// StartOnLadder starts a playback on its film's ladder (D260 §1, §2): every picture it is offered,
// its own copied first where its player decodes it, then each quality below. It starts at the top,
// or, with its link remembered at linkKbps, at the highest within linkShareForQualityPercent of it, or the
// lowest when none is; it starts that picture's run and the starting sound's from the chunk the
// playback's start window chooses around positionMs (chunkStartingNear), and returns the offer. The
// start is held lower still, within the playback's StartAtMostKbps (heldByUpload), and to a quality
// its node is expected to make at startSpeedPercent (heldByNodeSpeed), and never raised by either.
// Its player moves along the ladder by itself from there. A film with no grid yet is ErrNoGrid, and
// is read through; one that offers no picture, ErrNoQualityOffered, or ErrTooSlowToEncode where it
// would offer one its node encodes too slowly (D457).
func (service *Service) StartOnLadder(
	ctx context.Context, playback Playback, positionMs, linkKbps int64,
) (Offer, error) {
	film, err := service.cutForPlay(ctx, playback)
	if err != nil {
		return Offer{}, err
	}
	offered, err := service.offerOf(ctx, film, playback)
	if err != nil {
		return Offer{}, err
	}
	if len(offered.pictures) == 0 && offered.isTooSlowToEncode {
		return Offer{}, ErrTooSlowToEncode
	}
	if len(offered.pictures) == 0 {
		return Offer{}, ErrNoQualityOffered
	}
	sharePercent, err := service.linkSharePercent(ctx)
	if err != nil {
		return Offer{}, err
	}
	chosen, isBelowTheLowest := film.startingPicture(offered.pictures, linkKbps, sharePercent)
	held := film.heldByUpload(offered, playback, chosen)
	fast, expectedSpeedPercent, expectedSpeedFrom := service.heldByNodeSpeed(ctx, film, offered, held)
	chunk := film.grid.chunkStartingNear(positionMs, playback.StartBehindMs, playback.StartAheadMs)
	offer, err := service.startAt(ctx, playback, film, offered, chosenPicture{
		stream: offered.pictures[fast], isBelowTheLowest: isBelowTheLowest, chunk: chunk,
		isHeldByUpload: held != chosen, sharePercent: sharePercent,
		uploadCeiling: offered.pictures[held], bound: startBoundOf(linkKbps, chosen, held, fast),
		expectedSpeedPercent: expectedSpeedPercent, expectedSpeedFrom: expectedSpeedFrom,
	})
	if err != nil {
		return Offer{}, err
	}
	offer.StartsAtMs = film.grid.StartsMs[chunk]
	return offer, nil
}

// StartBound is what bounded the quality a playback starts on its ladder at, as its log line says it.
type StartBound string

// The bounds of a start: none, at the top with no link remembered; the link remembered; the
// playback's StartAtMostKbps, the upload left or its data cap; or its node's speed (plan
// start-quality-by-node-speed.md §2). A start is at the lowest of them.
const (
	StartBoundTop         StartBound = "top"
	StartBoundLink        StartBound = "link"
	StartBoundStartAtMost StartBound = "startAtMost"
	StartBoundNodeSpeed   StartBound = "nodeSpeed"
)

// startBoundOf is what bounded a start the link put at chosen, StartAtMostKbps held at held and its
// node's speed at fast, places among the pictures, highest first: the lowest of them.
func startBoundOf(linkKbps int64, chosen, held, fast int) StartBound {
	switch {
	case fast != held:
		return StartBoundNodeSpeed
	case held != chosen:
		return StartBoundStartAtMost
	case linkKbps > 0:
		return StartBoundLink
	}
	return StartBoundTop
}

// heldByUpload is the place among the offered pictures, highest first, a start the link put at
// chosen takes within the playback's StartAtMostKbps, its average with its sound's: chosen or lower,
// the lowest when none is within it; chosen with no bound (D286 §5). The top's own sound, copied,
// counts at its rate (D368 §3); the switch between the two sounds is heard on devices, VQ86.
func (film cutFilm) heldByUpload(offered offer, playback Playback, chosen int) int {
	atMostKbps := playback.StartAtMostKbps
	if atMostKbps <= 0 {
		return chosen
	}
	for index := chosen; index < len(offered.pictures); index++ {
		picture := offered.pictures[index]
		if film.averageWithSoundKbps(picture, film.soundKbpsWith(offered, playback, picture)) <= atMostKbps {
			return index
		}
	}
	return len(offered.pictures) - 1
}

// startingPicture is the place among pictures, highest first, a playback starts at: the top with
// the link not known; else the highest whose rate is within sharePercent of linkKbps, or the
// lowest, then below the lowest, when none is. A picture copied whose rate is not known is passed
// over for a link that is known.
func (film cutFilm) startingPicture(pictures []Stream, linkKbps, sharePercent int64) (int, bool) {
	if linkKbps <= 0 {
		return 0, false
	}
	for index, picture := range pictures {
		kbps := film.qualityOf(picture).Kbps
		if kbps > 0 && IsWithinShare(int64(kbps), linkKbps, sharePercent) {
			return index, false
		}
	}
	return len(pictures) - 1, true
}
