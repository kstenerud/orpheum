// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"slices"

	"github.com/kstenerud/orpheum/internal/core/auth"
)

// MyTogetherBody is one session the person is in, where it is, and, for one they joined whose part is
// on no device, a credential for the device that asked.
type MyTogetherBody struct {
	SessionID            int64  `json:"sessionId"`
	MemberID             int64  `json:"memberId"`
	IsHost               bool   `json:"isHost"`
	MembershipCredential string `doc:"This device's credential for a session you joined whose part is on none of your devices; none while it is on one, nor for the one you host: each stays on its device until moved (D442 §1, D555)" json:"membershipCredential,omitempty" required:"false"` //nolint:lll // one struct tag
	Locator              string `doc:"What this device finds the server by through a discovery, with a credential alone" json:"locator,omitempty"`                                                                                                                                              //nolint:lll // one struct tag
	DeviceName           string `doc:"The name of your device your part in the session is on now, the host's or a guest's, where it is on one" json:"deviceName,omitempty" required:"false"`                                                                                                    //nolint:lll // one struct tag
	// CastsEnding is said for a part on another device: the casts that would end were it moved here.
	CastsEnding []string `doc:"For a part on another of your devices, the receivers of its casts that end if it moves to this device: each but a cast to an Orpheum receiver of yours on this device's network, which follows it, taken over (D867 §7, D875 §7 item 2)" json:"castsEnding,omitempty" required:"false"` //nolint:lll // one struct tag
	// CanTakeOverCast is said for a part on another device: whether its cast may follow it here.
	CanTakeOverCast bool `doc:"For a part on another of your devices, whether it sends a cast this device may take over, the move to ask for being takeOverCast, and moveHere otherwise (D875 §20); asked as if this device's own cast had ended, as a move ends it" json:"canTakeOverCast,omitempty" required:"false"` //nolint:lll // one struct tag
}

// MyTogetherOutput is every session the signed-in person is in.
type MyTogetherOutput struct {
	Body MyTogetherOutputBody
}

// MyTogetherOutputBody is GET /me/together's answer, which a start carries too (D723 §6).
type MyTogetherOutputBody struct {
	Sessions []MyTogetherBody `json:"sessions"`
}

// listMyTogether is the sessions the signed-in person is in, as host or as a member who joined
// signed in, each said to be on, on the device their part is on, which it stays on until they move it
// (D442 §1; D555, the owner's point 3): asking from another device takes it from none.
func (server *Server) listMyTogether(ctx context.Context, input *AuthorizationHeader) (*MyTogetherOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	body, err := server.myTogetherBody(ctx, dependencies, principal)
	if err != nil {
		return nil, err
	}
	return &MyTogetherOutput{Body: body}, nil
}

// myTogetherBody is the sessions principal is in, as listMyTogether says them.
func (server *Server) myTogetherBody(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal,
) (MyTogetherOutputBody, error) {
	mine, err := dependencies.Together.Mine(ctx, principal.UserID, principal.DeviceID)
	if err != nil {
		return MyTogetherOutputBody{}, server.togetherError(ctx, "list your sessions", err)
	}
	output := MyTogetherOutputBody{Sessions: make([]MyTogetherBody, 0, len(mine))}
	for _, each := range mine {
		body := MyTogetherBody{
			SessionID: each.SessionID, MemberID: each.MemberID, IsHost: each.IsHost,
			MembershipCredential: each.MembershipCredential, Locator: each.Locator,
		}
		if len(each.Devices) > 0 {
			body.DeviceName, err = server.deviceNamed(ctx, dependencies, principal.UserID,
				partDevices(dependencies, principal.UserID, each.Devices))
			if err != nil {
				return MyTogetherOutputBody{}, err
			}
			body.CastsEnding, body.CanTakeOverCast = server.castsEnding(dependencies, principal, each.Devices)
		}
		output.Sessions = append(output.Sessions, body)
	}
	return output, nil
}

// castsEnding is the receivers' names of the casts sent from devices, the devices a part of
// principal's is on, that would end were it moved to principal's device, and whether one may follow
// it there, taken over by Take over cast (D867 §7, D875 §4): asked as if principal's device's own
// cast had ended, as a move ends it (D875 §7 item 2). None where the part is on that device, or the
// device is unknown.
func (server *Server) castsEnding(
	dependencies *Dependencies, principal auth.Principal, devices []int64,
) (names []string, canTakeOver bool) {
	if principal.DeviceID == 0 || slices.Contains(devices, principal.DeviceID) {
		return nil, false
	}
	followable := server.followableTo(dependencies, principal.UserID, principal.DeviceID)
	for _, device := range devices {
		for _, cast := range dependencies.Live.CastsOf(principal.UserID, device) {
			switch {
			case cast.SenderDeviceID != device:
			case slices.Contains(followable, cast.ID):
				canTakeOver = true
			default:
				names = append(names, cast.ReceiverName)
			}
		}
	}
	return names, canTakeOver
}

// partDevices is devices, the devices a part of userID's is on, less each receiving a cast another of
// them sends: a receiver of the person's own follows in their part (D867 §7) and says hello in it,
// but the part is where its sender is. The owner's other device was told their session was on the
// television their laptop cast to, the device they used last (torture walk, 2026-12-27).
func partDevices(dependencies *Dependencies, userID int64, devices []int64) []int64 {
	return slices.DeleteFunc(slices.Clone(devices), func(device int64) bool {
		for _, cast := range dependencies.Live.CastsOf(userID, device) {
			if cast.ReceiverDeviceID == device && slices.Contains(devices, cast.SenderDeviceID) {
				return true
			}
		}
		return false
	})
}

// deviceNamed is the name of the first of userID's devices in ids as a person sees it, numbered among
// their devices of its name (D875 §11), or "" when none is theirs.
func (server *Server) deviceNamed(ctx context.Context, dependencies *Dependencies, userID int64, ids []int64) (
	string, error,
) {
	devices, err := dependencies.Auth.Devices(ctx, userID)
	if err != nil {
		return "", server.authError(ctx, "list devices", err)
	}
	for _, device := range devices {
		if slices.Contains(ids, device.ID) {
			return device.ShownName(), nil
		}
	}
	return "", nil
}
