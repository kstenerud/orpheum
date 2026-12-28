// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"fmt"
	"net/http"
	"slices"

	"github.com/danielgtaylor/huma/v2"

	"github.com/kstenerud/orpheum/internal/core/auth"
	"github.com/kstenerud/orpheum/internal/core/preferences"
	"github.com/kstenerud/orpheum/internal/platform/slogx"
)

// DeviceBody is one of a person's devices (D218 §4).
type DeviceBody struct {
	ID int64 `json:"id"`
	// Name is the device's name as its person gave it, which a rename starts from; NameNumber tells it
	// from their other signed-in devices of that name, shown after it from 2 on (D875 §11).
	Name         string `doc:"The device's name as given, which a rename starts from; shown with nameNumber after it when there is one" json:"name"`                                                                                                                                                    //nolint:lll // one struct tag
	NameNumber   int    `doc:"Its place among the person's signed-in devices of its name, by when each was first signed in, shown after the name: \"Pixel (2)\" (D875 §11). Absent for the first of a name, one no other shares, and a device signed out" json:"nameNumber,omitempty" required:"false"` //nolint:lll // one struct tag
	Platform     string `json:"platform"`
	AddedAtMs    int64  `doc:"Unix milliseconds" json:"addedAtMs"`
	LastUsedAtMs int64  `doc:"Unix milliseconds" json:"lastUsedAtMs"`
	IsSignedIn   bool   `json:"isSignedIn"`
	IsByCode     bool   `doc:"A code activated it: it neither administers nor changes the account" json:"isByCode"` //nolint:lll // one struct tag
	IsThisDevice bool   `doc:"The device asking" json:"isThisDevice"`
	// SoundOffsetMs is how far the device moves its sound from its picture: a Watch Together viewer
	// signed in on it starts from it, as the server gives a guest's playback none.
	SoundOffsetMs int64 `doc:"How far the device moves its sound from its picture, in ms: later when positive" json:"soundOffsetMs"` //nolint:lll // one struct tag
	// IsInYourWatchTogether is whether the device is in the Watch Together session the asker is in,
	// which is never a cast target (D384 §3); told of the asker's own devices alone.
	IsInYourWatchTogether bool `doc:"In the Watch Together session you are in, so never a cast target (D384 §3)" json:"isInYourWatchTogether,omitempty" required:"false"` //nolint:lll // one struct tag
}

// DevicesOutput is a person's devices, most recently used first.
type DevicesOutput struct {
	Body DevicesOutputBody
}

// DevicesOutputBody is DevicesOutput's body, which a page's first read carries too (the client-server
// audit's finding 10).
type DevicesOutputBody struct {
	Devices []DeviceBody `json:"devices"`
}

// DeviceInput names one of the asker's devices.
type DeviceInput struct {
	AuthorizationHeader
	DeviceID int64 `minimum:"1" path:"id"`
}

// ChangeDeviceInput renames one of the asker's devices, or sets how far it moves its sound from its
// picture, its sound's range or its data saver (D850), or several at once. How it makes sound is
// asked of no one (D336 §4).
type ChangeDeviceInput struct {
	AuthorizationHeader
	DeviceID int64 `minimum:"1" path:"id"`
	Body     struct {
		Name *string `json:"name,omitempty" maxLength:"100" minLength:"1" required:"false"`
		// SoundOffsetMs moves the device's sound from its picture, later when positive and earlier when
		// negative, for a device that plays one of them late: the owner's TCL TV, in TV Bro, plays its
		// sound half a second late (2026-10-24).
		SoundOffsetMs *int64 `doc:"How far the device moves its sound from its picture, in ms: later when positive, earlier when negative" json:"soundOffsetMs,omitempty" maximum:"2000" minimum:"-2000" required:"false"` //nolint:lll // one struct tag
		// SoundRangeMode is the range the device plays sound at, kept for it as its own Play page keeps
		// it (D336 §2, §5): set from a Google Cast device's sender, whose remote chooses it, for the
		// Cast device is refused the person's routes (D465 §2; D598 §3).
		SoundRangeMode string `doc:"The range the device plays sound at: full, or narrowed by light compression or night mode" enum:"full,light,night" json:"soundRangeMode,omitempty" required:"false"` //nolint:lll // one struct tag
		// LimitedNetworkCapKbps is the device's quality for limited networks (D850 §1); 0 is no limit.
		LimitedNetworkCapKbps *int64 `doc:"The device's quality for limited networks, kbit/s; 0 for no limit" json:"limitedNetworkCapKbps,omitempty" maximum:"10000000" minimum:"0" required:"false"` //nolint:lll // one struct tag
		// IsNetworkLimited is whether the network the core last saw the device at is limited: kept as
		// the person's word on that network, or where the core cannot name it, as the device's own
		// (D850 §3). Refused for a device the core has not seen since it started.
		IsNetworkLimited *bool `doc:"Whether the network the server last saw the device at is limited: remembered for that network, or for this device alone where the server cannot name the network; refused for a device not seen since the server started" json:"isNetworkLimited,omitempty" required:"false"` //nolint:lll // one struct tag
	}
}

// UserInput names a user, for the admin.
type UserInput struct {
	AuthorizationHeader
	UserID int64 `minimum:"1" path:"id"`
}

// UserDeviceInput names one of a user's devices, for the admin.
type UserDeviceInput struct {
	AuthorizationHeader
	UserID   int64 `minimum:"1" path:"id"`
	DeviceID int64 `minimum:"1" path:"deviceId"`
}

func (server *Server) registerDevices() {
	server.registerCasts()
	server.registerGuestReceivers()
	server.registerDeviceDataSavers()
	server.registerLocalDevices()
	server.registerLocalCheckTrial()
	tags := []string{tagUsers}
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listMyDevices", Method: http.MethodGet, Path: "/me/devices",
		Summary: "One's own devices, most recently used first (D218)", Tags: tags,
		Extensions: callableBy(capabilitySignedIn),
	}, server.listMyDevices)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "changeMyDevice", Method: http.MethodPut, Path: "/me/devices/{id}",
		Summary: "Rename one of one's devices, or set its sound's offset or range, or its data saver", Tags: tags,
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilitySignedIn),
	}, server.changeMyDevice)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "removeMyDevice", Method: http.MethodDelete, Path: "/me/devices/{id}",
		Summary: "Remove one of one's devices; it is signed out at its next request", Tags: tags,
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilityAccountSecurity),
	}, server.removeMyDevice)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "signOutElsewhere", Method: http.MethodPost, Path: "/me/devices/sign-out-elsewhere",
		Summary: "Sign out every device but this one; they stay listed", Tags: tags,
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilityAccountSecurity),
	}, server.signOutElsewhere)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "listUserDevices", Method: http.MethodGet, Path: "/users/{id}/devices",
		Summary: "A user's devices, for the admin", Tags: tags,
		Extensions: callableBy(capabilityAdmin),
	}, server.listUserDevices)
	huma.Register(server.humaAPI, huma.Operation{
		OperationID: "removeUserDevice", Method: http.MethodDelete, Path: "/users/{id}/devices/{deviceId}",
		Summary: "Remove a user's device, for the admin: a lost or given-away one", Tags: tags,
		DefaultStatus: http.StatusNoContent,
		Extensions:    callableBy(capabilityAdmin),
	}, server.removeUserDevice)
}

func (server *Server) devicesOf(ctx context.Context, dependencies *Dependencies, userID, thisDeviceID int64) (
	*DevicesOutput, error,
) {
	devices, err := dependencies.Auth.Devices(ctx, userID)
	if err != nil {
		return nil, server.authError(ctx, "list devices", err)
	}
	output := &DevicesOutput{}
	output.Body.Devices = make([]DeviceBody, 0, len(devices))
	for _, device := range devices {
		output.Body.Devices = append(output.Body.Devices, DeviceBody{
			ID: device.ID, Name: device.Name, NameNumber: device.NameNumber, Platform: device.Platform,
			AddedAtMs:    device.AddedAt.UnixMilli(),
			LastUsedAtMs: device.LastUsedAt.UnixMilli(), IsSignedIn: device.IsSignedIn, IsByCode: device.IsByCode,
			IsThisDevice: device.ID == thisDeviceID, SoundOffsetMs: device.SoundOffsetMs,
		})
	}
	return output, nil
}

func (server *Server) listMyDevices(ctx context.Context, input *struct{ AuthorizationHeader }) (*DevicesOutput, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	output, err := server.devicesOf(ctx, dependencies, principal.UserID, principal.DeviceID)
	if err != nil {
		return nil, err
	}
	inSession := dependencies.Together.SignedInDevicesWith(principal.UserID)
	for index := range output.Body.Devices {
		output.Body.Devices[index].IsInYourWatchTogether = slices.Contains(inSession, output.Body.Devices[index].ID)
	}
	return output, nil
}

func (server *Server) changeMyDevice(ctx context.Context, input *ChangeDeviceInput) (*struct{}, error) {
	dependencies, principal, err := server.requireSignedIn(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	body := &input.Body
	if body.Name == nil && body.SoundOffsetMs == nil && body.SoundRangeMode == "" &&
		body.LimitedNetworkCapKbps == nil && body.IsNetworkLimited == nil {
		return nil, invalidRequestAt(http.StatusBadRequest, "body",
			"a change names a new name, its sound offset, its sound's range or its data saver")
	}
	if name := input.Body.Name; name != nil {
		err = renameDevice(ctx, dependencies, principal, input.DeviceID, *name)
	}
	if offsetMs := input.Body.SoundOffsetMs; err == nil && offsetMs != nil {
		err = dependencies.Auth.SetSoundOffset(ctx, principal.UserID, input.DeviceID, *offsetMs)
		if err == nil {
			// The owner's sound tests on the TCL TV left no trace of where they settled, so each
			// setting is said (2026-11-06: "The logs you receive ideally should be telling you this").
			server.logger.InfoContext(ctx, "a device's sound offset was set",
				slogx.EventKey, "soundOffsetSet",
				"userId", principal.UserID,
				"deviceId", input.DeviceID, "soundOffsetMs", *offsetMs, "fromDeviceId", principal.DeviceID)
		}
	}
	if err == nil && body.SoundRangeMode != "" {
		err = server.setDeviceSoundRangeMode(ctx, dependencies, principal, input.DeviceID, body.SoundRangeMode)
	}
	if err != nil {
		return server.deviceAnswer(ctx, "change a device", err)
	}
	err = server.changeDeviceDataSaver(ctx, dependencies, principal, input.DeviceID,
		body.LimitedNetworkCapKbps, body.IsNetworkLimited)
	if err != nil {
		return nil, err
	}
	return &struct{}{}, nil
}

// renameDevice names one of principal's devices name, and tells each of their pages, whose every list
// of their devices open reads it again (D752 §6).
func renameDevice(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, deviceID int64, name string,
) error {
	if err := dependencies.Auth.RenameDevice(ctx, principal.UserID, deviceID, name); err != nil {
		return fmt.Errorf("rename the device: %w", err)
	}
	dependencies.Live.TellDevicesChanged(principal.UserID)
	return nil
}

// setDeviceSoundRangeMode keeps the range one of principal's devices plays sound at (D598 §3): a device
// of theirs alone, as each other change here is; a Google Cast device's by its name too (D602 §1).
func (server *Server) setDeviceSoundRangeMode(
	ctx context.Context, dependencies *Dependencies, principal auth.Principal, deviceID int64, soundRangeMode string,
) error {
	if _, err := dependencies.Auth.DeviceOf(ctx, principal.UserID, deviceID); err != nil {
		return fmt.Errorf("find the device: %w", err)
	}
	var err error
	chosen := preferences.SoundRangeMode(soundRangeMode)
	// A Google Cast device's receiver is a device for one cast, so its range is kept by its person and
	// its name too, for their next cast to it (D602 §1).
	if name, isCast := dependencies.Live.GrantedGuestName(principal.UserID, deviceID); isCast {
		err = dependencies.Preferences.SetCastSoundRangeMode(ctx, principal.UserID, deviceID, name, chosen)
	} else {
		err = dependencies.Preferences.SetSoundRangeMode(ctx, principal.UserID, deviceID, chosen)
	}
	if err != nil {
		return fmt.Errorf("keep the device's sound range: %w", err)
	}
	server.logger.InfoContext(ctx, "a device's sound range was set",
		slogx.EventKey, "soundRangeModeChosen", "userId", principal.UserID, "deviceId", deviceID,
		"soundRangeMode", soundRangeMode, "fromDeviceId", principal.DeviceID)
	return nil
}

func (server *Server) removeMyDevice(ctx context.Context, input *DeviceInput) (*struct{}, error) {
	dependencies, principal, err := server.requireAccountManager(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.removeDevice(ctx, dependencies, principal, principal.UserID, input.DeviceID, "remove a device")
}

func (server *Server) signOutElsewhere(ctx context.Context, input *struct{ AuthorizationHeader }) (*struct{}, error) {
	dependencies, principal, err := server.requireAccountManager(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	sessionsEnded, err := dependencies.Auth.SignOutElsewhere(ctx, principal.UserID, bearerToken(input.Authorization))
	if err == nil {
		// Whose sessions ended, and from where, so a "it signed me out" elsewhere can be found.
		server.logger.InfoContext(ctx, "a person signed out everywhere else",
			slogx.EventKey, "signedOutElsewhere",
			"byUserId", principal.UserID, "deviceId", principal.DeviceID, "sessionsEnded", sessionsEnded)
	}
	return server.deviceAnswer(ctx, "sign out elsewhere", err)
}

func (server *Server) listUserDevices(ctx context.Context, input *UserInput) (*DevicesOutput, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.devicesOf(ctx, dependencies, input.UserID, principal.DeviceID)
}

func (server *Server) removeUserDevice(ctx context.Context, input *UserDeviceInput) (*struct{}, error) {
	dependencies, principal, err := server.requireAdmin(ctx, input.Authorization)
	if err != nil {
		return nil, err
	}
	return server.removeDevice(ctx, dependencies, principal, input.UserID, input.DeviceID, "remove a person's device")
}

// removeDevice removes a person's device, by them or an admin, and says so: whose, by whom and how
// many sessions it ended, so a "it signed me out" on that device can be found; never a token.
func (server *Server) removeDevice(
	ctx context.Context, dependencies *Dependencies, remover auth.Principal, userID, deviceID int64, action string,
) (*struct{}, error) {
	sessionsEnded, err := dependencies.Auth.RemoveDevice(ctx, userID, deviceID)
	if err != nil {
		return server.deviceAnswer(ctx, action, err)
	}
	server.logger.InfoContext(ctx, "a device was removed",
		slogx.EventKey, "deviceRemoved",
		"byUserId", remover.UserID, "userId", userID, "deviceId", deviceID, "sessionsEnded", sessionsEnded)
	return server.deviceAnswer(ctx, action, nil)
}

// deviceAnswer is what a change to a device answers: nothing, or why not.
func (server *Server) deviceAnswer(ctx context.Context, action string, err error) (*struct{}, error) {
	if err != nil {
		return nil, server.authError(ctx, action, err)
	}
	return &struct{}{}, nil
}
