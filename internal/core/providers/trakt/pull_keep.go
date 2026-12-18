// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// keepPass applies a pass read whole for userID, as of now (D622 §5), in the caller's transaction:
// each changed title holds a play for each of its entries no play references, one retired as
// unwatched or gone coming back (playback.KeepWatchedFromTrakt); a play referencing an entry the
// title no longer holds is retired as gone, a play with a write waiting and one referencing nothing
// staying (playback.RetireGoneFromTrakt); a title whose removal waits in the queue is passed over.
// The titles' lines and the pass's stamps are kept last.
func (links *Links) keepPass(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, pass *pullPass, now int64,
) (passKept, error) {
	waiting, err := queries.ListTraktTitlesWaiting(ctx, userID)
	if err != nil {
		return passKept{}, fmt.Errorf("read the writes waiting for Trakt: %w", err)
	}
	isRemoving := map[int64]bool{}
	for _, title := range waiting {
		isRemoving[title.WorkID] = title.HasRemove != 0
	}
	kept := passKept{titles: len(pass.titles)}
	var watches []playback.TraktWatch
	for index := range pass.titles {
		title := &pass.titles[index]
		titleWatches, keepErr := links.keepTitle(ctx, queries, userID, title, isRemoving, now)
		if keepErr != nil {
			return passKept{}, keepErr
		}
		watches = append(watches, titleWatches...)
		kept.entries += len(title.entries)
	}
	if keepErr := playback.KeepWatchedFromTrakt(ctx, queries, userID, watches, now); keepErr != nil {
		return passKept{}, fmt.Errorf("hold the plays read from Trakt: %w", keepErr)
	}
	if pass.needsPauses {
		kept.resumePoints, err = takeResumePoints(ctx, queries, userID, pass.pauses, pass.sentPauses, now)
		if err != nil {
			return passKept{}, err
		}
	}
	if pass.isReadBack {
		return kept, nil
	}
	return kept, keepStamps(ctx, queries, userID, pass)
}

// keepStamps keeps a whole pass's stamps of the person's Trakt, and the mark it read with (D746).
// The first since linking, each of
// their plays now referencing the entry their Trakt held of it, queues the plays from before linking
// when they answered the offer yes: none is sent that Trakt holds (2026-12-11).
func keepStamps(ctx context.Context, queries *sqlcgen.Queries, userID int64, pass *pullPass) error {
	link, err := queries.GetTraktLink(ctx, userID)
	if err != nil {
		return fmt.Errorf("read the link: %w", err)
	}
	stamp, err := pass.read.encoded()
	if err != nil {
		return err
	}
	if err := queries.SetTraktWatchedStamp(ctx, sqlcgen.SetTraktWatchedStampParams{
		WatchedStamp: &stamp, ReadMark: &pass.mark, UserID: userID,
	}); err != nil {
		return fmt.Errorf("keep the last activities at Trakt: %w", err)
	}
	if link.WatchedStamp != nil || link.HistoryOffer != OfferSend {
		return nil
	}
	return queueOfferedPlays(ctx, queries, userID)
}

// keepTitle retires the plays of title's entries gone, keeps its line and the titles here it holds,
// and answers the watches its entries make of them.
func (links *Links) keepTitle(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, title *pullTitle, isRemoving map[int64]bool,
	now int64,
) ([]playback.TraktWatch, error) {
	named := make([]Named, 0, len(title.entries))
	for _, entry := range title.entries {
		named = append(named, entry.Named)
	}
	matched, err := matchTitles(ctx, queries, named)
	if err != nil {
		return nil, err
	}
	var watches []playback.TraktWatch
	isHeld, isEntry := map[int64]Play{}, map[int64]bool{}
	for index, entry := range title.entries {
		isEntry[entry.HistoryID] = true
		for _, work := range matched[index] {
			isHeld[work] = entry
			watches = append(watches, playback.TraktWatch{
				TitleID: work, HistoryID: entry.HistoryID, WatchedAt: entry.WatchedAt.UnixMilli(),
			})
		}
	}
	held := union(title.held, slices.Collect(maps.Keys(isHeld)))
	for _, work := range held {
		if isRemoving[work] {
			continue
		}
		if err := links.retireGone(ctx, queries, userID, work, isEntry, now); err != nil {
			return nil, err
		}
	}
	if err := keepListing(ctx, queries, userID, title, held, isHeld); err != nil {
		return nil, err
	}
	return watches, nil
}

// retireGone retires as gone userID's live plays of work referencing an entry not among isEntry.
func (links *Links) retireGone(
	ctx context.Context, queries *sqlcgen.Queries, userID, work int64, isEntry map[int64]bool, now int64,
) error {
	plays, err := queries.ListWorkPlays(ctx, sqlcgen.ListWorkPlaysParams{UserID: userID, WorkID: work})
	if err != nil {
		return fmt.Errorf("read user %d's plays of title %d: %w", userID, work, err)
	}
	var gone []int64
	for _, play := range plays {
		if play.TraktHistoryID != nil && !isEntry[*play.TraktHistoryID] {
			gone = append(gone, *play.TraktHistoryID)
		}
	}
	if len(gone) == 0 {
		return nil
	}
	err = playback.RetireGoneFromTrakt(ctx, queries, links.logger, playback.GoneFromTrakt{
		UserID: userID, TitleID: work, HistoryIDs: gone,
	}, now)
	if err != nil {
		return fmt.Errorf("retire the plays gone from Trakt: %w", err)
	}
	return nil
}

// keepListing keeps title's line and the titles here it holds: a film's line on each, none once
// it is gone from the list; an episode's own id at Trakt and its show's; a show's line by its id,
// with the mark of the series here it matched, whether or not any of its entries matched a title
// here: it is read again when either moves (D748 section 2).
func keepListing(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, title *pullTitle, held []int64,
	isHeld map[int64]Play,
) error {
	for _, work := range held {
		listed := sqlcgen.KeepTraktWorkListedParams{UserID: userID, WorkID: work}
		switch {
		case !title.isShow:
			listed.TraktItemID, listed.Line = &title.traktID, orNil(title.line)
		case isHeld[work].TraktID != 0:
			episode := isHeld[work].TraktID
			listed.TraktItemID, listed.TraktShowID = &episode, &title.traktID
		default:
			continue
		}
		if err := queries.KeepTraktWorkListed(ctx, listed); err != nil {
			return fmt.Errorf("keep title %d as read at Trakt: %w", work, err)
		}
	}
	if !title.isShow {
		return nil
	}
	var err error
	if title.line == "" {
		err = queries.DeleteTraktShowLine(ctx, sqlcgen.DeleteTraktShowLineParams{
			UserID: userID, TraktShowID: title.traktID,
		})
	} else {
		err = queries.SetTraktShowLine(ctx, sqlcgen.SetTraktShowLineParams{
			UserID: userID, TraktShowID: title.traktID, Line: title.line, SeriesMark: title.seriesMark,
		})
	}
	if err != nil {
		return fmt.Errorf("keep show %d's line at Trakt: %w", title.traktID, err)
	}
	return nil
}
