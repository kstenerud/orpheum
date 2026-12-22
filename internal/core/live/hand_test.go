// SPDX-License-Identifier: AGPL-3.0-or-later

package live

import (
	"testing"

	"github.com/kstenerud/orpheum/internal/core/together"
)

// handStage is a cast alone, 5, from the phone to the TV, opened with credential "a", over a fake
// hub whose sessions the test sets, and the TV's connection that holds it.
type handStage struct {
	registry *Registry
	hub      *fakeHub
	sessions map[int64]int64
	held     Connection
	box      *inbox
}

// newHandStage casts 5 alone from the phone to the TV by "a".
func newHandStage(t *testing.T) *handStage {
	t.Helper()
	stage := &handStage{sessions: map[int64]int64{}, box: &inbox{}}
	stage.hub = partsIn(stage.sessions, true)
	stage.registry = NewRegistry(handedNothing, stage.hub.hands, newClock(), quietLogger())
	stage.registry.Connect(owner, phone, anySession, inFront, (&inbox{}).send)
	stage.held = stage.registry.Connect(owner, television, anySession, inFront, stage.box.send)
	cast := Cast{ID: 5, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television}
	if _, _, err := stage.registry.Cast(cast, opened(cast.ID, "a")); err != nil {
		t.Fatal(err)
	}
	return stage
}

// reconnect drops the TV's connection holding the cast and opens another, which is handed it.
func (stage *handStage) reconnect() {
	stage.registry.Disconnect(stage.held)
	stage.box = &inbox{}
	stage.held = stage.registry.Connect(owner, television, anySession, inFront, stage.box.send)
}

// isHanded fails the test unless the TV was last handed credential in session.
func (stage *handStage) isHanded(t *testing.T, when, credential string, session int64) {
	t.Helper()
	handed, isTold := stage.box.last(MessageReceive)
	if !isTold || handed.Receive.MembershipCredential != credential || handed.Receive.SessionID != session {
		t.Errorf("%s the TV was handed %+v (%v); want credential %q in session %d",
			when, handed.Receive, isTold, credential, session)
	}
}

// A receiver keeps the credential it holds while its cast stays in its session: across its
// connection come back, a film moved on to and a hand again in the same session, so the hub's few
// kept for the cast are not pushed out by hands and the receiver joins its session once (the
// Chromecast on production; the owner, 2026-12-03).
func TestRegistry_AReceiverKeepsItsCredentialWhileItsCastStaysInItsSession(t *testing.T) {
	t.Parallel()
	stage := newHandStage(t)
	stage.isHanded(t, "cast,", "a", 905)
	stage.reconnect()
	stage.isHanded(t, "its connection come back,", "a", 905)
	if _, err := stage.registry.Play(owner, phone, 5); err != nil {
		t.Fatal(err)
	}
	stage.isHanded(t, "moved on to the next film,", "a", 905)
	if !stage.registry.HandAgain(owner, 5) {
		t.Fatal("the cast was not handed again")
	}
	stage.isHanded(t, "handed again in the same session,", "a", 905)
	if made := stage.hub.made; made != 0 {
		t.Errorf("the hub made %d credentials; want none, the cast never leaving its session", made)
	}
}

// A cast moved into its person's Watch Together session, and back out to play alone, hands its
// receiver a new credential at each move, made for the session it is in now, which it then keeps
// there (D555 §7).
func TestRegistry_AReceiverIsHandedANewCredentialAsItsCastMovesToAnotherSession(t *testing.T) {
	t.Parallel()
	stage := newHandStage(t)
	stage.sessions[owner] = 40
	stage.registry.PartChanged(owner)
	stage.isHanded(t, "taken into its person's session,", "again-1", 40)
	stage.reconnect()
	stage.isHanded(t, "its connection come back in that session,", "again-1", 40)
	if _, err := stage.registry.Play(owner, phone, 5); err != nil {
		t.Fatal(err)
	}
	stage.isHanded(t, "moved on to the next film there,", "again-1", 40)
	stage.sessions[owner] = 0
	if !stage.registry.HandAgain(owner, 5) {
		t.Fatal("the cast moved out to play alone was not handed again")
	}
	stage.isHanded(t, "moved out to play alone,", "again-2", 905)
	stage.reconnect()
	stage.isHanded(t, "its connection come back alone,", "again-2", 905)
}

// A receiver whose credential the hub no longer admits is handed a new one, and keeps that.
func TestRegistry_AReceiverIsHandedANewCredentialOnceTheHubNoLongerAdmitsItsOwn(t *testing.T) {
	t.Parallel()
	stage := newHandStage(t)
	stage.hub.cutOff["a"] = true
	stage.reconnect()
	stage.isHanded(t, "its credential cut off,", "again-1", 905)
	stage.reconnect()
	stage.isHanded(t, "its connection come back again,", "again-1", 905)
}

// A new cast to the same receiver is handed the credential it was opened with, never the last
// cast's, and keeps it.
func TestRegistry_ANewCastToTheSameReceiverIsHandedItsOwnCredential(t *testing.T) {
	t.Parallel()
	stage := newHandStage(t)
	if _, err := stage.registry.End(owner, phone, 5, together.CastStopped); err != nil {
		t.Fatal(err)
	}
	cast := Cast{ID: 6, UserID: owner, SenderDeviceID: phone, ReceiverDeviceID: television}
	if _, _, err := stage.registry.Cast(cast, opened(cast.ID, "b")); err != nil {
		t.Fatal(err)
	}
	stage.isHanded(t, "cast again,", "b", 906)
	stage.reconnect()
	stage.isHanded(t, "its connection come back,", "b", 906)
}
