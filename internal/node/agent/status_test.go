// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/platform/selfuse"
)

func TestStatus_SaysWhatTheNodeUsesOfItsMachine(t *testing.T) {
	t.Parallel()
	read := func() (selfuse.Sample, error) {
		return selfuse.Sample{
			Scope: selfuse.ScopeGroup, CPUMicros: 7, HeldBytes: 8, CacheBytes: 9, PeakBytes: 10,
		}, nil
	}
	node := New("/nowhere", nodeproto.Hello{Name: "local"}, nil, Workers{ReadSelfUse: read},
		clocktest.NewFake(time.Date(2026, 11, 3, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	got := node.status(t.Context()).SelfUse
	want := nodeproto.SelfUse{Scope: "cgroup", CPUMicros: 7, HeldBytes: 8, CacheBytes: 9, PeakBytes: 10}
	if got == nil || *got != want {
		t.Errorf("the status's use of the machine = %+v, want %+v", got, want)
	}
}

func TestStatus_SaysNothingOfWhatTheNodeUsesWhenItCannotRead(t *testing.T) {
	t.Parallel()
	read := func() (selfuse.Sample, error) { return selfuse.Sample{}, errors.New("no /proc") }
	node := New("/nowhere", nodeproto.Hello{Name: "local"}, nil, Workers{ReadSelfUse: read},
		clocktest.NewFake(time.Date(2026, 11, 3, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	if got := node.status(t.Context()).SelfUse; got != nil {
		t.Errorf("the status's use of the machine = %+v, want none", got)
	}
}
