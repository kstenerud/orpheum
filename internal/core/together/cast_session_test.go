// SPDX-License-Identifier: AGPL-3.0-or-later

package together

import (
	"testing"
)

// A cast alone is in a session of one whose id is the cast's, as it opens and as it moves out of its
// person's part to play on alone (D555 §7): the live registry hands its receiver that id as the
// session the cast is in (live.Receive.SessionID), so a receiver tells a cast moved by it.
func TestCast_ACastAloneIsInASessionByItsOwnID(t *testing.T) {
	t.Parallel()
	stage := newStage(t)
	opened, err := stage.hub.OpenCast(alone, "")
	if err != nil {
		t.Fatal(err)
	}
	if sessionID, _, isMember := stage.hub.MemberOf(opened.ReceiverCredential); !isMember ||
		sessionID != opened.CastID {
		t.Errorf("a cast alone is in session %d (%v); want its own, %d", sessionID, isMember, opened.CastID)
	}
	friend := Person{UserID: 2, Name: "friend"}
	made, err := stage.hub.AddLink(stage.opened.SessionID, stage.owner.UserID, "a friend", Rights{})
	if err != nil {
		t.Fatal(err)
	}
	joined, err := stage.hub.Join(made.Secret, "friend", &friend, Leaving{})
	if err != nil {
		t.Fatal(err)
	}
	cast, err := stage.hub.OpenCast(friend, joined.MembershipCredential)
	if err != nil {
		t.Fatal(err)
	}
	if err = stage.hub.Leave(joined.MembershipCredential); err != nil {
		t.Fatal(err)
	}
	again, err := stage.hub.CastCredential(cast.CastID, friend.UserID)
	if err != nil {
		t.Fatal(err)
	}
	if sessionID, _, isMember := stage.hub.MemberOf(again); !isMember || sessionID != cast.CastID {
		t.Errorf("a cast moved out to play alone is in session %d (%v); want its own, %d",
			sessionID, isMember, cast.CastID)
	}
}
