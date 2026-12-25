// SPDX-License-Identifier: AGPL-3.0-or-later

package settingstest

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/store"
	"github.com/kstenerud/orpheum/internal/store/storetest"
)

// Seeded writes every setting's starting value into database, lowers argon2id's costs to argon2's
// least, and returns the service.
//
// The costs are below the floor Set refuses (D861 §1), so they are written to the file directly, after
// the seed that would raise them, and the service returned is a new one that reads them from it: a
// hash at the floor takes tens of milliseconds, and the tests hash thousands of passwords.
func Seeded(tb testing.TB, database *store.Database) *settings.Service {
	tb.Helper()
	fakeClock := clocktest.NewFake(time.Date(2026, time.September, 24, 0, 0, 0, 0, time.UTC))
	logger := slog.New(slog.NewTextHandler(tb.Output(), nil))
	if _, err := settings.NewService(database, fakeClock, logger).Seed(tb.Context()); err != nil {
		tb.Fatalf("seed the settings: %v", err)
	}
	storetest.ExecRaw(tb, database.Path(), fmt.Sprintf(
		"UPDATE setting SET value_json = CASE key WHEN '%s' THEN '8' ELSE '1' END, is_modified = 1 "+
			"WHERE key IN ('%s', '%s', '%s')", settings.Argon2MemoryKiB,
		settings.Argon2MemoryKiB, settings.Argon2Iterations, settings.Argon2Parallelism))
	return settings.NewService(database, fakeClock, logger)
}

// Set changes one server setting to a JSON value through the raw path, as /config does.
func Set(tb testing.TB, service *settings.Service, key settings.Key, value string) {
	tb.Helper()
	encoded := map[string]json.RawMessage{string(key): json.RawMessage(value)}
	if err := service.Set(tb.Context(), encoded, nil, false); err != nil {
		tb.Fatalf("set %s to %s: %v", key, value, err)
	}
}
