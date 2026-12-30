// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"crypto/rand"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/jobs"
	"github.com/kstenerud/orpheum/internal/core/library/librarytest"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/jobqueue/jobqueuetest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// The server's library admin tells the sign-ins held in memory when a library is deleted, so a person
// stops reaching it at their next request, not at the next start (D891 §2).
func TestLibraryAdminOf_ADeletedLibraryLeavesTheReachesHeldInMemory(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	config := settingstest.Seeded(t, database)
	now := clocktest.NewFake(time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC))
	nodeID := librarytest.Node(t, database, "nas")
	libraryID := librarytest.LibraryOn(t, database, nodeID,
		librarytest.Library{Name: "Films", Kind: "movie", MetadataSource: "nfo", Root: "/media"})
	authService := auth.NewService(database, now, rand.Reader, config)
	if _, err := authService.CreateUser(t.Context(),
		auth.NewUser{Name: "partner", Password: "partner-password", Role: auth.RoleUser}); err != nil {
		t.Fatal(err)
	}
	signedIn, err := authService.SignIn(t.Context(), "partner", "partner-password", "192.0.2.1",
		auth.NewDevice{Name: "laptop", Platform: "web"})
	if err != nil {
		t.Fatal(err)
	}
	reaches := func() bool {
		t.Helper()
		principal, authErr := authService.Authenticate(t.Context(), signedIn.Token)
		if authErr != nil {
			t.Fatal(authErr)
		}
		return principal.Reach.Reaches(&libraryID)
	}
	if !reaches() {
		t.Fatal("the partner does not reach the library the user role was given")
	}
	services := &Services{Queue: jobs.NewQueue(jobs.QueueParts{
		Cache: storetest.OpenCache(t), Clock: now, Settings: config, Random: jobqueuetest.Unjittered(),
		Logger: slog.New(slog.DiscardHandler),
	})}
	services.API.Auth = authService
	if _, err = services.libraryAdmin(Parts{Database: database, Clock: now, Settings: config}).
		Delete(t.Context(), libraryID); err != nil {
		t.Fatal(err)
	}
	if reaches() {
		t.Error("the library deleted, the partner still reaches it")
	}
}
