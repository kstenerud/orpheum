// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// knownRelease is a server's discovery's answer, as discovery.Service keeps it; Check now reads
// latest into it, refused with refusal when one is set.
type knownRelease struct {
	known   discovery.Release
	latest  string
	refusal error
	checks  int
}

func (known *knownRelease) Release() discovery.Release {
	return known.known
}

func (known *knownRelease) CheckReleaseNow(_ context.Context) (discovery.Release, error) {
	if known.refusal != nil {
		return known.known, known.refusal
	}
	known.checks++
	known.known.Latest = known.latest
	return known.known, nil
}

// An admin is told the security fix the server's version lacks, the latest and the command that
// installs it from the release's own image; anyone else is refused, and a plain newer release has no
// fix (security-updates.md Part B).
func TestUpdate_AnAdminIsToldTheFixPendingAndTheCommandThatInstallsIt(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	checked := time.Date(2026, 10, 31, 9, 0, 0, 0, time.UTC)
	releases := &knownRelease{known: discovery.Release{
		Version: "v0.3.1", Latest: "v0.3.3", Digest: "sha256:abc", CheckedAt: checked,
		Security: &release.Fix{Summary: "a sign-in could be guessed", FixedIn: "v0.3.2"},
	}}
	dependencies.Releases, dependencies.Installation.PublishedImage = releases, "ghcr.io/example/orpheum"
	read := func() api.UpdateBody {
		t.Helper()
		got := harness.do(t, http.MethodGet, "/system/update", admin, nil)
		var body api.UpdateBody
		if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK {
			t.Fatalf("GET /system/update = %d %s", got.status, got.body)
		}
		return body
	}
	command := "docker run --rm ghcr.io/example/orpheum:v0.3.3 install-script | sh"
	if told, want := read(), (api.UpdateBody{
		Version: "v0.3.1", Latest: "v0.3.3", Digest: "sha256:abc", CheckedAtMs: checked.UnixMilli(),
		Security: &api.SecurityFixBody{Summary: "a sign-in could be guessed", FixedIn: "v0.3.2"},
		Command:  command,
	}); !reflect.DeepEqual(told, want) {
		t.Errorf("told %+v; want %+v", told, want)
	}
	releases.known.Security = nil
	if plain := read(); plain.Security != nil || plain.Latest != "v0.3.3" || plain.Command != command {
		t.Errorf("a plain newer release: told %+v; want the latest and its command, no fix", plain)
	}
	// The signed record names where the release may be pulled, which the command then pulls from by
	// the release's own digest, not the image this build was published as (D391 §6).
	releases.known.Location, releases.known.Digest = "mirror.example/orpheum", "sha256:"+strings.Repeat("c", 64)
	pinned := "docker run --rm mirror.example/orpheum@sha256:" + strings.Repeat("c", 64) + " install-script | sh"
	if mirrored := read(); mirrored.Command != pinned {
		t.Errorf("a release the record names a location for: command %q; want %q", mirrored.Command, pinned)
	}
	releases.known = discovery.Release{Version: "v0.3.3", CheckedAt: checked}
	if current := read(); current.Latest != "" || current.Command != "" {
		t.Errorf("the latest running: told %+v; want no update", current)
	}
	if _, err := harness.authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodGet, "/system/update", harness.signIn(t, "partner", "partner-password"), nil),
		http.StatusForbidden, api.CodeForbidden)
}

// The answer says how the server was installed, as its config says, so the page shows only that
// way's steps to update; a server that does not know says nothing, and the page shows both (D450 §2).
func TestUpdate_SaysHowTheServerWasInstalled(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	read := func() api.UpdateBody {
		t.Helper()
		got := harness.do(t, http.MethodGet, "/system/update", admin, nil)
		var body api.UpdateBody
		if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK {
			t.Fatalf("GET /system/update = %d %s", got.status, got.body)
		}
		return body
	}
	if unknown := read(); unknown.InstallRoute != "" {
		t.Errorf("a server that does not know its route: installRoute %q; want none", unknown.InstallRoute)
	}
	dependencies.Installation.Route = "omv"
	if told := read(); told.InstallRoute != "omv" {
		t.Errorf("knowing no release: installRoute %q; want omv", told.InstallRoute)
	}
	dependencies.Releases = &knownRelease{known: discovery.Release{Version: "v0.3.1", Latest: "v0.3.3"}}
	if told := read(); told.InstallRoute != "omv" {
		t.Errorf("knowing a newer release: installRoute %q; want omv", told.InstallRoute)
	}
}

// The command names the folder the install script installed the server in, so it is right as copied
// (the owner, 2026-11-17): plain, or quoted for the shell when it holds a space or a quote; a server
// that does not know its folder gives the command without it, and says no folder.
func TestUpdate_TheCommandNamesTheFolderTheServerWasInstalledIn(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	dependencies.Releases = &knownRelease{known: discovery.Release{Version: "v0.3.1", Latest: "v0.3.3"}}
	dependencies.Installation.PublishedImage, dependencies.Installation.Route = "ghcr.io/example/orpheum", "script"
	read := func() api.UpdateBody {
		t.Helper()
		got := harness.do(t, http.MethodGet, "/system/update", admin, nil)
		var body api.UpdateBody
		if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK {
			t.Fatalf("GET /system/update = %d %s", got.status, got.body)
		}
		return body
	}
	command := "docker run --rm ghcr.io/example/orpheum:v0.3.3 install-script | sh"
	if told := read(); told.Command != command || told.InstallDirectory != "" {
		t.Errorf("a server that does not know its folder: command %q, installDirectory %q; want %q and none",
			told.Command, told.InstallDirectory, command)
	}
	for folder, want := range map[string]string{
		"/srv/orpheum":            command + " -s -- --dir /srv/orpheum",
		"/home/a b/orpheum":       command + ` -s -- --dir '/home/a b/orpheum'`,
		"/home/it's/orpheum":      command + ` -s -- --dir '/home/it'\''s/orpheum'`,
		"/volume1/$HOME/orpheum~": command + ` -s -- --dir '/volume1/$HOME/orpheum~'`,
	} {
		dependencies.Installation.Directory = folder
		if told := read(); told.Command != want || told.InstallDirectory != folder {
			t.Errorf("installed in %q: command %q, installDirectory %q; want %q and the folder",
				folder, told.Command, told.InstallDirectory, want)
		}
	}
	dependencies.Releases = &knownRelease{known: discovery.Release{Version: "v0.3.3"}}
	if told := read(); told.Command != "" || told.InstallDirectory != "" {
		t.Errorf("the latest running: command %q, installDirectory %q; want neither",
			told.Command, told.InstallDirectory)
	}
}

// A server a compose file started is told of a newer compose file and what each version after its
// own brings, oldest first; one started from the newest, or by no compose file, is told of none
// (D461 §3).
func TestUpdate_SaysWhatANewerComposeFileBrings(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	read := func() api.UpdateBody {
		t.Helper()
		got := harness.do(t, http.MethodGet, "/system/update", admin, nil)
		var body api.UpdateBody
		if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK {
			t.Fatalf("GET /system/update = %d %s", got.status, got.body)
		}
		return body
	}
	changes := map[int]string{2: "Hardware transcoding on Intel.", 3: "Subtitles from the media folders."}
	dependencies.Installation.Route = "omv"
	filled := "# the newest file, the household's values in it\n"
	dependencies.Installation.ComposeFile = api.ComposeFile{Running: 1, Newest: 3, Changes: changes, Filled: filled}
	want := &api.ComposeFileBody{
		Version: 1, Newest: 3, Brings: []string{"Hardware transcoding on Intel.", "Subtitles from the media folders."},
		File: filled,
	}
	if told := read(); !reflect.DeepEqual(told.ComposeFile, want) {
		t.Errorf("started from version 1 of 3: composeFile %+v; want %+v", told.ComposeFile, want)
	}
	dependencies.Installation.ComposeFile.Running = 2
	want = &api.ComposeFileBody{
		Version: 2, Newest: 3, Brings: []string{"Subtitles from the media folders."}, File: filled,
	}
	if told := read(); !reflect.DeepEqual(told.ComposeFile, want) {
		t.Errorf("started from version 2 of 3: composeFile %+v; want %+v", told.ComposeFile, want)
	}
	for _, running := range []int{3, 0} {
		dependencies.Installation.ComposeFile.Running = running
		if told := read(); told.ComposeFile != nil {
			t.Errorf("started from compose file version %d of 3: composeFile %+v; want none", running, told.ComposeFile)
		}
	}
}

// An admin's Check now has the server read the release record at once and says what it knows after;
// one sooner than a minute after the last is refused as too soon, and a server reading no record has
// nothing to check (D462 §8).
func TestUpdate_AnAdminChecksNowAndIsToldWhatTheServerFound(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	wantError(t, harness.do(t, http.MethodPost, "/system/update/check", admin, nil),
		http.StatusConflict, api.CodeConflict)
	releases := &knownRelease{known: discovery.Release{Version: "v0.3.1"}, latest: "v0.3.3"}
	dependencies.Releases = releases
	got := harness.do(t, http.MethodPost, "/system/update/check", admin, nil)
	var body api.UpdateBody
	if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK ||
		body.Latest != "v0.3.3" || releases.checks != 1 {
		t.Errorf("Check now = %d %s, %d checks; want v0.3.3 found, checked once", got.status, got.body, releases.checks)
	}
	releases.refusal = discovery.ErrCheckedJustNow
	wantError(t, harness.do(t, http.MethodPost, "/system/update/check", admin, nil),
		http.StatusTooManyRequests, api.CodeRateLimited)
	if got := harness.do(t, http.MethodPost, "/system/update/check", "", nil); got.status != http.StatusUnauthorized {
		t.Errorf("Check now signed out = %d; want 401", got.status)
	}
}

// A compose file that pins a version in place of latest is said, as the NAS's update button keeps
// pulling it until the household changes it; latest, or no compose file, says nothing (D462 §10.7).
func TestUpdate_SaysWhenTheComposeFilePinsAVersion(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct{ tag, want string }{{"v0.3.3", "v0.3.3"}, {"latest", ""}, {"", ""}} {
		dependencies.Installation.ImageTag = test.tag
		got := harness.do(t, http.MethodGet, "/system/update", admin, nil)
		var body api.UpdateBody
		if err := json.Unmarshal([]byte(got.body), &body); err != nil || body.PinnedTag != test.want {
			t.Errorf("image tag %q: pinnedTag %q (%v); want %q", test.tag, body.PinnedTag, err, test.want)
		}
	}
}
