// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/providers/opensubtitles"
	"github.com/kstenerud/orpheum/internal/core/providers/tmdb"
	"github.com/kstenerud/orpheum/internal/core/providers/trakt"
	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/platform/clock"
)

// noEnvironment is an empty environment.
func noEnvironment(string) (string, bool) {
	return "", false
}

// Not parallel: it sets time.Local, and Go runs every parallel test after the sequential ones.
func TestUseUTC_TimesAreUTCWhateverTZSays(t *testing.T) { //nolint:paralleltest // see above
	useUTC()
	if location := (clock.System{}).Now().Location(); location != time.UTC {
		t.Errorf("the system clock is in %v, want UTC (D204)", location)
	}
}

func TestDispatch_PlannedSubcommandsAreNotImplementedYet(t *testing.T) {
	t.Parallel()
	unbuilt := 0
	for _, planned := range plannedSubcommands() {
		if planned.implementation != nil {
			continue
		}
		unbuilt++
		t.Run(planned.name, func(t *testing.T) {
			t.Parallel()
			var stdout, stderr bytes.Buffer
			status := dispatch(t.Context(), []string{planned.name}, noEnvironment, nil, &stdout, &stderr)
			if status != exitUsageError {
				t.Errorf("exit status = %d, want %d", status, exitUsageError)
			}
			if !strings.Contains(stderr.String(), "not implemented yet") {
				t.Errorf("stderr = %q, want it to say the subcommand is not implemented yet", stderr.String())
			}
		})
	}
	if unbuilt == 0 {
		t.Log("every planned subcommand is built; this test has nothing left to check and can go")
	}
}

// ownFailures is what each subcommand that needs no instance, or names it its own way, says when
// run without its setting.
var ownFailures = map[string]string{
	"default-config":   "usage: orpheum default-config [--node] [--run-dir <dir>] <instance directory>",
	"write-deployment": "usage: orpheum write-deployment --image <image>",
	"compose-files":    composeFilesUsage,
	// The hosted relay has no instance: its config file is its whole setting (D558).
	"relay": "--config is required",
	// Nor has a household's own discovery: its config file names its state directory (D603).
	"discovery": "--config is required",
	// bugreport's form word comes first, and its usage names the instance it needs too.
	"bugreport": "Usage: orpheum bugreport safe|unsafe --instance <directory>",
	// secrets' job word comes first too, and its usage names the instance it needs.
	"secrets": rotateUsage,
	// start's instance is its deployment's, at a fixed path the compose file mounts.
	"start": "the deployment's directory is not there",
}

// Every subcommand that runs on an instance needs its directory, and has no default for it (D242
// §2); default-config needs the directory to make one in, write-deployment the image its
// deployment runs, and start its deployment's directory, which the compose file mounts.
func TestDispatch_BuiltSubcommandsNeedTheirInstance(t *testing.T) {
	t.Parallel()
	for _, planned := range plannedSubcommands() {
		// openapi and install-script print what the binary holds, needing no instance.
		if planned.implementation == nil || planned.name == "openapi" || planned.name == "dev" ||
			planned.name == "install-script" {
			continue
		}
		want, isOwn := ownFailures[planned.name]
		if !isOwn {
			want = "--instance is required"
		}
		t.Run(planned.name, func(t *testing.T) {
			t.Parallel()
			var stdout, stderr bytes.Buffer
			status := dispatch(t.Context(), []string{planned.name}, noEnvironment, nil, &stdout, &stderr)
			if status == exitSuccess || !strings.Contains(stderr.String(), want) {
				t.Errorf("without its instance: status %d, stderr %q; want a failure saying %q",
					status, stderr.String(), want)
			}
		})
	}
}

// `orpheum discovery` runs a household's own discovery by its name, and `orpheum discovery key` asks
// for its config as the discovery does (D603).
func TestDispatch_DiscoveryRunsByItsName(t *testing.T) {
	t.Parallel()
	var stdout, stderr bytes.Buffer
	status := dispatch(t.Context(), []string{"discovery", "key"}, noEnvironment, nil, &stdout, &stderr)
	if status != exitUsageError || !strings.Contains(stderr.String(), "orpheum discovery key: --config is required") {
		t.Errorf("orpheum discovery key: status %d, stderr %q; want the key's own usage error", status,
			stderr.String())
	}
}

func TestDispatch_Version(t *testing.T) {
	t.Parallel()
	var stdout, stderr bytes.Buffer
	status := dispatch(t.Context(), []string{"version"}, noEnvironment, nil, &stdout, &stderr)
	if status != exitSuccess {
		t.Errorf("exit status = %d, want %d", status, exitSuccess)
	}
	if got := strings.TrimSpace(stdout.String()); got != version {
		t.Errorf("stdout = %q, want the build Go recorded, %q", got, version)
	}
}

func TestDispatch_UsageErrors(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name      string
		arguments []string
	}{
		{name: "no subcommand", arguments: nil},
		{name: "unknown subcommand", arguments: []string{"transcode"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var stdout, stderr bytes.Buffer
			status := dispatch(t.Context(), tc.arguments, noEnvironment, nil, &stdout, &stderr)
			if status != exitUsageError {
				t.Errorf("exit status = %d, want %d", status, exitUsageError)
			}
			for _, planned := range plannedSubcommands() {
				if !strings.Contains(stderr.String(), planned.name) {
					t.Errorf("usage on stderr does not list %q:\n%s", planned.name, stderr.String())
				}
			}
		})
	}
}

func TestDispatch_DevSubcommandExistsOnlyInDevBuilds(t *testing.T) {
	t.Parallel()
	var stdout, stderr bytes.Buffer
	dispatch(t.Context(), []string{"dev"}, noEnvironment, nil, &stdout, &stderr)
	unknown := strings.Contains(stderr.String(), "unknown subcommand")
	if unknown == isDevBuild {
		t.Errorf("isDevBuild = %v but stderr = %q: the dev subcommand must exist exactly in dev builds",
			isDevBuild, stderr.String())
	}
}

func TestShimIfAsked_OnlyTheShimsArgumentMakesThisProcessTheShim(t *testing.T) {
	t.Parallel()
	var stderr strings.Builder
	for _, arguments := range [][]string{{"orpheum"}, {"orpheum", "run"}, {"orpheum", "node", "--instance"}} {
		if _, isShim := shimIfAsked(arguments, &stderr); isShim {
			t.Errorf("%q made this process the shim", arguments)
		}
	}
	// A spec the shim cannot read returns, rather than becoming a tool, and says why.
	status, isShim := shimIfAsked([]string{"orpheum", confine.ShimArgument, "not a spec"}, &stderr)
	if !isShim || status != exitFailure || !strings.Contains(stderr.String(), "read a confined run") {
		t.Errorf("a bad spec: %d, %v, %q; want the shim to fail and say why", status, isShim, stderr.String())
	}
}

func TestReleaseWiring_ReachesTheProvidersRealAddresses(t *testing.T) {
	t.Parallel()
	outside := releaseWiring()
	if outside.tmdbBaseURL != tmdb.BaseURL || outside.tmdbImagesBaseURL != tmdb.ImageBaseURL ||
		outside.openSubtitlesBaseURL != opensubtitles.BaseURL || outside.traktBaseURL != trakt.BaseURL ||
		outside.traktSignInBaseURL != trakt.SignInBaseURL {
		t.Errorf("a release is wired to %+v; want TMDB's, OpenSubtitles' and Trakt's real addresses", outside)
	}
}

// make generate runs `orpheum compose-files .` to write each route's published compose file
// (D462 §10.2); the subcommand writes them under the repository it is named.
func TestDispatch_ComposeFilesWritesEachRoutesFile(t *testing.T) {
	t.Parallel()
	repository := t.TempDir()
	var stdout, stderr bytes.Buffer
	status := dispatch(t.Context(), []string{"compose-files", repository}, noEnvironment, nil, &stdout, &stderr)
	if status != exitSuccess {
		t.Fatalf("compose-files: status %d, stderr %q", status, stderr.String())
	}
	for _, route := range []string{"deploy/omv/compose.yaml", "deploy/catalogue/casaos/docker-compose.yml"} {
		if _, err := os.Stat(filepath.Join(repository, route)); err != nil {
			t.Errorf("compose-files wrote no %s: %v", route, err)
		}
	}
}
