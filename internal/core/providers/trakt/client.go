// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/platform/outbound"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// traktAnswers reads Trakt's answers, which another system writes: anything JSON allows, trusted
// for coming over TLS from Trakt, and a key said twice keeps its last value, the common rule (D458).
const traktAnswers = strictjson.LastWins

// BaseURL is Trakt's API.
const BaseURL = "https://api.trakt.tv"

// SignInBaseURL is where Trakt answers every OAuth route, the device link's, a refresh and a
// revoke: its guide says "Do not use the API hostname for these requests". A revoke sent to the
// API's host was answered 200 and Orpheum stayed among the account's connected apps (the owner on
// staging, 2026-12-05).
const SignInBaseURL = "https://auth.trakt.tv"

// clientID is Orpheum's id, as Trakt registered the application (D610). It ships with the program,
// as every published client's does; the application has no secret, as a device's has none.
const clientID = "DsIhvdxQxhgQbkXcU7gpxvnL--ehNiF7hY4i-EG2v4Y"

// clientIDField names the client id in a request's body.
const clientIDField = "client_id"

// providerName is Trakt as a person knows it, in an error.
const providerName = "Trakt"

// maxResponseBytes bounds an answer: every one this client reads but the watched list
// (watchedListMaxBytes) is under a kilobyte, or a page of a hundred entries.
const maxResponseBytes = 1 << 20

// outOfBand is the redirect address a device's token is refreshed with: it has none (RFC 8628).
const outOfBand = "urn:ietf:wg:oauth:2.0:oob"

// The answers a poll for a device's token gives, by Trakt's statuses (plans/trakt.md, rule 4).
var (
	// ErrPending is a code its person has not yet entered: poll again after the interval (400).
	ErrPending = errors.New("trakt waits for the code to be entered")
	// ErrSlowDown is polling too often: wait longer before the next (429).
	ErrSlowDown = errors.New("trakt asks to be polled less often")
	// ErrInvalidCode is a device code Trakt does not know (404).
	ErrInvalidCode = errors.New("trakt does not know the code")
	// ErrCodeUsed is a code already used to link (409).
	ErrCodeUsed = errors.New("the code was already used")
	// ErrCodeExpired is a code not entered in time (410).
	ErrCodeExpired = errors.New("the code expired")
	// ErrDenied is a person who refused the link at trakt.tv (418).
	ErrDenied = errors.New("the link was refused at trakt.tv")
	// ErrAccountLimit is an account at its limit of connected applications (420), which a free
	// Trakt account reaches sooner (plans/trakt.md, finding 7).
	ErrAccountLimit = errors.New("the Trakt account has as many connected apps as it may")
	// ErrRefused is tokens Trakt no longer takes: revoked at trakt.tv, or a refresh token already
	// spent (401, or a refresh's 400). The person links again (finding 10).
	ErrRefused = errors.New("trakt refused the link's tokens")
	// ErrAppRefused is Trakt refusing this server's app itself, its client id, whatever a person's
	// tokens: 403 to any request (Trakt's status codes: "invalid API key or unapproved app"), 401
	// to one that carries no token, or a refresh's invalid_client. A deleted or blocked
	// registration answers so to every person at once; only a release with a new client id ends it.
	ErrAppRefused = errors.New("trakt refuses this server's app")
	// A garbled answer (errGarbled) is a 200 whose body is not the JSON Trakt's contract gives: a proxy's page, a
	// truncated answer. It is Trakt not answering, as a 5xx is, not a person's problem.
	errGarbled = errors.New("not trakt's answer")
)

// kindMovie and kindEpisode are a title's kind, as the library and Trakt both name it.
const (
	kindMovie   = "movie"
	kindEpisode = "episode"
)

// Client is Trakt's API for the device link (plans/trakt.md, stage a) and the scrobbles (stage b).
// Its tokens are Values, and this is the one place they are revealed, to be sent to Trakt.
type Client struct {
	http *http.Client
	base *url.URL
	// signIn is where the OAuth routes are asked.
	signIn *url.URL
	// dated is told the Date of each answer that has one, nil for none (D622, the clock warning).
	dated func(ctx context.Context, date time.Time)
}

// watchDates has dated told the Date of each answer of Trakt's that has one: set once, before the
// client's first request.
func (client *Client) watchDates(dated func(ctx context.Context, date time.Time)) {
	client.dated = dated
}

// New is a Client of Trakt's API at base and of its OAuth routes at signIn: BaseURL and
// SignInBaseURL but in tests.
func New(httpClient *http.Client, base, signIn string) (*Client, error) {
	parsed, err := url.Parse(base)
	if err != nil {
		return nil, fmt.Errorf("trakt's address: %w", err)
	}
	parsedSignIn, err := url.Parse(signIn)
	if err != nil {
		return nil, fmt.Errorf("trakt's sign-in address: %w", err)
	}
	return &Client{http: httpClient, base: parsed, signIn: parsedSignIn}, nil
}

// DeviceCode is a started link: the code its person enters at the address, and the device's own
// code, which the server polls with and which never leaves it.
type DeviceCode struct {
	Device          secrets.Value
	UserCode        string
	VerificationURL string
	ExpiresIn       time.Duration
	Interval        time.Duration
}

// Tokens are a link's tokens as Trakt handed them, the access token's life with them.
type Tokens struct {
	Access    secrets.Value
	Refresh   secrets.Value
	ExpiresIn time.Duration
}

// StartDevice asks Trakt for a code its person enters at trakt.tv.
func (client *Client) StartDevice(ctx context.Context) (DeviceCode, error) {
	answer, err := client.post(ctx, "/oauth/device/code", map[string]string{clientIDField: clientID})
	if err != nil {
		return DeviceCode{}, err
	}
	if answer.StatusCode == http.StatusUnauthorized {
		return DeviceCode{}, ErrAppRefused // the request carries no token: the client id is refused
	}
	if answer.StatusCode != http.StatusOK {
		return DeviceCode{}, fmt.Errorf("trakt: %w", outbound.StatusError(providerName, answer))
	}
	//nolint:tagliatelle // Trakt's field names
	var started struct {
		DeviceCode      string `json:"device_code"`
		UserCode        string `json:"user_code"`
		VerificationURL string `json:"verification_url"`
		ExpiresIn       int64  `json:"expires_in"`
		Interval        int64  `json:"interval"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &started); err != nil {
		return DeviceCode{}, fmt.Errorf("trakt's device code: %w: %w", errGarbled, err)
	}
	if started.DeviceCode == "" || started.UserCode == "" || started.ExpiresIn <= 0 {
		return DeviceCode{}, fmt.Errorf("trakt's device code: %w: an answer without its codes", errGarbled)
	}
	return DeviceCode{
		Device: secrets.NewValue(started.DeviceCode), UserCode: started.UserCode,
		VerificationURL: started.VerificationURL,
		ExpiresIn:       time.Duration(started.ExpiresIn) * time.Second,
		Interval:        time.Duration(max(started.Interval, 1)) * time.Second,
	}, nil
}

// PollToken asks whether the device's code was entered: the link's tokens once it was, and
// otherwise one of the poll's errors (ErrPending, ErrSlowDown, ErrInvalidCode, ErrCodeUsed,
// ErrCodeExpired, ErrDenied, ErrAccountLimit) or the failure of the request.
func (client *Client) PollToken(ctx context.Context, device secrets.Value) (Tokens, error) {
	answer, err := client.post(ctx, "/oauth/device/token", map[string]string{
		"code": device.Reveal(), clientIDField: clientID,
	})
	if err != nil {
		return Tokens{}, err
	}
	switch answer.StatusCode {
	case http.StatusOK:
		return readTokens(answer)
	case http.StatusBadRequest:
		return Tokens{}, ErrPending
	case http.StatusNotFound:
		return Tokens{}, ErrInvalidCode
	case http.StatusConflict:
		return Tokens{}, ErrCodeUsed
	case http.StatusGone:
		return Tokens{}, ErrCodeExpired
	case http.StatusTeapot:
		return Tokens{}, ErrDenied
	case statusAccountLimit:
		return Tokens{}, ErrAccountLimit
	case http.StatusUnauthorized:
		return Tokens{}, ErrAppRefused // the poll carries the client id and secret, no token
	case http.StatusTooManyRequests:
		return Tokens{}, ErrSlowDown
	}
	return Tokens{}, fmt.Errorf("trakt: %w", outbound.StatusError(providerName, answer))
}

// statusAccountLimit is Trakt's own status for an account at a limit.
const statusAccountLimit = 420

// Refresh trades a refresh token, which Trakt takes once, for new tokens; ErrRefused when Trakt
// no longer takes it.
func (client *Client) Refresh(ctx context.Context, refresh secrets.Value) (Tokens, error) {
	answer, err := client.post(ctx, "/oauth/token", map[string]string{
		"refresh_token": refresh.Reveal(), clientIDField: clientID, "redirect_uri": outOfBand,
		"grant_type": "refresh_token",
	})
	if err != nil {
		return Tokens{}, err
	}
	switch answer.StatusCode {
	case http.StatusOK:
		return readTokens(answer)
	case http.StatusBadRequest, http.StatusUnauthorized:
		if isClientRefusal(answer.Body) {
			return Tokens{}, ErrAppRefused
		}
		return Tokens{}, ErrRefused
	}
	return Tokens{}, fmt.Errorf("trakt: %w", outbound.StatusError(providerName, answer))
}

// isClientRefusal is a token exchange's error saying the client id itself is refused (RFC 6749
// §5.2: invalid_client and its kin), not the person's refresh token (invalid_grant).
func isClientRefusal(body []byte) bool {
	var refusal struct {
		Error string `json:"error"`
	}
	if traktAnswers.Unmarshal(body, &refusal) != nil {
		return false
	}
	return refusal.Error == "invalid_client" || refusal.Error == "unauthorized_client"
}

// Revoke ends the access token at Trakt, as unlinking does.
func (client *Client) Revoke(ctx context.Context, access secrets.Value) error {
	answer, err := client.post(ctx, "/oauth/revoke", map[string]string{
		"token": access.Reveal(), clientIDField: clientID,
	})
	if err != nil {
		return err
	}
	if answer.StatusCode != http.StatusOK {
		return fmt.Errorf("trakt: %w", outbound.StatusError(providerName, answer))
	}
	return nil
}

// AccountName is the name of the account the access token is for, which its person's card shows.
func (client *Client) AccountName(ctx context.Context, access secrets.Value) (string, error) {
	request, err := client.request(ctx, http.MethodGet, "/users/settings", nil)
	if err != nil {
		return "", fmt.Errorf("trakt: the account: %w", err)
	}
	request.Header.Set("Authorization", "Bearer "+access.Reveal())
	answer, err := client.exchange(request)
	if err != nil {
		return "", fmt.Errorf("trakt: the account: %w", err)
	}
	if answer.StatusCode == http.StatusUnauthorized {
		return "", ErrRefused
	}
	if answer.StatusCode != http.StatusOK {
		return "", fmt.Errorf("trakt: %w", outbound.StatusError(providerName, answer))
	}
	var settings struct {
		User struct {
			Username string `json:"username"`
		} `json:"user"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &settings); err != nil {
		return "", fmt.Errorf("trakt's account: %w: %w", errGarbled, err)
	}
	name := textindex.Line(settings.User.Username)
	if name == "" {
		return "", fmt.Errorf("trakt's account: %w: an answer without its name", errGarbled)
	}
	return name, nil
}

// Title is a film or an episode as Trakt is told it: by its own ids alone, never by a name, a year
// or an episode's numbers (plans/trakt.md, rule 4). A zero id is one it has not.
type Title struct {
	IsEpisode bool
	TMDB      int64
	TVDB      int64
	IMDb      string
}

// HasID is whether the title has an id Trakt accepts: one with none is not sent (rule 4).
func (title Title) HasID() bool {
	return title.TMDB > 0 || title.TVDB > 0 || title.IMDb != ""
}

// ScrobbleAction is what a scrobble says of a play: Trakt has a start, a pause and a stop, and
// no seek (plans/trakt.md, finding 8).
type ScrobbleAction string

// The scrobbles. Below the watched point a pause is sent, never a stop; a stop is sent once the
// title became watched here (D615 §3).
const (
	ScrobbleStart ScrobbleAction = "start"
	ScrobblePause ScrobbleAction = "pause"
	ScrobbleStop  ScrobbleAction = "stop"
)

// ErrUnknownTitle is a title Trakt finds by none of its ids (404).
var ErrUnknownTitle = errors.New("trakt knows no title by its ids")

// ErrScrobbleIgnored is a scrobble Trakt says it ignored (422): a progress under 1 % is one. It is
// that scrobble's answer and no failure of Trakt's.
var ErrScrobbleIgnored = errors.New("trakt ignored the scrobble")

// Scrobbled is what Trakt answered a stop: the history entry it made, or moved to now where the
// account holds one play a title (D622 §5), or, for a stop inside the title's length of its last
// watch, that entry's time and when a stop is taken again (Held; Trakt's 409, which names no entry
// by its id). A start or a pause answers nothing.
type Scrobbled struct {
	// HistoryID is the entry's id, 0 when Trakt named none: a held stop, or a stop it took as a
	// pause.
	HistoryID int64
	Held      bool
	WatchedAt time.Time
	ExpiresAt time.Time
}

// Scrobble tells Trakt, as the access token's person, that a title's play started, paused or
// stopped at progress, a percentage of it, and for a stop what Trakt answered. A stop Trakt holds
// within its window answers 409, which is that stop taken: Held, no error. ErrRefused when Trakt no
// longer takes the token, ErrUnknownTitle when it finds no title by the ids, ErrScrobbleIgnored
// when it ignores this scrobble, an outbound.RateLimitedError when it asks to wait.
func (client *Client) Scrobble(
	ctx context.Context, access secrets.Value, action ScrobbleAction, title Title, progress float64,
) (Scrobbled, error) {
	encoded, err := json.Marshal(map[string]any{title.kind(): map[string]any{"ids": title.ids()}, "progress": progress})
	if err != nil {
		return Scrobbled{}, fmt.Errorf("a scrobble to Trakt: %w", err)
	}
	answer, err := client.postAs(ctx, access, "/scrobble/"+string(action), encoded)
	if err != nil {
		return Scrobbled{}, fmt.Errorf("trakt: a scrobble: %w", err)
	}
	switch answer.StatusCode {
	case http.StatusOK, http.StatusCreated, http.StatusConflict:
		if action != ScrobbleStop {
			return Scrobbled{}, nil
		}
		return readStop(answer)
	case http.StatusUnauthorized:
		return Scrobbled{}, ErrRefused
	case http.StatusNotFound:
		return Scrobbled{}, ErrUnknownTitle
	case http.StatusUnprocessableEntity:
		return Scrobbled{}, ErrScrobbleIgnored
	}
	return Scrobbled{}, fmt.Errorf("trakt: %w", outbound.StatusError(providerName, answer))
}

// scrobbleAsPause is the action Trakt gives a stop under 80 %: a saved pause, whose id is no
// history entry's.
const scrobbleAsPause = "pause"

// readStop is Trakt's answer to a stop it took (2xx) or held (409).
func readStop(answer outbound.Answer) (Scrobbled, error) {
	//nolint:tagliatelle // Trakt's field names
	var stopped struct {
		ID        int64     `json:"id"`
		Action    string    `json:"action"`
		WatchedAt time.Time `json:"watched_at"`
		ExpiresAt time.Time `json:"expires_at"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &stopped); err != nil {
		return Scrobbled{}, fmt.Errorf("trakt's answer to a stop: %w: %w", errGarbled, err)
	}
	if answer.StatusCode == http.StatusConflict {
		return Scrobbled{Held: true, WatchedAt: stopped.WatchedAt, ExpiresAt: stopped.ExpiresAt}, nil
	}
	if stopped.Action == scrobbleAsPause || stopped.ID <= 0 {
		return Scrobbled{}, nil
	}
	return Scrobbled{HistoryID: stopped.ID}, nil
}

// ids is the title's ids as Trakt is sent them: those it has.
func (title Title) ids() map[string]any {
	ids := map[string]any{}
	if title.TMDB > 0 {
		ids["tmdb"] = title.TMDB
	}
	if title.TVDB > 0 {
		ids["tvdb"] = title.TVDB
	}
	if title.IMDb != "" {
		ids["imdb"] = title.IMDb
	}
	return ids
}

// kind is the title's kind, as a scrobble names its object.
func (title Title) kind() string {
	if title.IsEpisode {
		return kindEpisode
	}
	return kindMovie
}

func readTokens(answer outbound.Answer) (Tokens, error) {
	//nolint:tagliatelle // Trakt's field names
	var tokens struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
	}
	if err := traktAnswers.Unmarshal(answer.Body, &tokens); err != nil {
		// The answer holds the tokens: its error never quotes it.
		return Tokens{}, fmt.Errorf("trakt's tokens: %w: an answer that is not its JSON", errGarbled)
	}
	if tokens.AccessToken == "" || tokens.RefreshToken == "" || tokens.ExpiresIn <= 0 {
		return Tokens{}, fmt.Errorf("trakt's tokens: %w: an answer without its tokens", errGarbled)
	}
	return Tokens{
		Access: secrets.NewValue(tokens.AccessToken), Refresh: secrets.NewValue(tokens.RefreshToken),
		ExpiresIn: time.Duration(tokens.ExpiresIn) * time.Second,
	}, nil
}

// exchange sends request and reads its answer, ErrAppRefused for a 403 whatever was asked.
func (client *Client) exchange(request *http.Request) (outbound.Answer, error) {
	return client.exchangeUpTo(request, maxResponseBytes)
}

// exchangeUpTo is exchange with the answer read up to maxBytes: past it, an error.
func (client *Client) exchangeUpTo(request *http.Request, maxBytes int64) (outbound.Answer, error) {
	answer, err := outbound.Exchange(client.http, request, maxBytes)
	if err != nil {
		return answer, fmt.Errorf("trakt: %w", err)
	}
	if date, dateErr := http.ParseTime(answer.Header.Get("Date")); dateErr == nil && client.dated != nil {
		client.dated(request.Context(), date) // an answer with no Date, or none readable, says nothing
	}
	if answer.StatusCode == http.StatusForbidden {
		return answer, ErrAppRefused
	}
	return answer, nil
}

// Answers asks whether Trakt answers this server and takes its app, by a request that needs the
// client id alone (GET /genres/movies, no person's token): nil for a 200, ErrAppRefused for a 401
// or a 403, else why it did not answer.
func (client *Client) Answers(ctx context.Context) error {
	request, err := client.request(ctx, http.MethodGet, "/genres/movies", nil)
	if err != nil {
		return err
	}
	answer, err := client.exchange(request)
	if err != nil {
		return err
	}
	if answer.StatusCode == http.StatusUnauthorized {
		return ErrAppRefused
	}
	return outbound.StatusError(providerName, answer) //nolint:wrapcheck // Trakt's status, said by name
}

func (client *Client) post(ctx context.Context, path string, body map[string]string) (outbound.Answer, error) {
	encoded, err := json.Marshal(body)
	if err != nil {
		return outbound.Answer{}, fmt.Errorf("a request to Trakt: %w", err)
	}
	request, err := client.requestAt(ctx, client.signIn, http.MethodPost, path, encoded)
	if err != nil {
		return outbound.Answer{}, err
	}
	return client.exchange(request)
}

// request is a request to Trakt's API, with the headers every one carries (plans/trakt.md, rule 4);
// the User-Agent is the outbound client's.
func (client *Client) request(ctx context.Context, method, path string, body []byte) (*http.Request, error) {
	return client.requestAt(ctx, client.base, method, path, body)
}

// requestAt is request at host: the API's, or the sign-in host for an OAuth route.
func (client *Client) requestAt(
	ctx context.Context, host *url.URL, method, path string, body []byte,
) (*http.Request, error) {
	address := host.JoinPath(path)
	request, err := http.NewRequestWithContext(ctx, method, address.String(), bytes.NewReader(body))
	if err != nil {
		return nil, fmt.Errorf("trakt's request: %w", err)
	}
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	request.Header.Set("trakt-api-version", "2")
	request.Header.Set("trakt-api-key", clientID)
	return request, nil
}
