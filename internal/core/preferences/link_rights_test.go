// SPDX-License-Identifier: AGPL-3.0-or-later

package preferences

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// A host's account keeps the rights their last link gave: none before any, each right an invite
// offered as it was given, and one it did not offer as it was kept; another person's are their own
// (D740 §3).
func TestLinkRights_KeepWhatEachInviteOfferedAndStartAtNone(t *testing.T) {
	t.Parallel()
	database := storetest.OpenMigrated(t)
	service := NewService(database, clocktest.NewFake(time.Date(2026, 12, 17, 12, 0, 0, 0, time.UTC)))
	host := storetest.InsertUser(t, database, "alice", "admin")
	other := storetest.InsertUser(t, database, "bob", "user")
	rightsOf := func(userID int64) LinkRights {
		t.Helper()
		rights, err := service.LinkRights(t.Context(), userID)
		if err != nil {
			t.Fatal(err)
		}
		return rights
	}
	if got := rightsOf(host); got != (LinkRights{}) {
		t.Errorf("before any link: %+v; want none", got)
	}
	every := LinkRights{CanPlayPause: true, CanSeek: true, CanNext: true}
	for _, step := range []struct {
		name           string
		given, offered LinkRights
		want           LinkRights
	}{
		{
			"every right offered, two given",
			LinkRights{CanPlayPause: true, CanNext: true},
			every,
			LinkRights{CanPlayPause: true, CanNext: true},
		},
		{
			"the next episode not offered",
			LinkRights{CanSeek: true},
			LinkRights{CanPlayPause: true, CanSeek: true},
			LinkRights{CanSeek: true, CanNext: true},
		},
		{"every right offered, none given", LinkRights{}, every, LinkRights{}},
	} {
		if err := service.KeepLinkRights(t.Context(), host, step.given, step.offered); err != nil {
			t.Fatal(err)
		}
		if got := rightsOf(host); got != step.want {
			t.Errorf("%s: kept %+v; want %+v", step.name, got, step.want)
		}
	}
	if got := rightsOf(other); got != (LinkRights{}) {
		t.Errorf("another person's: %+v; want none, their own", got)
	}
}
