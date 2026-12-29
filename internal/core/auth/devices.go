// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/kstenerud/orpheum/internal/core/events"
	"github.com/kstenerud/orpheum/internal/core/textindex"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// ErrNoDevice is a device that is not there, or not the person's.
var ErrNoDevice = errors.New("no such device")

// Device is one of a person's devices, as their list shows it (D218 §4).
type Device struct {
	ID         int64
	Name       string
	Platform   string
	AddedAt    time.Time
	LastUsedAt time.Time
	// IsSignedIn is whether any of its sessions is still live, and IsByCode whether a code activated
	// one of them (the device scope).
	IsSignedIn, IsByCode bool
	// SoundOffsetMs is how far it moves its sound from its picture, later when positive.
	SoundOffsetMs int64
	// NameNumber tells it from the person's other signed-in devices of its name (D875 §11): the
	// second of them signed in is 2, the third 3, by when each was first signed in; the first, one
	// whose name no other signed-in device shares and one signed out have none, 0. Only Devices
	// gives it.
	NameNumber int
}

// ShownName is the device's name as a person sees it anywhere: its name, with its NameNumber after
// it where it has one, "Pixel (2)" (D875 §11).
func (device Device) ShownName() string {
	if device.NameNumber == 0 {
		return device.Name
	}
	return fmt.Sprintf("%s (%d)", device.Name, device.NameNumber)
}

// numberNames gives each signed-in device of devices after the first of its name its NameNumber: its
// place among the signed-in devices of that name, in the order they were first signed in, its id
// deciding a tie (D875 §11). A device signed out has none and counts for none, and a renamed one
// counts under its new name.
func numberNames(devices []Device) {
	signedIn := make([]*Device, 0, len(devices))
	for index := range devices {
		if devices[index].IsSignedIn {
			signedIn = append(signedIn, &devices[index])
		}
	}
	slices.SortStableFunc(signedIn, func(a, b *Device) int {
		return cmp.Or(a.AddedAt.Compare(b.AddedAt), cmp.Compare(a.ID, b.ID))
	})
	seen := make(map[string]int, len(signedIn))
	for _, device := range signedIn {
		seen[device.Name]++
		if seen[device.Name] > 1 {
			device.NameNumber = seen[device.Name]
		}
	}
}

// Devices lists a person's devices, most recently used first, each signed-in one with its NameNumber.
func (service *Service) Devices(ctx context.Context, userID int64) ([]Device, error) {
	rows, err := service.database.Read().ListLiveDevicesOfUser(ctx, sqlcgen.ListLiveDevicesOfUserParams{
		UserID: &userID, Now: new(service.clock.Now().UnixMilli()),
	})
	if err != nil {
		return nil, fmt.Errorf("list the devices of user %d: %w", userID, err)
	}
	devices := make([]Device, 0, len(rows))
	for _, row := range rows {
		lastUsedAt := row.LastUsedAtMs
		if remembered, ok := service.uses.latestOfDevice(row.ID); ok && remembered > lastUsedAt {
			lastUsedAt = remembered // a use not yet written (FlushSessionUses)
		}
		devices = append(devices, Device{
			ID: row.ID, Name: row.Name, Platform: row.Platform,
			AddedAt:    time.UnixMilli(row.AddedAtMs),
			LastUsedAt: time.UnixMilli(lastUsedAt), IsSignedIn: row.IsSignedIn == 1, IsByCode: row.IsByCode == 1,
			SoundOffsetMs: row.SoundOffsetMs,
		})
	}
	numberNames(devices)
	slices.SortStableFunc(devices, func(a, b Device) int {
		return cmp.Or(b.LastUsedAt.Compare(a.LastUsedAt), cmp.Compare(b.ID, a.ID))
	})
	return devices, nil
}

// RenameDevice renames one of a person's devices, keeping when its person chose the name, which
// nothing reads (D817 §3).
func (service *Service) RenameDevice(ctx context.Context, userID, deviceID int64, name string) error {
	chosenAtMs := service.clock.Now().UnixMilli()
	return service.onOwnDevice(ctx, userID, deviceID, func(queries *sqlcgen.Queries) error {
		return queries.RenameDevice(ctx, sqlcgen.RenameDeviceParams{
			Name: textindex.Line(name), ChosenAtMs: &chosenAtMs, ID: deviceID,
		})
	})
}

// SetSoundOffset keeps how far one of a person's devices moves its sound from its picture, in
// milliseconds: later when positive, earlier when negative, for a device that plays one of them late.
func (service *Service) SetSoundOffset(ctx context.Context, userID, deviceID, offsetMs int64) error {
	return service.onOwnDevice(ctx, userID, deviceID, func(queries *sqlcgen.Queries) error {
		return queries.SetDeviceSoundOffset(ctx, sqlcgen.SetDeviceSoundOffsetParams{
			SoundOffsetMs: offsetMs, ID: deviceID,
		})
	})
}

// ForgetDevice deletes what was a removed device's alone from tables another package writes, through
// queries, the transaction that removes it: preferences.ForgetPreferencesOfDevice, say.
type ForgetDevice func(ctx context.Context, queries *sqlcgen.Queries, deviceID int64) error

// ForgetWithEachDevice has forgets run in the transaction that removes any device (RemoveDevice),
// however it is removed; set before the core serves.
func (service *Service) ForgetWithEachDevice(forgets ...ForgetDevice) {
	service.deviceForgets = forgets
}

// RemoveDevice revokes one of a person's devices (D218 §4): it leaves their list, and its
// sessions end at their next request, their live sockets told at once (TellsSessionsEndedTo), and the
// device is told removed with them, ending a Watch Together session it hosts (D877); what each of
// ForgetWithEachDevice's forgets keeps of it goes with it. It says how many sessions it ended.
func (service *Service) RemoveDevice(ctx context.Context, userID, deviceID int64) (int64, error) {
	now := service.clock.Now().UnixMilli()
	var sessionsEnded [][]byte
	var told events.SessionsEnded
	err := service.onOwnDevice(ctx, userID, deviceID, func(queries *sqlcgen.Queries) error {
		ended, err := queries.RevokeCredentialsOfDevice(ctx, sqlcgen.RevokeCredentialsOfDeviceParams{
			RevokedAtMs: &now, DeviceID: &deviceID,
		})
		if err != nil {
			return fmt.Errorf("end the device's sessions: %w", err)
		}
		for _, each := range ended {
			if each.Kind == grantKindSession {
				sessionsEnded = append(sessionsEnded, each.SecretSha256)
			}
		}
		for _, forget := range service.deviceForgets {
			if forgetErr := forget(ctx, queries, deviceID); forgetErr != nil {
				return forgetErr
			}
		}
		removeErr := queries.RemoveDevice(ctx, sqlcgen.RemoveDeviceParams{RemovedAtMs: &now, ID: deviceID})
		if removeErr != nil {
			return removeErr
		}
		var tellErr error
		told, tellErr = service.sessionsEndedOf(ctx, queries, userID, sessionsEnded, deviceID)
		return tellErr
	})
	if err != nil {
		return 0, err
	}
	service.tellSessionsEnded(ctx, told)
	return int64(len(sessionsEnded)), nil
}

// SignOutHere signs out the asking session on its own device, and removes the device (D320 §1): every
// session of it ends with its device secret, and it leaves the person's devices, so a sign-in there
// after makes a new one. A session from before devices were made at sign-in, or whose device is gone
// already, ends alone. Ended any other way, a session leaves its device listed (D320 §2).
//
// It says how many sessions it ended: the asking one alone when it ends alone.
func (service *Service) SignOutHere(ctx context.Context, principal Principal, token string) (int64, error) {
	if principal.DeviceID == 0 {
		return 1, service.SignOut(ctx, token)
	}
	sessionsEnded, err := service.RemoveDevice(ctx, principal.UserID, principal.DeviceID)
	if errors.Is(err, ErrNoDevice) {
		return 1, service.SignOut(ctx, token)
	}
	if err != nil {
		return 0, fmt.Errorf("sign out on device %d: %w", principal.DeviceID, err)
	}
	return sessionsEnded, nil
}

// SignOutElsewhere ends every session of the person's but keepToken's, the one asking: the "sign out
// everywhere" D218 §5 keeps separate from a password reset. The devices stay listed. It kept every
// session of the asking device, so a session that had resumed this device stayed (the second
// audit's K1).
// It says how many sessions it ended.
func (service *Service) SignOutElsewhere(ctx context.Context, userID int64, keepToken string) (int64, error) {
	var sessionsEnded [][]byte
	var told events.SessionsEnded
	err := service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		var revokeErr error
		sessionsEnded, revokeErr = queries.RevokeSessionsOfUserExceptSession(ctx,
			sqlcgen.RevokeSessionsOfUserExceptSessionParams{
				RevokedAtMs: new(service.clock.Now().UnixMilli()), UserID: &userID,
				KeepSecretSha256: tokenHash(keepToken),
			})
		if revokeErr != nil {
			return revokeErr
		}
		told, revokeErr = service.sessionsEndedOf(ctx, queries, userID, sessionsEnded)
		return revokeErr
	})
	if err != nil {
		return 0, fmt.Errorf("sign user %d out elsewhere: %w", userID, err)
	}
	service.tellSessionsEnded(ctx, told)
	return int64(len(sessionsEnded)), nil
}

// onOwnDevice runs change on a device of the person's, or answers ErrNoDevice.
func (service *Service) onOwnDevice(
	ctx context.Context, userID, deviceID int64, change func(*sqlcgen.Queries) error,
) error {
	return service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		if _, err := liveDevice(ctx, queries, userID, deviceID); err != nil {
			return err
		}
		return change(queries)
	})
}

// liveDevice is one of a person's devices that has not been removed, or ErrNoDevice: a device
// that is someone else's is, to them, no device at all.
func liveDevice(
	ctx context.Context, queries *sqlcgen.Queries, userID, deviceID int64,
) (sqlcgen.GetLiveDeviceOfUserRow, error) {
	known, err := store.OrNotFound(queries.GetLiveDeviceOfUser(ctx, sqlcgen.GetLiveDeviceOfUserParams{
		ID: deviceID, UserID: &userID,
	}))
	if errors.Is(err, store.ErrNotFound) {
		return known, ErrNoDevice
	}
	if err != nil {
		return known, fmt.Errorf("look up device %d: %w", deviceID, err)
	}
	return known, nil
}

// DeviceOf is one of a person's devices: the one a session is on, for showing who is signed in
// where, with the setting kept with it: its sound offset (D493).
func (service *Service) DeviceOf(ctx context.Context, userID, deviceID int64) (Device, error) {
	known, err := liveDevice(ctx, service.database.Read(), userID, deviceID)
	if err != nil {
		return Device{}, err
	}
	return Device{
		ID: known.ID, Name: known.Name, Platform: known.Platform, SoundOffsetMs: known.SoundOffsetMs,
		IsSignedIn: true,
	}, nil
}
