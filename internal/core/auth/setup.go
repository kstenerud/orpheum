// SPDX-License-Identifier: AGPL-3.0-or-later

package auth

import (
	"context"
	"crypto/subtle"
	"encoding/binary"
	"errors"
	"fmt"
	"io"

	"github.com/kstenerud/orpheum/discovery/safe32code"
	"github.com/kstenerud/orpheum/internal/platform/randbytes"
	"github.com/kstenerud/orpheum/internal/store/sqlcgen"
)

// setupCodeChars is a setup code's length in safe32, as a device code is written (D223 §2): 60
// bits, like 7kqm-2xhp-9rtw, read however a person types it from the log.
const setupCodeChars = 12

var (
	// ErrSetupComplete is returned once any user exists: setup creates only the first admin.
	ErrSetupComplete = errors.New("setup is already complete")
	// ErrWrongSetupCode is returned for a code that is not the one in the log.
	ErrWrongSetupCode = errors.New("the setup code is wrong")
)

// SetupCodes keeps the pending setup code between runs and for `orpheum setup-code`. The state
// directory implements it; this package never touches a file.
type SetupCodes interface {
	// Read returns the stored code, or an error wrapping ErrNoSetupCode.
	Read() (string, error)
	Write(code string) error
	Remove() error
}

// ErrNoSetupCode is returned by SetupCodes.Read when no code is stored.
var ErrNoSetupCode = errors.New("no setup code is stored")

// EnsureSetupCode returns the code that gates the first-run wizard while no user exists,
// creating and storing one if there is none, so nobody else on the LAN can claim the admin
// account (audit-2026-09-23 §7). It returns "" once any user exists.
func (service *Service) EnsureSetupCode(ctx context.Context, codes SetupCodes) (string, error) {
	count, err := service.CountUsers(ctx)
	if err != nil {
		return "", err
	}
	if count > 0 {
		return "", codes.Remove()
	}
	code, err := codes.Read()
	if err != nil && !errors.Is(err, ErrNoSetupCode) {
		return "", fmt.Errorf("read the setup code: %w", err)
	}
	// A code an earlier release stored in another alphabet is replaced: safe32 cannot read it.
	if canonical, readErr := safe32code.Read(code, setupCodeChars); err == nil && readErr == nil && canonical == code {
		return code, nil
	}
	code, err = newSetupCode(service.random)
	if err != nil {
		return "", err
	}
	if err = codes.Write(code); err != nil {
		return "", fmt.Errorf("store the setup code: %w", err)
	}
	return code, nil
}

// CompleteSetup creates the first admin if code matches the stored one and no user exists yet,
// then removes the code. Checking for users and inserting happen in one write transaction, so two
// racing requests cannot both succeed.
func (service *Service) CompleteSetup(
	ctx context.Context, codes SetupCodes, code string, admin NewUser,
) (int64, error) {
	service.setupMutex.Lock()
	defer service.setupMutex.Unlock()
	stored, err := storedSetupCode(codes)
	if err != nil {
		return 0, err
	}
	if !isSetupCode(code, stored) {
		return 0, ErrWrongSetupCode
	}
	admin.Role = RoleAdmin
	var id int64
	err = service.database.Write(ctx, func(queries *sqlcgen.Queries) error {
		count, countErr := countUsers(ctx, queries)
		if countErr != nil {
			return countErr
		}
		if count > 0 {
			return ErrSetupComplete
		}
		var insertErr error
		id, insertErr = service.insertUser(ctx, queries, admin)
		return insertErr
	})
	if err != nil {
		return 0, err
	}
	if keepErr := service.keepRealmKeyOfUser(ctx, id, admin.Password); keepErr != nil {
		return 0, keepErr
	}
	return id, codes.Remove()
}

// setupCodeLimitKey is CheckSetupCode's one limiter key: before the first admin there is no person to
// count by, and a key for each network would let guesses from many addresses each have their own.
const setupCodeLimitKey = "setup-code"

// CheckSetupCode lets through a caller that knows the setup code while no account exists, for what the
// setup code grants beside making the first admin: a restore onto a new server (file-picker.md §9.4).
// ErrSetupComplete once any account exists; a wrong code is ErrWrongSetupCode, and counts in a limiter
// of its own, past which every code is ErrTooManySetupCodes, unchecked.
func (service *Service) CheckSetupCode(ctx context.Context, codes SetupCodes, code string) error {
	count, err := service.CountUsers(ctx)
	if err != nil {
		return err
	}
	if count > 0 {
		return ErrSetupComplete
	}
	stored, err := storedSetupCode(codes)
	if err != nil {
		return err
	}
	maxFailures, window, err := service.failurePolicy(ctx)
	if err != nil {
		return err
	}
	attemptedAt, isAllowed, _ := service.setupCodeChecks.attempt(window,
		map[string]int64{setupCodeLimitKey: maxFailures}, nil)
	if !isAllowed {
		return ErrTooManySetupCodes
	}
	if !isSetupCode(code, stored) {
		return ErrWrongSetupCode
	}
	service.setupCodeChecks.withdraw(attemptedAt, setupCodeLimitKey)
	return nil
}

// WithNoAccount runs write while no account exists, and while the first admin cannot be made: a restore's
// order is written by it, so an account made since its caller's CheckSetupCode refuses the order, and
// one asked for while it runs waits for it (file-picker.md §9.4). ErrSetupComplete, without running write,
// once any account exists.
func (service *Service) WithNoAccount(ctx context.Context, write func() error) error {
	service.setupMutex.Lock()
	defer service.setupMutex.Unlock()
	count, err := service.CountUsers(ctx)
	if err != nil {
		return err
	}
	if count > 0 {
		return ErrSetupComplete
	}
	return write()
}

// storedSetupCode is the setup code codes keeps; ErrSetupComplete when it keeps none.
func storedSetupCode(codes SetupCodes) (string, error) {
	stored, err := codes.Read()
	if errors.Is(err, ErrNoSetupCode) {
		return "", ErrSetupComplete
	}
	if err != nil {
		return "", fmt.Errorf("read the setup code: %w", err)
	}
	return stored, nil
}

// isSetupCode is whether typed, read however a person types it, is the stored code.
func isSetupCode(typed, stored string) bool {
	given, err := safe32code.Read(typed, setupCodeChars)
	return err == nil && subtle.ConstantTimeCompare([]byte(given), []byte(stored)) == 1
}

// newSetupCode is a new setup code: 60 random bits in safe32.
func newSetupCode(random io.Reader) (string, error) {
	raw, err := randbytes.Read(random, 8)
	if err != nil {
		return "", fmt.Errorf("make a setup code: %w", err)
	}
	return safe32code.Write(binary.BigEndian.Uint64(raw), setupCodeChars), nil
}
