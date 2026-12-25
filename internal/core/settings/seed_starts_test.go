// SPDX-License-Identifier: AGPL-3.0-or-later

package settings

// A changed starting value, and a floor under a setting, at the next start (D201, D861).

import (
	"errors"
	"slices"
	"strconv"
	"testing"

	"github.com/kstenerud/orpheum/internal/store/storetest"
)

func TestSeed_MovesOnlyUnmodifiedSettingsToAChangedStartingValue(t *testing.T) {
	t.Parallel()
	service, _ := newSeededService(t)
	ctx := t.Context()
	// As a database from an older release looks when this release changed both starting values:
	// one row still has the old starting value, unmodified; the other was set by a person.
	storetest.ExecRaw(t, service.database.Path(),
		"UPDATE setting SET value_json = '7', is_modified = 0 WHERE key = 'signinFailureLimit'",
		"UPDATE setting SET value_json = '6', is_modified = 1 WHERE key = 'secretLastCharsShown'")
	report, err := service.Seed(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Updated) != 1 || report.Updated[0] != SignInFailureLimit {
		t.Errorf("Seed updated %v, want only the unmodified setting", report.Updated)
	}
	if limit, err := service.Int(ctx, SignInFailureLimit); err != nil || limit != 5 {
		t.Errorf("the unmodified setting = %d, %v; want the new starting value 5", limit, err)
	}
	if lastCharsShown, err := service.Int(ctx, SecretLastCharsShown); err != nil || lastCharsShown != 6 {
		t.Errorf("the setting a person set = %d, %v; want it left at 6", lastCharsShown, err)
	}
	if again, err := service.Seed(ctx); err != nil || len(again.Updated) != 0 {
		t.Errorf("seeding again updated %v, %v; want nothing", again.Updated, err)
	}
}

// A server whose admin never chose follows shouldMapPorts' and shouldCheckForUpdates' new starts: the
// port mapping off, the update check on; one whose admin chose keeps the choice (D861 §3, §6).
func TestSeed_AServerWhoseAdminNeverChoseMovesToThePortMappingOffAndTheUpdateCheckOn(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	for _, check := range []struct {
		key                       Key
		earlierStart, chosen, now string
	}{
		{ShouldMapPorts, "true", "true", "false"},
		{ShouldCheckForUpdates, "null", "false", "true"},
	} {
		unchosen, _ := newSeededService(t)
		chose, _ := newSeededService(t)
		// As a database from the release before D861 looks: one admin never chose, one chose.
		storetest.ExecRaw(t, unchosen.database.Path(), "UPDATE setting SET value_json = '"+check.earlierStart+
			"', is_modified = 0 WHERE key = '"+string(check.key)+"'")
		storetest.ExecRaw(t, chose.database.Path(), "UPDATE setting SET value_json = '"+check.chosen+
			"', is_modified = 1 WHERE key = '"+string(check.key)+"'")
		for _, service := range []*Service{unchosen, chose} {
			if _, err := service.Seed(ctx); err != nil {
				t.Fatal(err)
			}
		}
		if on, err := unchosen.Bool(ctx, check.key); err != nil || strconv.FormatBool(on) != check.now {
			t.Errorf("%s, never chosen, after the start: %v, %v; want %s", check.key, on, err, check.now)
		}
		if on, err := chose.Bool(ctx, check.key); err != nil || strconv.FormatBool(on) != check.chosen {
			t.Errorf("%s, chosen, after the start: %v, %v; want the choice, %s", check.key, on, err, check.chosen)
		}
	}
}

// Argon2id's costs have OWASP's floor: Set refuses lower, and a start raises a stored cost below it,
// still marked as set, and reports it (D861 §1).
func TestSeed_RaisesAnArgon2CostBelowItsFloorAndSetRefusesOne(t *testing.T) {
	t.Parallel()
	service, owner := newSeededService(t)
	ctx := t.Context()
	for _, below := range []struct {
		key   Key
		value string
	}{{Argon2MemoryKiB, "19455"}, {Argon2Iterations, "1"}, {Argon2Parallelism, "0"}} {
		err := service.Set(ctx, jsonByKey(string(below.key), below.value), &owner, false)
		if !errors.Is(err, ErrInvalidValue) {
			t.Errorf("setting %s to %s: %v, want ErrInvalidValue", below.key, below.value, err)
		}
	}
	if err := service.Set(ctx, jsonByKey("argon2MemoryKib", "19456", "argon2Iterations", "2"), &owner,
		false); err != nil {
		t.Errorf("setting argon2id's costs to the floor: %v", err)
	}
	// As a database looks whose admin an older release let lower the costs.
	storetest.ExecRaw(t, service.database.Path(),
		"UPDATE setting SET value_json = '8' WHERE key = 'argon2MemoryKib'",
		"UPDATE setting SET value_json = '1' WHERE key = 'argon2Iterations'")
	report, err := service.Seed(ctx)
	if err != nil {
		t.Fatal(err)
	}
	want := []RaisedSetting{
		{Key: Argon2MemoryKiB, Was: 8, Now: 19456},
		{Key: Argon2Iterations, Was: 1, Now: 2},
	}
	if !slices.Equal(report.Raised, want) {
		t.Errorf("Seed raised %v, want %v", report.Raised, want)
	}
	entries, err := service.List(ctx, false)
	if err != nil {
		t.Fatal(err)
	}
	for _, raised := range want {
		entry := entryFor(t, entries, raised.Key)
		if string(entry.Value) != strconv.FormatInt(raised.Now, 10) || !entry.IsModified ||
			entry.SetByUserID == nil || *entry.SetByUserID != owner {
			t.Errorf("%s after the start: %+v, want %d, still set by the owner", raised.Key, entry, raised.Now)
		}
	}
	if again, err := service.Seed(ctx); err != nil || len(again.Raised) != 0 {
		t.Errorf("seeding again raised %v, %v; want nothing", again.Raised, err)
	}
}
