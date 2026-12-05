// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// Pause is a resume point at Trakt: a film or an episode a person paused partway, how far through,
// as a percentage, and when.
type Pause struct {
	Named

	PlaybackID int64
	Progress   float64
	PausedAt   time.Time
}

// PausedPage is one page, from 1, of the person's resume points at Trakt (/sync/playback, films and
// episodes together), and whether the page had anything: an empty page is past its end (rule 8).
// One without a time, an id or any progress is left out.
func (client *Client) PausedPage(ctx context.Context, access secrets.Value, page int) ([]Pause, bool, error) {
	answer, err := client.get(ctx, access, "/sync/playback", pageQuery(page))
	if err != nil {
		return nil, false, fmt.Errorf("trakt: the resume points: %w", err)
	}
	//nolint:tagliatelle // Trakt's field names
	var entries []struct {
		namedEntry

		ID       int64     `json:"id"`
		Type     string    `json:"type"`
		Progress float64   `json:"progress"`
		PausedAt time.Time `json:"paused_at"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &entries); err != nil {
		return nil, false, fmt.Errorf("trakt's resume points: %w: %w", errGarbled, err)
	}
	pauses := make([]Pause, 0, len(entries))
	for _, entry := range entries {
		named, isNamed := entry.named(entry.Type == kindEpisode)
		if !isNamed || entry.ID <= 0 || entry.PausedAt.IsZero() || !(entry.Progress > 0) {
			continue
		}
		pauses = append(pauses, Pause{
			Named: named, PlaybackID: entry.ID, Progress: min(entry.Progress, 100), PausedAt: entry.PausedAt,
		})
	}
	return pauses, len(entries) > 0, nil
}

// matchTitles is the titles here each of what a person's Trakt names matches, by its index: the
// one matcher (MatchTraktTitles, rule 4), for a play of the history and a resume point alike.
func matchTitles(ctx context.Context, queries *sqlcgen.Queries, named []Named) (map[int][]int64, error) {
	rows := make([][5]any, 0, len(named))
	for index, each := range named {
		kind := kindMovie
		if each.IsEpisode {
			kind = kindEpisode
		}
		rows = append(rows, [5]any{index, kind, orNil(each.TMDB), orNil(each.IMDb), orNil(each.TVDB)})
	}
	encoded, err := json.Marshal(rows)
	if err != nil {
		return nil, fmt.Errorf("encode what Trakt names: %w", err)
	}
	matches, err := queries.MatchTraktTitles(ctx, string(encoded))
	if err != nil {
		return nil, fmt.Errorf("match what Trakt names to the titles here: %w", err)
	}
	matched := map[int][]int64{}
	for _, match := range matches {
		matched[int(match.NamedKey)] = append(matched[int(match.NamedKey)], match.WorkID)
	}
	return matched, nil
}

// keepWatchedFromTrakt marks userID's titles watched by the history read from their Trakt and kept
// here, matched to the titles as they are now, those added since it was read included (finding 9).
func keepWatchedFromTrakt(ctx context.Context, queries *sqlcgen.Queries, userID, now int64) error {
	plays, err := queries.ListTraktPlays(ctx, userID)
	if err != nil {
		return fmt.Errorf("read the history kept from Trakt: %w", err)
	}
	named := make([]Named, 0, len(plays))
	for _, play := range plays {
		named = append(named, Named{
			IsEpisode: play.Kind == kindEpisode, TMDB: orEmpty(play.Tmdb), IMDb: orEmpty(play.Imdb),
			TVDB: orEmpty(play.Tvdb),
		})
	}
	matched, err := matchTitles(ctx, queries, named)
	if err != nil {
		return err
	}
	var watches []playback.TraktWatch
	for index, play := range plays {
		for _, title := range matched[index] {
			watches = append(watches, playback.TraktWatch{
				TitleID: title, HistoryID: play.HistoryID, WatchedAt: play.WatchedAt,
			})
		}
	}
	if err := playback.KeepWatchedFromTrakt(ctx, queries, userID, watches, now); err != nil {
		return fmt.Errorf("mark what Trakt watched: %w", err)
	}
	return nil
}

// takeResumePoints takes the resume points read from userID's Trakt into the titles they match, as
// of now, and answers how many it took (the owner, 2026-12-04: "A Trakt resume point is taken only
// where there is no position here, or the one here is older"). A title takes its latest pause, at
// its share of the length of the file it takes it in: the one of its files the person played last,
// else its first, of those known in length, of one part and filed as this title alone. None is
// taken into a title with a position watched at or after the pause, in any of its files, nor one
// watched or marked here at or after it: a pause from before its last watch is not where it
// resumes, and one after is a rewatch, as a play here would make it. A pause dated later than now
// is taken as now, so a play here after it moves it again.
func takeResumePoints(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, pauses []Pause, now int64,
) (int, error) {
	named := make([]Named, 0, len(pauses))
	for _, pause := range pauses {
		named = append(named, pause.Named)
	}
	matched, err := matchTitles(ctx, queries, named)
	if err != nil {
		return 0, err
	}
	latest := map[int64]Pause{}
	for index, pause := range pauses {
		for _, title := range matched[index] {
			if taken, isTaken := latest[title]; !isTaken || pause.PausedAt.After(taken.PausedAt) {
				latest[title] = pause
			}
		}
	}
	if len(latest) == 0 {
		return 0, nil
	}
	titles := make([]int64, 0, len(latest))
	for title := range latest {
		titles = append(titles, title)
	}
	slices.Sort(titles)
	encoded, err := json.Marshal(titles)
	if err != nil {
		return 0, fmt.Errorf("encode the titles paused at Trakt: %w", err)
	}
	files, err := queries.ListTraktResumeFiles(ctx, sqlcgen.ListTraktResumeFilesParams{
		WorkIdsJSON: string(encoded), UserID: userID,
	})
	if err != nil {
		return 0, fmt.Errorf("read the files of the titles paused at Trakt: %w", err)
	}
	filesOf := map[int64][]sqlcgen.ListTraktResumeFilesRow{}
	for _, file := range files {
		filesOf[file.WorkID] = append(filesOf[file.WorkID], file)
	}
	var points []playback.TraktResume
	for _, title := range titles {
		pause := latest[title]
		if point, isTaken := resumePoint(filesOf[title], pause, min(pause.PausedAt.UnixMilli(), now)); isTaken {
			points = append(points, point)
		}
	}
	if err := playback.KeepResumeFromTrakt(ctx, queries, userID, points, now); err != nil {
		return 0, fmt.Errorf("take the resume points: %w", err)
	}
	return len(points), nil
}

// resumePoint is where a title of files takes a pause at Trakt at pausedAt, and whether it takes it.
func resumePoint(files []sqlcgen.ListTraktResumeFilesRow, pause Pause, pausedAt int64) (playback.TraktResume, bool) {
	var into *sqlcgen.ListTraktResumeFilesRow
	for index := range files {
		file := &files[index]
		if file.PositionReadAt >= pausedAt || file.MarkedAt >= pausedAt {
			return playback.TraktResume{}, false
		}
		if file.DurationMs <= 0 || file.TitleCount != 1 || file.PartCount != 1 {
			continue
		}
		if into == nil || file.PositionReadAt > into.PositionReadAt {
			into = file
		}
	}
	if into == nil {
		return playback.TraktResume{}, false
	}
	return playback.TraktResume{
		FileID:     into.FileID,
		PositionMs: int64(math.Round(pause.Progress / 100 * float64(into.DurationMs))),
		PausedAt:   pausedAt,
	}, true
}

func orEmpty(id *string) string {
	if id == nil {
		return ""
	}
	return *id
}
