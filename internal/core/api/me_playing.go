// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/core/together"
)

// DevicePlayingBody is what one of the person's devices with a film open plays (D872 §1).
type DevicePlayingBody struct {
	DeviceID     int64  `json:"deviceId"`
	DeviceName   string `json:"deviceName"`
	IsThisDevice bool   `doc:"The device asking" json:"isThisDevice"`
	SessionID    int64  `doc:"The device's own play session, which Take over moves here (POST /together/{id}/host-here); or, a seat, the session it holds it in" json:"sessionId"`             //nolint:lll // one struct tag
	IsSeat       bool   `doc:"Whether the device holds a seat as a signed-in guest in another's session, which Take over moves here by POST /together/{id}/part-here (D872 §6)" json:"isSeat"` //nolint:lll // one struct tag
	FileID       int64  `json:"fileId"`
	ItemID       int64  `json:"itemId"`
	FilmName     string `json:"filmName"`
	PosterSha256 string `json:"posterSha256,omitempty" required:"false"`
	StillSha256  string `json:"stillSha256,omitempty" required:"false"`
	DurationMs   int64  `doc:"0 where not known" json:"durationMs"`
	PositionMs   int64  `doc:"Where the film stands now" json:"positionMs"`
	IsPlaying    bool   `doc:"Whether it plays, or waits to, rather than standing paused" json:"isPlaying"`
	// Receiver is where it plays, none for its own screen.
	Receiver *PlayingReceiverBody `doc:"Where it plays: absent for the device's own screen" json:"receiver,omitempty" required:"false"` //nolint:lll // one struct tag
}

// PlayingReceiverBody is the receiver a device of the person's casts its film to (D872 §1, §4).
type PlayingReceiverBody struct {
	Kind string `enum:"orpheum,googleCast,airPlay" json:"kind"`
	Name string `doc:"The receiver's name; none for AirPlay, whose receiver a page never learns" json:"name,omitempty" required:"false"` //nolint:lll // one struct tag
	// IsReachable is whether, taken over by the asking device, the cast follows to it (D871 §5, §6).
	IsReachable bool `doc:"Whether its cast follows to the asking device as it takes over, the two on one network: an Orpheum receiver's or a Google Cast device's (D871 §5, §6); one that does not, or an AirPlay cast, is the asking browser's to make again (D871 §8, D873 §2)" json:"isReachable"` //nolint:lll // one struct tag
}

// MyPlayingOutput is what each of the person's devices with a film open plays.
type MyPlayingOutput struct {
	Body struct {
		Devices []DevicePlayingBody `json:"devices" nullable:"false"`
	}
}

func (server *Server) registerMyPlaying() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listMyPlaying", Method: http.MethodGet, Path: "/me/playing",
		Summary: "What each of one's devices with a film open plays, playing or paused, and where, Watch " +
			"Together or not; read again at each live \"playing\" message (D872 §1)",
		Tags: []string{tagUsers}, Extensions: callableBy(capabilitySignedIn),
	}, server.listMyPlaying)
}

// listMyPlaying is what each of the signed-in person's devices with a film open plays (D872 §1),
// of those on the asking device's network alone (D874 §1).
func (server *Server) listMyPlaying(ctx context.Context, input *AuthorizationHeader) (*MyPlayingOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	devices, err := dependencies.Auth.Devices(ctx, principal.UserID)
	if err != nil {
		return nil, server.authError(ctx, "list devices", err)
	}
	following := server.followableTo(dependencies, principal.UserID, principal.DeviceID)
	isNear := server.onAskersNetwork(dependencies, principal)
	output := &MyPlayingOutput{}
	output.Body.Devices = []DevicePlayingBody{}
	for _, each := range dependencies.Together.Playing(principal.UserID) {
		if !isNear(each) {
			continue
		}
		body := DevicePlayingBody{
			DeviceID: each.DeviceID, DeviceName: deviceNameIn(devices, each.DeviceID),
			IsThisDevice: each.DeviceID == principal.DeviceID, SessionID: each.SessionID, IsSeat: each.IsSeat,
			FileID: each.FileID, ItemID: each.ItemID, FilmName: each.Named.Name,
			PosterSha256: each.Named.PosterSha256, StillSha256: each.Named.StillSha256,
			DurationMs: each.Named.DurationMs, PositionMs: each.Position.Milliseconds(), IsPlaying: each.IsPlaying,
			Receiver: receiverOf(dependencies, principal, each, following),
		}
		output.Body.Devices = append(output.Body.Devices, body)
	}
	return output, nil
}

// onAskersNetwork is a judge of whether a film one of principal's devices plays is on the network of
// the device asking (D874 §1, §2): the device asking itself, one on its network, or one whose cast's
// receiver is, as a cast whose sender sleeps while its receiver plays on (D873 §4). One whose network
// the core cannot judge is on none (D874 §8).
func (server *Server) onAskersNetwork(
	dependencies *Dependencies, principal auth.Principal,
) func(together.DevicePlaying) bool {
	shares := server.sharingWith(dependencies, principal.UserID, principal.DeviceID)
	return func(playing together.DevicePlaying) bool {
		if playing.DeviceID == principal.DeviceID || shares(playing.DeviceID) {
			return true
		}
		return slices.ContainsFunc(dependencies.Live.CastsOf(principal.UserID, playing.DeviceID),
			func(cast live.Cast) bool {
				return cast.SenderDeviceID == playing.DeviceID && shares(cast.ReceiverDeviceID)
			})
	}
}

// isOnAnotherNetwork is whether sessionID is the own session of a device of principal's, or one it
// holds a seat in (D872 §6), that the device asking is not on one network with, which Take over does
// not reach (D874 §1, §9): a session no device of theirs plays is judged by none.
func (server *Server) isOnAnotherNetwork(
	dependencies *Dependencies, principal auth.Principal, sessionID int64,
) bool {
	isNear := server.onAskersNetwork(dependencies, principal)
	return slices.ContainsFunc(dependencies.Together.Playing(principal.UserID),
		func(playing together.DevicePlaying) bool { return playing.SessionID == sessionID && !isNear(playing) })
}

// receiverOf is where playing's device plays its film: the cast its browser says it makes, else a
// cast it sends to an Orpheum receiver; reachable where the cast it sends follows to principal's
// device (following), a Google Cast device's among them (D871 §6); nil for its own screen.
func receiverOf(
	dependencies *Dependencies, principal auth.Principal, playing together.DevicePlaying, following []int64,
) *PlayingReceiverBody {
	var sent *live.Cast
	for _, cast := range dependencies.Live.CastsOf(principal.UserID, playing.DeviceID) {
		if cast.SenderDeviceID == playing.DeviceID {
			sent = &cast
			break
		}
	}
	isFollowing := sent != nil && slices.Contains(following, sent.ID)
	if said := playing.Casting; said != nil {
		return &PlayingReceiverBody{Kind: string(said.Kind), Name: said.ReceiverName, IsReachable: isFollowing}
	}
	if sent != nil {
		return &PlayingReceiverBody{Kind: "orpheum", Name: sent.ReceiverName, IsReachable: isFollowing}
	}
	return nil
}

// deviceNameIn is the name of the device id among devices as a person sees it, numbered among the
// devices of its name (D875 §11), "" for none.
func deviceNameIn(devices []auth.Device, id int64) string {
	for _, device := range devices {
		if device.ID == id {
			return device.ShownName()
		}
	}
	return ""
}
