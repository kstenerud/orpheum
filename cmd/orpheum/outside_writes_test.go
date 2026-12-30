// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/assembly"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/auth/authtest"
	"github.com/kstenerud/orpheum/internal/core/instancedir"
	"github.com/kstenerud/orpheum/internal/core/secrets"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/build"
	"github.com/kstenerud/orpheum/internal/platform/clock"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// D893 §1: the upkeep the server starts follows a write from outside it, so a session ended by
// another connection to the database (the reset tool, an administrator at the sqlite prompt) is
// refused within a look or two, without a restart. The test runs on the system's clock, as the
// server's loops do: the look is a real second's ticker.
func TestStartUpkeep_ASessionEndedFromOutsideTheServerIsRefusedWithoutARestart(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	directories, err := instancedir.Open(instancedir.PathsIn(t.TempDir()))
	if err != nil {
		t.Fatal(err)
	}
	key, err := secrets.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	config := settingstest.Seeded(t, database)
	logger := slog.New(slog.DiscardHandler)
	core, err := assembly.Build(t.Context(), assembly.Parts{
		Database: database, Cache: storetest.OpenCache(t), Directories: directories, Settings: config,
		SecretKey: key, SetupCodes: &authtest.SetupCodes{},
		Clock: clocktest.NewFake(time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC)), Random: rand.Reader,
		Logger: logger, Build: build.Provenance{Version: "test"}, StartID: "a-test-start",
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = core.API.Auth.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	issued, err := core.API.Auth.SignIn(t.Context(), "partner", "partner-password", "192.0.2.1",
		auth.NewDevice{Name: "laptop", Platform: "web"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = core.API.Auth.Authenticate(t.Context(), issued.Token); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	loops := &neededLoops{ctx: ctx, logger: logger, clock: clock.System{}}
	startUpkeep(openedServices{database: database, settings: config}.with(core), loops, logger)
	t.Cleanup(func() { cancel(); loops.group.Wait() })
	storetest.ExecRaw(t, database.Path(), `UPDATE "grant" SET revoked_at_ms = 1`)
	// Ten looks, well short of the minute after which the server's own write of the sessions' uses
	// would read the change again without the loop.
	deadline := time.NewTimer(10 * auth.OutsideWritesEvery)
	defer deadline.Stop()
	poll := time.NewTicker(20 * time.Millisecond)
	defer poll.Stop()
	for {
		if _, err = core.API.Auth.Authenticate(t.Context(), issued.Token); errors.Is(err, auth.ErrSessionEnded) {
			return
		}
		select {
		case <-deadline.C:
			t.Fatalf("the session ended from outside the server is still answered: %v", err)
		case <-poll.C:
		}
	}
}
