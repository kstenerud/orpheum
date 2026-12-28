// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"slices"
	"testing"
	"time"
)

// What a person's device plays in its own session is listed to them alone, playing or paused, and
// whatever changes it, a pause or the device gone, is told them once as the hub's lock is let go,
// never a change of where it stands alone (D872 §1).
func TestOnPlayingChanged_TellsThePersonWhatTheirDevicesPlayAsItChanges(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	var told []int64
	stage.hub.OnPlayingChanged(func(userID int64) { told = append(told, userID) })
	expect := func(what string, want ...int64) {
		t.Helper()
		if !slices.Equal(told, want) {
			t.Errorf("after %s the hub told %v what their devices play; want %v", what, told, want)
		}
		told = nil
	}
	listed := stage.hub.Playing(stage.owner.UserID)
	if len(listed) != 1 || listed[0].DeviceID != 7 || listed[0].SessionID != stage.own.SessionID ||
		listed[0].FileID != 7 || !listed[0].IsPlaying {
		t.Fatalf("the owner's devices play %+v; want device 7 playing film 7 in its own session", listed)
	}
	if theirs := stage.hub.Playing(stage.owner.UserID + 1); len(theirs) != 0 {
		t.Errorf("another person is shown %+v; want none of the owner's devices", theirs)
	}
	stage.clock.Advance(5 * time.Minute)
	stage.hub.Playing(stage.owner.UserID)
	expect("the film playing on")
	stage.command(t, stage.player, CommandPause, 0)
	expect("a pause", stage.owner.UserID)
	if listed = stage.hub.Playing(stage.owner.UserID); len(listed) != 1 || listed[0].IsPlaying {
		t.Errorf("the owner's devices play %+v after a pause; want device 7 paused", listed)
	}
	stage.hub.Detach(t.Context(), stage.player, GoneClosed)
	expect("the device gone", stage.owner.UserID)
	if listed = stage.hub.Playing(stage.owner.UserID); len(listed) != 0 {
		t.Errorf("the owner's devices play %+v with the device gone; want none", listed)
	}
}

// Taking over another device's film answers where it stands at the move, which the device taking it
// resumes from: not where it stood as the list was read, the film having played on since (D872 §3;
// VQ590, walked on staging: Take back resumed ten seconds behind).
func TestHostHere_SaysWhereTheFilmStandsAtTheMove(t *testing.T) {
	t.Parallel()
	stage := ownPlaying(t, 7)
	listed := stage.hub.Playing(stage.owner.UserID)
	if len(listed) != 1 {
		t.Fatalf("the owner's devices play %+v; want device 7's film", listed)
	}
	stage.clock.Advance(10 * time.Second)
	hosted, err := stage.hub.HostHere(t.Context(), HereAsk{
		Move:      MoveHere,
		SessionID: stage.own.SessionID, UserID: stage.owner.UserID, DeviceID: 8, ToDevice: "Phone",
	})
	if err != nil {
		t.Fatal(err)
	}
	if want := listed[0].Position + 10*time.Second; hosted.Position != want {
		t.Errorf("Host here says the film stands at %v; want %v, ten seconds past where it was listed",
			hosted.Position, want)
	}
}
