// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"log/slog"
	"strconv"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// goneOnce is a registry with guest receivers whose cast is over, which its first look ends, and the
// guest receivers live now.
type goneOnce struct {
	guests    []live.Guest
	liveGuest int64
	// idleable are the casts to guest receivers by code, and endedIdle the ones End ended, their
	// senders told.
	idleable  []live.Cast
	endedIdle []int64
}

func (gone *goneOnce) GuestCastsEndingIdle() []live.Cast {
	return gone.idleable
}

func (gone *goneOnce) End(_, _, castID int64, _ string) (live.Cast, error) {
	gone.endedIdle = append(gone.endedIdle, castID)
	return live.Cast{ID: castID}, nil
}

func (gone *goneOnce) EndGuests() []live.Guest {
	ended := gone.guests
	gone.guests = nil
	return ended
}

func (gone *goneOnce) IsGuest(_, deviceID int64) bool {
	return deviceID == gone.liveGuest
}

// removals keeps each guest receiver removed, and the devices the start's removal kept.
type removals struct {
	removed chan int64
	kept    chan []int64
}

func (remover removals) RemoveGuestReceiver(_ context.Context, _, deviceID int64) error {
	remover.removed <- deviceID
	return nil
}

func (remover removals) RemoveEveryGuestReceiver(_ context.Context, isLive func(userID, deviceID int64) bool) error {
	kept := []int64{}
	for _, deviceID := range []int64{21, 22} {
		if isLive(1, deviceID) {
			kept = append(kept, deviceID)
		}
	}
	remover.kept <- kept
	return nil
}

// noRemovals is a remover the test does not look at.
func noRemovals() removals {
	return removals{removed: make(chan int64, 8), kept: make(chan []int64, 1)}
}

// endings keeps each cast's session ended, and why, and has the casts in silent end silent, once.
type endings struct {
	ended  chan string
	silent chan together.EndedCast
	// unanswered are the casts whose castee never took them, which the hub ends unanswered, once.
	unanswered chan together.EndedCast
	// idleFor is how long nothing has played in each cast, by id.
	idleFor map[int64]time.Duration
	// guestWaits takes the waits each look for a guest's casts' ends was given, where not nil.
	guestWaits chan [2]time.Duration
}

func (ender endings) EndGuestCasts(_ context.Context, unansweredAfter, idleAfter time.Duration) []together.EndedCast {
	if ender.guestWaits != nil {
		ender.guestWaits <- [2]time.Duration{unansweredAfter, idleAfter}
	}
	return []together.EndedCast{}
}

func (ender endings) CastIdleFor(sessionID, _ int64) (time.Duration, error) {
	return ender.idleFor[sessionID], nil
}

func (ender endings) EndSilentCasts(context.Context) []together.EndedCast {
	return drained(ender.silent)
}

func (ender endings) EndUnansweredCasts(context.Context) []together.EndedCast {
	return drained(ender.unanswered)
}

// drained is what casts holds now, taken from it.
func drained(casts chan together.EndedCast) []together.EndedCast {
	ended := []together.EndedCast{}
	for {
		select {
		case each := <-casts:
			ended = append(ended, each)
		default:
			return ended
		}
	}
}

func (ender endings) EndCast(_ context.Context, sessionID, _ int64, reason string) error {
	ender.ended <- reason + " " + strconv.FormatInt(sessionID, 10)
	return nil
}

// castStage is a real hub, live registry and event bus, wired as the core wires them (D621 step 2),
// with a cast from the owner's phone to their TV, which the phone's page is told it sends.
type castStage struct {
	clock    *clocktest.Fake
	hub      *together.Hub
	registry *live.Registry
	castID   int64
	// told are the messages the phone's page is sent.
	told chan live.Outbound
}

const (
	castingUser  = 1
	castingPhone = 10
	castTV       = 11
)

func newCastStage(t *testing.T) castStage {
	t.Helper()
	stage := newWiredStage(t)
	stage.castFrom(t, "")
	return stage
}

// newWiredStage is a castStage with no cast yet.
func newWiredStage(t *testing.T) castStage {
	t.Helper()
	quiet := slog.New(slog.DiscardHandler)
	stage := castStage{
		clock: clocktest.NewFake(time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)),
		told:  make(chan live.Outbound, 64),
	}
	stage.hub = together.NewHub(stage.clock, rand.Reader, func(context.Context, int64, int64) bool { return true },
		quiet)
	stage.registry = live.NewRegistry(func(int64, int64) live.Handed { return live.Handed{} },
		func(_, _ int64, kept live.Hand) (live.Hand, error) { return kept, nil },
		stage.clock, quiet)
	bus := events.New(quiet, events.InSubscriptionOrder)
	stage.hub.TellsCastsEndedTo(bus.CastEnded)
	if err := stage.registry.EndsCastsToldBy(bus.CastEnded); err != nil {
		t.Fatal(err)
	}
	bus.Seal()
	return stage
}

// castFrom casts from the owner's phone to their TV, the phone holding the membership held, or ""
// for their own part.
func (stage *castStage) castFrom(t *testing.T, held string) {
	t.Helper()
	opened, err := stage.hub.OpenCast(t.Context(), together.Person{UserID: castingUser, Name: "owner"}, held)
	if err != nil {
		t.Fatal(err)
	}
	stage.castID = opened.CastID
	stage.registry.Connect(castingUser, castingPhone, "phone", true, func(message live.Outbound) {
		stage.told <- message
	})
	stage.registry.Connect(castingUser, castTV, "tv", true, func(live.Outbound) {})
	cast := live.Cast{ID: opened.CastID, UserID: castingUser, SenderDeviceID: castingPhone, ReceiverDeviceID: castTV}
	if _, _, err = stage.registry.Cast(cast, live.Hand{Credential: opened.ReceiverCredential}); err != nil {
		t.Fatal(err)
	}
}

// sweepOnce runs endGoneCasts for one tick, its work done.
func (stage *castStage) sweepOnce(t *testing.T) {
	t.Helper()
	tick := make(chan time.Time)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go endGoneCasts(ctx, stage.registry, stage.hub, noRemovals(), tick, slog.New(slog.DiscardHandler))
	tick <- time.Time{}
	tick <- time.Time{} // the first tick's work is done once the second is taken
}

// isToldItSendsNone fails the test unless the cast is gone from the registry and the phone's page was
// last told it sends nothing.
func (stage *castStage) isToldItSendsNone(t *testing.T, why string) {
	t.Helper()
	if held := stage.registry.CastsOf(castingUser, castingPhone); len(held) != 0 {
		t.Errorf("the phone still sends %+v after its cast ended %s; want none", held, why)
	}
	var last *live.Outbound
	for {
		select {
		case message := <-stage.told:
			if message.Type == live.MessageSending {
				last = &message
			}
			continue
		default:
		}
		break
	}
	if last == nil || last.Sending != nil {
		t.Errorf("the phone's page was last told it sends %+v after its cast ended %s; want nothing", last, why)
	}
}

// A cast whose castee the hub hears nothing from for together.CastSilentAfter is ended by the sweep,
// and its sender's pages are told it sends no more, by the hub's CastEnded, which the registry hears
// (D621 step 2, D555 §3): no hand pairs the hub's end with the registry's.
func TestEndGoneCasts_ACastWhoseCasteeIsSilentEndsAndItsSendersPagesAreTold(t *testing.T) {
	t.Parallel()
	stage := newCastStage(t)
	stage.hub.CastHeard(t.Context(), stage.castID, castingUser)
	stage.clock.Advance(together.CastSilentAfter)
	stage.sweepOnce(t)
	if _, err := stage.hub.CastCredential(stage.castID, castingUser); err == nil {
		t.Error("the hub still holds the silent cast; want the sweep to have ended it")
	}
	stage.isToldItSendsNone(t, "silent")
}

// A cast whose receiver never took it within together.CastUnansweredAfter is ended by the sweep, and
// its sender's pages are told, by the hub's CastEnded too, so a sender asking a receiver that was
// never handed the question is told (D358 §4, principles §28; D621 step 2).
func TestEndGoneCasts_ACastNeverAnsweredEndsAndItsSendersPagesAreTold(t *testing.T) {
	t.Parallel()
	stage := newCastStage(t)
	stage.clock.Advance(together.CastUnansweredAfter)
	stage.sweepOnce(t)
	if _, err := stage.hub.CastCredential(stage.castID, castingUser); err == nil {
		t.Error("the hub still holds the unanswered cast; want the sweep to have ended it")
	}
	stage.isToldItSendsNone(t, "unanswered")
}

// A cast from a guest's place in a Watch Together session, whose place someone else took over by a
// new link the host made for it, its devices cut off, is forgotten by the next sweep, and its
// sender's pages are told it sends no more as any other end tells them (D621 step 2; D312 §3).
func TestEndGoneCasts_ACastFromAPlaceTakenOverEndsAndItsSendersPagesAreTold(t *testing.T) {
	t.Parallel()
	stage := newWiredStage(t)
	hosted, err := stage.hub.Open(t.Context(), together.Person{UserID: 2, Name: "host"})
	if err != nil {
		t.Fatal(err)
	}
	rights := together.Rights{CanPlayPause: true, CanSeek: true, CanNext: true}
	link, err := stage.hub.AddLink(t.Context(), hosted.SessionID, 2, "for the owner",
		together.OfferingEveryRight(rights))
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), link.Secret, "owner",
		&together.Person{UserID: castingUser, Name: "owner"}, together.Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	stage.castFrom(t, joined.MembershipCredential)
	another, err := stage.hub.AnotherLinkFor(t.Context(), hosted.SessionID, 2, joined.MemberID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = stage.hub.Join(t.Context(), another.Secret, "someone else", nil, together.Leaving{}); err != nil {
		t.Fatal(err)
	}
	stage.sweepOnce(t)
	if _, err = stage.hub.CastCredential(stage.castID, castingUser); err == nil {
		t.Error("the hub still holds the cast from the place taken over; want the sweep to have ended it")
	}
	stage.isToldItSendsNone(t, "its place taken over")
}

// As it starts, the loop removes the guest receivers a stopped core left, but not one live now; each
// tick then removes each guest receiver whose cast is over (D465 §1).
func TestEndGoneCasts_RemovesTheGuestReceiversLeftAtStartAndEachWhoseCastIsOver(t *testing.T) {
	t.Parallel()
	registry := &goneOnce{guests: []live.Guest{{UserID: 1, DeviceID: 31}}, liveGuest: 22}
	remover := noRemovals()
	tick := make(chan time.Time)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go endGoneCasts(ctx, registry, endings{ended: make(chan string, 1)}, remover, tick,
		slog.New(slog.DiscardHandler))
	if kept := testutil.Receive(t, remover.kept, "the start's removal"); len(kept) != 1 || kept[0] != 22 {
		t.Errorf("the start's removal kept %v; want the live guest receiver 22 alone", kept)
	}
	tick <- time.Time{}
	if removed := testutil.Receive(t, remover.removed, "a guest receiver's removal"); removed != 31 {
		t.Errorf("removed guest receiver %d; want 31, whose cast is over", removed)
	}
}

// Each tick ends the casts to a guest receiver a device code made that have had nothing playing for
// live.GuestIdleAfter, their sessions told idle (D469 §3), and leaves one idle for less.
func TestEndGoneCasts_EndsACastToAGuestByCodeIdleForGuestIdleAfter(t *testing.T) {
	t.Parallel()
	registry := &goneOnce{idleable: []live.Cast{{ID: 9, UserID: 1, ReceiverDeviceID: 11}, {ID: 10, UserID: 1}}}
	ender := endings{ended: make(chan string, 2), idleFor: map[int64]time.Duration{
		9: live.GuestIdleAfter, 10: live.GuestIdleAfter - time.Second,
	}}
	tick := make(chan time.Time)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	logs := &testutil.Log{}
	go endGoneCasts(ctx, registry, ender, noRemovals(), tick, slog.New(slog.NewJSONHandler(logs, nil)))
	tick <- time.Time{}
	if ended := testutil.Receive(t, ender.ended, "the idle cast's end"); ended != together.CastIdle+" 9" {
		t.Errorf("the session was ended as %q; want cast 9 as %s", ended, together.CastIdle)
	}
	// How long it was idle is said in ms, as a number a reader can compare (the owner, 2026-12-01).
	logs.AwaitLine(t, `"castId":9`, `"idleForMs":`+strconv.FormatInt(live.GuestIdleAfter.Milliseconds(), 10))
	tick <- time.Time{} // the first tick's work is done once the second is taken
	select {
	case ended := <-ender.ended:
		if ended == together.CastIdle+" 10" {
			t.Error("a cast idle for less than GuestIdleAfter was ended")
		}
	default:
	}
}

// Each tick ends a guest's casts by link by the waits every cast has, together.CastUnansweredAfter for a
// castee that never said hello and live.GuestIdleAfter for one with nothing playing, on the hub's one
// end path (D555 §2, §5).
func TestEndGoneCasts_EndsAGuestsCastsByLinkByTheWaitsOfEveryCast(t *testing.T) {
	t.Parallel()
	ender := endings{ended: make(chan string, 1), guestWaits: make(chan [2]time.Duration, 2)}
	tick := make(chan time.Time)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go endGoneCasts(ctx, &goneOnce{}, ender, noRemovals(), tick, slog.New(slog.DiscardHandler))
	tick <- time.Time{}
	waits := testutil.Receive(t, ender.guestWaits, "the look for a guest's casts' ends")
	if waits != [2]time.Duration{together.CastUnansweredAfter, live.GuestIdleAfter} {
		t.Errorf("a guest's casts were ended by the waits %v; want %v and %v", waits, together.CastUnansweredAfter,
			live.GuestIdleAfter)
	}
}
