// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// A cast moving into its person's part in a Watch Together session, by the party they start or the
// one they join by link, tells each device of its own session of one, let go, that the cast moved, no
// reason a cast ends; a device saying hello by that session's credential after it is told so too, to
// read its credential anew (the walk on staging, 2026-11-25: the remote, told nothing, took the
// session's loss for the cast's end and said "Casting ended" while the receiver played on).
func TestCast_MovingIntoAPartTellsTheOwnSessionsDevicesTheCastMoved(t *testing.T) {
	t.Parallel()
	moves := map[string]func(stage sessionStage, castID int64){
		"a party started": func(stage sessionStage, castID int64) {
			if _, err := stage.hub.Open(t.Context(), alone, 0); err != nil {
				t.Fatal(err)
			}
			if _, err := stage.hub.CastCredential(castID, alone.UserID); err != nil {
				t.Fatal(err)
			}
		},
		"a session joined by link": func(stage sessionStage, _ int64) {
			made, err := stage.hub.AddLink(t.Context(),
				stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = stage.hub.Join(t.Context(), made.Secret, "Friend", &alone, Leaving{}); err != nil {
				t.Fatal(err)
			}
		},
	}
	for name, move := range moves {
		stage := newStage(t)
		cast, err := stage.hub.OpenCast(t.Context(), alone, "", 0)
		if err != nil {
			t.Fatal(err)
		}
		_, receiverBox := stage.attach(t, cast.ReceiverCredential, RoleVideo)
		_, remoteBox := stage.attach(t, cast.SenderCredential, RolePanel)
		move(stage, cast.CastID)
		for device, box := range map[string]*inbox{"receiver": receiverBox, "remote": remoteBox} {
			wantToldMoved(t, name+": the "+device, box)
		}
		_, err = stage.hub.Attach(t.Context(),
			Inbound{Credential: cast.SenderCredential, Role: RolePanel, CanSetRate: false},
			nil, testTuning, (&inbox{}).send)
		if moved, isMoved := errors.AsType[*CastEndedError](err); !isMoved || moved.Reason != CastMoved {
			t.Errorf("%s: a hello by the own session's credential after the move = %v; want told %q", name, err,
				CastMoved)
		}
	}
}

// A cast that was a part in a Watch Together session moves to a session of its own as the session
// ends (D555 §7), and tells each of its devices there that it moved, as a move into a part does: the
// remote reads its credential anew and joins the cast where it is now. Told nothing, the sender's bar
// kept a connection no session held, whose pause went nowhere (the owner, 2026-12-21).
func TestCast_MovingOutOfAnEndedSessionTellsTheCastsDevicesTheCastMoved(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", 0)
	if err != nil {
		t.Fatal(err)
	}
	_, receiverBox := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	_, remoteBox := stage.attach(t, cast.SenderCredential, RolePanel)
	if err = stage.hub.End(t.Context(), stage.opened.SessionID, stage.owner.UserID); err != nil {
		t.Fatal(err)
	}
	if sessionID, _ := stage.hub.CastPart(cast.CastID, stage.owner.UserID); sessionID == stage.opened.SessionID {
		t.Fatalf("the cast is still a part in the ended session %d", sessionID)
	}
	for device, box := range map[string]*inbox{"receiver": receiverBox, "remote": remoteBox} {
		wantToldMoved(t, "the "+device, box)
	}
}

// wantToldMoved checks the device whose messages box holds, named who, was told one end, CastMoved.
func wantToldMoved(t *testing.T, who string, box *inbox) {
	t.Helper()
	if count, reason := box.count(MessageEnded), box.last(MessageEnded).Reason; count != 1 || reason != CastMoved {
		t.Errorf("%s was told %d ends, the last %q; want one, %q", who, count, reason, CastMoved)
	}
}
