// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"testing"
	"time"
)

// presenceOf is what the last roster box was told says of memberID: when their connection was lost,
// and whether each of their devices is a castee, by id.
func presenceOf(t *testing.T, box *inbox, memberID int64) (int64, map[int64]bool) {
	t.Helper()
	for _, each := range box.last(MessageRoster).Roster {
		if each.ID == memberID {
			castees := map[int64]bool{}
			for _, attached := range each.Devices {
				castees[attached.ID] = attached.IsCastee
			}
			return each.LostAtMs, castees
		}
	}
	t.Fatalf("the roster has no member %d", memberID)
	return 0, nil
}

// A guest whose own device's connection ends without their leaving is lost from that moment, their
// place kept, until a device of their own is back; a TV they cast to playing on keeps nothing of
// their presence, and its coming and going changes none of it (D867 §1, §12).
func TestHub_APersonIsLostWhenTheLastDeviceOfTheirOwnGoesAndACasteeNeverCounts(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	_, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	friend := Person{UserID: 2, Name: "friend"}
	made, err := stage.hub.AddLink(t.Context(), stage.opened.SessionID, stage.owner.UserID, "a friend", testOrigin)
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(t.Context(), made.Secret, "friend", joiningFrom(friend), Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	phone, _ := stage.attach(t, joined.MembershipCredential, RoleBoth)
	cast, err := stage.hub.OpenCast(t.Context(), friend, joined.MembershipCredential, castingFrom(friend), 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	castee, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	if lostAt, castees := presenceOf(t, hostBox, joined.MemberID); lostAt != 0 ||
		castees[phone.DeviceID] || !castees[castee.DeviceID] {
		t.Fatalf("phone and TV attached: lost at %d, castees %v; want not lost, the TV alone a castee", lostAt, castees)
	}
	stage.clock.Advance(time.Minute)
	stage.hub.Detach(t.Context(), phone, GoneSilent)
	want := stage.clock.Now().UnixMilli()
	if lostAt, _ := presenceOf(t, hostBox, joined.MemberID); lostAt != want {
		t.Fatalf("the phone gone silent, the TV playing on: lost at %d; want %d, the moment it went", lostAt, want)
	}
	stage.clock.Advance(time.Minute)
	stage.hub.Detach(t.Context(), castee, GoneClosed)
	again, _ := stage.attach(t, cast.ReceiverCredential, RoleVideo)
	if lostAt, _ := presenceOf(t, hostBox, joined.MemberID); lostAt != want {
		t.Errorf("the TV gone and back: lost at %d; want %d still, a castee changing nothing", lostAt, want)
	}
	stage.attach(t, joined.MembershipCredential, RoleBoth)
	if lostAt, castees := presenceOf(t, hostBox, joined.MemberID); lostAt != 0 || !castees[again.DeviceID] {
		t.Errorf("the phone back: lost at %d, castees %v; want not lost", lostAt, castees)
	}
}

// A person no device of whose has attached yet is not lost, nor is one with a device of their own
// still attached beside the one gone: lost is the last of their own going (D867 §1).
func TestHub_APersonWithADeviceOfTheirOwnBesideTheOneGoneIsNotLost(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	_, hostBox := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	guest := stage.join(t)
	if lostAt, _ := presenceOf(t, hostBox, guest.MemberID); lostAt != 0 {
		t.Errorf("a guest joined, no device of theirs attached yet: lost at %d; want not lost", lostAt)
	}
	first, _ := stage.attach(t, guest.MembershipCredential, RoleVideo)
	stage.attach(t, guest.MembershipCredential, RolePanel)
	stage.hub.Detach(t.Context(), first, GoneClosed)
	if lostAt, _ := presenceOf(t, hostBox, guest.MemberID); lostAt != 0 {
		t.Errorf("one of a guest's two devices gone: lost at %d; want not lost", lostAt)
	}
}
