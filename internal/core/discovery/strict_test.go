// SPDX-License-Identifier: AGPL-3.0-or-later

package discovery

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/platform/bounded"
	"github.com/kstenerud/orpheum/pkg/strictjson"
)

// The discovery's answer is read strictly (D456): a nonce said twice is refused, not read as the
// last of them.
func TestCall_AnAnswerWithAKeySaidTwiceIsRefused(t *testing.T) {
	t.Parallel()
	built := newWorld(t)
	twice := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Content-Type", "application/json")
		_, _ = writer.Write([]byte(`{"nonce":"one","nonce":"two"}`)) //nolint:errcheck // the test reads the outcome
	}))
	t.Cleanup(twice.Close)
	if _, err := built.service.challenge(t.Context(), twice.URL, built.service.currentKey()); !errors.Is(err,
		strictjson.ErrRefused) {
		t.Errorf("an answer with a duplicate key: %v; want strictjson.ErrRefused", err)
	}
}

// An answer, or a signed file, past its bound is refused as too large, never read cut short, where
// it could fail as something else or still parse (rule 11's bounded.ReadAll).
func TestCall_AnAnswerPastItsBoundIsRefusedAsTooLarge(t *testing.T) {
	t.Parallel()
	built := newWorld(t)
	large := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Content-Type", "application/json")
		answer := `{"nonce":"` + strings.Repeat("x", maxAnswerBytes) + `"}`
		_, _ = writer.Write([]byte(answer)) //nolint:errcheck // the test reads the outcome
	}))
	t.Cleanup(large.Close)
	if _, err := built.service.challenge(t.Context(), large.URL, built.service.currentKey()); !errors.Is(err,
		bounded.ErrTooLarge) {
		t.Errorf("an answer past the bound: %v; want bounded.ErrTooLarge", err)
	}
	if _, _, err := built.service.fetch(t.Context(), large.URL); !errors.Is(err, bounded.ErrTooLarge) {
		t.Errorf("a signed file past the bound: %v; want bounded.ErrTooLarge", err)
	}
}
