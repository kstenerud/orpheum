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

// LocalDeviceBody is one of the person's devices the asking device lists (D875 §7 item 1): what it
// is, whether a cast goes to it now, and what it plays, where, and by which cast.
type LocalDeviceBody struct {
	DeviceID     int64  `json:"deviceId"`
	Name         string `doc:"The device's name as given; shown with nameNumber after it when there is one" json:"name"`                                                                                 //nolint:lll // one struct tag
	NameNumber   int    `doc:"Its place among the person's signed-in devices of its name, shown after the name: \"Pixel (2)\" (D875 §11); absent for none" json:"nameNumber,omitempty" required:"false"` //nolint:lll // one struct tag
	Kind         string `doc:"What the device is: one running Orpheum's page, or a Google Cast device running its receiver" enum:"orpheum,googleCast" json:"kind"`                                       //nolint:lll // one struct tag
	IsThisDevice bool   `doc:"The device asking" json:"isThisDevice"`
	LastSeenAtMs int64  `doc:"Unix milliseconds when it was last used" json:"lastSeenAtMs"`
	CanCastTo    bool   `doc:"Whether the asking device may cast to it now: another device of the person's on its network with an Orpheum tab in front, neither casting to it nor in its Watch Together session (D338 §2, D384 §3, D875 §7 item 3)" json:"canCastTo"` //nolint:lll // one struct tag
	// Film is what it plays, none where no film is open on it.
	Film *DeviceFilmBody `doc:"The film open on it, playing or paused; absent for none" json:"film,omitempty" required:"false"` //nolint:lll // one struct tag
	// Receiver is where it plays its film, none for its own screen.
	Receiver *PlayingReceiverBody `doc:"Where it plays its film: absent for its own screen" json:"receiver,omitempty" required:"false"` //nolint:lll // one struct tag
	// Sender is the device of the person's that casts to it, none where none does.
	Sender *CastSenderBody `doc:"The device of the person's casting to it; absent for none" json:"sender,omitempty" required:"false"` //nolint:lll // one struct tag
}

// DeviceFilmBody is the film open on one of the person's devices (D872 §1).
type DeviceFilmBody struct {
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
}

// PlayingReceiverBody is the receiver a device of the person's casts its film to (D872 §1, §4).
type PlayingReceiverBody struct {
	Kind string `enum:"orpheum,googleCast,airPlay" json:"kind"`
	Name string `doc:"The receiver's name; none for AirPlay, whose receiver a page never learns" json:"name,omitempty" required:"false"` //nolint:lll // one struct tag
	// CastID is the core's cast to it, which a move names as shown (HereShownBody, D875 §5).
	CastID int64 `doc:"The cast to it, which a move names as shown (D875 §5); absent where the core holds none, as for AirPlay" json:"castId,omitempty" required:"false"` //nolint:lll // one struct tag
	// CanFollow is whether, taken over by the asking device, the cast follows to it (D871 §5, §6).
	CanFollow bool `doc:"Whether its cast follows to the asking device as it takes over, the two on one network: an Orpheum receiver's or a Google Cast device's (D871 §5, §6); one that does not, or an AirPlay cast, is the asking browser's to make again (D871 §8, D873 §2)" json:"canFollow"` //nolint:lll // one struct tag
}

// CastSenderBody is the device of the person's that casts to another of theirs.
type CastSenderBody struct {
	DeviceID int64  `json:"deviceId"`
	Name     string `doc:"The sender's name as a person sees it, numbered among the devices of its name (D875 §11)" json:"name"` //nolint:lll // one struct tag
	CastID   int64  `json:"castId"`
}

// LocalDevicesOutput is the person's devices the asking device lists.
type LocalDevicesOutput struct {
	Body struct {
		Devices []LocalDeviceBody `json:"devices" nullable:"false"`
	}
}

func (server *Server) registerLocalDevices() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listLocalDevices", Method: http.MethodGet, Path: "/me/local-devices",
		Summary: "One's devices the asking device lists, on its network: each with whether it takes a cast now, " +
			"what it plays and where; read again at each live \"playing\" message (D875 §7 item 1)",
		Tags: []string{tagUsers}, Extensions: callableBy(capabilitySignedIn),
	}, server.listLocalDevices)
}

// listLocalDevices is the signed-in person's devices the asking device lists (D875 §7 item 1), by
// the one judgement the core refuses by too (same-network.md §1): the asking device; one with a film
// open on its network, or casting to a receiver that is (onAskersNetwork); and one on its network with
// an Orpheum tab in front.
func (server *Server) listLocalDevices(ctx context.Context, input *AuthorizationHeader) (*LocalDevicesOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	devices, err := dependencies.Auth.Devices(ctx, principal.UserID)
	if err != nil {
		return nil, server.authError(ctx, "list devices", err)
	}
	judge := server.localJudgeOf(dependencies, principal)
	output := &LocalDevicesOutput{}
	output.Body.Devices = []LocalDeviceBody{}
	for _, device := range devices {
		if body, isListed := judge.bodyOf(device); isListed {
			output.Body.Devices = append(output.Body.Devices, body)
		}
	}
	return output, nil
}

// localJudge is what listLocalDevices judges each of the person's devices by, read once.
type localJudge struct {
	dependencies *Dependencies
	principal    auth.Principal
	// playing is the film open on each device on the asker's network, by device.
	playing map[int64]together.DevicePlaying
	// shares is whether a device is on the asker's network (D874 §2).
	shares func(device int64) bool
	// inFront and inSession are the devices with a tab in front, and those in the asker's Watch
	// Together session; following, the casts that follow to the asker as it takes over.
	inFront, inSession, following []int64
}

func (server *Server) localJudgeOf(dependencies *Dependencies, principal auth.Principal) localJudge {
	isNear := server.onAskersNetwork(dependencies, principal)
	playing := map[int64]together.DevicePlaying{}
	for _, each := range dependencies.Together.Playing(principal.UserID) {
		if _, isHeld := playing[each.DeviceID]; !isHeld && isNear(each) {
			playing[each.DeviceID] = each
		}
	}
	return localJudge{
		dependencies: dependencies, principal: principal, playing: playing,
		shares:    server.sharingWith(dependencies, principal.UserID, principal.DeviceID),
		inFront:   dependencies.Live.InFront(principal.UserID),
		inSession: dependencies.Together.SignedInDevicesWith(principal.UserID),
		following: server.followableTo(dependencies, principal.UserID, principal.DeviceID),
	}
}

// bodyOf is device as the asker lists it, and whether it lists it.
func (judge localJudge) bodyOf(device auth.Device) (LocalDeviceBody, bool) {
	isThis := device.ID == judge.principal.DeviceID
	playing, isPlaying := judge.playing[device.ID]
	isNearInFront := judge.shares(device.ID) && slices.Contains(judge.inFront, device.ID)
	if !isThis && !isPlaying && !isNearInFront {
		return LocalDeviceBody{}, false
	}
	casts := judge.dependencies.Live.CastsOf(judge.principal.UserID, device.ID)
	body := LocalDeviceBody{
		DeviceID: device.ID, Name: device.Name, NameNumber: device.NameNumber, Kind: deviceKindOf(device),
		IsThisDevice: isThis, LastSeenAtMs: device.LastUsedAt.UnixMilli(), Sender: senderOf(casts, device.ID),
	}
	body.CanCastTo = !isThis && isNearInFront && !slices.Contains(judge.inSession, device.ID) &&
		!slices.ContainsFunc(casts, func(cast live.Cast) bool {
			return cast.SenderDeviceID == device.ID && cast.ReceiverDeviceID == judge.principal.DeviceID
		})
	if !isPlaying {
		// A device casting with no film still names its receiver: its row says Ready on it.
		playing = together.DevicePlaying{DeviceID: device.ID}
	}
	body.Receiver = receiverOf(casts, playing, judge.following)
	if isPlaying {
		body.Film = filmOf(playing)
	} else if sent, isSent := judge.sentFilm(body.Sender); isSent {
		body.Film = filmOf(sent)
	}
	return body, true
}

// sentFilm is the film the device casting to a receiver plays (sender), which the receiver shows as
// its own (the owner, 2026-12-28): a receiver plays no session of its own; false where no film of the
// sender's is known.
func (judge localJudge) sentFilm(sender *CastSenderBody) (together.DevicePlaying, bool) {
	if sender == nil {
		return together.DevicePlaying{}, false
	}
	playing, isPlaying := judge.playing[sender.DeviceID]
	return playing, isPlaying
}

// deviceKindOf is what device is to a person listing it: a Google Cast device running Orpheum's
// receiver, or a device running Orpheum's page.
func deviceKindOf(device auth.Device) string {
	if device.Platform == auth.GoogleCastPlatform {
		return "googleCast"
	}
	return "orpheum"
}

// filmOf is the film playing says is open on its device.
func filmOf(playing together.DevicePlaying) *DeviceFilmBody {
	return &DeviceFilmBody{
		SessionID: playing.SessionID, IsSeat: playing.IsSeat, FileID: playing.FileID, ItemID: playing.ItemID,
		FilmName: playing.Named.Name, PosterSha256: playing.Named.PosterSha256, StillSha256: playing.Named.StillSha256,
		DurationMs: playing.Named.DurationMs, PositionMs: playing.Position.Milliseconds(), IsPlaying: playing.IsPlaying,
	}
}

// senderOf is the device of the person's that casts to device among its casts, nil for none.
func senderOf(casts []live.Cast, device int64) *CastSenderBody {
	for _, cast := range casts {
		if cast.ReceiverDeviceID == device {
			return &CastSenderBody{DeviceID: cast.SenderDeviceID, Name: cast.SenderName, CastID: cast.ID}
		}
	}
	return nil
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

// receiverOf is where playing's device plays its film, of the casts it sends or receives (casts):
// the cast its browser says it makes, else a cast it sends to an Orpheum receiver, with the core's
// cast it sends, if any; following where that cast follows to the asking device (following), a
// Google Cast device's among them (D871 §6); nil for its own screen.
func receiverOf(casts []live.Cast, playing together.DevicePlaying, following []int64) *PlayingReceiverBody {
	var sent *live.Cast
	for _, cast := range casts {
		if cast.SenderDeviceID == playing.DeviceID {
			sent = &cast
			break
		}
	}
	var castID int64
	if sent != nil {
		castID = sent.ID
	}
	canFollow := sent != nil && slices.Contains(following, sent.ID)
	if said := playing.Casting; said != nil {
		return &PlayingReceiverBody{
			Kind: string(said.Kind), Name: said.ReceiverName, CastID: castID, CanFollow: canFollow,
		}
	}
	if sent != nil {
		return &PlayingReceiverBody{Kind: "orpheum", Name: sent.ReceiverName, CastID: castID, CanFollow: canFollow}
	}
	return nil
}
