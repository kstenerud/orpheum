// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"strings"
	"testing"
)

// A signed-in guest's place moved to another of their devices offers that device the cast the device
// it moved from last said its browser made, ended by the move; a device that said it stopped casting,
// none (D871 §8).
func TestGuestHere_OffersTheCastTheDeviceMovedFromSaidItMade(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name string
		said []*Casting
		want *Casting
	}{
		{
			name: "casting", said: []*Casting{{Kind: CastingGoogleCast, ReceiverName: "the TV"}},
			want: &Casting{Kind: CastingGoogleCast, ReceiverName: "the TV"},
		},
		{name: "stopped", said: []*Casting{{Kind: CastingAirPlay}, nil}, want: nil},
		{name: "never said", said: nil, want: nil},
	} {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			stage := newStage(t)
			partner := Person{UserID: 2, Name: "partner"}
			phone := stage.joinSignedIn(t, &partner)
			phoneDevice, _ := stage.attach(t, phone.MembershipCredential, RoleVideo)
			for _, said := range test.said {
				stage.hub.Handle(t.Context(), phoneDevice, Inbound{Type: MessageCasting, Casting: said})
			}
			moved, _, err := stage.hub.GuestHere(t.Context(),
				HereAsk{Move: MoveHere, SessionID: stage.opened.SessionID, UserID: partner.UserID, DeviceID: 7})
			if err != nil {
				t.Fatal(err)
			}
			if !sameCasting(moved.CastAgain, test.want) {
				t.Errorf("the move offers %+v again; want %+v", moved.CastAgain, test.want)
			}
		})
	}
}

// A host's session moved to another of their devices offers it the AirPlay the device it moved from
// said it made, and the word was logged (D871 §8).
func TestHostHere_OffersTheCastTheDeviceMovedFromSaidItMade(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	laptop, _ := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
	stage.hub.Handle(t.Context(), laptop, Inbound{Type: MessageCasting, Casting: &Casting{Kind: CastingAirPlay}})
	moved, err := stage.hub.HostHere(t.Context(),
		HereAsk{Move: MoveHere, SessionID: stage.opened.SessionID, UserID: stage.owner.UserID})
	if err != nil {
		t.Fatal(err)
	}
	if want := (&Casting{Kind: CastingAirPlay}); !sameCasting(moved.CastAgain, want) {
		t.Errorf("the move offers %+v again; want %+v", moved.CastAgain, want)
	}
	if !strings.Contains(stage.logs.String(), "castingKind=airPlay") {
		t.Error("a device's word on the cast its browser makes was not logged")
	}
}

// A word on a cast no browser makes is refused and changes nothing: a Google Cast device unnamed or
// named past a name's length, AirPlay named, a kind no browser has (D871 §8).
func TestHub_RefusesACastingNoBrowserMakes(t *testing.T) {
	t.Parallel()
	for _, said := range []Casting{
		{Kind: CastingGoogleCast},
		{Kind: CastingGoogleCast, ReceiverName: strings.Repeat("a", maxCastingNameRunes+1)},
		{Kind: CastingAirPlay, ReceiverName: "the TV"},
		{Kind: "miracast", ReceiverName: "the TV"},
	} {
		stage := newStage(t)
		laptop, box := stage.attach(t, stage.opened.MembershipCredential, RoleVideo)
		stage.hub.Handle(t.Context(), laptop, Inbound{Type: MessageCasting, Casting: &said})
		if box.count(MessageError) != 1 {
			t.Errorf("%+v: refused %d times; want once", said, box.count(MessageError))
		}
		moved, err := stage.hub.HostHere(t.Context(),
			HereAsk{Move: MoveHere, SessionID: stage.opened.SessionID, UserID: stage.owner.UserID})
		if err != nil {
			t.Fatal(err)
		}
		if moved.CastAgain != nil {
			t.Errorf("%+v: the move offers %+v again; want none", said, moved.CastAgain)
		}
	}
}

// sameCasting is whether two words on a cast say the same, none alike.
func sameCasting(got, want *Casting) bool {
	if got == nil || want == nil {
		return got == want
	}
	return *got == *want
}

// A move whose cast follows offers no cast again: a seat lends one cast at a time (D871 §4), and a
// Google Cast cast to Orpheum's receiver, the one the device's browser said it made, goes on from the
// device moved to (D871 §6); one that cannot follow is offered again (§8).
func TestHostHere_OffersNoCastAgainWhereTheCastFollowed(t *testing.T) {
	t.Parallel()
	saysGoogleCast := func(stage movedHere, following []int64) []int64 {
		said := &Casting{Kind: CastingGoogleCast, ReceiverName: "the TV"}
		stage.hub.Handle(t.Context(), stage.player, Inbound{Type: MessageCasting, Casting: said})
		return following
	}
	followed := hostHereOnThePhone(t, func(stage movedHere) []int64 {
		return saysGoogleCast(stage, []int64{stage.opening.CastID})
	})
	if followed.hosted.CastAgain != nil {
		t.Errorf("the move whose cast followed offers %+v again; want none", followed.hosted.CastAgain)
	}
	ended := hostHereOnThePhone(t, func(stage movedHere) []int64 { return saysGoogleCast(stage, nil) })
	if want := (&Casting{Kind: CastingGoogleCast, ReceiverName: "the TV"}); !sameCasting(ended.hosted.CastAgain, want) {
		t.Errorf("the move whose cast ended offers %+v again; want %+v", ended.hosted.CastAgain, want)
	}
}
