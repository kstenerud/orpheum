// SPDX-License-Identifier: AGPL-3.0-or-later

package trakt

import (
	"errors"
	"net/http"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/secrets"
)

// Every request names the API's version and Orpheum's id, as Trakt asks (plans/trakt.md, rule 4),
// and the outbound client's User-Agent.
func TestClient_EveryRequestCarriesTraktsHeaders(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	client := fake.client(t)
	if _, err := client.StartDevice(t.Context()); err != nil {
		t.Fatal(err)
	}
	if _, err := client.AccountName(t.Context(), secrets.NewValue(fakeAccessToken)); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/oauth/device/code", "/users/settings"} {
		requests := fake.requestsTo(path)
		if len(requests) != 1 {
			t.Fatalf("%s was asked %d times; want once", path, len(requests))
		}
		header := requests[0].Header
		if header.Get("trakt-api-version") != "2" || header.Get("trakt-api-key") != clientID ||
			header.Get("User-Agent") == "" {
			t.Errorf("%s's headers = %v; want trakt-api-version 2, the client id and a User-Agent", path, header)
		}
	}
	if got := fake.requestsTo("/users/settings")[0].Header.Get("Authorization"); got != "Bearer "+fakeAccessToken {
		t.Errorf("the account's request is authorised by %q; want the access token", got)
	}
}

// A started link holds Trakt's codes, its life and its interval.
func TestClient_StartDeviceReadsTraktsCodes(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	started, err := fake.client(t).StartDevice(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if started.Device.Reveal() != fakeDeviceCode || started.UserCode != "ABCD1234" ||
		started.VerificationURL != "https://auth.trakt.tv/activate" || started.ExpiresIn.Seconds() != 600 ||
		started.Interval.Seconds() != 6 {
		t.Errorf("the started link = %+v; want Trakt's codes, 600 s and 6 s", started)
	}
	if body := fake.requestsTo("/oauth/device/code")[0].Body; body["client_id"] != clientID {
		t.Errorf("the start sent %v; want the client id", body)
	}
}

// Each answer to a poll means what Trakt documents (plans/trakt.md, rule 4).
func TestClient_PollTokenReadsEveryAnswer(t *testing.T) {
	t.Parallel()
	for status, want := range map[int]error{
		http.StatusBadRequest:      ErrPending,
		http.StatusNotFound:        ErrInvalidCode,
		http.StatusConflict:        ErrCodeUsed,
		http.StatusGone:            ErrCodeExpired,
		http.StatusTeapot:          ErrDenied,
		statusAccountLimit:         ErrAccountLimit,
		http.StatusTooManyRequests: ErrSlowDown,
	} {
		fake := newFakeTrakt(t)
		fake.answer("/oauth/device/token", status)
		if _, err := fake.client(t).PollToken(t.Context(), secrets.NewValue(fakeDeviceCode)); !errors.Is(err, want) {
			t.Errorf("a poll answered %d = %v; want %v", status, err, want)
		}
	}
	fake := newFakeTrakt(t)
	tokens, err := fake.client(t).PollToken(t.Context(), secrets.NewValue(fakeDeviceCode))
	if err != nil || tokens.Access.Reveal() != fakeAccessToken || tokens.Refresh.Reveal() != fakeRefreshToken ||
		tokens.ExpiresIn.Hours() != 7*24 {
		t.Errorf("a poll answered 200 = %v; want the tokens and their 7 days", err)
	}
	if body := fake.requestsTo("/oauth/device/token")[0].Body; body["code"] != fakeDeviceCode ||
		body["client_id"] != clientID {
		t.Errorf("the poll sent %v; want the device code and client id", body)
	}
}

// A refresh sends the refresh token and reads new tokens; one Trakt refuses is ErrRefused.
func TestClient_RefreshTradesTheRefreshTokenAndARefusedOneIsErrRefused(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	tokens, err := fake.client(t).Refresh(t.Context(), secrets.NewValue(fakeRefreshToken))
	if err != nil || tokens.Access.Reveal() != fakeNewAccess || tokens.Refresh.Reveal() != fakeNewRefresh {
		t.Errorf("a refresh = %v; want the new tokens", err)
	}
	body := fake.requestsTo("/oauth/token")[0].Body
	if body["refresh_token"] != fakeRefreshToken || body["grant_type"] != "refresh_token" {
		t.Errorf("the refresh sent %v; want the refresh token and its grant", body)
	}
	for _, status := range []int{http.StatusBadRequest, http.StatusUnauthorized} {
		fake.answer("/oauth/token", status)
		_, err := fake.client(t).Refresh(t.Context(), secrets.NewValue(fakeRefreshToken))
		if !errors.Is(err, ErrRefused) {
			t.Errorf("a refresh answered %d = %v; want ErrRefused", status, err)
		}
	}
}

// A revoke sends the access token; Trakt's refusal is an error.
func TestClient_RevokeSendsTheAccessToken(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	if err := fake.client(t).Revoke(t.Context(), secrets.NewValue(fakeAccessToken)); err != nil {
		t.Fatal(err)
	}
	if body := fake.requestsTo("/oauth/revoke")[0].Body; body["token"] != fakeAccessToken ||
		body["client_id"] != clientID {
		t.Errorf("the revoke sent %v; want the access token and client id", body)
	}
	fake.answer("/oauth/revoke", http.StatusServiceUnavailable)
	if err := fake.client(t).Revoke(t.Context(), secrets.NewValue(fakeAccessToken)); err == nil {
		t.Error("a revoke Trakt failed = nil; want its error")
	}
}

// Tokens an access token Trakt no longer takes names no account: ErrRefused.
func TestClient_AccountNameOfARefusedTokenIsErrRefused(t *testing.T) {
	t.Parallel()
	fake := newFakeTrakt(t)
	fake.answer("/users/settings", http.StatusUnauthorized)
	_, err := fake.client(t).AccountName(t.Context(), secrets.NewValue(fakeAccessToken))
	if !errors.Is(err, ErrRefused) {
		t.Errorf("the account of a refused token = %v; want ErrRefused", err)
	}
}

// Only an https address at trakt.tv is shown for entering the code (plans/trakt.md, finding 10).
func TestIsTraktAddress_IsHTTPSAtTraktTVAlone(t *testing.T) {
	t.Parallel()
	for address, want := range map[string]bool{
		"https://trakt.tv/activate":             true,
		"https://auth.trakt.tv/activate":        true,
		"http://trakt.tv/activate":              false,
		"https://trakt.tv.example.com/activate": false,
		"https://eviltrakt.tv/activate":         false,
		"https://someone@trakt.tv/activate":     false,
		"javascript:alert(1)":                   false,
	} {
		if got := isTraktAddress(address); got != want {
			t.Errorf("isTraktAddress(%q) = %v; want %v", address, got, want)
		}
	}
}

// Trakt's OAuth routes are asked at its sign-in host and everything else at its API's: each client
// here has one of the two at an address nothing answers at.
func TestClient_TheOAuthRoutesAreAskedAtTraktsSignInHostAndTheRestAtItsAPI(t *testing.T) {
	t.Parallel()
	const nowhere = "http://127.0.0.1:1"
	fake := newFakeTrakt(t)
	httpClient := fake.client(t).http
	signInOnly, err := New(httpClient, nowhere, fake.server.URL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = signInOnly.StartDevice(t.Context()); err != nil {
		t.Errorf("a device link's start, with only the sign-in host answering: %v", err)
	}
	if err = signInOnly.Revoke(t.Context(), secrets.NewValue(fakeAccessToken)); err != nil {
		t.Errorf("a revoke, with only the sign-in host answering: %v", err)
	}
	if _, err = signInOnly.AccountName(t.Context(), secrets.NewValue(fakeAccessToken)); err == nil {
		t.Error("the account's name was read with only the sign-in host answering; want it asked at the API")
	}
	apiOnly, err := New(httpClient, fake.server.URL, nowhere)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = apiOnly.AccountName(t.Context(), secrets.NewValue(fakeAccessToken)); err != nil {
		t.Errorf("the account's name, with only the API answering: %v", err)
	}
	if err = apiOnly.Revoke(t.Context(), secrets.NewValue(fakeAccessToken)); err == nil {
		t.Error("a revoke was taken with only the API answering; want it asked at the sign-in host")
	}
}
