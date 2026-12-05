// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// Activities is what Trakt's last activities say of when a person's films and episodes were last
// watched and paused, each as Trakt gave it: compared with the last kept for inequality alone, never
// ordered, as a time of Trakt's (D622 §7, §10).
type Activities struct {
	FilmsWatched    string `json:"filmsWatched"`
	EpisodesWatched string `json:"episodesWatched"`
	FilmsPaused     string `json:"filmsPaused"`
	EpisodesPaused  string `json:"episodesPaused"`
}

// LastActivities is when the person's films and episodes were last watched and paused at Trakt
// (GET /sync/last_activities), which moves on every change, a removal too.
func (client *Client) LastActivities(ctx context.Context, access secrets.Value) (Activities, error) {
	answer, err := client.get(ctx, access, "/sync/last_activities", nil)
	if err != nil {
		return Activities{}, fmt.Errorf("trakt: the last activities: %w", err)
	}
	//nolint:tagliatelle // Trakt's field names
	type stamps struct {
		WatchedAt string `json:"watched_at"`
		PausedAt  string `json:"paused_at"`
	}
	var activities struct {
		Movies   stamps `json:"movies"`
		Episodes stamps `json:"episodes"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &activities); err != nil {
		return Activities{}, fmt.Errorf("trakt's last activities: %w: %w", errGarbled, err)
	}
	return Activities{
		FilmsWatched: activities.Movies.WatchedAt, EpisodesWatched: activities.Episodes.WatchedAt,
		FilmsPaused: activities.Movies.PausedAt, EpisodesPaused: activities.Episodes.PausedAt,
	}, nil
}

// keptActivities is the activities kept of a person's Trakt, and whether any were: a new link keeps
// none, nor does one kept before the pull read them by name.
func keptActivities(stamp *string) (Activities, bool) {
	var kept Activities
	if stamp == nil || strictjson.Unmarshal([]byte(*stamp), &kept) != nil {
		return Activities{}, false
	}
	return kept, true
}

// encoded is the activities as kept.
func (activities Activities) encoded() (string, error) {
	encoded, err := json.Marshal(activities)
	if err != nil {
		return "", fmt.Errorf("encode the last activities at Trakt: %w", err)
	}
	return string(encoded), nil
}
