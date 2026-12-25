// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"net/http"
	"slices"
	"sync"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/chunks"
	"github.com/kstenerud/orpheum/internal/core/live"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// Each device's data saver is its own (D850 §1): its quality for limited networks, and whether the
// network it is on is limited, which is its person's word on that network (D769, D850 §2) or, where
// the core cannot name the network, the device's own, kept by the core (D850 §3). A cast's receiver
// is never asked: its person's sender reads and sets them by its device (deviceDataSaver,
// changeDeviceDataSaver), and the core applies them to the receiver's starts itself
// (receiverIsNetworkLimited, D850 §4) and to its playbacks in progress (playback.ChangeDataCap).

// deviceNetworks are the networks the core last saw each device at, by device: the network a
// signed-in request of the device's came from (limitedNetworkOf), "" where it named none. A device
// not seen since the core started, or since the record was let go, is absent until its next request.
type deviceNetworks struct {
	mutex    sync.Mutex
	byDevice map[int64]seenNetwork // guarded by mutex
}

// seenNetwork is the network a device was last seen at, and whose device it is.
type seenNetwork struct {
	userID  int64
	network string
}

// maxSeenDevices bounds deviceNetworks: past it, every record is let go, each device's next request
// noting its own again, so a guest receiver made for each cast (D465 §1) leaves none behind for good.
const maxSeenDevices = 4096

// note keeps network as where principal's device was seen; a session with no device keeps none.
func (networks *deviceNetworks) note(principal auth.Principal, network string) {
	if principal.DeviceID == 0 {
		return
	}
	networks.mutex.Lock()
	defer networks.mutex.Unlock()
	if networks.byDevice == nil || len(networks.byDevice) >= maxSeenDevices {
		networks.byDevice = map[int64]seenNetwork{}
	}
	networks.byDevice[principal.DeviceID] = seenNetwork{userID: principal.UserID, network: network}
}

// networkOf is the network userID's device deviceID was last seen at, "" where it named none, and
// whether it was seen.
func (networks *deviceNetworks) networkOf(userID, deviceID int64) (string, bool) {
	networks.mutex.Lock()
	defer networks.mutex.Unlock()
	seen, isSeen := networks.byDevice[deviceID]
	if !isSeen || seen.userID != userID {
		return "", false
	}
	return seen.network, true
}

// DeviceDataSaverOutput is one of a person's devices' data saver (D850 §1, §3).
type DeviceDataSaverOutput struct {
	Body struct {
		LimitedNetworkCapKbps int64 `doc:"The device's quality for limited networks, kbit/s, a picture's average with its sound's: what a film it plays on a limited network plays under; 0 for no limit" json:"limitedNetworkCapKbps" minimum:"0"` //nolint:lll // one struct tag
		// IsNetworkLimited is whether the network the core last saw the device at is limited: the
		// person's word on that network, or where the core cannot name it, the device's own; absent
		// where the core has not seen the device since it started.
		IsNetworkLimited *bool `doc:"Whether the network the server last saw the device at is limited; absent where the server has not seen the device since it started" json:"isNetworkLimited,omitempty" required:"false"` //nolint:lll // one struct tag
		// IsNetworkNamed is whether the core can name that network, so a word on it is kept for every
		// device of the person's there (D769); one it cannot is the device's alone (D850 §3).
		IsNetworkNamed bool `doc:"Whether the server can name the network it last saw the device at: a word on a named network holds for every device of yours there, one on a network it cannot name for this device alone" json:"isNetworkNamed"` //nolint:lll // one struct tag
		// Rungs are the qualities its playback in progress is offered, for a sender with no picture of
		// its own to choose one from (D850 §3).
		Rungs []OfferedRung `doc:"The qualities the device's playback in progress is offered, lowest first, the film's own picture among them; none where it plays nothing, plays the film's own file, or has not begun its chunks" json:"rungs" nullable:"false"` //nolint:lll // one struct tag
	}
}

// OfferedRung is one quality a playback is offered, as its master playlist says it, and a device's
// quality for limited networks may be chosen at.
type OfferedRung struct {
	Kbps   int64 `doc:"Its picture's average rate with its sound's, kbit/s: the quality that chooses it" json:"kbps"`
	Height int   `doc:"Its picture's height in pixels; absent where its playlist gives none" json:"height,omitempty" required:"false"` //nolint:lll // one struct tag
}

// offeredRungsOf are ladder's rungs as the API says them.
func offeredRungsOf(ladder []chunks.Rung) []OfferedRung {
	rungs := make([]OfferedRung, 0, len(ladder))
	for _, rung := range ladder {
		rungs = append(rungs, OfferedRung{Kbps: rung.AverageKbps, Height: rung.Height})
	}
	return rungs
}

func (server *Server) registerDeviceDataSavers() {
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "getMyDeviceDataSaver", Method: http.MethodGet, Path: "/me/devices/{id}/data-saver",
		Summary: "One of one's devices' data saver, a cast's receiver's among them: its quality for limited " +
			"networks and whether the network it is on is limited (D850)",
		Tags: []string{tagUsers}, Extensions: callableBy(capabilitySignedIn),
	}, server.getMyDeviceDataSaver)
}

func (server *Server) getMyDeviceDataSaver(ctx context.Context, input *DeviceInput) (*DeviceDataSaverOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	if _, err = dependencies.Auth.DeviceOf(ctx, principal.UserID, input.DeviceID); err != nil {
		return nil, server.authError(ctx, "find the device", err)
	}
	output := &DeviceDataSaverOutput{}
	output.Body.LimitedNetworkCapKbps, err = dependencies.Preferences.LimitedNetworkCapKbps(
		ctx, principal.UserID, input.DeviceID)
	if err != nil {
		return nil, server.playbackError(ctx, "read a device's quality for limited networks", err)
	}
	network, isSeen := server.deviceNetworks.networkOf(principal.UserID, input.DeviceID)
	output.Body.IsNetworkNamed = network != ""
	if isSeen {
		isLimited, err := server.isDeviceNetworkLimited(ctx, dependencies, principal.UserID, input.DeviceID, network)
		if err != nil {
			return nil, err
		}
		output.Body.IsNetworkLimited = &isLimited
	}
	output.Body.Rungs = offeredRungsOf(dependencies.Playback.LadderOfDevice(principal.UserID, input.DeviceID))
	return output, nil
}

// isDeviceNetworkLimited is whether userID's device deviceID, seen at network, is on a limited network:
// their word on network, or where network is "", the device's own (D850 §3).
func (server *Server) isDeviceNetworkLimited(
	ctx context.Context, dependencies *Dependencies, userID, deviceID int64, network string,
) (bool, error) {
	var isLimited bool
	var err error
	if network == "" {
		isLimited, err = dependencies.Preferences.IsUnnamedNetworkLimited(ctx, userID, deviceID)
	} else {
		isLimited, err = dependencies.Preferences.IsNetworkLimited(ctx, userID, network)
	}
	if err != nil {
		return false, server.playbackError(ctx, "read whether a device's network is limited", err)
	}
	return isLimited, nil
}

// receiverIsNetworkLimited is whether a start by principal's device, the receiver of a cast, is on a
// limited network (D850 §4): its person's word on the network the request came from, or where the
// core cannot name it, the device's own; for any other device, isSaid, its player's own word.
func (server *Server) receiverIsNetworkLimited(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, isSaid bool,
) (bool, error) {
	if isSaid || !isCastReceiver(dependencies, principal) {
		return isSaid, nil
	}
	return server.isDeviceNetworkLimited(ctx, dependencies, principal.UserID, principal.DeviceID,
		requestsNetwork(ctx))
}

// isCastReceiver is whether principal's device receives a cast: a guest receiver, or a device of the
// person's a cast of theirs plays on.
func isCastReceiver(dependencies *Dependencies, principal auth.Principal) bool {
	if principal.IsGuestReceiver() {
		return true
	}
	return slices.ContainsFunc(dependencies.Live.CastsOf(principal.UserID, principal.DeviceID),
		func(cast live.Cast) bool { return cast.ReceiverDeviceID == principal.DeviceID })
}

// changeDeviceDataSaver keeps, where given, the quality for limited networks of one of principal's
// devices and whether the network the core last saw it at is limited (D850 §1–3, §5), a Google Cast
// device's by its name too, and applies them to its playbacks in progress (D850 §4). Its error is the
// API's.
func (server *Server) changeDeviceDataSaver(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, deviceID int64,
	kbps *int64, isLimited *bool,
) error {
	if kbps == nil && isLimited == nil {
		return nil
	}
	if _, err := dependencies.Auth.DeviceOf(ctx, principal.UserID, deviceID); err != nil {
		return server.authError(ctx, "find the device", err)
	}
	castName, isCast := dependencies.Live.GrantedGuestName(principal.UserID, deviceID)
	keeping := dependencies.Preferences
	if kbps != nil {
		var err error
		if isCast {
			err = keeping.SetCastLimitedNetworkCapKbps(ctx, principal.UserID, deviceID, castName, *kbps)
		} else {
			err = keeping.SetLimitedNetworkCapKbps(ctx, principal.UserID, deviceID, *kbps)
		}
		if err != nil {
			return server.playbackError(ctx, "keep a device's quality for limited networks", err)
		}
		server.logger.InfoContext(ctx, "a device's quality for limited networks was chosen",
			slogx.EventKey, "limitedQualityChosen", "userId", principal.UserID, "deviceId", deviceID,
			"limitedNetworkCapKbps", *kbps, "fromDeviceId", principal.DeviceID)
	}
	if isLimited != nil {
		err := server.setDeviceNetworkLimited(ctx, dependencies, principal, deviceID, castName, *isLimited)
		if err != nil {
			return err
		}
	}
	if err := dependencies.Playback.ChangeDataCap(ctx, principal.UserID, deviceID, isLimited); err != nil {
		return server.playbackError(ctx, "apply a device's data saver to its playbacks", err)
	}
	return nil
}

// setDeviceNetworkLimited keeps whether the network the core last saw principal's device deviceID at
// is limited: as the person's word on that network where the core can name it (D769), else as the
// device's own (D850 §3), a Google Cast device's, castName where not "", by its name too (D850 §5).
// A device the core has not seen since it started is refused, its network unknown.
func (server *Server) setDeviceNetworkLimited(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, deviceID int64, castName string,
	isLimited bool,
) error {
	network, isSeen := server.deviceNetworks.networkOf(principal.UserID, deviceID)
	var err error
	switch {
	case !isSeen:
		return invalidRequestAt(http.StatusConflict, "body.isNetworkLimited",
			"the server has not seen this device since it started, so knows no network of it")
	case network != "":
		err = dependencies.Preferences.SetNetworkLimited(ctx, principal.UserID, network, isLimited)
	case castName != "":
		err = dependencies.Preferences.SetCastUnnamedNetworkLimited(
			ctx, principal.UserID, deviceID, castName, isLimited)
	default:
		err = dependencies.Preferences.SetUnnamedNetworkLimited(ctx, principal.UserID, deviceID, isLimited)
	}
	if err != nil {
		return server.playbackError(ctx, "keep whether a device's network is limited", err)
	}
	// The network is the device's address, which the log already says of its requests; it is not said
	// again here.
	server.logger.InfoContext(ctx, "a person said whether a device's network is limited",
		slogx.EventKey, "networkLimitedSet", "userId", principal.UserID, "deviceId", deviceID,
		"isNetworkLimited", isLimited, "isNetworkNamed", network != "", "fromDeviceId", principal.DeviceID)
	return nil
}
