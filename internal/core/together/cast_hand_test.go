// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"testing"
)

// handsAgain is HandCast of the cast castID for userID given kept, to a receiver of no device known,
// failing the test on an error.
func handsAgain(t *testing.T, hub *Hub, castID, userID int64, kept CastHand) CastHand {
	t.Helper()
	hand, err := hub.HandCast(castID, userID, 0, kept)
	if err != nil {
		t.Fatal(err)
	}
	return hand
}

// HandCast keeps the credential a cast's receiver was handed while the cast stays in the session it
// was made for and the hub admits it: from the one the cast was opened with on, across any number of
// hands, so a receiver loaded again joins the session it is in by the one credential it holds.
func TestCast_HandCastKeepsTheCredentialWhileTheCastStaysInItsSession(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	opened, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	ownSession, _, _ := stage.hub.MemberOf(opened.ReceiverCredential)
	if opened.Receiver != (CastHand{
		Credential:  opened.ReceiverCredential,
		CastSession: CastSession{SessionID: ownSession},
	}) {
		t.Errorf("a cast alone was opened for its receiver with %+v; want its credential in session %d",
			opened.Receiver.CastSession, ownSession)
	}
	kept := opened.Receiver
	for range castCredentialsKept + 1 {
		kept = handsAgain(t, stage.hub, opened.CastID, alone.UserID, kept)
	}
	if kept != opened.Receiver {
		t.Errorf("a cast handed again in its session was handed %+v; want the credential it was opened "+
			"with, in session %d", kept.CastSession, ownSession)
	}
}

// HandCast hands a new credential once the hub no longer admits the one kept: pushed out by newer
// ones for the cast, it is never handed again.
func TestCast_HandCastMakesANewCredentialOnceTheKeptOneIsNoLongerAdmitted(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	opened, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	for range castCredentialsKept {
		if _, err = stage.hub.CastCredential(opened.CastID, alone.UserID); err != nil {
			t.Fatal(err)
		}
	}
	hand := handsAgain(t, stage.hub, opened.CastID, alone.UserID, opened.Receiver)
	if hand.Credential == opened.ReceiverCredential {
		t.Error("a credential pushed out was handed again; want a new one")
	}
	if sessionID, _, isMember := stage.hub.MemberOf(hand.Credential); !isMember ||
		sessionID != opened.Receiver.SessionID || hand.SessionID != sessionID {
		t.Errorf("the new credential is in session %d (%v), handed as %d; want the cast's own, %d",
			sessionID, isMember, hand.SessionID, opened.Receiver.SessionID)
	}
}

// HandCast hands a new credential as the cast moves to another session, made for the session it is in
// now, and keeps that there: into its person's Watch Together part as they join, and out to play
// alone as they leave, though the part's credentials go along with it (D555 §2, §7).
func TestCast_HandCastMakesANewCredentialAsTheCastMovesToAnotherSession(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	friend := Person{UserID: 2, Name: "friend"}
	opened, err := stage.hub.OpenCast(t.Context(), friend, "", castingFrom(friend), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	made, err := stage.hub.AddLink(t.Context(),
		stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "friend", joiningFrom(friend), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	inPart := handsAgain(t, stage.hub, opened.CastID, friend.UserID, opened.Receiver)
	if inPart.Credential == opened.ReceiverCredential ||
		inPart.CastSession != (CastSession{SessionID: stage.opened.SessionID, IsPart: true}) {
		t.Errorf("a cast taken into its person's part was handed %+v (new: %v); want a new credential in "+
			"session %d", inPart.CastSession, inPart.Credential != opened.ReceiverCredential, stage.opened.SessionID)
	}
	if again := handsAgain(t, stage.hub, opened.CastID, friend.UserID, inPart); again != inPart {
		t.Error("a cast handed again in its person's part was handed another credential; want the one it holds")
	}
	if err = stage.hub.Leave(t.Context(), joined.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	outAlone := handsAgain(t, stage.hub, opened.CastID, friend.UserID, inPart)
	movedTo, _, _ := stage.hub.MemberOf(outAlone.Credential)
	if outAlone.Credential == inPart.Credential || outAlone.CastSession != (CastSession{SessionID: movedTo}) ||
		movedTo == stage.opened.SessionID {
		t.Errorf("a cast moved out to play alone was handed %+v (new: %v); want a new credential in its "+
			"own session %d", outAlone.CastSession, outAlone.Credential != inPart.Credential, movedTo)
	}
}

// HandCast keeps a credential for the device it was handed to alone (D871 §10): another device asking
// with it, as one the cast's seat left could, is handed a new one, the kept one being no control of
// the cast it asks for.
func TestCast_HandCastKeepsACredentialForTheDeviceItWasHandedToAlone(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	opened, err := stage.hub.OpenCast(t.Context(), alone, "", castingFrom(alone), 9, 0)
	if err != nil {
		t.Fatal(err)
	}
	if hand, err := stage.hub.HandCast(opened.CastID, alone.UserID, 9, opened.Receiver); err != nil ||
		hand.Credential != opened.ReceiverCredential {
		t.Errorf("the receiver's own device was handed a new credential (%v); want the one it holds", err)
	}
	if hand, err := stage.hub.HandCast(opened.CastID, alone.UserID, 4, opened.Receiver); err != nil ||
		hand.Credential == opened.ReceiverCredential {
		t.Errorf("another device asking with the receiver's credential was handed it again (%v); want a new one",
			err)
	}
}
