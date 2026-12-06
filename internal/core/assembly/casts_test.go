// SPDX-License-Identifier: AGPL-3.0-or-later

package assembly

import (
	"bytes"
	"context"
	"crypto/rand"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store/storetest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A cast whose caster's rights to its film cannot be read as it leaves its Watch Together part plays
// on alone, said in a warning: a store read that failed (here, by the core's context ended) is no
// finding that the film is not theirs, so it never ends their cast on the television.
func TestCastMoved_ACastWhoseCastersRightsCannotBeReadPlaysOnAlone(t *testing.T) {
	t.Parallel()
	stage := newCastStage(t)
	var logged bytes.Buffer
	stopped, stop := context.WithCancel(t.Context())
	stop()
	moved := castMoved(stopped, stage.registry, stage.hub,
		mayPlayBy(stage.dependencies), slog.New(slog.NewJSONHandler(&logged, nil)))
	moved(t.Context(), together.EndedCast{CastID: stage.castID, UserID: stage.userID})
	if plays := stage.hub.CastPlays(stage.castID, stage.userID); plays.FileID != stage.fileID {
		t.Errorf("the cast plays %+v after a failed read of its caster's rights; want file %d, the cast going on",
			plays, stage.fileID)
	}
	if len(testutil.LinesWith(logged.String(), "castRightsUnread")) != 1 {
		t.Errorf("logged %s; want one warning that the caster's rights were unread", logged.String())
	}
}

// A cast whose film its caster is found not to reach without the session ends with it, as
// sessionEnded (D555 §7): mayPlayBy's "not theirs" is a finding, not a failed read.
func TestCastMoved_ACastWhoseFilmIsNotItsCastersEndsWithTheSession(t *testing.T) {
	t.Parallel()
	stage := newCastStage(t)
	var logged bytes.Buffer
	moved := castMoved(t.Context(), stage.registry, stage.hub,
		mayPlayBy(stage.dependencies), slog.New(slog.NewJSONHandler(&logged, nil)))
	moved(t.Context(), together.EndedCast{CastID: stage.castID, UserID: stage.userID})
	if plays := stage.hub.CastPlays(stage.castID, stage.userID); plays.FileID != 0 {
		t.Errorf("the cast plays %+v, its film not its caster's; want it ended", plays)
	}
	if len(testutil.LinesWith(logged.String(), "castEndedFilmNotCasters")) != 1 {
		t.Errorf("logged %s; want the cast's end, its film not its caster's", logged.String())
	}
}

// A cast moved along with its session whose film's name cannot be read is warned of, and is never
// said to have followed the session's film, so the log tells why the remote shows the old one.
func TestCastMovedAlong_AFilmWhoseNameCannotBeReadIsWarnedOfNotSaidToFollow(t *testing.T) {
	t.Parallel()
	stage := newCastStage(t)
	stage.dependencies.Together = stage.hub
	stage.dependencies.Live = stage.registry
	var logged bytes.Buffer
	stopped, stop := context.WithCancel(t.Context())
	stop()
	castMovedAlong(stopped, stage.dependencies, slog.New(slog.NewJSONHandler(&logged, nil)))(
		together.EndedCast{CastID: stage.castID, UserID: stage.userID})
	if len(testutil.LinesWith(logged.String(), "castFilmUnread")) != 1 ||
		len(testutil.LinesWith(logged.String(), "castFollowedSessionFilm")) != 0 {
		t.Errorf("logged %s; want one warning that the film's name was unread, and no move along", logged.String())
	}
}

// castStage is a cast of one person's, alone, playing a film: its hub, a live registry over it, and
// the store behind mayPlayBy, whose file the person does not reach.
type castStage struct {
	hub                    *together.Hub
	dependencies           *api.Dependencies
	registry               *live.Registry
	castID, userID, fileID int64
}

// newCastStage opens a cast alone for a person and puts a film on in it, the hub letting its host
// play any film.
func newCastStage(t *testing.T) castStage {
	t.Helper()
	database := storetest.OpenMigrated(t)
	fakeClock := clocktest.NewFake(time.Date(2026, 12, 2, 12, 0, 0, 0, time.UTC))
	seeded := settingstest.Seeded(t, database)
	stage := castStage{
		hub: together.NewHub(fakeClock, rand.Reader, func(context.Context, int64, int64) bool { return true },
			slog.New(slog.DiscardHandler)),
		dependencies: &api.Dependencies{
			Auth:    auth.NewService(database, fakeClock, rand.Reader, seeded),
			Browser: library.NewBrowser(database, seeded),
		},
		userID: 1, fileID: 1,
	}
	stage.registry = live.NewRegistry(handedBy(stage.hub), handsBy(stage.hub), fakeClock, slog.New(slog.DiscardHandler))
	opened, err := stage.hub.OpenCast(t.Context(), together.Person{UserID: stage.userID, Name: "owner"}, "")
	if err != nil {
		t.Fatal(err)
	}
	stage.castID = opened.CastID
	receiver, err := stage.hub.Attach(t.Context(),
		together.Inbound{Credential: opened.ReceiverCredential, Role: together.RoleVideo, CanSetRate: false},
		nil, together.Tuning{}, func(together.Outbound) {})
	if err != nil {
		t.Fatal(err)
	}
	stage.hub.Handle(t.Context(), receiver, together.Inbound{
		V: together.ProtocolVersion, Type: together.MessageCommand, Command: together.CommandChangeItem,
		FileID: stage.fileID,
	})
	if plays := stage.hub.CastPlays(stage.castID, stage.userID); plays.FileID != stage.fileID {
		t.Fatalf("the cast plays %+v; want file %d", plays, stage.fileID)
	}
	return stage
}
