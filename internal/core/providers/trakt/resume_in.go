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

// matcherVersion is the version of how what a person's Trakt names is matched to the titles here.
// Raised by any change to matchTitles or MatchTraktTitles that matches what they did not, it makes
// each linked person's next pass read their whole Trakt again, so what the old matcher missed is
// found without anyone acting (D746).
// 2: an episode is matched, and sent, by the id it follows (D746).
const matcherVersion = 2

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

// takeResumePoints takes the resume points read from userID's Trakt into the titles they match, as
// of now, and answers how many it took (D622 §11): where to resume is Orpheum's for playing here,
// and a title takes Trakt's pause only when it is newer, by Trakt's time, than Trakt's time for the
// last pause or play Orpheum sent of it or pause it took, or when there is none: a pause is taken
// once. Both values are Trakt's: no time
// of Orpheum's is compared with them (§10), so a clock here hours off changes nothing. A title of
// sentPauses had its pause sent since its pauses were last read: its pause read now is that one, and
// Trakt's time of it is kept, not taken (the settled list). A title takes its latest pause, at its
// share of the length of the file it takes it in: the one of its files the person played last, else
// its first, of those known in length, of one part and filed as this title alone.
func takeResumePoints(
	ctx context.Context, queries *sqlcgen.Queries, userID int64, pauses []Pause, sentPauses map[int64]bool,
	now int64,
) (int, error) {
	latest, err := latestPauses(ctx, queries, pauses)
	if err != nil {
		return 0, err
	}
	titles := make([]int64, 0, len(latest))
	for title, pause := range latest {
		if !sentPauses[title] {
			titles = append(titles, title)
			continue
		}
		sentAt := pause.PausedAt.UnixMilli()
		if keepErr := queries.KeepTraktPauseSettled(ctx, sqlcgen.KeepTraktPauseSettledParams{
			UserID: userID, WorkID: title, SentTraktAtMs: &sentAt,
		}); keepErr != nil {
			return 0, fmt.Errorf("keep Trakt's time of the pause sent of title %d: %w", title, keepErr)
		}
	}
	if len(titles) == 0 {
		return 0, nil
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
		point, isTaken := resumePoint(filesOf[title], latest[title])
		if !isTaken {
			continue
		}
		points = append(points, point)
		// Settled once taken: the next read of the same pause takes nothing, so it neither moves a
		// position played here since nor is watched again as of that read.
		takenAt := latest[title].PausedAt.UnixMilli()
		if keepErr := queries.KeepTraktPauseSettled(ctx, sqlcgen.KeepTraktPauseSettledParams{
			UserID: userID, WorkID: title, SentTraktAtMs: &takenAt,
		}); keepErr != nil {
			return 0, fmt.Errorf("keep Trakt's time of the pause taken of title %d: %w", title, keepErr)
		}
	}
	if err := playback.KeepResumeFromTrakt(ctx, queries, userID, points, now); err != nil {
		return 0, fmt.Errorf("take the resume points: %w", err)
	}
	return len(points), nil
}

// latestPauses is the latest of the pauses each title here matches, by Trakt's own times.
func latestPauses(ctx context.Context, queries *sqlcgen.Queries, pauses []Pause) (map[int64]Pause, error) {
	named := make([]Named, 0, len(pauses))
	for _, pause := range pauses {
		named = append(named, pause.Named)
	}
	matched, err := matchTitles(ctx, queries, named)
	if err != nil {
		return nil, err
	}
	latest := map[int64]Pause{}
	for index, pause := range pauses {
		for _, title := range matched[index] {
			if taken, isTaken := latest[title]; !isTaken || pause.PausedAt.After(taken.PausedAt) {
				latest[title] = pause
			}
		}
	}
	return latest, nil
}

// resumePoint is where a title of files takes a pause at Trakt, and whether it takes it: not when
// the pause is no newer than Trakt's time of what Orpheum last sent of the title (each row says it).
func resumePoint(files []sqlcgen.ListTraktResumeFilesRow, pause Pause) (playback.TraktResume, bool) {
	var into *sqlcgen.ListTraktResumeFilesRow
	for index := range files {
		file := &files[index]
		if pause.PausedAt.UnixMilli() <= file.SentTraktAtMs {
			return playback.TraktResume{}, false
		}
		if file.DurationMs <= 0 || file.TitleCount != 1 || file.PartCount != 1 {
			continue
		}
		if into == nil || file.PositionReadAtMs > into.PositionReadAtMs {
			into = file
		}
	}
	if into == nil {
		return playback.TraktResume{}, false
	}
	return playback.TraktResume{
		FileID:     into.FileID,
		PositionMs: int64(math.Round(pause.Progress / 100 * float64(into.DurationMs))),
	}, true
}
