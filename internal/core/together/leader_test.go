// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/testutil"
)

// guestsStage is a stage with film 7 playing, the host's player leading and guests' players following,
// each attached a second after the last: the first guest's the most senior.
type guestsStage struct {
	sessionStage
	host    Attachment
	hostBox *inbox
	guests  []Attachment
}

// withGuests is film 7 playing with count guests' players, the host's leading.
func withGuests(t *testing.T, count int) guestsStage {
	t.Helper()
	stage := newStage(t)
	host, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.command(t, host, CommandChangeItem, 7)
	stage.ready(t, host, false)
	guests := make([]Attachment, 0, count)
	for range count {
		stage.clock.Advance(time.Second)
		guestDevice, _ := stage.attach(t, stage.join(t).MembershipCredential, RoleVideo)
		stage.ready(t, guestDevice, false)
		guests = append(guests, guestDevice)
	}
	return guestsStage{sessionStage: stage, host: host, hostBox: hostBox, guests: guests}
}

// While none of the host's devices can lead, the player whose run started earliest leads, a guest's,
// by the moment the core first heard it ready, at microsecond resolution; ready the same microsecond,
// the lower id. The log says why and when the new leader's run started (D372 §1, D377 §2).
func TestHub_TheLeadPassesToThePlayerPresentLongest(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 2)
	stage.clock.Advance(time.Microsecond / 2) // the next two arrive in the same microsecond
	sameFirst, _ := stage.attach(t, stage.join(t).MembershipCredential, RoleVideo)
	sameSecond, _ := stage.attach(t, stage.join(t).MembershipCredential, RoleVideo)
	stage.ready(t, sameSecond, false)
	stage.ready(t, sameFirst, false)
	stage.clock.Advance(90 * time.Second)
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	if leader := rosterLeader(watchBox); leader != stage.guests[0].DeviceID {
		t.Errorf("device %d leads, the host's player gone; want the first guest's, %d, present longest",
			leader, stage.guests[0].DeviceID)
	}
	if line := logLineWith(stage.logs.String(), "why=leaderGone"); !strings.Contains(line,
		"leaderRunSince=2026-10-05T20:00:01.000000Z leaderRunMs=91000") ||
		!strings.Contains(line, "goneBecause=closed goneLeaderWasHost=true") {
		t.Errorf("the lead's passing logged as %q; want the start of the new leader's run and why", line)
	}
	stage.hub.Detach(t.Context(), stage.guests[0], GoneClosed)
	stage.hub.Detach(t.Context(), stage.guests[1], GoneClosed)
	if leader := rosterLeader(watchBox); leader != sameFirst.DeviceID {
		t.Errorf("device %d leads; want %d, the lower id of two arrived the same microsecond",
			leader, sameFirst.DeviceID)
	}
	stage.hub.Detach(t.Context(), sameFirst, GoneClosed)
	if leader := rosterLeader(watchBox); leader != sameSecond.DeviceID {
		t.Errorf("device %d leads; want %d, the one left", leader, sameSecond.DeviceID)
	}
}

// A device that comes back, its page shown again after its browser hid it or its connection made
// again, takes the moment it came back as its seniority: the most senior no longer (D372 §2).
func TestHub_ADeviceThatComesBackIsPresentOnlySinceItCameBack(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 3)
	stage.hide(t, stage.guests[0], true)
	stage.clock.Advance(time.Second)
	stage.hide(t, stage.guests[0], false)
	stage.hub.Detach(t.Context(), stage.guests[1], GoneClosed)
	again, _ := stage.attach(t, stage.join(t).MembershipCredential, RoleVideo)
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	if leader := rosterLeader(watchBox); leader != stage.guests[2].DeviceID {
		t.Errorf("device %d leads; want the third guest's, %d: the first's page came back after it, "+
			"the second's connection too", leader, stage.guests[2].DeviceID)
	}
	stage.hub.Detach(t.Context(), stage.guests[2], GoneClosed)
	if leader := rosterLeader(watchBox); leader != stage.guests[0].DeviceID {
		t.Errorf("device %d leads; want the first guest's, %d, back before %d", leader,
			stage.guests[0].DeviceID, again.DeviceID)
	}
}

// The host's player coming back while a guest's leads a film follows first, and takes the lead back
// only once it plays in step, within the drift a follower leaves alone, so the group never jumps for
// its return; the log says it came back in step (D372 §3).
func TestHub_TheHostsPlayerComingBackFollowsUntilInStepThenLeads(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	stage.clock.Advance(10 * time.Second)
	back, backBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	if leader := rosterLeader(backBox); leader != stage.guests[0].DeviceID {
		t.Fatalf("device %d leads as the host's player comes back; want the guest's, %d, until it is in step",
			leader, stage.guests[0].DeviceID)
	}
	seq := backBox.last(MessageGroup).Seq
	at := stage.groupPositionMs(stage.opened.SessionID)
	stage.report(t, back, at, false, true) // loading
	stage.report(t, back, at-2_000, true, false)
	if leader := rosterLeader(backBox); leader == back.DeviceID {
		t.Error("the host's player leads playing 2 s behind the group; want it to follow until in step")
	}
	stage.report(t, back, at-300, true, false) // 280 ms behind, its round trip 40 ms: in step
	if leader := rosterLeader(backBox); leader != back.DeviceID {
		t.Errorf("device %d leads, the host's player playing in step; want it, %d", leader, back.DeviceID)
	}
	if backBox.last(MessageGroup).Seq != seq {
		t.Errorf("the group changed as the host's player took the lead back: %+v", backBox.last(MessageGroup).Group)
	}
	if line := logLineWith(stage.logs.String(), "why=hostInStep"); !strings.Contains(line, "offGroupMs=280") {
		t.Errorf("the lead's return logged as %q; want how far off the group it was", line)
	}
}

// A guest's player leading carries the film's clock and nothing else: its state places the group,
// while the commands its link withholds are refused it as before (D372 §4).
func TestHub_AGuestsLeadingPlayerCarriesTheClockOnly(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	guest := stage.guests[0]
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	watchAttachment, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.clock.Advance(5 * time.Second)
	stage.report(t, guest, 3_000, true, false)
	if at := stage.groupPositionMs(stage.opened.SessionID); at != 3_020 {
		t.Errorf("the group is at %d ms; want 3.02 s, where the guest's leading player is", at)
	}
	for _, command := range []CommandKind{CommandPause, CommandSeek, CommandStop, CommandChangeItem} {
		box := &inbox{}
		attachment, err := stage.hub.Attach(t.Context(),
			Inbound{Credential: stage.guestCredential(t, guest), Role: RolePanel, CanSetRate: false},
			nil, testTuning, box.send)
		if err != nil {
			t.Fatal(err)
		}
		stage.command(t, attachment, command, 8)
		if refused := box.last(MessageError); refused.ErrorCode() != codeForbidden {
			t.Errorf("the leading guest's %s: %+v; want refused, forbidden", command, refused)
		}
	}
	if group := stage.pongGroup(t, watchAttachment, watchBox); group.State != GroupPlaying || group.FileID != 7 {
		t.Errorf("the group after the guest's refused commands: %+v; want film 7 playing on", group)
	}
}

// logLineWith is the first line logged that holds fragment, or "".
func logLineWith(logged, fragment string) string {
	for line := range strings.Lines(logged) {
		if strings.Contains(line, fragment) {
			return line
		}
	}
	return ""
}

// guestCredential is a credential of the guest whose device attachment is, for another device.
func (stage sessionStage) guestCredential(t *testing.T, attachment Attachment) string {
	t.Helper()
	stage.hub.mutex.Lock()
	defer stage.hub.mutex.Unlock()
	made := madeCredential{credential: fmt.Sprintf("another-%d", attachment.DeviceID)}
	stage.hub.sessions[attachment.SessionID].members[attachment.MemberID].addCredential(made)
	return made.credential
}

// A leader whose page its browser hides, or whose connection goes silent, is gone, and the lead
// passes at once; a leader's stall, within its grace, is not (D372 §5, D373 §2). A device whose page
// is hidden, or that plays nothing, cannot lead (§6).
func TestHub_ALeaderHiddenOrSilentIsGoneAndAStalledOneIsNot(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 3)
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	watchAttachment, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	first, second, third := stage.guests[0], stage.guests[1], stage.guests[2]
	stage.report(t, first, stage.groupPositionMs(stage.opened.SessionID), true, true)
	if leader := rosterLeader(watchBox); leader != first.DeviceID {
		t.Errorf("device %d leads as the leader stalls; want the stalled leader still, %d", leader, first.DeviceID)
	}
	if group := stage.pongGroup(t, watchAttachment, watchBox); group.State != GroupPlaying {
		t.Errorf("the group as its leader stalls: %+v; want Playing on, waiting for no one's stall (D373)", group)
	}
	stage.hide(t, second, true)
	stage.hide(t, first, true)
	if leader := rosterLeader(watchBox); leader != third.DeviceID {
		t.Errorf("device %d leads, the leader's page hidden and the next's too; want %d", leader, third.DeviceID)
	}
	if line := logLineWith(stage.logs.String(), "goneBecause=hidden"); !strings.Contains(line,
		fmt.Sprintf("leaderDeviceId=%d", third.DeviceID)) {
		t.Errorf("the hidden leader's passing logged as %q", line)
	}
	stage.hide(t, second, false)
	stage.hub.Detach(t.Context(), third, GoneSilent)
	if leader := rosterLeader(watchBox); leader != second.DeviceID {
		t.Errorf("device %d leads, the leader silent; want the one shown again, %d", leader, second.DeviceID)
	}
	if line := logLineWith(stage.logs.String(), "goneBecause=silent"); line == "" {
		t.Error("no log line says the leader went silent")
	}
}

// stall says attachment's player stalls where the group is now, playing but unable to play on, as a
// stalled player tells its state each second.
func (stage sessionStage) stall(t *testing.T, attachment Attachment) {
	t.Helper()
	stage.report(t, attachment, stage.groupPositionMs(attachment.SessionID), true, true)
}

// No one's stall holds a Watch Together group (D373 §1): a leader stalled past stalledLeaderGrace is
// gone for the lead, which passes down the line, the host's player to the longest-present guest's
// still playing, a stalled one passed over, and the group plays on throughout, telling no one; the
// log says the lead passed for a stall and how long it lasted, and that the group played on through
// it (§2). A follower's stall moves nothing.
func TestHub_ALeaderStalledPastItsGracePassesTheLeadAndTheGroupPlaysOn(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 2)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stalledGuest, playingGuest := stage.guests[0], stage.guests[1]
	seq := stage.hostBox.last(MessageGroup).Seq
	stage.clock.Advance(10 * time.Second)
	stage.stall(t, stalledGuest)
	stage.stall(t, stage.host)
	for elapsed := time.Second; elapsed < stalledLeaderGrace; elapsed += time.Second {
		stage.clock.Advance(time.Second)
		stage.stall(t, stage.host)
		if leader := rosterLeader(watchBox); leader != stage.host.DeviceID {
			t.Fatalf("device %d leads, the host's player stalled %s, within its grace; want the host's still",
				leader, elapsed)
		}
	}
	stage.clock.Advance(time.Second)
	stage.stall(t, stage.host)
	if leader := rosterLeader(watchBox); leader != playingGuest.DeviceID {
		t.Errorf("device %d leads, the host's player stalled past its grace; want %d, the guest's that plays, "+
			"the more senior guest's stalled too", leader, playingGuest.DeviceID)
	}
	group := stage.pongGroup(t, stage.host, stage.hostBox)
	if group.State != GroupPlaying || group.PositionMs != 15_000 || stage.hostBox.last(MessageGroup).Seq != seq {
		t.Errorf("the group, 3 s into its leader's stall: %+v (seq %d, was %d); want Playing on at 15 s, untold",
			group, stage.hostBox.last(MessageGroup).Seq, seq)
	}
	if line := logLineWith(stage.logs.String(), "goneBecause=stalled"); !strings.Contains(line,
		"why=leaderGone") || !strings.Contains(line, "goneLeaderWasHost=true stalledMs=3000") {
		t.Errorf("the stalled leader's passing logged as %q; want why, whose and how long", line)
	}
	stage.report(t, stalledGuest, 15_000, true, false)
	if line := testutil.LineWith(t, stage.logs.String(), eventStallNotWaitedFor); !strings.Contains(line,
		fmt.Sprintf("memberDeviceId=%d logEvent=stallNotWaitedFor isLeader=false stalledMs=3000",
			stalledGuest.DeviceID)) {
		t.Errorf("the guest's stall logged as %q; want who stalled, and for how long, the group playing on", line)
	}
}

// switchSound says attachment's player buffers where its group is, refilling after a seek it made to
// switch its sound (Inbound.IsSwitchingSound, D906).
func (stage sessionStage) switchSound(t *testing.T, attachment Attachment) {
	t.Helper()
	stage.hub.Handle(t.Context(), attachment, Inbound{
		Type: MessageState, PositionMs: stage.groupPositionMs(attachment.SessionID), IsPlaying: true,
		IsBuffering: true, IsSwitchingSound: true, RTTMs: 40, FileID: stage.filmOn(attachment.SessionID),
	})
}

// A leader refilling after its own seek for a sound switch keeps the lead and its run past
// stalledLeaderGrace, the group playing on (D906): a Chromecast switched again and again handed its
// lead to a guest's device (the owner's cast, staging, 2026-12-31). Past soundSwitchGrace the switch
// hung, and the lead passes as for a stall, the log saying it was a sound switch's; and a switch's
// refill that goes on saying it buffers for nothing more is a stall, its grace stalledLeaderGrace.
func TestHub_ASoundSwitchsRefillKeepsTheLeadUntilItsOwnGrace(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	guest := stage.guests[0]
	stage.clock.Advance(10 * time.Second)
	stage.switchSound(t, stage.host)
	for elapsed := time.Second; elapsed < soundSwitchGrace; elapsed += time.Second {
		stage.clock.Advance(time.Second)
		stage.switchSound(t, stage.host)
		stage.report(t, guest, stage.groupPositionMs(stage.opened.SessionID), true, false)
		if leader := rosterLeader(watchBox); leader != stage.host.DeviceID {
			t.Fatalf("device %d leads, the host's player refilling for a sound switch %s; want the host's still",
				leader, elapsed)
		}
	}
	if strings.Contains(stage.logs.String(), "why=stalled") {
		t.Errorf("a run ended within a sound switch's grace: %q", logLineWith(stage.logs.String(), "why=stalled"))
	}
	stage.clock.Advance(time.Second)
	stage.switchSound(t, stage.host)
	if leader := rosterLeader(watchBox); leader != guest.DeviceID {
		t.Errorf("device %d leads, the host's sound switch refilling past its grace; want %d, the guest's",
			leader, guest.DeviceID)
	}
	if line := logLineWith(stage.logs.String(), "goneBecause=stalled"); !strings.Contains(line,
		"stalledMs=10000") || !strings.Contains(line, "forSoundSwitch=true") {
		t.Errorf("the hung sound switch's passing logged as %q; want how long, and that it was a sound switch's", line)
	}

	guestsRunEnded := func() bool {
		for line := range strings.Lines(stage.logs.String()) {
			if strings.Contains(line, fmt.Sprintf("memberDeviceId=%d logEvent=%s why=stalled", guest.DeviceID,
				eventRunEnded)) {
				return true
			}
		}
		return false
	}
	stage.clock.Advance(time.Second)
	stage.report(t, stage.host, stage.groupPositionMs(stage.opened.SessionID), true, false) // plays again
	// The guest's own switch, which a plain stall then continues.
	stage.switchSound(t, guest)
	stage.clock.Advance(time.Second)
	stage.stall(t, guest)
	stage.clock.Advance(stalledLeaderGrace - time.Second - time.Millisecond)
	stage.stall(t, guest)
	if guestsRunEnded() {
		t.Fatalf("the guest's run ended within %s of its switch gone on as a stall", stalledLeaderGrace)
	}
	stage.clock.Advance(time.Millisecond)
	stage.stall(t, guest)
	if !guestsRunEnded() {
		t.Errorf("the guest's switch gone on as a stall for %s kept its run; want it ended at stalledLeaderGrace",
			stalledLeaderGrace)
	}
}

// A leader's stall shorter than stalledLeaderGrace, as a quality switch's, keeps the lead, so the
// lead is not handed back and forth; the group plays on through it (D373 §2), and the leader playing
// again behind it catches up to it, the group never stepping back for the stall, and leads from where
// it caught up; the log says it catches up, how far behind, its catch-up's move, and once in step
// (D374).
func TestHub_ALeadersStallWithinItsGraceKeepsTheLead(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.clock.Advance(10 * time.Second)
	stage.stall(t, stage.host)
	stage.clock.Advance(stalledLeaderGrace - time.Millisecond)
	stage.stall(t, stage.guests[0]) // a follower's state, as the grace nearly ends
	seq := stage.hostBox.last(MessageGroup).Seq
	stage.report(t, stage.host, 11_000, true, false) // plays again where it stalled
	if leader := rosterLeader(watchBox); leader != stage.host.DeviceID {
		t.Errorf("device %d leads, the host's player stalled just under its grace; want the host's still", leader)
	}
	if last := stage.hostBox.last(MessageGroup); last.Group.State != GroupPlaying || last.Seq != seq {
		t.Errorf("the group through its leader's short stall: %+v; want Playing, untold", last.Group)
	}
	if at := stage.groupPositionMs(stage.opened.SessionID); at != 13_999 {
		t.Errorf("the group is at %d ms as its leader plays again at 11 s; want 13.999 s, playing on, "+
			"not stepped back to the leader (D374)", at)
	}
	if line := testutil.LineWith(t, stage.logs.String(), eventStallNotWaitedFor); !strings.Contains(line,
		"isLeader=true stalledMs=2999 positionMs=11000 catchesUp=true behindGroupMs=2979") {
		t.Errorf("the leader's stall logged as %q; want it catching up, 2.979 s behind", line)
	}
	stage.hub.Handle(t.Context(), stage.host, Inbound{Type: MessageNote, Note: &PlayerNote{
		Kind: NoteSought, PositionMs: 11_000, ToMs: 14_500, Why: "catchUp",
	}})
	if line := testutil.LineWith(t, stage.logs.String(), eventFollowerCaughtUp); !strings.Contains(line,
		"isLeaderCatchingUp=true") {
		t.Errorf("the leader's catch-up seek logged as %q; want it said, the leader catching up", line)
	}
	stage.report(t, stage.host, 14_000, false, false) // waiting ahead, paused, for the group
	if at := stage.groupPositionMs(stage.opened.SessionID); at != 13_999 ||
		stage.hostBox.last(MessageGroup).Seq != seq {
		t.Errorf("the leader waits ahead for its group: the group at %d ms, %+v; want it playing on, untold",
			at, stage.hostBox.last(MessageGroup).Group)
	}
	stage.clock.Advance(time.Millisecond)
	stage.report(t, stage.host, 14_100, true, false) // in step
	if at := stage.groupPositionMs(stage.opened.SessionID); at != 14_120 {
		t.Errorf("the group is at %d ms as its leader plays in step at 14.1 s; want 14.12 s, the leader's", at)
	}
	if line := testutil.LineWith(t, stage.logs.String(), eventLeaderCaughtUp); !strings.Contains(line,
		"offGroupMs=120 catchingUpMs=1") {
		t.Errorf("the leader's catch-up logged as %q; want how far off and after how long", line)
	}
	stage.clock.Advance(time.Hour)
	stage.ready(t, stage.guests[0], false)
	if leader := rosterLeader(watchBox); leader != stage.host.DeviceID {
		t.Errorf("device %d leads, the host's player's stall over; want the host's still", leader)
	}
}

// rosterCatchingUp is whether the last roster box was told holds the device catching up, the leader,
// to its group after its stall (DeviceView.IsCatchingUp, D908 §2).
func rosterCatchingUp(box *inbox, deviceID int64) bool {
	for _, each := range box.last(MessageRoster).Roster {
		for _, attached := range each.Devices {
			if attached.ID == deviceID {
				return attached.IsCatchingUp
			}
		}
	}
	return false
}

// catchingUpAfterItsStall is withGuests' host's player, the leader, playing again 3 s behind its
// group after a stall within its grace, the group played on through it: caught up by the core's word
// only once in step (D374).
func catchingUpAfterItsStall(t *testing.T) guestsStage {
	t.Helper()
	stage := withGuests(t, 1)
	stage.clock.Advance(10 * time.Second)
	stage.stall(t, stage.host)
	stage.clock.Advance(stalledLeaderGrace - time.Millisecond)
	stage.report(t, stage.host, 11_000, true, false)
	if !rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Fatal("the leader's page was not told the core holds it catching up, its player playing again 3 s " +
			"behind its group after its stall; want isCatchingUp (D908 §2)")
	}
	return stage
}

// The core alone judges when a leader's catch-up after its stall is over, and tells the leader's
// page (D908 §1, §2): from the stall's end, the leader behind the group, its roster device says it
// catches up, the others' never, and still as it waits ahead, paused, for the group; once the core's
// inStep says it is in step, it says so no longer.
func TestHub_TheLeadersPageIsToldItCatchesUpUntilTheCoreHoldsItInStep(t *testing.T) {
	t.Parallel()
	stage := catchingUpAfterItsStall(t)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	if !rosterCatchingUp(watchBox, stage.host.DeviceID) || rosterCatchingUp(watchBox, stage.guests[0].DeviceID) {
		t.Error("the roster says a follower catches up, or not the leader; want the leader alone to")
	}
	stage.report(t, stage.host, 14_000, false, false) // waiting ahead, paused, for the group
	if !rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the leader waiting ahead of its group is told it caught up; want it still catching up: " +
			"the core's inStep has not said so")
	}
	stage.clock.Advance(time.Millisecond)
	stage.report(t, stage.host, 14_100, true, false) // in step
	if rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the leader in step with its group is still told it catches up; want it told it leads")
	}
	if rosterCatchingUp(watchBox, stage.host.DeviceID) {
		t.Error("the host's panel is still told the leader catches up, the leader in step")
	}
}

// A change of the group ends a leader's catch-up at both ends (D374, D908 §4): a seek or a pause
// tells the leader's page it no longer catches up.
func TestHub_AChangeOfTheGroupTellsTheLeadersPageItsCatchUpIsOver(t *testing.T) {
	t.Parallel()
	for _, command := range []CommandKind{CommandSeek, CommandPause} {
		t.Run(string(command), func(t *testing.T) {
			t.Parallel()
			stage := catchingUpAfterItsStall(t)
			stage.hub.Handle(t.Context(), stage.host, Inbound{
				Type: MessageCommand, Command: command, PositionMs: 600_000,
				BasedOnSeq: stage.hostBox.last(MessageGroup).Seq,
			})
			if group := stage.hostBox.last(MessageGroup).Group; group.Event != EventSeeked &&
				group.Event != EventPaused {
				t.Fatalf("the group after the host's %s: %+v; want it changed", command, group)
			}
			if rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
				t.Errorf("the leader's page is still told it catches up after the host's %s; want it over", command)
			}
		})
	}
}

// A leader catching up that is no longer the leader is told it catches up no longer: the lead passed
// from its stall past its grace, and the one it passed to never is (D908 §2).
func TestHub_TheLeadPassingTellsTheCatchingUpLeadersPageItIsOver(t *testing.T) {
	t.Parallel()
	stage := catchingUpAfterItsStall(t)
	stage.clock.Advance(time.Second)
	stage.stall(t, stage.host)
	stage.clock.Advance(stalledLeaderGrace)
	stage.stall(t, stage.host)
	if leader := rosterLeader(stage.hostBox); leader != stage.guests[0].DeviceID {
		t.Fatalf("device %d leads, the host's player stalled past its grace; want the guest's, %d",
			leader, stage.guests[0].DeviceID)
	}
	if rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the former leader's page is still told it catches up, the lead passed on; want it over")
	}
	if rosterCatchingUp(stage.hostBox, stage.guests[0].DeviceID) {
		t.Error("the new leader is told it catches up; want it leading")
	}
}

// Starting still waits (D373 §4): a host's seek stands the group for its leader, however long the
// leader loads the new place, and hands on no lead; the group plays as the leader plays.
func TestHub_AHostsSeekStillWaitsForItsLeaderAndPassesNoLead(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 2)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.clock.Advance(10 * time.Second)
	loading := stage.guests[0]
	stage.stall(t, loading) // stalled as the host seeks, and loading the new place after
	stage.hub.Handle(t.Context(), stage.host, Inbound{
		Type: MessageCommand, Command: CommandSeek, PositionMs: 600_000,
		BasedOnSeq: stage.hostBox.last(MessageGroup).Seq,
	})
	stage.ready(t, stage.guests[1], false)
	for range 10 {
		stage.clock.Advance(time.Second)
		stage.report(t, stage.host, 600_000, true, true)
	}
	if group := stage.hostBox.last(MessageGroup).Group; group.State != GroupWaiting || group.Event != EventSeeked {
		t.Errorf("the group 10 s after the host's seek, its leader loading: %+v; want Waiting for it", group)
	}
	if leader := rosterLeader(watchBox); leader != stage.host.DeviceID {
		t.Errorf("device %d leads as the host's player loads its seek; want the host's", leader)
	}
	stage.report(t, stage.host, 600_000, true, false)
	if group := stage.hostBox.last(MessageGroup).Group; group.State != GroupPlaying || group.Event != EventLeaderPlays {
		t.Errorf("the group as its leader plays: %+v; want Playing, the leader playing", group)
	}
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	stage.clock.Advance(time.Second)
	stage.report(t, loading, 600_000, true, true)
	if leader := rosterLeader(watchBox); leader != loading.DeviceID {
		t.Errorf("device %d leads, the senior guest's player loading 1 s into the group's playing; want it, %d: "+
			"its loading before the group played is the seek's, not a stall", leader, loading.DeviceID)
	}
}

// The host's player stalled past its grace hands the lead to a guest's, catches up as a follower,
// and takes the lead back once it plays in step (D373 §3); a guest's stalled former leader just
// follows.
func TestHub_TheHostsStalledPlayerTakesTheLeadBackInStepAndAGuestsFollows(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 2)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.clock.Advance(10 * time.Second)
	stage.stall(t, stage.host)
	stage.clock.Advance(stalledLeaderGrace)
	stage.stall(t, stage.host)
	if leader := rosterLeader(watchBox); leader != stage.guests[0].DeviceID {
		t.Fatalf("device %d leads, the host's player stalled past its grace; want the senior guest's, %d",
			leader, stage.guests[0].DeviceID)
	}
	stage.report(t, stage.host, 10_000, true, false) // plays again, 3 s behind
	if leader := rosterLeader(watchBox); leader != stage.guests[0].DeviceID {
		t.Errorf("device %d leads, the host's player playing 3 s behind; want it to follow until in step", leader)
	}
	at := stage.groupPositionMs(stage.opened.SessionID)
	stage.report(t, stage.host, at, true, false)
	if leader := rosterLeader(watchBox); leader != stage.host.DeviceID {
		t.Errorf("device %d leads, the host's player caught up in step; want it back, %d", leader, stage.host.DeviceID)
	}
	if !strings.Contains(stage.logs.String(), "why=hostInStep") {
		t.Error("no log line says the host's player took the lead back in step")
	}

	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	guest := stage.guests[0]
	stage.stall(t, guest)
	stage.clock.Advance(stalledLeaderGrace)
	stage.stall(t, guest)
	if leader := rosterLeader(watchBox); leader != stage.guests[1].DeviceID {
		t.Fatalf("device %d leads, the guest's leader stalled past its grace; want the other guest's, %d",
			leader, stage.guests[1].DeviceID)
	}
	stage.report(t, guest, stage.groupPositionMs(stage.opened.SessionID), true, false)
	if leader := rosterLeader(watchBox); leader != stage.guests[1].DeviceID {
		t.Errorf("device %d leads, the stalled guest's player in step again; want it to follow", leader)
	}
}

// With everyone gone, no player left who can lead, a Watch Together group pauses where it stands,
// and the session ends by its idle end as before (D372 §7, D346); a cast at home, its receiver gone,
// is held so too, to play on at its return (D841 §2).
func TestHub_WithEveryoneGoneTheGroupPausesWhereItStandsThenEndsIdle(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	_, watchBox := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.clock.Advance(4 * time.Second)
	at := stage.groupPositionMs(stage.opened.SessionID)
	stage.hide(t, stage.guests[0], true)
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	group := watchBox.last(MessageGroup).Group
	if group.State != GroupPaused || group.Event != EventEveryoneLeft || group.PositionMs != at {
		t.Errorf("the group as everyone went: %+v; want Paused where it stood, %d ms, everyone gone", group, at)
	}
	stage.clock.Advance(StartingIdleEnd)
	if ended := stage.hub.EndStale(t.Context(), Lifetimes{Idle: StartingIdleEnd}); len(ended) != 1 {
		t.Errorf("everyone gone for the idle end: EndStale ended %v; want the session", ended)
	}

	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", castingFrom(stage.owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	receiver, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	_, remoteBox := stage.attach(t, cast.SenderCredential, RolePanel)
	stage.command(t, receiver, CommandChangeItem, 12)
	stage.report(t, receiver, 0, true, false)
	stage.hub.Detach(t.Context(), receiver, GoneClosed)
	if group := remoteBox.last(MessageGroup).Group; group.State != GroupPaused || !group.IsHeldPlaying {
		t.Errorf("a cast as its receiver went: %+v; want held Paused, to play on at its return (D841 §2)", group)
	}
}

// A guest's leading player that undoes its person's move their link withholds says so, and the
// server logs it as a note it knows (D372 §4).
func TestHub_LogsALeadingGuestsUndoneMove(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	stage.hub.Detach(t.Context(), stage.host, GoneClosed)
	guestBox := &inbox{}
	guest, err := stage.hub.Attach(t.Context(),
		Inbound{Credential: stage.guestCredential(t, stage.guests[0]), Role: RoleVideo, CanSetRate: true},
		nil, testTuning, guestBox.send)
	if err != nil {
		t.Fatal(err)
	}
	stage.hub.Handle(t.Context(), guest, Inbound{Type: MessageNote, Note: &PlayerNote{
		Kind: NoteSought, PositionMs: 600_000, ToMs: 60_000, Why: "undone",
	}})
	if refused := guestBox.count(MessageError); refused != 0 {
		t.Errorf("the undone move's note was refused %d times; want it logged", refused)
	}
	if line := logLineWith(stage.logs.String(), "why=undone"); line == "" {
		t.Errorf("no log line says the move was undone:\n%s", stage.logs)
	}
}

// A cast is a session of one, which holds no one up: its group stands where its receiver stalls,
// however long, and plays from where the receiver plays again. No one's stall holds a Watch
// Together group (D373 §1); a cast's receiver is its only player.
func TestCast_AReceiversStallStandsItsGroupForIt(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	cast, err := stage.hub.OpenCast(t.Context(), stage.owner, "", castingFrom(stage.owner), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	receiver, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	_, remoteBox := stage.attach(t, cast.SenderCredential, RolePanel)
	stage.command(t, receiver, CommandChangeItem, 12)
	stage.report(t, receiver, 0, true, false)
	stage.clock.Advance(10 * time.Second)
	stage.report(t, receiver, 9_000, true, true)
	stage.clock.Advance(2 * stalledLeaderGrace)
	stage.report(t, receiver, 9_000, true, true)
	if group := remoteBox.last(MessageGroup).Group; group.State != GroupWaiting || group.Event != EventWaitingFor ||
		group.PositionMs != 9_000 {
		t.Errorf("the cast's receiver stalled at 9 s: %+v; want its group Waiting there for it", group)
	}
	stage.report(t, receiver, 9_000, true, false)
	if group := remoteBox.last(MessageGroup).Group; group.State != GroupPlaying || group.Event != EventLeaderPlays {
		t.Errorf("the cast's receiver plays again: %+v; want its group Playing from there", group)
	}
}

// driftTuning is the settings' starting drift numbers, the seek-only and the receiver's among them,
// where testTuning leaves drift of 500 ms alone and names no receiver's (D911 §2).
var driftTuning = Tuning{
	LeaveDriftUpToMs: 150, NudgeMostPercent: 10, SeekDriftBeyondMs: 3000, SeekOnlyLeaveDriftUpToMs: 400,
	ReceiverLeaveDriftUpToMs: 2000, CatchUpBufferPercent: 80,
}

// tuned is the session's drift numbers as driftTuning says them, brought by the host's panel
// attaching with them last.
func (stage sessionStage) tuned(t *testing.T) {
	t.Helper()
	if _, err := stage.hub.Attach(t.Context(), Inbound{Credential: stage.opened.MembershipCredential, Role: RolePanel},
		nil, driftTuning, (&inbox{}).send); err != nil {
		t.Fatal(err)
	}
}

// reportOff is attachment's state, playing offMs behind its group as the core places it, its round
// trip 40 ms, its page saying it leaves leavesMs of drift alone; 0 says none (D911 §1).
func (stage sessionStage) reportOff(t *testing.T, attachment Attachment, offMs, leavesMs int64) {
	t.Helper()
	stage.hub.Handle(t.Context(), attachment, Inbound{
		Type: MessageState, PositionMs: stage.groupPositionMs(attachment.SessionID) - offMs - 20, IsPlaying: true,
		RTTMs: 40, LeavesDriftUpToMs: leavesMs, FileID: stage.filmOn(attachment.SessionID),
	})
}

// A leader catching up after its stall whose page corrects by seeks alone, and so leaves 400 ms of
// drift alone, is judged in step 250 ms off its group by what its page says, and told its catch-up
// is over; one that says nothing is held within the drift a follower leaves alone (D911 §2).
func TestHub_ASeekOnlyLeaderIsInStepWithinTheDriftItsPageLeavesAlone(t *testing.T) {
	t.Parallel()
	stage := catchingUpAfterItsStall(t)
	stage.tuned(t)
	stage.reportOff(t, stage.host, 250, 0)
	if !rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the leader 250 ms off, its page saying no drift it leaves alone, is told it caught up; want " +
			"it held within the 150 ms a follower leaves alone")
	}
	stage.reportOff(t, stage.host, 250, 400)
	if rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the seek-only leader 250 ms off, its page leaving 400 ms alone, is still told it catches up; " +
			"want it told it leads: its page corrects nothing within 400 ms, and would follow for good")
	}
}

// A host's player that corrects by seeks alone, following a guest's since its stall, takes the lead
// back within the drift its page leaves alone (D372 §3, D911 §2).
func TestHub_TheHostsSeekOnlyPlayerTakesTheLeadBackWithinItsDrift(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	stage.clock.Advance(10 * time.Second)
	stage.stall(t, stage.host)
	stage.clock.Advance(stalledLeaderGrace)
	stage.stall(t, stage.host)
	if leader := rosterLeader(stage.hostBox); leader != stage.guests[0].DeviceID {
		t.Fatalf("device %d leads, the host's player stalled past its grace; want the guest's, %d",
			leader, stage.guests[0].DeviceID)
	}
	stage.tuned(t)
	stage.reportOff(t, stage.host, 250, 0)
	if leader := rosterLeader(stage.hostBox); leader != stage.guests[0].DeviceID {
		t.Errorf("device %d leads, the host's player 250 ms off saying no drift it leaves alone; want the "+
			"guest's still", leader)
	}
	stage.reportOff(t, stage.host, 250, 400)
	if leader := rosterLeader(stage.hostBox); leader != stage.host.DeviceID {
		t.Errorf("device %d leads, the host's seek-only player 250 ms off, its page leaving 400 ms alone; "+
			"want the host's back, %d", leader, stage.host.DeviceID)
	}
}

// A leader whose film plays on an AirPlay receiver, its page leaving the receiver's drift alone, is
// judged in step within it (D522 §2, D911 §2).
func TestHub_AReceiversLeaderIsInStepWithinTheReceiversDrift(t *testing.T) {
	t.Parallel()
	stage := catchingUpAfterItsStall(t)
	stage.tuned(t)
	stage.reportOff(t, stage.host, 1500, 2000)
	if rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the receiver's leader 1.5 s off, its page leaving 2 s alone, is still told it catches up; " +
			"want it told it leads")
	}
}

// A page's word of the drift it leaves alone counts for no more than a receiver's: one saying more is
// held to the receiver's drift (D911 §2).
func TestHub_ADeviceSayingMoreThanTheReceiversDriftIsHeldToIt(t *testing.T) {
	t.Parallel()
	stage := catchingUpAfterItsStall(t)
	stage.tuned(t)
	stage.reportOff(t, stage.host, 2500, 5000)
	if !rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the leader 2.5 s off, its page saying it leaves 5 s alone, is told it caught up; want it " +
			"held to the receiver's 2 s")
	}
	stage.reportOff(t, stage.host, 1900, 5000)
	if rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the leader 1.9 s off, its page saying it leaves 5 s alone, is still told it catches up; " +
			"want it held to the receiver's 2 s, and in step within it")
	}
}

// A leader is judged in step within the drift left alone and the half of its round trip by which the
// core estimates where it is (estimatedPart, D911 §2): 160 ms off, its round trip 40 ms, it is; 180
// ms off it is not.
func TestHub_ALeaderPastItsDriftByItsRoundTripIsInStep(t *testing.T) {
	t.Parallel()
	stage := catchingUpAfterItsStall(t)
	stage.tuned(t)
	stage.reportOff(t, stage.host, 180, 0)
	if !rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the leader 180 ms off, past the 150 ms left alone and its 20 ms half round trip, is told it " +
			"caught up; want it still catching up")
	}
	stage.reportOff(t, stage.host, 160, 0)
	if rosterCatchingUp(stage.hostBox, stage.host.DeviceID) {
		t.Error("the leader 160 ms off, within the 150 ms left alone and its 20 ms half round trip, is still " +
			"told it catches up; want it told it leads")
	}
}
