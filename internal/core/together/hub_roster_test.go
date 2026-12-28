// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"
	"time"
)

// Only the host ejects; an ejected member is told and their credential admits nothing more (D119).
func TestHub_AnEjectedMemberIsGone(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	guest := stage.join(t)
	_, guestPhone := stage.attach(t, guest.MembershipCredential, RolePanel)
	err := stage.hub.Eject(t.Context(), stage.opened.SessionID, guest.MemberID+100, guest.MemberID)
	if !errors.Is(err, ErrNotHost) {
		t.Errorf("an ejection by someone not the host = %v; want ErrNotHost", err)
	}
	if err = stage.hub.Eject(t.Context(), stage.opened.SessionID, stage.owner.UserID, guest.MemberID); err != nil {
		t.Fatal(err)
	}
	if ended := guestPhone.last(MessageEnded); ended.Reason != "ejected" {
		t.Errorf("the ejected member's phone was told %+v; want ended, ejected", ended)
	}
	_, err = stage.hub.Attach(t.Context(),
		Inbound{Credential: guest.MembershipCredential, Role: RoleVideo, CanSetRate: true},
		nil, testTuning, (&inbox{}).send)
	if !errors.Is(err, ErrNoSession) {
		t.Errorf("the ejected member's credential = %v; want it to admit nothing", err)
	}
}

// Each member keeps the place in the order they joined that the roster gives them, from the host's 0,
// whoever leaves: a guest who joins after another left takes the next place, not the gone one's, so
// every device gives each person the same colour for the whole session (D740 §2).
func TestHub_TheRosterKeepsEachMembersJoinOrder(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	first := stage.join(t)
	second := stage.join(t)
	_, hostPhone := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	if err := stage.hub.Eject(t.Context(), stage.opened.SessionID, stage.owner.UserID, first.MemberID); err != nil {
		t.Fatal(err)
	}
	third := stage.join(t)
	var got []string
	for _, each := range hostPhone.last(MessageRoster).Roster {
		who := "host"
		switch each.ID {
		case second.MemberID:
			who = "second"
		case third.MemberID:
			who = "third"
		}
		got = append(got, fmt.Sprintf("%s %d", who, each.JoinOrder))
	}
	if want := []string{"host 0", "second 2", "third 3"}; !slices.Equal(got, want) {
		t.Errorf("the roster's join orders = %v; want %v", got, want)
	}
}

// A link for a new person takes the next join order as it is made, and whoever joins by it keeps that
// one rather than a new one, so their invited chip already has the colour they keep; a link removed
// unused leaves its place unused, and a place moved by its link to another device keeps it (D742 §2,
// D867 §12).
func TestHub_ALinkKeepsTheJoinOrderItTookForWhoeverJoinsByIt(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	session, host := stage.opened.SessionID, stage.owner.UserID
	add := func(note string) LinkMade {
		t.Helper()
		made, err := stage.hub.AddLink(t.Context(), session, host, note, testOrigin)
		if err != nil {
			t.Fatal(err)
		}
		return made
	}
	first, unused, last := add("first"), add("unused"), add("last")
	if err := stage.hub.RemoveLink(t.Context(), session, host, unused.LinkID); err != nil {
		t.Fatal(err)
	}
	joinedLast, err := stage.hub.Join(t.Context(), last.Secret, "last", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	joinedFirst, err := stage.hub.Join(t.Context(), first.Secret, "first", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	moved, err := stage.hub.Join(t.Context(), first.Secret, "", nil, Leaving{ShouldMoveHere: true})
	if err != nil || moved.MemberID != joinedFirst.MemberID {
		t.Fatalf("first's place moved by its link = %+v (%v); want member %d", moved, err, joinedFirst.MemberID)
	}
	details, err := stage.hub.DetailsOf(session, host)
	if err != nil {
		t.Fatal(err)
	}
	var links []string
	for _, each := range details.Links {
		if each.ID == first.LinkID {
			links = append(links, fmt.Sprintf("first's link %d", each.JoinOrder))
		}
	}
	if want := []string{"first's link 1"}; !slices.Equal(links, want) {
		t.Errorf("the links' join orders = %v; want %v", links, want)
	}
	_, hostPhone := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	var got []string
	for _, each := range hostPhone.last(MessageRoster).Roster {
		who := "host"
		switch each.ID {
		case joinedFirst.MemberID:
			who = "first"
		case joinedLast.MemberID:
			who = "last"
		}
		got = append(got, fmt.Sprintf("%s %d", who, each.JoinOrder))
	}
	slices.Sort(got)
	if want := []string{"first 1", "host 0", "last 3"}; !slices.Equal(got, want) {
		t.Errorf("the roster's join orders = %v; want %v", got, want)
	}
}

// A link made says the join order whoever joins by it takes, as the details list it, so a host's
// device shows the invited person in their colour at once (D742 §2, D752 §11).
func TestHub_ALinkMadeSaysTheJoinOrderItsPersonTakes(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	session, host := stage.opened.SessionID, stage.owner.UserID
	first, err := stage.hub.AddLink(t.Context(), session, host, "first", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	second, err := stage.hub.AddLink(t.Context(), session, host, "second", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	got := []int{first.JoinOrder, second.JoinOrder}
	if want := []int{1, 2}; !slices.Equal(got, want) {
		t.Errorf("the links made say join orders %v; want %v", got, want)
	}
}

// The roster names each member's device as the first of theirs that named itself in its hello said it,
// the one they joined on, one line and capped; a device of theirs that attaches after does not rename
// them, and one that names none leaves them unnamed (D742 §3).
func TestHub_TheRosterNamesTheDeviceEachMemberJoinedOn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	guest := stage.join(t)
	say := func(name string) {
		t.Helper()
		_, err := stage.hub.Attach(t.Context(),
			Inbound{Credential: guest.MembershipCredential, Role: RolePanel, DeviceName: name},
			nil, testTuning, (&inbox{}).send)
		if err != nil {
			t.Fatal(err)
		}
	}
	say("")
	say("  Chrome on\nAndroid  ")
	say("Safari on iPhone")
	_, hostPhone := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	got := map[bool]string{}
	for _, each := range hostPhone.last(MessageRoster).Roster {
		got[each.IsHost] = each.Device
	}
	if want := map[bool]string{true: "", false: "Chrome on Android"}; !maps.Equal(got, want) {
		t.Errorf("the roster's devices = %v; want %v", got, want)
	}

	long := strings.Repeat("x", deviceNameMost+10)
	_, err := stage.hub.Attach(t.Context(),
		Inbound{Credential: stage.opened.MembershipCredential, Role: RolePanel, DeviceName: long},
		nil, testTuning, (&inbox{}).send)
	if err != nil {
		t.Fatal(err)
	}
	for _, each := range hostPhone.last(MessageRoster).Roster {
		if each.IsHost && each.Device != long[:deviceNameMost] {
			t.Errorf("the host's device = %q; want it capped at %d characters", each.Device, deviceNameMost)
		}
	}
}

// A guest's link opened on another device is refused until its holder says to move the place there
// (D867 §5); moved, the place keeps its name and its control (D867 §12), the device it was on is told
// it moved away and its credential admits nothing, and the link stays, for the guest to take the place
// back by; once they are removed, it admits no one (D311 §5, D318).
func TestHub_AGuestsLinkMovesTheirPlaceOnlyWhenTheySayTo(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	session, host := stage.opened.SessionID, stage.owner.UserID
	first, err := stage.hub.AddLink(t.Context(), session, host, "my partner", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	guest, err := stage.hub.Join(t.Context(), first.Secret, "partner", nil, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	if err = stage.hub.GiveRights(t.Context(), session, host, guest.MemberID, everyRight()); err != nil {
		t.Fatal(err)
	}
	_, brave := stage.attach(t, guest.MembershipCredential, RoleVideo)
	_, err = stage.hub.Join(t.Context(), first.Secret, "partner on chrome", nil, Leaving{})
	if !errors.Is(err, ErrPlaceElsewhere) {
		t.Errorf("the link opened elsewhere without the holder's yes = %v; want ErrPlaceElsewhere", err)
	}
	_, err = stage.hub.Attach(t.Context(),
		Inbound{Credential: guest.MembershipCredential, Role: RolePanel, CanSetRate: true},
		nil, testTuning, (&inbox{}).send)
	if err != nil {
		t.Errorf("the guest's credential once a move was refused = %v; want it still to admit them", err)
	}
	chrome, err := stage.hub.Join(t.Context(), first.Secret, "", nil, Leaving{ShouldMoveHere: true})
	if err != nil {
		t.Fatal(err)
	}
	if chrome.MemberID != guest.MemberID {
		t.Errorf("the link joined as member %d; want the guest's place, %d", chrome.MemberID, guest.MemberID)
	}
	stage.wantMovedAway(t, guest.MembershipCredential, brave, first.LinkID)
	if rights := stage.hub.sessions[session].members[guest.MemberID].rights; rights != everyRight() {
		t.Errorf("the moved place's rights = %+v; want the control the host gave it kept", rights)
	}
	if err = stage.hub.Eject(t.Context(), session, host, guest.MemberID); err != nil {
		t.Fatal(err)
	}
	_, err = stage.hub.Join(t.Context(), first.Secret, "someone", nil, Leaving{ShouldMoveHere: true})
	if !errors.Is(err, ErrLinkSpent) {
		t.Errorf("the link of a guest since removed = %v; want it to admit no one", err)
	}
}

// wantMovedAway fails unless the old browser, on inbox, was told its place moved away and its
// credential admits nothing, and the session holds the link, linkID, still, with the place keeping
// its name, "partner".
func (stage sessionStage) wantMovedAway(t *testing.T, credential string, old *inbox, linkID int64) {
	t.Helper()
	if ended := old.last(MessageEnded); ended.Reason != "movedAway" {
		t.Errorf("the old browser was told %+v; want ended, movedAway", ended)
	}
	_, err := stage.hub.Attach(t.Context(),
		Inbound{Credential: credential, Role: RoleVideo, CanSetRate: true},
		nil, testTuning, (&inbox{}).send)
	if !errors.Is(err, ErrNoSession) {
		t.Errorf("the old browser's credential = %v; want it to admit nothing", err)
	}
	details, err := stage.hub.DetailsOf(stage.opened.SessionID, stage.owner.UserID)
	if err != nil {
		t.Fatal(err)
	}
	isKept := slices.ContainsFunc(details.Members, func(each MemberDetail) bool {
		return each.Name == "partner"
	})
	if len(details.Links) != 1 || details.Links[0].ID != linkID || !isKept {
		t.Errorf("the session = %+v; want the link still, and the guest's name kept", details)
	}
}

// A viewer plays what the session plays now, in the host's libraries, while their membership
// lasts; leaving ends it (D246 §3, §5).
func TestHub_AViewerPlaysWhatTheSessionPlaysWhileTheyAreIn(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	stage.command(t, host, CommandChangeItem, 7)
	viewer, isViewer := stage.hub.ViewerOf(guest.MembershipCredential)
	if !isViewer || viewer.FileID != 7 || viewer.HostUserID != stage.owner.UserID || viewer.MemberID != guest.MemberID {
		t.Errorf("the viewer = %+v (%v); want film 7, the owner's", viewer, isViewer)
	}
	if err := stage.hub.Leave(t.Context(), guest.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	if _, isViewer = stage.hub.ViewerOf(guest.MembershipCredential); isViewer {
		t.Error("a viewer who left still plays")
	}
}

// Voice signalling is relayed to the device it names, said to be from the sender (D193 §4).
func TestHub_RelaysVoiceSignallingToTheDeviceItNames(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, _ := stage.attach(t, stage.opened.MembershipCredential, RoleBoth)
	guest := stage.join(t)
	guestDevice, guestBox := stage.attach(t, guest.MembershipCredential, RolePanel)
	stage.hub.Handle(t.Context(), host, Inbound{Type: MessageRTC, ToDeviceID: guestDevice.DeviceID, SDP: "offer"})
	if relayed := guestBox.last(MessageRTC); relayed.SDP != "offer" || relayed.FromDeviceID != host.DeviceID {
		t.Errorf("relayed %+v; want the host's offer", relayed)
	}
	// An offer made with the relay's servers says its rung, so its answer is made with them too (D727 §2).
	stage.hub.Handle(t.Context(), host, Inbound{
		Type: MessageRTC, ToDeviceID: guestDevice.DeviceID, SDP: "offer through the relay", Relay: 1,
	})
	if relayed := guestBox.last(MessageRTC); relayed.Relay != 1 {
		t.Errorf("relayed %+v; want the offer's relay rung", relayed)
	}
}

// The host changes what plays, to a film they may play; one they may not is refused as not found,
// and the group plays on as it was (D122, D243 §4).
func TestHub_TheHostChangesWhatPlaysOnlyToAFilmTheyMayPlay(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 13)
	if refused := hostBox.last(MessageError); refused.ErrorCode() != codeNotFound {
		t.Errorf("a change to a film the host may not play = %+v; want it refused as not found", refused)
	}
	stage.hub.Handle(t.Context(), host, Inbound{
		Type: MessageCommand, Command: CommandChangeItem, FileID: 9, PositionMs: 30_000,
	})
	if changed := hostBox.last(MessageGroup).Group; changed.FileID != 9 || changed.PositionMs != 30_000 {
		t.Errorf("a change to film 9 at 30 s = %+v; want it on from where the host played it", changed)
	}
}

// A device's state report carries the shortest round trip its pings measured, which the roster
// shows the others; a report without one keeps the last (cut-a §5.1, D66).
func TestHub_TheRosterShowsEachDevicesRoundTripItReported(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, _ := stage.attach(t, guest.MembershipCredential, RoleVideo)
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageState, RTTMs: 42})
	stage.ready(t, guestDevice, true)
	for _, each := range hostBox.last(MessageRoster).Roster {
		if each.ID != guest.MemberID {
			continue
		}
		if len(each.Devices) != 1 || each.Devices[0].RTTMs != 42 {
			t.Errorf("the guest in the host's roster = %+v; want its one device at 42 ms", each)
		}
		return
	}
	t.Errorf("the host's roster has no guest; host %d", host.MemberID)
}

// A device that says even its lowest quality is beyond its link is shown so in everyone's roster,
// with both numbers, until it says it keeps up again (D247 §8).
func TestHub_TheRosterTellsEveryoneADeviceCannotKeepUp(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	_, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, _ := stage.attach(t, guest.MembershipCredential, RoleVideo)
	guestInHostsRoster := func() DeviceView {
		for _, each := range hostBox.last(MessageRoster).Roster {
			if each.ID == guest.MemberID && len(each.Devices) == 1 {
				return each.Devices[0]
			}
		}
		t.Fatal("the host's roster has no guest with one device")
		return DeviceView{}
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{
		Type: MessageState, IsBuffering: true, CannotKeepUp: &CannotKeepUp{LinkKbps: 600, LowestKbps: 750},
	})
	if got := guestInHostsRoster().CannotKeepUp; got == nil || *got != (CannotKeepUp{LinkKbps: 600, LowestKbps: 750}) {
		t.Errorf("the guest's device in the host's roster cannot keep up = %+v; want 600 kb/s against 750", got)
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageState})
	if got := guestInHostsRoster().CannotKeepUp; got != nil {
		t.Errorf("after a report without it, the guest still cannot keep up: %+v", got)
	}
}

// A group's change is named by a code a client words, never by words; a seek says where it jumped
// from as well as to (D188).
func TestHub_AnEventIsACodeAndASeekSaysWhereItJumpedFrom(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	stage.clock.Advance(30 * time.Second)
	stage.hub.Handle(t.Context(), host, Inbound{
		Type: MessageCommand, Command: CommandSeek, PositionMs: 90_000, BasedOnSeq: hostBox.last(MessageGroup).Seq,
	})
	var seeked *GroupView
	for _, message := range slices.Backward(hostBox.messages) {
		if message.Group != nil && message.Group.Event == EventSeeked {
			seeked = message.Group
			break
		}
	}
	if seeked == nil || seeked.Event != EventSeeked || seeked.SeekedFromMs != 30_000 || seeked.PositionMs != 90_000 {
		t.Errorf("the seek's group = %+v; want seeked, from 30 s to 90 s", seeked)
	}
	stage.command(t, host, CommandPause, 0)
	if paused := hostBox.last(MessageGroup).Group; paused.Event != EventPaused || paused.SeekedFromMs != 0 {
		t.Errorf("the pause after = %+v; want paused, with no seek's origin", paused)
	}
}

// playingStage is a stage with film 7 playing, the host's player leading it and a guest's following.
type playingStage struct {
	sessionStage
	host, guestDevice Attachment
	hostBox           *inbox
	guest             Joined
}

func playing(t *testing.T) playingStage {
	t.Helper()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, _ := stage.attach(t, guest.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	stage.ready(t, guestDevice, false)
	if state := hostBox.last(MessageGroup).Group.State; state != GroupPlaying {
		t.Fatalf("film 7 put on, its leader playing: %s, want Playing", state)
	}
	return playingStage{sessionStage: stage, host: host, guestDevice: guestDevice, hostBox: hostBox, guest: guest}
}

// Everyone's roster says where each player stands: what its page waits on, a tap; once a film is
// on, loading until it is first ready, then watching, and a follower buffering catching up. Nothing
// of it moves the group, which stands for its leader alone (D246 §6, D371 §2). A guest still
// choosing her speakers was shown as nothing at all while the group played on without her (the
// owner's Watch Together session, 2026-10-18).
func TestHub_TheRosterSaysWhereEachPlayerStands(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, guestBox := stage.attach(t, guest.MembershipCredential, RoleVideo)
	guestStatus := func() DeviceStatus {
		for _, each := range hostBox.last(MessageRoster).Roster {
			if each.ID == guest.MemberID && len(each.Devices) == 1 {
				return each.Devices[0].Status
			}
		}
		t.Fatal("the host's roster has no guest with one device")
		return ""
	}
	if got := guestStatus(); got != "" {
		t.Errorf("before any film, waiting on nothing: %q; want none", got)
	}
	for _, standing := range []Standing{StandingNeedsTap} {
		stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageStanding, Standing: standing})
		if got := guestStatus(); got != DeviceStatus(standing) {
			t.Errorf("its page waiting on %q: %q; want the same", standing, got)
		}
	}
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	if got := hostBox.last(MessageGroup).Group.State; got != GroupPlaying {
		t.Errorf("the group with the guest waiting for her tap is %q; want it playing, waiting for no one", got)
	}
	stage.command(t, host, CommandStop, 0)
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageStanding, Standing: StandingNone})
	if got := guestStatus(); got != "" {
		t.Errorf("tapped, nothing on: %q; want none", got)
	}
	stage.command(t, host, CommandChangeItem, 8) // the roster comes with the group's change
	if got := guestStatus(); got != StatusLoading {
		t.Errorf("another film on: %q; want loading", got)
	}
	stage.ready(t, guestDevice, false)
	if got := guestStatus(); got != StatusWatching {
		t.Errorf("once ready: %q; want watching", got)
	}
	stage.ready(t, guestDevice, true)
	if got := guestStatus(); got != StatusCatchingUp {
		t.Errorf("a follower buffering: %q; want catching up", got)
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageStanding, Standing: "dancing"})
	if got := guestBox.last(MessageError).ErrorCode(); got != codeInvalid {
		t.Errorf("a standing no page says was answered %q; want it refused", got)
	}
	refusedBefore := guestBox.count(MessageError)
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageStanding, Standing: "choosingSound"})
	if guestBox.count(MessageError) != refusedBefore+1 {
		t.Error("a page still choosing its sound, which no page asks since D336, was not refused")
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageStanding, Standing: StandingNeedsTap})
	if !strings.Contains(stage.logs.String(), "standing=needsTap") {
		t.Error("a page's standing was not logged")
	}
}

// The torture walk, 2026-12-27: a guest whose seat moved to her tablet while her film played on her
// television showed the host "Loading" for good, the tablet having said only that it plays no film
// here; a page that casts waits on nothing of its own, and its person reads as their castee plays.
func TestHub_ADeviceWhoseFilmPlaysOnItsCastIsNotLoading(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, _ := stage.attach(t, guest.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	guestStatus := func() DeviceStatus {
		for _, each := range hostBox.last(MessageRoster).Roster {
			if each.ID == guest.MemberID && len(each.Devices) == 1 {
				return each.Devices[0].Status
			}
		}
		t.Fatal("the host's roster has no guest with one device")
		return ""
	}
	if got := guestStatus(); got != StatusLoading {
		t.Fatalf("a guest yet to say anything: %q; want loading", got)
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageState}) // tellsNoFilmHere
	if got := guestStatus(); got != "" {
		t.Errorf("a guest whose film plays on her cast: %q; want none of its own", got)
	}
	stage.ready(t, guestDevice, false)
	if got := guestStatus(); got != StatusWatching {
		t.Errorf("the same guest playing the film here again: %q; want watching", got)
	}
}

// A player's state says how it plays the film, delivered as it is or converted, at which quality, on
// what link, and everyone's roster shows it, a cast's remote among them; a delivery no player says is
// left out, and a state that says none keeps the last (D371 §4: "information about playback, such as
// the transcoding and bandwidth choices").
func TestHub_TheRosterSaysHowEachPlayerPlaysTheFilm(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", castingFrom(stage.owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	receiver, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	_, remoteBox := stage.attach(t, cast.SenderCredential, RolePanel)
	receiverInRoster := func() DeviceView {
		for _, each := range remoteBox.last(MessageRoster).Roster {
			for _, attached := range each.Devices {
				if attached.ID == receiver.DeviceID {
					return attached
				}
			}
		}
		t.Fatal("the remote's roster has no receiver")
		return DeviceView{}
	}
	converted := Playback{PlaybackID: 77, Delivery: DeliveryConverted, QualityKbps: 4200, LinkKbps: 18_000}
	stage.command(t, receiver, CommandChangeItem, 12)
	stage.hub.Handle(t.Context(), receiver, Inbound{
		Type: MessageState, IsPlaying: true, Playback: &converted, FileID: 12,
	})
	if got := receiverInRoster(); !got.IsLeader || got.Playback == nil || *got.Playback != converted {
		t.Errorf("the receiver in the remote's roster = %+v (%+v); want the leader, converted at 4200 kb/s "+
			"on 18000", got, got.Playback)
	}
	stage.hub.Handle(t.Context(), receiver, Inbound{Type: MessageState, IsPlaying: true, FileID: 12})
	if got := receiverInRoster().Playback; got == nil || *got != converted {
		t.Errorf("after a state that says none, the receiver plays %+v; want the last said", got)
	}
	stage.hub.Handle(t.Context(), receiver, Inbound{
		Type: MessageState, IsPlaying: true, Playback: &Playback{Delivery: "teleported"}, FileID: 12,
	})
	if got := receiverInRoster().Playback; got == nil || *got != converted {
		t.Errorf("after a delivery no player says, the receiver plays %+v; want the last known", got)
	}
}

// A device's own judgement of its link reaches everyone's roster, on its device alone, a change
// at a time, logged, and one no device says is refused (D740 §10).
func TestHub_TheRosterSaysWhoseLinkIsPoor(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	_, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	guestDevice, guestBox := stage.attach(t, guest.MembershipCredential, RolePanel)
	guestIsPoor := func() bool {
		for _, each := range hostBox.last(MessageRoster).Roster {
			if each.ID == guest.MemberID && len(each.Devices) == 1 {
				return each.Devices[0].IsLinkPoor
			}
		}
		t.Fatal("the host's roster has no guest with one device")
		return false
	}
	if guestIsPoor() {
		t.Error("a device that has said nothing of its link is poor; want fine")
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageLink, Link: LinkPoor})
	if !guestIsPoor() {
		t.Error("a device that said its link is poor is not poor in the host's roster")
	}
	if !strings.Contains(stage.logs.String(), "link=poor") {
		t.Error("a device's link turning poor was not logged")
	}
	rosters := hostBox.count(MessageRoster)
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageLink, Link: LinkPoor})
	if hostBox.count(MessageRoster) != rosters {
		t.Error("a device saying again that its link is poor sent the roster again; want nothing new")
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageLink, Link: LinkFine})
	if guestIsPoor() {
		t.Error("a device that said its link is fine again is still poor")
	}
	stage.hub.Handle(t.Context(), guestDevice, Inbound{Type: MessageLink, Link: "dreadful"})
	if got := guestBox.last(MessageError).ErrorCode(); got != codeInvalid {
		t.Errorf("a judgement no device says was answered %q; want it refused", got)
	}
}
