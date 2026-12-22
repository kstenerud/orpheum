// SPDX-License-Identifier: AGPL-3.0-or-later

package library

import (
	"cmp"
	"context"
	"fmt"
	"path"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/ptr"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// recentPositionsReadPerWork is how many of a person's most recent positions Continue Watching is
// chosen from, for each work it may show (continueWatchingMaxWorks): enough for its rows once
// finished and barely started files are passed over.
const recentPositionsReadPerWork = 10

// InProgress is one row of Continue Watching: a work, and the file of it the person was most
// recently partway through (play-state.md).
type InProgress struct {
	Entry
	FileID     int64
	PositionMs int64
	// DurationMs is the file's length, or 0 when its probe did not know it.
	DurationMs int64
	// FileName names the file when more than one of the work's files is partway through, so the
	// row says which it resumes; empty otherwise.
	FileName string
	// Episode is an episode's series and place, as the person sees it; nil for a film.
	Episode *EpisodePlace
}

// ContinueWatching is what the person stopped in the middle of (play-state.md): each work once,
// most recent watching first, at its most recent position that is past inProgressAfterPercent of its
// file's length and short of its finish (IsFinished: its credits' start where known, D615, else
// finishedAfterPercent), and in a title already watched short of both (IsPartwayThrough, D641). A
// file of unknown length counts at any position short of known credits. A
// work hidden since its last watching is left out (D188), and a position watched before its work was
// last marked by hand does not count (D370 §4); extras never appear (D162). A work its person watched
// before, rewatched, says so (D370 §1).
func (browser *Browser) ContinueWatching(ctx context.Context, userID int64, reach auth.Reach) ([]InProgress, error) {
	thresholds, err := ReadResumeThresholds(ctx, browser.settings)
	if err != nil {
		return nil, err
	}
	maxWorks, err := browser.settings.Int(ctx, settings.ContinueWatchingMaxWorks)
	if err != nil {
		return nil, fmt.Errorf("read continueWatchingMaxWorks: %w", err)
	}
	isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
	rows, err := browser.database.Read().ListRecentPlayPositions(ctx, sqlcgen.ListRecentPlayPositionsParams{
		UserID: userID, MaxRows: maxWorks * recentPositionsReadPerWork,
		IsPlayedHereOnly: 0, // Trakt's resume points too: where its titles resume
		IsEveryLibrary:   isEveryLibrary, LibraryIdsJSON: libraryIDsJSON,
	})
	if err != nil {
		return nil, fmt.Errorf("read the recent positions: %w", err)
	}
	fileIDs := make([]int64, 0, len(rows))
	for _, row := range rows {
		fileIDs = append(fileIDs, row.FileID)
	}
	credits, err := ReadCreditsStarts(ctx, browser.database.Read(), fileIDs)
	if err != nil {
		return nil, err
	}
	var inProgress []InProgress
	rowIndexByTitle := map[int64]int{} // a title's row in inProgress
	partwayFileCountByTitle := map[int64]int{}
	latestWatchedAt := map[int64]int64{} // a title's most recent watching, in any file
	for _, row := range rows {
		if IsBeforeMark(row.PositionReadAtMs, row.MarkedAtMs) {
			continue // marked by hand since: a fresh start (D370 §4)
		}
		if _, seen := latestWatchedAt[row.WorkID]; !seen {
			latestWatchedAt[row.WorkID] = row.PositionReadAtMs
		}
		end := credits.EndOf(row.FileID, row.DurationMs, row.WatchedAtMs != nil)
		if !thresholds.resumesAt(row.PositionMs, end, row.HiddenAtMs, latestWatchedAt[row.WorkID]) {
			continue
		}
		partwayFileCountByTitle[row.WorkID]++
		if _, placed := rowIndexByTitle[row.WorkID]; placed || int64(len(inProgress)) == maxWorks {
			continue
		}
		rowIndexByTitle[row.WorkID] = len(inProgress)
		inProgress = append(inProgress, InProgress{
			Entry: Entry{
				ID: row.WorkID, Kind: ListKind(row.Kind), Name: ptr.ValueOrZero(row.Name),
				Year: ptr.ValueOrZero(row.Year),
			},
			FileID: row.FileID, PositionMs: row.PositionMs, DurationMs: row.DurationMs, FileName: path.Base(row.Path),
		})
		if row.Kind == TitleKindEpisode {
			last := &inProgress[len(inProgress)-1]
			if last.Episode, err = browser.EpisodePlaceOf(ctx, userID, row.WorkID); err != nil {
				return nil, err
			}
		}
	}
	// A row is ordered by its work's latest watching, in any of its files: finishing one copy is
	// activity, though the row resumes another.
	slices.SortStableFunc(inProgress, func(first, second InProgress) int {
		return cmp.Compare(latestWatchedAt[second.ID], latestWatchedAt[first.ID])
	})
	return browser.withPostersAndFileNames(ctx, reach, userID, inProgress, partwayFileCountByTitle)
}

// LastPlayed is the work the person most recently played here, at any place (D763): just started,
// partway or finished, at the latest position of it, its file and length, or nil where they played
// none. A work hidden since its last watching is passed over for the next (D188), as in Continue
// Watching; a position watched before its work was last marked by hand is a fresh start, at 0 (D370
// §4). A resume point taken from their Trakt is not one played here (the owner, 2026-12-20: it
// played another episode from the bar's ▶). The bar shows it while nothing plays.
func (browser *Browser) LastPlayed(ctx context.Context, userID int64, reach auth.Reach) (*InProgress, error) {
	isEveryLibrary, libraryIDsJSON := reach.QueryArgs()
	rows, err := browser.database.Read().ListRecentPlayPositions(ctx, sqlcgen.ListRecentPlayPositionsParams{
		UserID: userID, MaxRows: recentPositionsReadPerWork, IsPlayedHereOnly: 1,
		IsEveryLibrary: isEveryLibrary, LibraryIdsJSON: libraryIDsJSON,
	})
	if err != nil {
		return nil, fmt.Errorf("read the recent positions: %w", err)
	}
	latestWatchedAt := map[int64]int64{} // a work's most recent watching, in any file
	for _, row := range rows {
		if _, seen := latestWatchedAt[row.WorkID]; !seen {
			latestWatchedAt[row.WorkID] = row.PositionReadAtMs
		}
		if row.HiddenAtMs != nil && *row.HiddenAtMs >= latestWatchedAt[row.WorkID] {
			continue
		}
		last := InProgress{
			Entry: Entry{
				ID: row.WorkID, Kind: ListKind(row.Kind), Name: ptr.ValueOrZero(row.Name),
				Year: ptr.ValueOrZero(row.Year),
			},
			FileID: row.FileID, PositionMs: row.PositionMs, DurationMs: row.DurationMs,
		}
		if IsBeforeMark(row.PositionReadAtMs, row.MarkedAtMs) {
			last.PositionMs = 0
		}
		if row.Kind == TitleKindEpisode {
			if last.Episode, err = browser.EpisodePlaceOf(ctx, userID, row.WorkID); err != nil {
				return nil, err
			}
		}
		shown, err := browser.withPostersAndFileNames(ctx, reach, userID, []InProgress{last}, nil)
		if err != nil {
			return nil, err
		}
		return &shown[0], nil
	}
	return nil, nil //nolint:nilnil // none played: no last thing played, and no failure
}

// withPostersAndFileNames gives each row its poster, or the picture shown in its place when it has
// none (a film's as a list's card, withPosters; an episode's, withEpisodeStills; an other video's,
// withOtherVideoStills), and whether userID watched it before, and drops the file's name where the
// work has only one file partway through.
func (browser *Browser) withPostersAndFileNames(
	ctx context.Context, reach auth.Reach, userID int64, rows []InProgress, partwayFileCountByTitle map[int64]int,
) ([]InProgress, error) {
	entries := make([]Entry, 0, len(rows))
	ids := make([]int64, 0, len(rows))
	for index := range rows {
		if partwayFileCountByTitle[rows[index].ID] < 2 {
			rows[index].FileName = ""
		}
		ids = append(ids, rows[index].ID)
	}
	watched, err := browser.WatchedTitles(ctx, userID, ids)
	if err != nil {
		return nil, err
	}
	for index := range rows {
		rows[index].IsWatched = watched[rows[index].ID]
		entries = append(entries, rows[index].Entry)
	}
	posterPage, err := browser.finishPage(ctx, reach, Page{Entries: entries})
	if err != nil {
		return nil, err
	}
	for index := range rows {
		rows[index].Entry = posterPage.Entries[index]
	}
	if err := browser.withSeriesPosters(ctx, rows); err != nil {
		return nil, err
	}
	if err := browser.withEpisodeStills(ctx, rows); err != nil {
		return nil, err
	}
	withOtherVideoStills(rows)
	if rows == nil {
		rows = []InProgress{}
	}
	return rows, nil
}

// withEpisodeStills gives each episode's row that has no poster, its own nor its series'
// (withSeriesPosters), its still as its NoPosterStillSha256, which its card shows in the top half of
// the "No poster" card, as a film's (D498 §1).
func (browser *Browser) withEpisodeStills(ctx context.Context, rows []InProgress) error {
	var episodeIDs []int64
	for _, row := range rows {
		if row.PosterSha256 == "" && row.Episode != nil {
			episodeIDs = append(episodeIDs, row.ID)
		}
	}
	if len(episodeIDs) == 0 {
		return nil
	}
	stills, err := browser.shownArtSourceSha256s(ctx, ArtStill, episodeIDs)
	if err != nil {
		return err
	}
	for index := range rows {
		if rows[index].PosterSha256 == "" && rows[index].Episode != nil {
			rows[index].NoPosterStillSha256 = stills[rows[index].ID]
		}
	}
	return nil
}

// withOtherVideoStills gives each other video's row that has no poster, as its NoPosterStillSha256,
// the 16:9 picture its card in a list shows (landscapes), which its row shows in the top half of the
// "No poster" card, as a film's: Continue Watching mixes kinds, and keeps one shape (D498 §1).
func withOtherVideoStills(rows []InProgress) {
	for index := range rows {
		if rows[index].Kind == ListOther && rows[index].PosterSha256 == "" {
			rows[index].NoPosterStillSha256 = rows[index].LandscapeSha256
		}
	}
}

// withSeriesPosters gives each episode's row that has no poster of its own, which an episode never
// has (its picture is a still), its series' poster: a row of Continue Watching is a poster card, and
// an episode's showed the mark of a missing poster (the owner, 2026-11-01).
func (browser *Browser) withSeriesPosters(ctx context.Context, rows []InProgress) error {
	var seriesIDs []int64
	for _, row := range rows {
		if row.PosterSha256 == "" && row.Episode != nil {
			seriesIDs = append(seriesIDs, row.Episode.SequenceID)
		}
	}
	if len(seriesIDs) == 0 {
		return nil
	}
	posters, err := browser.shownArtSourceSha256s(ctx, ArtPoster, seriesIDs)
	if err != nil {
		return err
	}
	for index := range rows {
		if rows[index].PosterSha256 == "" && rows[index].Episode != nil {
			rows[index].PosterSha256 = posters[rows[index].Episode.SequenceID]
		}
	}
	return nil
}

// ResumeThresholds are inProgressAfterPercent and finishedAfterPercent: where in a file a position
// counts as partway through it (play-state.md), with its credits' start where known (FileEnd, D615).
// Continue Watching and a playback's starting point both read them here.
type ResumeThresholds struct {
	inProgressAfterPercent, finishedAfterPercent int64
}

// IntSettings reads an integer setting: settings.Service.
type IntSettings interface {
	Int(ctx context.Context, key settings.Key) (int64, error)
}

// ReadResumeThresholds reads the two thresholds from the settings.
func ReadResumeThresholds(ctx context.Context, config IntSettings) (ResumeThresholds, error) {
	minimum, err := config.Int(ctx, settings.InProgressAfterPercent)
	if err != nil {
		return ResumeThresholds{}, fmt.Errorf("read inProgressAfterPercent: %w", err)
	}
	finished, err := config.Int(ctx, settings.FinishedAfterPercent)
	if err != nil {
		return ResumeThresholds{}, fmt.Errorf("read finishedAfterPercent: %w", err)
	}
	return ResumeThresholds{inProgressAfterPercent: minimum, finishedAfterPercent: finished}, nil
}

// FileEnd is what says where a file is finished: its length, 0 where unknown, and where its credits
// start, where they are known (HasCredits; CreditsStartOf); and IsTitleWatched, whether its person
// watched a title it is filed as, by playing or by hand, in which a position is partway only short
// of both finishes, its credits' start and finishedAfterPercent (D641). CreditsStarts.EndOf makes
// one, and each caller says whether the title is watched.
type FileEnd struct {
	DurationMs     int64
	CreditsStartMs int64
	HasCredits     bool
	IsTitleWatched bool
}

// believesItsCredits is whether the file's credits are known and start in its second half: credits
// said to start before half of it are a finder's mistake (a short clip whose whole length repeats
// another's), and are not believed (D615 §4). Half is the least finishedAfterPercent can be, so
// nothing finishes earlier than an admin could set. The web SDK's believedCreditsStartMs
// (web/packages/sdk/src/up-next-lead.ts) is its twin, by which Up next passes the same credits over.
func (end FileEnd) believesItsCredits() bool {
	return end.HasCredits && (end.DurationMs <= 0 || end.CreditsStartMs*2 >= end.DurationMs)
}

// IsFinished is whether a position is at the file's finish: a play that reaches it makes the file's
// title watched (D370 §1), Continue Watching leaves it, and its playback starts again from its start.
// It is the one rule of a file's finish (D615 §1): where its credits are known and believed
// (believesItsCredits), at or past their start, the point Up next is offered at; where not, past
// finishedAfterPercent of its length. A file
// of unknown length and unknown credits is never finished by its position, only by playing to its end.
func (thresholds ResumeThresholds) IsFinished(positionMs int64, end FileEnd) bool {
	if end.believesItsCredits() {
		return positionMs >= end.CreditsStartMs
	}
	return thresholds.isPastPercent(positionMs, end)
}

// isPastPercent is whether a position is past finishedAfterPercent of a file of known length.
func (thresholds ResumeThresholds) isPastPercent(positionMs int64, end FileEnd) bool {
	return end.DurationMs > 0 && positionMs*100 > thresholds.finishedAfterPercent*end.DurationMs
}

// resumesAt is whether Continue Watching resumes a work at a position in one of its files: partway
// through it, and the work not hidden since latestWatchedAt, its latest watching in any of its files
// (D188). A list's film shows how far in it is by the same rule.
func (thresholds ResumeThresholds) resumesAt(
	positionMs int64, end FileEnd, hiddenAt *int64, latestWatchedAt int64,
) bool {
	if hiddenAt != nil && *hiddenAt >= latestWatchedAt {
		return false
	}
	return thresholds.IsPartwayThrough(positionMs, end)
}

// IsPartwayThrough is whether a position is partway through a file: past inProgressAfterPercent of
// it, compared as products so no rounding moves the edge, and not finished (IsFinished). In a title
// already watched (FileEnd.IsTitleWatched) it is partway only short of both finishes, the credits'
// start and finishedAfterPercent of a known length, so a finish moved later never turns a watched
// title into one stopped in the middle (D641); a rewatch stopped between the two starts over. A file
// of unknown length is partway through at any position but its start and its known credits: a
// missing fact never becomes "finished".
func (thresholds ResumeThresholds) IsPartwayThrough(positionMs int64, end FileEnd) bool {
	if thresholds.IsFinished(positionMs, end) || end.IsTitleWatched && thresholds.isPastPercent(positionMs, end) {
		return false
	}
	if end.DurationMs <= 0 {
		return positionMs > 0
	}
	return positionMs*100 >= thresholds.inProgressAfterPercent*end.DurationMs
}

// ResumeAtMs is where a person's playback of a file starts (play-state.md): their position in it,
// where that is partway through the file (IsPartwayThrough, so in a watched title only short of both
// finishes, D641) and was watched after the latest of their marks by hand of
// the titles it is filed as, markedAt, 0 for none (D370 §4); else 0, its start. The player's start
// and a title's page, which names its Play by it, read it alike (D477 §3).
func (thresholds ResumeThresholds) ResumeAtMs(positionMs, positionReadAt, markedAt int64, end FileEnd) int64 {
	if markedAt > 0 && IsBeforeMark(positionReadAt, &markedAt) || !thresholds.IsPartwayThrough(positionMs, end) {
		return 0
	}
	return positionMs
}
