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

// Named is a film or an episode as Trakt names it: its kind, and the ids Trakt gave it itself (an
// episode's own, never its show's or its numbers, rule 4).
type Named struct {
	IsEpisode bool
	TMDB      string
	IMDb      string
	TVDB      string
	// TraktID is Trakt's own id of it, 0 when the answer gave none: what Trakt's routes of one
	// title take, never matched to a title here (rule 4).
	TraktID int64
}

// HasID is whether it names its film or episode by an id a title here can have.
func (named Named) HasID() bool {
	return named.TMDB != "" || named.IMDb != "" || named.TVDB != ""
}

// Play is one play in a person's history at Trakt: the film or episode, and when it was watched.
type Play struct {
	Named

	HistoryID int64
	WatchedAt time.Time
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
		return "", fmt.Errorf("trakt's last activities: %w: %w", errGarbled, err)
	}
	var stamp bytes.Buffer
	for _, part := range []json.RawMessage{activities.Movies, activities.Episodes} {
		if err := json.Compact(&stamp, append(json.RawMessage(nil), orNull(part)...)); err != nil {
			return "", fmt.Errorf("trakt's last activities: %w: %w", errGarbled, err)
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
	path := "/sync/history/movies"
	if isEpisode {
		path = "/sync/history/episodes"
	}
	answer, err := client.get(ctx, access, path, pageQuery(page))
	if err != nil {
		return nil, false, fmt.Errorf("trakt: the history: %w", err)
	}
	return readPlays(answer.Body, isEpisode)
}

// readPlays is a page of Trakt's history entries, of films (isEpisode false) or episodes, and
// whether it had any: an entry without a time or an id is left out.
func readPlays(body []byte, isEpisode bool) ([]Play, bool, error) {
	//nolint:tagliatelle // Trakt's field names
	var entries []struct {
		namedEntry

		ID        int64     `json:"id"`
		WatchedAt time.Time `json:"watched_at"`
	}
	if err := traktAnswers.Unmarshal(body, &entries); err != nil {
		return nil, false, fmt.Errorf("trakt's history: %w: %w", errGarbled, err)
	}
	plays := make([]Play, 0, len(entries))
	for _, entry := range entries {
		named, isNamed := entry.named(isEpisode)
		if !isNamed || entry.ID <= 0 || entry.WatchedAt.IsZero() {
			continue
		}
		plays = append(plays, Play{Named: named, HistoryID: entry.ID, WatchedAt: entry.WatchedAt})
	}
	return plays, len(entries) > 0, nil
}

// namedEntry is the film or the episode an entry of Trakt's lists names, by its ids.
type namedEntry struct {
	Movie *struct {
		IDs traktIDs `json:"ids"`
	} `json:"movie"`
	Episode *struct {
		IDs traktIDs `json:"ids"`
	} `json:"episode"`
}

type traktIDs struct {
	Trakt json.Number `json:"trakt"`
	TMDB  json.Number `json:"tmdb"`
	IMDb  string      `json:"imdb"`
	TVDB  json.Number `json:"tvdb"`
}

// named is the film (isEpisode false) or the episode the entry names, by the ids a title here can
// have, and whether it names one: an episode's own ids, never its show's.
func (entry namedEntry) named(isEpisode bool) (Named, bool) {
	var found *traktIDs
	switch {
	case !isEpisode && entry.Movie != nil:
		found = &entry.Movie.IDs
	case isEpisode && entry.Episode != nil:
		found = &entry.Episode.IDs
	}
	if found == nil {
		return Named{}, false
	}
	return found.named(isEpisode), true
}

// named is the ids as the library keeps them, with Trakt's own.
func (ids traktIDs) named(isEpisode bool) Named {
	named := Named{
		IsEpisode: isEpisode, TMDB: positiveID(ids.TMDB), TVDB: positiveID(ids.TVDB),
		TraktID: positiveNumber(ids.Trakt),
	}
	if strings.HasPrefix(ids.IMDb, "tt") {
		named.IMDb = ids.IMDb
	}
	return named
}

// pageQuery asks for page, from 1, of historyPageSize entries.
func pageQuery(page int) map[string]string {
	return map[string]string{"page": strconv.Itoa(page), "limit": strconv.Itoa(historyPageSize)}
}

// positiveID is a numeric id as the library keeps it, "" for none.
func positiveID(number json.Number) string {
	id := positiveNumber(number)
	if id == 0 {
		return ""
	}
	return strconv.FormatInt(id, 10)
}

// positiveNumber is a numeric id, 0 for none.
func positiveNumber(number json.Number) int64 {
	id, err := strconv.ParseInt(number.String(), 10, 64)
	if err != nil || id <= 0 {
		return 0
	}
	return id
}

// get is a GET of path with query, as the access token's person: its answer when Trakt gave 200,
// ErrRefused for a 401, an outbound.RateLimitedError when it asks to wait, else Trakt's status.
func (client *Client) get(
	ctx context.Context, access secrets.Value, path string, query map[string]string,
) (outbound.Answer, error) {
	return client.getUpTo(ctx, access, path, query, maxResponseBytes)
}

// getUpTo is get with its answer read up to maxBytes: past it, an error, never a truncation.
func (client *Client) getUpTo(
	ctx context.Context, access secrets.Value, path string, query map[string]string, maxBytes int64,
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
	answer, err := client.asPerson(request, access, maxBytes)
	if err != nil {
		return answer, err
	}
	return answer, accepted(answer)
}

// postAs posts body to path as the access token's person, the answer's status left to its caller.
func (client *Client) postAs(
	ctx context.Context, access secrets.Value, path string, body []byte,
) (outbound.Answer, error) {
	request, err := client.request(ctx, http.MethodPost, path, body)
	if err != nil {
		return outbound.Answer{}, err
	}
	return client.asPerson(request, access, maxResponseBytes)
}

// asPerson sends request as the access token's person and reads the answer up to maxBytes:
// ErrAppRefused for a 403, any other status left to its caller.
func (client *Client) asPerson(
	request *http.Request, access secrets.Value, maxBytes int64,
) (outbound.Answer, error) {
	request.Header.Set("Authorization", "Bearer "+access.Reveal())
	return client.exchangeUpTo(request, maxBytes)
}

// accepted is what an answer to a person's request says: nil for a 200 or a 201, ErrRefused for a
// 401, an outbound.RateLimitedError when Trakt asks to wait, else Trakt's status.
func accepted(answer outbound.Answer) error {
	switch answer.StatusCode {
	case http.StatusOK, http.StatusCreated:
		return nil
	case http.StatusUnauthorized:
		return ErrRefused
	}
	return outbound.StatusError(providerName, answer) //nolint:wrapcheck // Trakt's status, said by name
}
