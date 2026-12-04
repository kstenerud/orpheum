// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
)

// historyPageSize is how many plays a page of a person's history asks for. Trakt's guide calls
// 250 a common maximum (pagination); a smaller page keeps each answer well under maxResponseBytes.
const historyPageSize = 100

// Play is one play in a person's history at Trakt: a film or an episode, by the ids Trakt gave it
// itself (an episode's own, never its show's or its numbers, rule 4), and when it was watched.
type Play struct {
	HistoryID int64
	IsEpisode bool
	WatchedAt time.Time
	TMDB      string
	IMDb      string
	TVDB      string
}

// HasID is whether the play names its film or episode by an id a title here can have.
func (play Play) HasID() bool {
	return play.TMDB != "" || play.IMDb != "" || play.TVDB != ""
}

// WatchedChanges is what Trakt says of when the person's films and episodes last changed, as one
// stamp: an import reads the history again only when it differs from the last (rule 3; Trakt's
// sync guide: "cache these dates locally and compare them before syncing"). The stamp is the
// answer's films and episodes as Trakt gave them, so no field inside them is relied on by name.
func (client *Client) WatchedChanges(ctx context.Context, access secrets.Value) (string, error) {
	answer, err := client.get(ctx, access, "/sync/last_activities", nil)
	if err != nil {
		return "", fmt.Errorf("trakt: the last activities: %w", err)
	}
	var activities struct {
		Movies   json.RawMessage `json:"movies"`
		Episodes json.RawMessage `json:"episodes"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &activities); err != nil {
		return "", fmt.Errorf("trakt's last activities: %w", err)
	}
	var stamp bytes.Buffer
	for _, part := range []json.RawMessage{activities.Movies, activities.Episodes} {
		if err := json.Compact(&stamp, append(json.RawMessage(nil), orNull(part)...)); err != nil {
			return "", fmt.Errorf("trakt's last activities: %w", err)
		}
		stamp.WriteByte('\n')
	}
	return stamp.String(), nil
}

func orNull(part json.RawMessage) json.RawMessage {
	if len(part) == 0 {
		return json.RawMessage("null")
	}
	return part
}

// HistoryPage is one page, from 1, of the person's history of films (isEpisode false) or episodes,
// and whether the page had anything: an empty page is past its end (rule 8). A play without a time
// or an id is left out.
func (client *Client) HistoryPage(
	ctx context.Context, access secrets.Value, isEpisode bool, page int,
) ([]Play, bool, error) {
	kind, path := kindMovie, "/sync/history/movies"
	if isEpisode {
		kind, path = kindEpisode, "/sync/history/episodes"
	}
	query := map[string]string{"page": strconv.Itoa(page), "limit": strconv.Itoa(historyPageSize)}
	answer, err := client.get(ctx, access, path, query)
	if err != nil {
		return nil, false, fmt.Errorf("trakt: the history: %w", err)
	}
	type ids struct {
		TMDB json.Number `json:"tmdb"`
		IMDb string      `json:"imdb"`
		TVDB json.Number `json:"tvdb"`
	}
	//nolint:tagliatelle // Trakt's field names
	var entries []struct {
		ID        int64     `json:"id"`
		WatchedAt time.Time `json:"watched_at"`
		Type      string    `json:"type"`
		Movie     *struct {
			IDs ids `json:"ids"`
		} `json:"movie"`
		Episode *struct {
			IDs ids `json:"ids"`
		} `json:"episode"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &entries); err != nil {
		return nil, false, fmt.Errorf("trakt's history: %w", err)
	}
	plays := make([]Play, 0, len(entries))
	for _, entry := range entries {
		var found *ids
		switch {
		case kind == kindMovie && entry.Movie != nil:
			found = &entry.Movie.IDs
		case kind == kindEpisode && entry.Episode != nil:
			found = &entry.Episode.IDs
		}
		if found == nil || entry.ID <= 0 || entry.WatchedAt.IsZero() {
			continue
		}
		play := Play{
			HistoryID: entry.ID, IsEpisode: isEpisode, WatchedAt: entry.WatchedAt,
			TMDB: positiveID(found.TMDB), TVDB: positiveID(found.TVDB),
		}
		if strings.HasPrefix(found.IMDb, "tt") {
			play.IMDb = found.IMDb
		}
		plays = append(plays, play)
	}
	return plays, len(entries) > 0, nil
}

// positiveID is a numeric id as the library keeps it, "" for none.
func positiveID(number json.Number) string {
	id, err := strconv.ParseInt(number.String(), 10, 64)
	if err != nil || id <= 0 {
		return ""
	}
	return strconv.FormatInt(id, 10)
}

// get is a GET of path with query, as the access token's person: its answer when Trakt gave 200,
// ErrRefused for a 401, an outbound.RateLimitedError when it asks to wait, else Trakt's status.
func (client *Client) get(
	ctx context.Context, access secrets.Value, path string, query map[string]string,
) (outbound.Answer, error) {
	request, err := client.request(ctx, http.MethodGet, path, nil)
	if err != nil {
		return outbound.Answer{}, err
	}
	values := request.URL.Query()
	for key, value := range query {
		values.Set(key, value)
	}
	request.URL.RawQuery = values.Encode()
	request.Header.Set("Authorization", "Bearer "+access.Reveal())
	answer, err := outbound.Exchange(client.http, request, maxResponseBytes)
	if err != nil {
		return answer, err //nolint:wrapcheck // its callers say which request
	}
	switch answer.StatusCode {
	case http.StatusOK:
		return answer, nil
	case http.StatusUnauthorized:
		return answer, ErrRefused
	}
	return answer, outbound.StatusError(providerName, answer) //nolint:wrapcheck // Trakt's status, said by name
}
