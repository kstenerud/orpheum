// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"strings"
	"testing"
)

// sayRole has attachment say it now fulfils role, as a page's one connection does as a player
// mounts on it or leaves it.
func (stage sessionStage) sayRole(t *testing.T, attachment Attachment, role DeviceRole) {
	t.Helper()
	stage.hub.Handle(t.Context(), attachment, Inbound{Type: MessageRole, Role: role, CanSetRate: role.plays()})
}

// rosterRole is the role the roster box was last sent gives the device deviceID, or "" for none.
func rosterRole(box *inbox, deviceID int64) DeviceRole {
	for _, each := range box.last(MessageRoster).Roster {
		for _, attached := range each.Devices {
			if attached.ID == deviceID {
				return attached.Role
			}
		}
	}
	return ""
}

// A device's role changes in place as it says so, and everyone's roster says the new one, its
// status a player's loading where a film is on.
func TestHub_ADevicesRoleMessageChangesItsRoleInTheRoster(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	page, _ := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.command(t, page, CommandChangeItem, 7)
	_, watchBox := stage.attach(t, stage.join(t).MembershipCredential, RolePanel)
	stage.sayRole(t, page, RoleBoth)
	if role := rosterRole(watchBox, page.DeviceID); role != RoleBoth {
		t.Errorf("the roster gives the page role %q after it said both; want both", role)
	}
	for _, each := range watchBox.last(MessageRoster).Roster {
		for _, attached := range each.Devices {
			if attached.ID == page.DeviceID && attached.Status != StatusLoading {
				t.Errorf("the page come to play shows %q; want %q, as a player attached afresh",
					attached.Status, StatusLoading)
			}
		}
	}
	stage.sayRole(t, page, RolePanel)
	if role := rosterRole(watchBox, page.DeviceID); role != RolePanel {
		t.Errorf("the roster gives the page role %q after it said panel; want panel", role)
	}
}

// A panel that comes to play contends for the lead as a device saying hello in that role would: its
// state with the session's film, which a panel's never is, makes it the leader no one was
// (D374 §1).
func TestHub_APanelBecomingAPlayerContendsForTheLead(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	page, box := stage.attach(t, stage.opened.MembershipCredential, RolePanel)
	stage.command(t, page, CommandChangeItem, 7)
	stage.ready(t, page, false)
	if leader := rosterLeader(box); leader != 0 {
		t.Fatalf("device %d leads with only a panel attached; want none", leader)
	}
	stage.sayRole(t, page, RoleVideo)
	stage.ready(t, page, false)
	if leader := rosterLeader(box); leader != page.DeviceID {
		t.Errorf("device %d leads; want the page come to play, %d", leader, page.DeviceID)
	}
}

// A leader whose page's player leaves it, the page a panel now, hands the lead on at once as a
// leader gone does, the log saying goneBecause=panel (D372 §5).
func TestHub_ALeaderBecomingAPanelPassesTheLeadAsALeavingLeaderDoes(t *testing.T) {
	t.Parallel()
	stage := withGuests(t, 1)
	if leader := rosterLeader(stage.hostBox); leader != stage.host.DeviceID {
		t.Fatalf("device %d leads; want the host's player, %d", leader, stage.host.DeviceID)
	}
	stage.sayRole(t, stage.host, RolePanel)
	if leader := rosterLeader(stage.hostBox); leader != stage.guests[0].DeviceID {
		t.Errorf("device %d leads after the host's player became a panel; want the guest's, %d",
			leader, stage.guests[0].DeviceID)
	}
	if line := logLineWith(stage.logs.String(), "why=leaderGone"); !strings.Contains(line, "goneBecause=panel") {
		t.Errorf("the lead's passing logged as %q; want goneBecause=panel", line)
	}
}

// A role that is none of the device roles is refused, and the device keeps the one it had.
func TestHub_AnUnknownRoleIsRefused(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	page, box := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.sayRole(t, page, "projector")
	if refused := box.last(MessageError); refused.ErrorCode() != codeInvalid {
		t.Errorf("an unknown role was answered %+v; want a refusal %q", refused, codeInvalid)
	}
	stage.hub.Detach(t.Context(), page, GoneClosed)
	again, againBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.sayRole(t, again, "")
	if role := rosterRole(againBox, again.DeviceID); role != RoleVideo {
		t.Errorf("the device's role is %q after an empty one was refused; want video still", role)
	}
}
