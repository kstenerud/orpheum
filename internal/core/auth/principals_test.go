// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/querytally"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// handset is a second device a person signs in from.
var handset = NewDevice{Name: "Phone", Platform: "web"}

// heldWorld is a server with an admin and a person signed in twice, their laptop's session read once,
// so what the service holds is read.
type heldWorld struct {
	database           *store.Database
	settings           *settings.Service
	clock              *clocktest.Fake
	service            *Service
	ownerID, partnerID int64
	// token is the partner's laptop session, and principal who it was at its first request.
	token     string
	principal Principal
	// phoneToken is the partner's other session, which the routes that keep one keep.
	phoneToken string
}

func newHeldWorld(t *testing.T) heldWorld {
	t.Helper()
	// The fixture's fields, copied, not the fixture embedded: a later use of its type would have
	// every test's variable named after it shadow it (govet).
	base := newFixture(t)
	world := heldWorld{database: base.database, settings: base.settings, clock: base.clock, service: base.service}
	world.ownerID = base.createUser(t, "owner", "owner-password", RoleAdmin)
	world.partnerID = base.createUser(t, "partner", "partner-password", RoleUser)
	var err error
	if world.token, err = tokenOf(world.service.SignIn(t.Context(), "partner", "partner-password", "192.0.2.1",
		laptop)); err != nil {
		t.Fatal(err)
	}
	if world.phoneToken, err = tokenOf(world.service.SignIn(t.Context(), "partner", "partner-password",
		"192.0.2.1", handset)); err != nil {
		t.Fatal(err)
	}
	if world.principal, err = world.service.Authenticate(t.Context(), world.token); err != nil {
		t.Fatal(err)
	}
	return world
}

// D891 §2: who is asking comes from memory. Once read, a request reads nothing from the database to
// learn its principal, its person, their role or their reach, nor an AirPlay grant's session or a
// host's reach.
func TestAuthenticate_ReadsNoDatabaseOnceHeld(t *testing.T) {
	t.Parallel()
	world := newHeldWorld(t)
	ctx, tally := querytally.New(t.Context())
	principal, err := world.service.Authenticate(ctx, world.token)
	if err != nil || principal.UserID != world.partnerID || principal.Role != RoleUser {
		t.Fatalf("Authenticate = %+v, %v; want the partner", principal, err)
	}
	if _, err := world.service.Authenticate(ctx, "not a session"); !errors.Is(err, ErrNotAuthenticated) {
		t.Fatalf("an unknown token: %v, want ErrNotAuthenticated", err)
	}
	if isLive, err := world.service.isSessionLive(ctx, principal.SessionKey, world.clock.Now()); err != nil || !isLive {
		t.Fatalf("isSessionLive = %t, %v; want live", isLive, err)
	}
	if reach, err := world.service.ReachOfUser(ctx, world.ownerID); err != nil || !reach.IsEveryLibrary() {
		t.Fatalf("ReachOfUser(owner) = %+v, %v; want every library", reach, err)
	}
	if statements := tally.Statements(); statements != 0 {
		t.Errorf("held, the requests ran %d statements, want none: %s", statements, tally)
	}
}

// D891 §2: every write that changes who is asking goes through the service, which reads what it holds
// again, so the very next request is refused or sees the change; the expiry is the clock's, at each
// request.
func TestAuthenticate_SeesEachChangeAtTheNextRequest(t *testing.T) {
	t.Parallel()
	for _, route := range writeRoutes() {
		t.Run(route.name, func(t *testing.T) {
			t.Parallel()
			world := newHeldWorld(t)
			route.change(t, world)
			if _, err := world.service.Authenticate(t.Context(), world.token); !errors.Is(err, route.want) {
				t.Errorf("the next request after %s: %v, want %v", route.name, err, route.want)
			}
			if isLive, err := world.service.isSessionLive(t.Context(), world.principal.SessionKey,
				world.clock.Now()); err != nil || (isLive && !errors.Is(route.want, ErrSessionExpired)) {
				t.Errorf("an AirPlay grant's session after %s: live %t, %v; want ended", route.name, isLive, err)
			}
		})
	}
}

// writeRoute is a write that changes who is asking, and what the next request with the partner's
// laptop session then is.
type writeRoute struct {
	name   string
	change func(t *testing.T, world heldWorld)
	want   error
}

func writeRoutes() []writeRoute {
	return []writeRoute{
		{"signing out", func(t *testing.T, world heldWorld) {
			t.Helper()
			if err := world.service.SignOut(t.Context(), world.token); err != nil {
				t.Fatal(err)
			}
		}, ErrSessionEnded},
		{"signing out here", func(t *testing.T, world heldWorld) {
			t.Helper()
			if _, err := world.service.SignOutHere(t.Context(), world.principal, world.token); err != nil {
				t.Fatal(err)
			}
		}, ErrSessionEnded},
		{"signing out elsewhere", func(t *testing.T, world heldWorld) {
			t.Helper()
			if _, err := world.service.SignOutElsewhere(t.Context(), world.partnerID, world.phoneToken); err != nil {
				t.Fatal(err)
			}
		}, ErrSessionEnded},
		{"changing the password", func(t *testing.T, world heldWorld) {
			t.Helper()
			if err := world.service.ChangePassword(t.Context(), world.partnerID, "partner-password",
				"another-password", world.phoneToken); err != nil {
				t.Fatal(err)
			}
		}, ErrSessionEnded},
		{"removing the device", func(t *testing.T, world heldWorld) {
			t.Helper()
			if _, err := world.service.RemoveDevice(t.Context(), world.partnerID,
				world.principal.DeviceID); err != nil {
				t.Fatal(err)
			}
		}, ErrSessionEnded},
		{"removing the person", func(t *testing.T, world heldWorld) {
			t.Helper()
			if err := world.service.RemoveUser(t.Context(), world.ownerID, world.partnerID); err != nil {
				t.Fatal(err)
			}
		}, ErrNotAuthenticated}, // a session whose person is gone is no session
		{"resetting the admin to them", func(t *testing.T, world heldWorld) {
			t.Helper()
			if _, err := world.service.ResetAdmin(t.Context(), "partner", "admin-password"); err != nil {
				t.Fatal(err)
			}
		}, ErrSessionEnded},
		{"the idle expiry passing", func(t *testing.T, world heldWorld) {
			t.Helper()
			idleExpiry, err := world.service.sessionIdleExpiry(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			world.clock.Advance(idleExpiry + time.Millisecond)
		}, ErrSessionExpired},
	}
}

// D891 §2: a role given to a person, and a role's capabilities changed, are what the very next
// request is.
func TestAuthenticate_SeesARoleChangeAtTheNextRequest(t *testing.T) {
	t.Parallel()
	world := newHeldWorld(t)
	if world.principal.IsAdmin() || world.principal.Reach.IsEveryLibrary() {
		t.Fatalf("the partner began an admin: %+v", world.principal)
	}
	if err := world.service.SetPersonsRole(t.Context(), world.partnerID, string(RoleAdmin)); err != nil {
		t.Fatal(err)
	}
	principal, err := world.service.Authenticate(t.Context(), world.token)
	if err != nil || principal.Role != RoleAdmin || !principal.IsAdmin() || !principal.Reach.IsEveryLibrary() {
		t.Errorf("the next request after the admin role was given: %+v, %v; want an admin", principal, err)
	}
	if reach, err := world.service.ReachOfUser(t.Context(), world.partnerID); err != nil || !reach.IsEveryLibrary() {
		t.Errorf("ReachOfUser after the admin role was given: %+v, %v; want every library", reach, err)
	}
}

// D891 §2: the sessions a sweep purges are gone from memory too, so the token is no longer one of
// the server's, not merely ended.
func TestAuthenticate_SeesAPurgeAtTheNextRequest(t *testing.T) {
	t.Parallel()
	world := newHeldWorld(t)
	if err := world.service.SignOut(t.Context(), world.token); err != nil {
		t.Fatal(err)
	}
	if _, err := world.service.Authenticate(t.Context(), world.token); !errors.Is(err, ErrSessionEnded) {
		t.Fatalf("signed out: %v, want ErrSessionEnded", err)
	}
	world.clock.Advance(400 * 24 * time.Hour)
	if deleted, err := world.service.PurgeEndedCredentials(t.Context()); err != nil || deleted == 0 {
		t.Fatalf("PurgeEndedCredentials = %d, %v; want the ended session deleted", deleted, err)
	}
	if _, err := world.service.Authenticate(t.Context(), world.token); !errors.Is(err, ErrNotAuthenticated) {
		t.Errorf("purged: %v, want ErrNotAuthenticated", err)
	}
}

// D891 §2: a restore ends its sign-ins on the database before any server runs on it, so a service
// opened on it reads them ended.
func TestAuthenticate_RefusesASessionARestoreEnded(t *testing.T) {
	t.Parallel()
	world := newHeldWorld(t)
	if err := EndSignInsAfterRestore(t.Context(), world.database, world.clock.Now()); err != nil {
		t.Fatal(err)
	}
	restored := NewService(world.database, world.clock, nil, world.settings)
	if _, err := restored.Authenticate(t.Context(), world.token); !errors.Is(err, ErrSessionEnded) {
		t.Errorf("after the restore: %v, want ErrSessionEnded", err)
	}
}

// D891 §2: a deleted library is the one change to a reach another package writes (library.Retirement):
// what is held keeps it until the service is told, and leaves it out from the next request after.
func TestAuthenticate_LeavesOutADeletedLibraryOnceTold(t *testing.T) {
	t.Parallel()
	fixture := newFixture(t)
	storetest.ExecRaw(t, fixture.database.Path(),
		`INSERT INTO library (id, name, kind, metadata_source, change_detection, check_every_hours, is_writable,
		  created_at_ms)
		 VALUES (1, 'Films', 'movie', 'tmdb', 'manual', 6, 0, 1)`)
	partnerID := fixture.createUser(t, "partner", "partner-password", RoleUser)
	roles, err := fixture.service.ListRoles(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, role := range roles {
		if role.Name == string(RoleUser) {
			if err = fixture.service.UpdateRole(t.Context(), role.ID, RoleChange{
				Name: role.Name, Capabilities: role.Capabilities, Libraries: []RoleLibrary{{LibraryID: 1}},
			}); err != nil {
				t.Fatal(err)
			}
		}
	}
	token, err := tokenOf(fixture.service.SignIn(t.Context(), "partner", "partner-password", "192.0.2.1", laptop))
	if err != nil {
		t.Fatal(err)
	}
	libraryID := int64(1)
	reaches := func() bool {
		t.Helper()
		principal, err := fixture.service.Authenticate(t.Context(), token)
		if err != nil {
			t.Fatal(err)
		}
		host, err := fixture.service.ReachOfUser(t.Context(), partnerID)
		if err != nil {
			t.Fatal(err)
		}
		if principal.Reach.Reaches(&libraryID) != host.Reaches(&libraryID) {
			t.Fatalf("the request's reach %+v and the host's %+v differ", principal.Reach, host)
		}
		return principal.Reach.Reaches(&libraryID)
	}
	if !reaches() {
		t.Fatal("the partner does not reach the library their role was given")
	}
	storetest.ExecRaw(t, fixture.database.Path(), `UPDATE library SET removed_at_ms = 2 WHERE id = 1`)
	if !reaches() {
		t.Error("before the service is told, the reach is not what it holds")
	}
	fixture.service.LibraryDeleted(t.Context())
	if reaches() {
		t.Error("told the library was deleted, the partner still reaches it")
	}
}

// D891 §2: every write of the service goes through write, which reads what is held again; a write
// of its database elsewhere would leave memory stale. EndSignInsAfterRestore is the one exception: it
// writes a restored database no service is open on.
func TestService_WritesOnlyThroughWrite(t *testing.T) {
	t.Parallel()
	sources, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	for _, source := range sources {
		if strings.HasSuffix(source, "_test.go") {
			continue
		}
		content, err := os.ReadFile(source)
		if err != nil {
			t.Fatal(err)
		}
		count := strings.Count(string(content), "database.Write(")
		want := map[string]int{"principals.go": 1, "restore.go": 1}[source]
		if count != want {
			t.Errorf("%s calls database.Write %d times, want %d: write through service.write", source, count, want)
		}
	}
}
