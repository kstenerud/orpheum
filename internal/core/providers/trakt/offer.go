// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"errors"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// The answers to the offer at linking, to send to a person's Trakt the plays they made here before
// they linked (D622 §9). Until they answer, plays made after linking are sent and the earlier wait.
const (
	// OfferAsked is an offer not yet answered.
	OfferAsked = "asked"
	// OfferSend is an offer answered yes whose plays are still being sent.
	OfferSend = "send"
	// OfferDeclined is an offer answered no: nothing from before linking is sent, until asked again.
	OfferDeclined = "declined"
	// OfferDone is an offer whose plays were all sent.
	OfferDone = "done"
)

// ErrNotLinked is an answer to the offer at linking from a person with no link.
var ErrNotLinked = errors.New("trakt: the person is not linked")

// AnswerHistoryOffer keeps a person's answer to the offer at linking and returns their link as their
// card shows it. Yes queues, oldest first, each of their plays from before linking that their Trakt
// holds no entry for, sent at the queue's pace, a write a second; the offer is done once none waits.
// The plays are queued once the first pass since linking is kept, which ties each entry their Trakt
// holds to the play here it is (keepStamps): a yes before it waits for it.
// No sends nothing from before linking, and may be answered yes later. An offer already sent, or
// being sent, is not sent again.
func (links *Links) AnswerHistoryOffer(ctx context.Context, userID int64, isSend bool) (State, error) {
	on, err := links.isOn(ctx)
	if err != nil {
		return State{}, err
	}
	if !on {
		return State{}, ErrOff
	}
	links.ticking.Lock()
	defer links.ticking.Unlock()
	err = links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return answerHistoryOffer(ctx, queries, userID, isSend)
	})
	if err != nil {
		return State{}, fmt.Errorf("answer user %d's offer at linking: %w", userID, err)
	}
	links.logger.InfoContext(ctx, "a person answered the offer to send their earlier plays to Trakt",
		slogx.EventKey, "traktHistoryOfferAnswered", "userId", userID, "isSend", isSend)
	return links.State(ctx, userID)
}

func answerHistoryOffer(ctx context.Context, queries *sqlcgen.Queries, userID int64, isSend bool) error {
	link, err := store.OrNotFound(queries.GetTraktLink(ctx, userID))
	if errors.Is(err, store.ErrNotFound) {
		return ErrNotLinked
	}
	if err != nil {
		return fmt.Errorf("read user %d's Trakt link: %w", userID, err)
	}
	if link.HistoryOffer == OfferSend || link.HistoryOffer == OfferDone {
		return nil
	}
	answer := OfferDeclined
	if isSend {
		answer = OfferSend
	}
	err = queries.SetTraktHistoryOffer(ctx, sqlcgen.SetTraktHistoryOfferParams{HistoryOffer: answer, UserID: userID})
	if err != nil {
		return fmt.Errorf("keep user %d's answer to the offer at linking: %w", userID, err)
	}
	if !isSend || link.WatchedStamp == nil {
		// Yes before the first pass since linking is kept: that pass queues the plays, once it has
		// tied each to the entry their Trakt already holds of it (queueOfferedPlays).
		return nil
	}
	return queueOfferedPlays(ctx, queries, userID)
}

// queueOfferedPlays queues a person's plays from before linking that their Trakt holds no entry for,
// and ends their offer once none waits: answered yes, after the first pass since linking was kept.
func queueOfferedPlays(ctx context.Context, queries *sqlcgen.Queries, userID int64) error {
	if queueErr := playback.QueueTraktBackfill(ctx, queries, userID); queueErr != nil {
		return fmt.Errorf("queue user %d's plays from before linking: %w", userID, queueErr)
	}
	return endHistoryOffer(ctx, queries, userID)
}

// endHistoryOffer makes a person's offer answered yes done once none of its plays waits.
func endHistoryOffer(ctx context.Context, queries *sqlcgen.Queries, userID int64) error {
	if err := queries.EndTraktHistoryOffer(ctx, userID); err != nil {
		return fmt.Errorf("end user %d's offer at linking: %w", userID, err)
	}
	return nil
}

// afterBackfill ends a person's offer at linking when the write just answered was the last of the
// plays it sends.
func (links *Links) afterBackfill(ctx context.Context, userID int64, write sqlcgen.GetNextTraktWriteRow) {
	if write.IsBackfill == 0 {
		return
	}
	if err := links.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		return endHistoryOffer(ctx, queries, userID)
	}); err != nil {
		links.logger.ErrorContext(ctx, "the offer at linking cannot be ended",
			slogx.EventKey, "traktHistoryOfferEndFailed", "userId", userID, "err", err)
	}
}
