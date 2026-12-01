// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/together"
)

// A device whose outbox overflows is closed once, and the line says whose device it was, so a
// member's "it dropped me" can be found by its session, membership and device (the logging drill
// of 2026-12-01).
func TestOutboxSender_AnOverflowIsSaidWithWhoseDeviceItWas(t *testing.T) {
	t.Parallel()
	logs := &bytes.Buffer{}
	server := NewServer(slog.New(slog.NewJSONHandler(logs, nil)))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	outbox := make(chan together.Outbound, 1)
	var whose atomic.Pointer[[]any]
	whose.Store(&[]any{"sessionId", "session-7", "memberId", "member-3", "deviceId", "device-9"})
	send := server.outboxSender(ctx, outbox, &whose, cancel)
	for range 3 {
		send(together.Outbound{})
	}
	if ctx.Err() == nil {
		t.Fatal("a device whose outbox overflowed was not closed")
	}
	logged := logs.String()
	want := `"msg":"watch together: a device fell too far behind; closing it","component":"api",` +
		`"logEvent":"deviceFellBehind",` +
		`"sessionId":"session-7","memberId":"member-3","deviceId":"device-9"`
	if !strings.Contains(logged, want) {
		t.Errorf("the overflow line does not say %s:\n%s", want, logged)
	}
	if count := strings.Count(logged, "deviceFellBehind"); count != 1 {
		t.Errorf("the overflow said %d times; want once:\n%s", count, logged)
	}
}
