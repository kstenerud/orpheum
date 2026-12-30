// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"errors"
	"log/slog"
	"path/filepath"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/node/nodetest"
	"github.com/kstenerud/orpheum/internal/node/prepared"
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

func TestStatus_CarriesWhatThePreparedDirectoryHolds(t *testing.T) {
	t.Parallel()
	usage := prepared.Usage{UsedBytes: 10, BudgetBytes: 100, DiskUsedPercent: 50, DiskUsedLimitPercent: 95}
	node := New("/nowhere", nodeproto.Hello{Name: "local"}, nil, Workers{PreparedShelf: fakePreparedShelf{usage}},
		clocktest.NewFake(time.Date(2026, 9, 27, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	got := node.status(t.Context()).PreparedUsage
	want := nodeproto.PreparedUsage{UsedBytes: 10, BudgetBytes: 100, DiskUsedPercent: 50, DiskUsedLimitPercent: 95}
	if got == nil || *got != want {
		t.Errorf("the status's prepared usage = %+v, want %+v (D217 §5)", got, want)
	}
}

func TestStatus_CarriesTheDisksOfTheRootsAndThePreparedDirectory(t *testing.T) {
	t.Parallel()
	root := nodetest.OpenMediaRoot(t, t.TempDir())
	gone := filepath.Join(t.TempDir(), "gone")
	node := New("/nowhere", nodeproto.Hello{Name: "local"}, []*confine.MediaRoot{root},
		Workers{PreparedDirectory: gone},
		clocktest.NewFake(time.Date(2026, 9, 27, 12, 0, 0, 0, time.UTC)), slog.New(slog.DiscardHandler))
	disks := node.status(t.Context()).Disks
	if len(disks) != 2 || disks[0].Path != root.Path() || disks[0].TotalBytes <= 0 || disks[0].Failure != "" {
		t.Fatalf("the status's disks = %+v; want the root's measured, then the prepared directory's (D225)", disks)
	}
	if disks[1].Path != gone || disks[1].Failure == "" {
		t.Errorf("a prepared directory that cannot be measured = %+v; want why", disks[1])
	}
}
