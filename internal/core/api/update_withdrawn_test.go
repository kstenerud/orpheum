// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/discovery/release"
	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/discovery"
)

// An admin on a withdrawn release is told why and what the publisher advises: going back, the command
// that installs the older release by its digest, in the server's folder, and whether the database
// must first be restored from the copy kept before migrating, which it must when the older release
// cannot use it or when that is unknown. Another advice names no release to go back to (D852 §3).
func TestUpdate_AnAdminOnAWithdrawnReleaseIsToldTheAdviceAndWhetherARestoreIsNeeded(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	admin := harness.createAdminAndSignIn(t)
	dependencies, err := harness.server.ReadyDependencies()
	if err != nil {
		t.Fatal(err)
	}
	withdrawn := &release.Withdrawn{
		Withdrawal: release.Withdrawal{
			At: time.Date(2026, 12, 25, 9, 0, 0, 0, time.UTC), Why: "a scan loses watched marks",
			Advice: release.Advice{Kind: release.AdviceBack, Back: "v0.3.0", Words: "the marks are safe"},
		},
		BackDigest: "sha256:abc", Location: "registry.example/orpheum", BackSchema: 90,
	}
	dependencies.Releases = &knownRelease{known: discovery.Release{Version: "v0.3.1", Withdrawn: withdrawn}}
	dependencies.Installation.Directory = "/srv/orpheum"
	read := func() api.WithdrawnBody {
		t.Helper()
		got := harness.do(t, http.MethodGet, "/system/update", admin, nil)
		var body api.UpdateBody
		if err := json.Unmarshal([]byte(got.body), &body); err != nil || got.status != http.StatusOK ||
			body.Withdrawn == nil {
			t.Fatalf("GET /system/update = %d %s; want the withdrawal", got.status, got.body)
		}
		return *body.Withdrawn
	}
	want := api.WithdrawnBody{
		WithdrawnAtMs: withdrawn.At.UnixMilli(), Why: "a scan loses watched marks",
		Advice: "back", Words: "the marks are safe",
		Back: "v0.3.0",
		BackCommand: "docker run --rm registry.example/orpheum@sha256:abc install-script | sh -s -- " +
			"--dir /srv/orpheum",
		BackSchema:      90,
		IsRestoreNeeded: true,
	}
	if told := read(); told != want {
		t.Errorf("not knowing whether the database is usable: told %+v; want %+v", told, want)
	}
	dependencies.Installation.IsDatabaseUsableBy = func(schema int) bool { return schema >= 90 }
	if want.IsRestoreNeeded = false; read() != want {
		t.Errorf("a database the older release can use: told %+v; want no restore", read())
	}
	dependencies.Installation.IsDatabaseUsableBy = func(schema int) bool { return schema >= 91 }
	if told := read(); !told.IsRestoreNeeded {
		t.Errorf("a database migrated past the older release: told %+v; want a restore", told)
	}
	withdrawn.Advice = release.Advice{Kind: release.AdviceWait}
	if told := read(); told.Advice != "wait" || told.Back != "" || told.BackCommand != "" || told.IsRestoreNeeded {
		t.Errorf("advised to wait: told %+v; want no release to go back to", told)
	}
}
