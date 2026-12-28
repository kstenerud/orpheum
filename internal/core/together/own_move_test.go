// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"testing"
)

// moveStage is device 7's film opened as a session, cast from device 7 to device 9, with device 8,
// the phone, asking to move it.
type moveStage struct {
	ownStage
	started Opened
	opening CastOpened
}

// stageAMove opens device 7's film, playing, as a session, and casts it from device 7 to device 9.
func stageAMove(t *testing.T) moveStage {
	t.Helper()
	stage := moveStage{ownStage: ownPlaying(t, 7)}
	stage.started = startOn(t, stage.hub, stage.owner, 7)
	var err error
	if stage.opening, err = stage.hub.OpenCast(t.Context(), stage.owner, "", 7, 9, 0); err != nil {
		t.Fatal(err)
	}
	return stage
}

// castFrom casts from deviceID to receiverDevice, film 3 put on it.
func (stage moveStage) castFrom(t *testing.T, deviceID, receiverDevice int64) CastOpened {
	t.Helper()
	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", deviceID, receiverDevice, 0)
	if err != nil {
		t.Fatal(err)
	}
	if err = stage.hub.CastPuts(t.Context(), cast.CastID, stage.owner.UserID, CastFilm{FileID: 3}, nil,
		false); err != nil {
		t.Fatal(err)
	}
	return cast
}

// ask asks move on the phone, the opening cast allowed to follow, as the phone's network allows.
func (stage moveStage) ask(t *testing.T, move string, shown *Shown) error {
	t.Helper()
	_, err := stage.hub.HostHere(t.Context(), HereAsk{
		Move: move, Shown: shown, SessionID: stage.started.SessionID, UserID: stage.owner.UserID,
		DeviceID: 8, ToDevice: "Phone", Following: []int64{stage.opening.CastID},
	})
	return err
}

// isOn is whether the cast castID is on.
func (stage moveStage) isOn(castID int64) bool {
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	_, found := stage.hub.casts[castID]
	return found
}

// filmHanded is the film the cast castID hands its castee, 0 for none or no cast.
func (stage moveStage) filmHanded(castID int64) int64 {
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	if held, found := stage.hub.casts[castID]; found {
		return held.handed.video.FileID
	}
	return 0
}

// A move asked for what the asking device was shown, where that has since changed, is refused, and
// changes nothing (D875 §5): the film, the cast it is sent by and the asking device's own cast each
// count. Asked for what is so, it goes ahead.
func TestMove_WhatChangedSinceItWasShownIsRefusedAndChangesNothing(t *testing.T) {
	t.Parallel()
	stage := stageAMove(t)
	mine := stage.castFrom(t, 8, 0)
	film := stage.filmOn(stage.started.SessionID)
	for _, stale := range []Shown{
		{FileID: film + 1, CastID: stage.opening.CastID, MyCastID: mine.CastID},
		{FileID: film, MyCastID: mine.CastID},
		{FileID: film, CastID: stage.opening.CastID},
	} {
		if err := stage.ask(t, MoveHere, &stale); !errors.Is(err, ErrChanged) {
			t.Errorf("a move shown %+v = %v; want ErrChanged", stale, err)
		}
		if !stage.isOn(stage.opening.CastID) || !stage.isOn(mine.CastID) {
			t.Errorf("a move refused as shown %+v ended a cast; want both on", stale)
		}
	}
	shown := Shown{FileID: film, CastID: stage.opening.CastID, MyCastID: mine.CastID}
	if err := stage.ask(t, MoveHere, &shown); err != nil {
		t.Errorf("a move shown what is so = %v; want it moved", err)
	}
}

// Take over cast where the film's cast may not follow is refused, and the asking device's own cast
// plays on (D875 §5): it ends only as a move goes ahead.
func TestMove_ATakeOverWithNothingToFollowIsRefusedAndTheAskersCastPlaysOn(t *testing.T) {
	t.Parallel()
	stage := stageAMove(t)
	mine := stage.castFrom(t, 8, 0)
	_, err := stage.hub.HostHere(t.Context(), HereAsk{
		Move: MoveTakeOverCast, SessionID: stage.started.SessionID, UserID: stage.owner.UserID, DeviceID: 8,
		ToDevice: "Phone",
	})
	if !errors.Is(err, ErrNothingFollows) {
		t.Errorf("a take over with nothing to follow = %v; want ErrNothingFollows", err)
	}
	if !stage.isOn(mine.CastID) || !stage.isOn(stage.opening.CastID) {
		t.Error("the refused take over ended a cast; want both on")
	}
}

// Move here plays the film on the asking device's screen (D875 §4): the film's cast ends, though it
// could have followed, and so does the asking device's own.
func TestMove_MoveHereEndsTheFilmsCastAndTheAskersOwn(t *testing.T) {
	t.Parallel()
	stage := stageAMove(t)
	mine := stage.castFrom(t, 8, 0)
	if err := stage.ask(t, MoveHere, nil); err != nil {
		t.Fatal(err)
	}
	if stage.isOn(stage.opening.CastID) || stage.isOn(mine.CastID) {
		t.Errorf("after Move here the film's cast is on %v and the phone's %v; want both ended",
			stage.isOn(stage.opening.CastID), stage.isOn(mine.CastID))
	}
}

// Move to plays the film where the asking device casts (D875 §4, §7 item 7): the film's cast ends, and
// the asking device's cast comes into the session as the host's, handed the film taken over, never
// its own old one, which it would otherwise put on for the session.
func TestMove_MoveToTakesTheAskersCastAlongHandedTheFilmTakenOver(t *testing.T) {
	t.Parallel()
	stage := stageAMove(t)
	mine := stage.castFrom(t, 8, 0)
	film := stage.filmOn(stage.started.SessionID)
	if err := stage.ask(t, MoveTo, nil); err != nil {
		t.Fatal(err)
	}
	if stage.isOn(stage.opening.CastID) {
		t.Error("after Move to the film's cast is on; want it ended")
	}
	if sessionID, isHost := stage.hub.CastPart(mine.CastID, stage.owner.UserID); sessionID !=
		stage.started.SessionID || !isHost {
		t.Errorf("the phone's cast is in session %d (host %v); want the film's, %d, as the host's", sessionID,
			isHost, stage.started.SessionID)
	}
	if handed := stage.filmHanded(mine.CastID); handed != film || film == 3 {
		t.Errorf("the phone's cast is handed film %d; want the film taken over, %d", handed, film)
	}
}

// Move to from a device that casts nothing is refused (D875 §5).
func TestMove_MoveToFromADeviceCastingNothingIsRefused(t *testing.T) {
	t.Parallel()
	stage := stageAMove(t)
	if err := stage.ask(t, MoveTo, nil); !errors.Is(err, ErrNotCasting) {
		t.Errorf("Move to casting nothing = %v; want ErrNotCasting", err)
	}
	if !stage.isOn(stage.opening.CastID) {
		t.Error("the refused Move to ended the film's cast; want it on")
	}
}

// A device that is itself cast to, moving another device's film here, ends the cast coming in (D875
// §3.2, §7 item 8): its sender is told the device plays something else now, not that it cast onward.
func TestMove_ADeviceCastToEndsThatCastAsItPlaysSomethingElse(t *testing.T) {
	t.Parallel()
	stage := stageAMove(t)
	incoming := stage.castFrom(t, 5, 8)
	_, remoteBox := stage.attach(t, incoming.SenderCredential, RolePanel)
	if err := stage.ask(t, MoveHere, nil); err != nil {
		t.Fatal(err)
	}
	if stage.isOn(incoming.CastID) {
		t.Fatal("the cast to the phone is on after the phone moved a film to itself; want it ended")
	}
	if told := remoteBox.last(MessageEnded); told.Reason != CastReceiverPlaysOther {
		t.Errorf("the incoming cast's sender was told %q; want %q", told.Reason, CastReceiverPlaysOther)
	}
}
