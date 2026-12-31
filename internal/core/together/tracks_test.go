// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"reflect"
	"slices"
	"testing"
)

// listedFor lists, for the playbacks of the file fileID by id, the tracks each has: an English and a
// German track, and a fetched and a file's subtitle.
func listedFor(fileID int64, playbackIDs ...int64) ListsTracks {
	return func(playbackID int64) (FoundTracks, bool) {
		if slices.Contains(playbackIDs, playbackID) {
			return FoundTracks{
				FileID: fileID,
				AudioTracks: []SoundTrack{
					{StreamID: 1, Language: "en", Kind: "plain"},
					{StreamID: 2, Language: "de", ContainerTitle: "Director", Kind: "commentary"},
				},
				Subtitles: []SubtitleTrack{
					{StreamID: 3, Language: "en", IsHearingImpaired: true},
					{FetchedSubtitleID: 7, Language: "de", Title: "A release"},
				},
			}, true
		}
		return FoundTracks{}, false
	}
}

// trackStage is a cast of the owner's session on file 12, its receiver attached, its remote's inbox
// keeping what the remote is told.
type trackStage struct {
	sessionStage
	cast      CastOpened
	receiver  Attachment
	remoteBox *inbox
}

// castStage is a trackStage, its playbacks' tracks listed.
func castStage(t *testing.T, listed ListsTracks) trackStage {
	t.Helper()
	stage := newStage(t)
	stage.hub.ListsTracksBy(listed)
	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", castingFrom(stage.owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	receiver, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	_, remoteBox := stage.attach(t, cast.SenderCredential, RolePanel)
	stage.command(t, receiver, CommandChangeItem, 12)
	return trackStage{sessionStage: stage, cast: cast, receiver: receiver, remoteBox: remoteBox}
}

// says has the receiver's player say it plays the playback playbackID of file 12.
func (stage trackStage) says(t *testing.T, kind MessageType, playbackID int64) {
	t.Helper()
	saysOn(t, stage.sessionStage, stage.receiver, kind, playbackID)
}

// saysOn has attachment's player say it plays the playback playbackID of file 12.
func saysOn(t *testing.T, stage sessionStage, attachment Attachment, kind MessageType, playbackID int64) {
	t.Helper()
	stage.hub.Handle(t.Context(), attachment, Inbound{
		Type: kind, IsPlaying: true, FileID: 12,
		Playback: &Playback{PlaybackID: playbackID, Delivery: DeliveryConverted},
	})
}

// A castee's playback's tracks are sent its cast's session once, as its first playback message names
// the playback, and again only for another playback: never in each report (D905 §1).
func TestHub_ACasteesTracksAreSentOnceForEachPlayback(t *testing.T) {
	t.Parallel()
	stage := castStage(t, listedFor(12, 77, 78))
	remoteBox := stage.remoteBox
	stage.says(t, MessagePlayback, 77)
	found, _ := listedFor(12, 77)(77)
	want := found.cut(77)
	if got := remoteBox.last(MessageTracks).Tracks; got == nil || !reflect.DeepEqual(*got, want) {
		t.Fatalf("the remote was sent the tracks %+v; want %+v", got, want)
	}
	stage.says(t, MessagePlayback, 77)
	stage.says(t, MessagePlayback, 77)
	if count := remoteBox.count(MessageTracks); count != 1 {
		t.Errorf("after three reports of one playback, the remote was sent its tracks %d times; want once", count)
	}
	stage.says(t, MessagePlayback, 78)
	if got := remoteBox.last(MessageTracks).Tracks; remoteBox.count(MessageTracks) != 2 || got.PlaybackID != 78 {
		t.Errorf("after a report of another playback, the remote was last sent %+v; want playback 78's", got)
	}
}

// A castee's state says no playback: one a state carries is not taken, its tracks not sent nor its
// playback in the roster; the playback message says it, by one path, only when it changes (D905 §4).
func TestHub_AStatesPlaybackIsNotTaken(t *testing.T) {
	t.Parallel()
	stage := castStage(t, listedFor(12, 77))
	stage.says(t, MessageState, 77)
	if count := stage.remoteBox.count(MessageTracks); count != 0 {
		t.Errorf("after a state naming a playback, the remote was sent tracks %d times; want none", count)
	}
	for _, each := range stage.remoteBox.last(MessageRoster).Roster {
		for _, attached := range each.Devices {
			if attached.Playback != nil {
				t.Errorf("after a state naming a playback, the roster says device %d plays %+v; want none",
					attached.ID, attached.Playback)
			}
		}
	}
}

// A castee that said its playback before its session put the film on is sent no tracks until then,
// and its remote is sent them as the film comes on: the playback is said once, not again at each
// state, so the core does not wait for another (D905 §4).
func TestHub_ACasteesTracksAreSentAsItsFilmComesOn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	stage.hub.ListsTracksBy(listedFor(12, 77))
	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", castingFrom(stage.owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	receiver, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	_, remoteBox := stage.attach(t, cast.SenderCredential, RolePanel)
	saysOn(t, stage, receiver, MessagePlayback, 77)
	if count := remoteBox.count(MessageTracks); count != 0 {
		t.Fatalf("before the film came on, the remote was sent tracks %d times; want none", count)
	}
	stage.command(t, receiver, CommandChangeItem, 12)
	if got := remoteBox.last(MessageTracks).Tracks; got == nil || got.PlaybackID != 77 {
		t.Errorf("as the film came on, the remote was sent the tracks %+v; want playback 77's", got)
	}
}

// A device joining a cast while its castee plays is sent that playback's tracks as it is welcomed,
// as those there were when the castee first said it (D905 §1).
func TestHub_ADeviceJoiningACastIsSentItsTracks(t *testing.T) {
	t.Parallel()
	stage := castStage(t, listedFor(12, 77))
	stage.says(t, MessagePlayback, 77)
	_, joiningBox := stage.attach(t, stage.cast.SenderCredential, RolePanel)
	if got := joiningBox.last(MessageTracks).Tracks; got == nil || got.PlaybackID != 77 || len(got.Subtitles) != 2 {
		t.Errorf("a remote joining the cast was sent the tracks %+v; want playback 77's", got)
	}
}

// No tracks are sent for a playback the playbacks do not know, or of a film not the session's: what
// a remote lists is the castee's playback of the film its session plays (D905 §1).
func TestHub_NoTracksAreSentForAPlaybackNotTheSessionsFilms(t *testing.T) {
	t.Parallel()
	stage := castStage(t, listedFor(13, 77))
	remoteBox := stage.remoteBox
	stage.says(t, MessagePlayback, 77)
	stage.says(t, MessagePlayback, 79)
	if count := remoteBox.count(MessageTracks); count != 0 {
		t.Errorf("the remote was sent tracks %d times for playbacks not of its session's film; want none", count)
	}
}

// A device not a castee says no playback to anyone, nor are its tracks sent: the roster carries a
// castee's playback alone, for its remote to show (D905 §3).
func TestHub_OnlyACasteesPlaybackIsInTheRoster(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	stage.hub.ListsTracksBy(listedFor(12, 77))
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleBoth)
	_, otherBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.command(t, host, CommandChangeItem, 12)
	saysOn(t, stage, host, MessagePlayback, 77)
	for _, each := range otherBox.last(MessageRoster).Roster {
		for _, attached := range each.Devices {
			if attached.Playback != nil {
				t.Errorf("the roster says device %d, not a castee, plays %+v; want no playback",
					attached.ID, attached.Playback)
			}
		}
	}
	if count := otherBox.count(MessageTracks); count != 0 {
		t.Errorf("a device was sent tracks %d times for a player not a castee; want none", count)
	}
}
