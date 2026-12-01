// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/rtcapi"
)

// Every route of the API's table whose path carries a playback token or an AirPlay grant, both
// bearer credentials (D194), is logged without it: rtcapi.LoggedPath is the one way a request's path
// reaches a log line, over HTTP and WebRTC alike (the logging audit of 2026-12-01, C2). The routes
// are read from the table, so a new one carrying a token is held to it; the table must name some, so
// the test cannot pass by finding none. The old interest path, kept out of the document, is added.
func TestLoggedPath_HidesTheSecretOfEveryRouteThatCarriesOne(t *testing.T) {
	t.Parallel()
	const secret = "Zx9SecretThatAdmitsAFilm"
	paths := []string{"/playback/{token}/interest"}
	for _, operation := range api.OperationsIn(api.NewServer(slog.New(slog.DiscardHandler)).OpenAPI()) {
		paths = append(paths, operation.Path())
	}
	carrying := 0
	for _, route := range paths {
		hasSecret := false
		path := pathParameter.ReplaceAllStringFunc(route, func(parameter string) string {
			if parameter == "{token}" || parameter == "{grant}" {
				hasSecret = true
				return secret
			}
			return "x"
		})
		if !hasSecret {
			continue
		}
		carrying++
		if logged := rtcapi.LoggedPath(api.Prefix + path); strings.Contains(logged, secret) {
			t.Errorf("%s is logged with its credential: %s", route, logged)
		}
	}
	if carrying < 8 {
		t.Errorf("the table named %d routes carrying a credential; want at least the 8 known", carrying)
	}
}
