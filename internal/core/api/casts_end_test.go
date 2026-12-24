// SPDX-License-Identifier: AGPL-3.0-or-later

package api_test

// How a cast's end reaches the devices in it: who may end it with which reason, and what its remote
// is told.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/kstenerud/orpheum/internal/core/api"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// A remote whose hello reaches its cast just after the receiver took control back is told why, as
// one attached then was, before its socket closes as for no session: it says the receiver took it
// back, not only that the cast is over (the browser tier, 2026-10-29).
func TestCast_ARemoteSayingHelloJustAfterItsCastEndedIsToldWhy(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(tv)
	cast := startedCast(t, harness.startCast(t, phoneToken, tv, 0))
	if ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", cast.CastID), tvToken,
		map[string]string{"reason": "takenBack"}); ended.status != http.StatusOK {
		t.Fatalf("the TV's take-back = %d %s", ended.status, ended.body)
	}
	late := harness.dialCast(t, cast.MembershipCredential, together.RolePanel)
	if reason := late.awaitEnded(); reason != together.CastTakenBack {
		t.Errorf("the late remote was told %q, want %q", reason, together.CastTakenBack)
	}
	// Closed for policy, said first by an ending error, notFound (D675 §8).
	wantEnded(t, late.connection, websocket.StatusPolicyViolation, api.CodeNotFound)
}

// A receiver asks before it plays (D358): it is handed the film's name to ask with, and its Not now,
// or a minute with no answer, ends the cast, its sender told which, so the sender, still playing, can
// say so (§1, §3, §4).
func TestCast_ADeclinedOrUnansweredCastTellsItsSenderWhy(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	harness.fileFilmAsTitle(t, "Metropolis")
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	tvSocket := harness.dialLive(t, tvToken)
	tvSocket.awaitDevices(tv)
	for _, reason := range []string{together.CastDeclined, together.CastUnanswered} {
		started := startedCast(t, harness.startCast(t, phoneToken, tv, 0))
		received := tvSocket.await(live.MessageReceive, func(each live.Outbound) bool {
			return each.Receive.CastID == started.CastID
		}).Receive
		if received.ItemName != "Metropolis" {
			t.Fatalf("the TV was handed the film named %q; want Metropolis, to ask with", received.ItemName)
		}
		sender := harness.dialCast(t, started.MembershipCredential, together.RolePanel)
		sender.awaitWelcome()
		ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", started.CastID), tvToken,
			map[string]string{"reason": reason})
		if ended.status != http.StatusOK {
			t.Fatalf("the TV's %s = %d %s", reason, ended.status, ended.body)
		}
		if told := sender.awaitEnded(); told != reason {
			t.Errorf("the sender was told %q, want %q", told, reason)
		}
	}
}

// No sender ends a cast as its receiver gone, its Google Cast session lost or its receiver unheard:
// a castee unheard is the server's end alone, by the cast's own deadline (D555 §3), and the cast
// goes on, its remote told nothing.
func TestCast_NoSenderEndsACastAsItsReceiverGone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(tv)
	started := startedCast(t, harness.startCast(t, phoneToken, tv, 0))
	ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", started.CastID), phoneToken,
		map[string]string{"reason": together.CastReceiverGone})
	wantError(t, ended, http.StatusUnprocessableEntity, api.CodeInvalidRequest)
	stopped := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", started.CastID), phoneToken,
		map[string]string{"reason": together.CastStopped})
	if stopped.status != http.StatusOK {
		t.Errorf("the phone's Stop after the refused end = %d %s; want the cast on till then",
			stopped.status, stopped.body)
	}
}

// A cast's ready page, which plays nothing and says hello as a panel signed in as the device the cast
// was sent to, keeps its cast by its pings past CastSilentAfter; the cast was ended as its receiver
// gone 20 s after its Use, the Fire TV going home (the VQ547 walk of 2026-12-24).
func TestCast_AReadyPagePingingKeepsItsCast(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	television := harness.thisDevice(t, tvToken)
	tvSocket := harness.dialLive(t, tvToken)
	tvSocket.awaitDevices(television)
	started := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": television}))
	handed := tvSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	})
	readyPage := harness.dialSocket(t)
	readyPage.send(together.Inbound{
		ProtocolVersion: api.ProtocolVersion, Type: together.MessageHello, Channel: "together",
		Credential: handed.Receive.MembershipCredential, SessionToken: tvToken, Role: together.RolePanel,
	})
	readyPage.awaitWelcome()
	accepted := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/accept", started.CastID), tvToken, nil)
	if accepted.status != http.StatusOK {
		t.Fatalf("the TV's Use = %d %s", accepted.status, accepted.body)
	}
	for range 3 {
		harness.clock.Advance(together.CastSilentAfter - time.Second)
		readyPage.send(together.Inbound{Type: together.MessagePing, TMono: 1})
		readyPage.awaitPong()
		if ended := harness.hub.EndSilentCasts(t.Context()); len(ended) != 0 {
			t.Fatalf("a cast whose ready page pings ended: %+v; want it going on", ended)
		}
	}
}

// A receiver the core refuses for its version, its live and Watch Together hellos both refused
// versionMismatch, can still report where its film stood and end its cast by its session, as no
// single request of the API is checked for its version (D675 §4): the cast ends at once, its sender's
// remote is told receiverRefusedForVersion, and the person's film resumes where the receiver last
// reported it, not where the castee was last heard (D675 §9; the owner, 2026-12-11). A sender may not
// end a cast so: it cannot know its receiver was refused.
func TestCast_AReceiverRefusedForItsVersionEndsItsCastAtOnceAfterItsLastReport(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	guest := tradedGuest(t, harness.tradeGuestGrant(t, harness.guestGranted(t, phoneToken))).Body
	guestSocket := harness.dialLive(t, guest.Token)
	guestSocket.awaitConnected()
	phoneSocket := harness.dialLive(t, phoneToken)
	phoneSocket.awaitDevices(harness.thisDevice(t, phoneToken))
	started := startedCast(t, harness.startCast(t, phoneToken, guest.DeviceID, 0))
	handed := guestSocket.await(live.MessageReceive, func(each live.Outbound) bool {
		return each.Receive.CastID == started.CastID
	})
	remote := harness.dialCast(t, started.MembershipCredential, together.RolePanel)
	remote.awaitWelcome()
	decided := harness.play(t, guest.Token, chrome(1))
	if reported := harness.report(t, guest.Token, decided, reportBody(1, 60_000, 0)); reported.status >= 300 {
		t.Fatalf("the receiver's first report = %d %s", reported.status, reported.body)
	}
	refusedLive := harness.dialLiveSaying(t, map[string]any{
		"type": "hello", "channel": live.ChannelLive, "sessionToken": guest.Token,
		"protocolVersion": api.ProtocolVersion + 1,
	})
	wantEnded(t, refusedLive.connection, websocket.StatusPolicyViolation, api.CodeVersionMismatch)
	refusedSession := harness.dialSocket(t)
	refusedSession.send(together.Inbound{
		ProtocolVersion: api.ProtocolVersion + 1, Type: together.MessageHello, Channel: "together",
		Credential: handed.Receive.MembershipCredential, Role: together.RoleVideo,
	})
	if refused := refusedSession.awaitRejected(); refused.ErrorCode() != string(api.CodeVersionMismatch) {
		t.Fatalf("the receiver's Watch Together hello was answered %+v; want refused versionMismatch", refused)
	}
	end := fmt.Sprintf("/me/casts/%d/end", started.CastID)
	bySender := harness.do(t, http.MethodPost, end, phoneToken,
		map[string]string{"reason": together.CastReceiverRefusedForVersion})
	wantError(t, bySender, http.StatusUnprocessableEntity, api.CodeInvalidRequest)
	harness.clock.Advance(30 * time.Second) // played on from its first report
	if reported := harness.report(t, guest.Token, decided, reportBody(2, 90_000, 0)); reported.status >= 300 {
		t.Fatalf("the refused receiver's last report = %d %s; want it taken", reported.status, reported.body)
	}
	ended := harness.do(t, http.MethodPost, end, guest.Token,
		map[string]string{"reason": together.CastReceiverRefusedForVersion})
	if ended.status != http.StatusOK {
		t.Fatalf("the refused receiver's end of its cast = %d %s; want it taken", ended.status, ended.body)
	}
	if told := remote.awaitEnded(); told != together.CastReceiverRefusedForVersion {
		t.Errorf("the sender's remote was told %q; want %s", told, together.CastReceiverRefusedForVersion)
	}
	if resumed := harness.play(t, phoneToken, chrome(1)); resumed.ResumePositionMs != 90_000 {
		t.Errorf("the phone's film resumes at %d; want 90000, the receiver's last report",
			resumed.ResumePositionMs)
	}
}

// A receiver ending its cast says where its film stood, and the cast's remote is told that place with
// the end, so its person takes the film back from the television's own place, not from the core's
// resume rule or where a castee lost to it likely got to (D675 §9; the device walk of 2026-12-11). A
// sender may not say a place: where the receiver stood is the receiver's word.
func TestCast_AReceiverEndingItsCastTellsItsRemoteWhereItsFilmStood(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(tv)
	started := startedCast(t, harness.startCast(t, phoneToken, tv, 0))
	remote := harness.dialCast(t, started.MembershipCredential, together.RolePanel)
	remote.awaitWelcome()
	end := fmt.Sprintf("/me/casts/%d/end", started.CastID)
	bySender := harness.do(t, http.MethodPost, end, phoneToken,
		map[string]any{"reason": together.CastStopped, "positionMs": 40_500})
	wantError(t, bySender, http.StatusUnprocessableEntity, api.CodeInvalidRequest)
	ended := harness.do(t, http.MethodPost, end, tvToken, map[string]any{
		"reason": together.CastReceiverRefusedForVersion, "positionMs": 40_500, "isPaused": true,
	})
	if ended.status != http.StatusOK {
		t.Fatalf("the receiver's end of its cast = %d %s; want it taken", ended.status, ended.body)
	}
	told := remote.awaitEndedMessage()
	want := together.CastPlace{PositionMs: 40_500, IsPaused: true}
	if told.Reason != together.CastReceiverRefusedForVersion || told.Place == nil || *told.Place != want {
		t.Errorf("the sender's remote was told %q at %+v; want %s at %+v",
			told.Reason, told.Place, together.CastReceiverRefusedForVersion, want)
	}
}

// A receiver taking another sender's cast in place of the one it takes ends that one at the core at
// once, receiverTakenByAnother, with where its film stood, and its sender's remote is told so with
// that place, not after the castee's silence for CastSilentAfter ends it as receiverGone (D804; the
// Mac taking the TV from the phone on staging, 2026-12-23). A sender may not end a cast so: only its
// receiver knows it took another's.
func TestCast_AReceiverTakenByAnotherSenderEndsTheCastItLeavesAtOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(tv)
	started := startedCast(t, harness.startCast(t, phoneToken, tv, 0))
	remote := harness.dialCast(t, started.MembershipCredential, together.RolePanel)
	remote.awaitWelcome()
	end := fmt.Sprintf("/me/casts/%d/end", started.CastID)
	bySender := harness.do(t, http.MethodPost, end, phoneToken,
		map[string]string{"reason": together.CastReceiverTakenByAnother})
	wantError(t, bySender, http.StatusUnprocessableEntity, api.CodeInvalidRequest)
	ended := harness.do(t, http.MethodPost, end, tvToken, map[string]any{
		"reason": together.CastReceiverTakenByAnother, "positionMs": 52_000, "isPaused": false,
	})
	if ended.status != http.StatusOK {
		t.Fatalf("the receiver's end of the cast it leaves = %d %s; want it taken", ended.status, ended.body)
	}
	told := remote.awaitEndedMessage()
	want := together.CastPlace{PositionMs: 52_000, IsPaused: false}
	if told.Reason != together.CastReceiverTakenByAnother || told.Place == nil || *told.Place != want {
		t.Errorf("the sender's remote was told %q at %+v; want %s at %+v",
			told.Reason, told.Place, together.CastReceiverTakenByAnother, want)
	}
}

// A receiver casting the film onward ends the cast it took at the core at once, receiverCastOnward,
// and its sender's remote is told so, to take the film back paused (D809 §1), not after the
// receiver's silence for CastSilentAfter, which had the television play the film again beside the
// Chromecast the Mac cast it on to (staging, 2026-12-23). A web page's receiver says no place: its
// film's place is the core's, from its reports. A sender may not end a cast so.
func TestCast_AReceiverCastingOnwardEndsTheCastItTookAtOnce(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	tvToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	macToken := harness.signIn(t, "owner", "owner-password")
	mac := harness.thisDevice(t, macToken)
	harness.dialLive(t, macToken).awaitDevices(mac)
	started := startedCast(t, harness.startCast(t, tvToken, mac, 0))
	remote := harness.dialCast(t, started.MembershipCredential, together.RolePanel)
	remote.awaitWelcome()
	end := fmt.Sprintf("/me/casts/%d/end", started.CastID)
	onward := map[string]string{"reason": together.CastReceiverCastOnward}
	wantError(t, harness.do(t, http.MethodPost, end, tvToken, onward),
		http.StatusUnprocessableEntity, api.CodeInvalidRequest)
	if ended := harness.do(t, http.MethodPost, end, macToken, onward); ended.status != http.StatusOK {
		t.Fatalf("the receiver's end of the cast it cast onward = %d %s; want it taken", ended.status, ended.body)
	}
	if told := remote.awaitEndedMessage(); told.Reason != together.CastReceiverCastOnward {
		t.Errorf("the sender's remote was told %q; want %s", told.Reason, together.CastReceiverCastOnward)
	}
}

// Of two Stops of one cast at once, its sender's and its receiver's, the first ends it and is told
// where it stood, and the second is told the cast is gone, as before the hub told the registry of
// each end (D621 step 2): the registry's lock orders them, and the hub's end, told after, finds the
// cast ended there already.
func TestCast_OfTwoStopsAtOnceTheFirstEndsItAndTheSecondFindsItGone(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	tvToken := harness.signIn(t, "owner", "owner-password")
	television := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(television)
	started := startedCast(t, harness.startCast(t, phoneToken, television, 0))
	endPath := fmt.Sprintf("/me/casts/%d/end", started.CastID)
	answers := make(chan response, 2)
	for _, token := range []string{phoneToken, tvToken} {
		go func() {
			answers <- harness.do(t, http.MethodPost, endPath, token, map[string]string{"reason": together.CastStopped})
		}()
	}
	statuses := map[int]int{}
	for range 2 {
		answer := testutil.Receive(t, answers, "a Stop's answer")
		statuses[answer.status]++
	}
	if statuses[http.StatusOK] != 1 || statuses[http.StatusNotFound] != 1 {
		t.Errorf("the two Stops were answered %v; want one 200 and one 404", statuses)
	}
	startedCast(t, harness.startCast(t, phoneToken, television, 0)) // the TV is free again
}

// A Resume cast, sent no place, starts where the person left the film, and its sender's Stop before
// the castee says anything answers that place, never 0:00 (D752 §13): the core reads the resume point
// as the cast starts, and a cast its castee never reported stands where it was handed.
func TestCast_AResumeCastStoppedBeforeItsCasteeSaysAnythingAnswersTheResumePoint(t *testing.T) {
	t.Parallel()
	harness := newHarness(t)
	phoneToken := harness.createAdminAndSignIn(t)
	harness.shelveFilms(t)
	decided := harness.play(t, phoneToken, chrome(1))
	if reported := harness.report(t, phoneToken, decided, reportBody(1, 90_000, 0)); reported.status >= 300 {
		t.Fatalf("the phone's report = %d %s", reported.status, reported.body)
	}
	tvToken := harness.signIn(t, "owner", "owner-password")
	tv := harness.thisDevice(t, tvToken)
	harness.dialLive(t, tvToken).awaitDevices(tv)
	started := startedCast(t, harness.do(t, http.MethodPost, "/me/casts", phoneToken,
		map[string]any{"toDeviceId": tv, "fileId": 1}))
	ended := harness.do(t, http.MethodPost, fmt.Sprintf("/me/casts/%d/end", started.CastID), phoneToken,
		map[string]string{"reason": together.CastStopped})
	if ended.status != http.StatusOK {
		t.Fatalf("the phone's Stop = %d %s", ended.status, ended.body)
	}
	var stood struct {
		PositionMs *int64 `json:"positionMs"`
	}
	if err := json.Unmarshal([]byte(ended.body), &stood); err != nil {
		t.Fatalf("the Stop's answer %s: %v", ended.body, err)
	}
	if stood.PositionMs == nil || *stood.PositionMs != 90_000 {
		t.Errorf("the Stop answered %s; want positionMs 90000, where the person left the film", ended.body)
	}
}
