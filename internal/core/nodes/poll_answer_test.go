// SPDX-License-Identifier: AGPL-3.0-or-later

package nodes

import (
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/core/settings"
	"github.com/kstenerud/orpheum/internal/core/settings/settingstest"
	"github.com/kstenerud/orpheum/internal/nodeproto"
)

// D891 §2: a poll's answer leaves out a configuration the node holds, named by its generation, and
// sends it whole again once it changes, or to a node that names another or none.
func TestCommands_LeaveOutAConfigurationTheNodeHolds(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	first, _ := harness.pollThroughHold(t, reply.NodeID, 0)
	if first.ConfigGeneration == "" || first.Tuning.ProgressEverySeconds == 0 {
		t.Fatalf("the first answer: %+v; want the configuration whole, with its generation", first)
	}
	held, _ := harness.pollThroughHoldHolding(t, reply.NodeID, 0, first.ConfigGeneration)
	if held.ConfigGeneration != first.ConfigGeneration || held.Tuning != (nodeproto.Tuning{}) ||
		held.Folders != nil || held.WatchFolders != nil || held.DeviceReaderLimits != nil {
		t.Errorf("an answer to a node holding the configuration: %+v; want it left out, its generation named",
			held)
	}
	other, _ := harness.pollThroughHoldHolding(t, reply.NodeID, 0, "another")
	if other.ConfigGeneration != first.ConfigGeneration || other.Tuning != first.Tuning {
		t.Errorf("an answer to a node holding another: %+v; want the configuration whole", other)
	}
	settingstest.Set(t, harness.settings, settings.NodeProgressEverySeconds, "7")
	changed, _ := harness.pollThroughHoldHolding(t, reply.NodeID, 0, first.ConfigGeneration)
	if changed.ConfigGeneration == first.ConfigGeneration || changed.Tuning.ProgressEverySeconds != 7 {
		t.Errorf("changed, the answer: %+v; want the configuration whole, under a new generation", changed)
	}
}

// The reply to a hello and each answer to a poll name the log level the logLevel setting holds then,
// so each node's log follows the one setting the core's does (D525 §1).
func TestHelloAndCommands_NameTheLogLevelTheSettingHolds(t *testing.T) {
	t.Parallel()
	harness := newFixture(t, time.Millisecond)
	reply := harness.hello(t, nodeproto.Hello{Name: "local"})
	if level := reply.Tuning.LogLevel; level != settings.LogLevelFromFile {
		t.Errorf("the hello's reply names log level %q; want the setting's starting %q", level,
			settings.LogLevelFromFile)
	}
	settingstest.Set(t, harness.settings, settings.LogLevel, `"debug"`)
	if commands, _ := harness.pollThroughHold(t, reply.NodeID, 0); commands.Tuning.LogLevel != "debug" {
		t.Errorf("the poll names log level %q; want the debug set", commands.Tuning.LogLevel)
	}
}

// A node posts its status at its own starting cadence until a core says one, so that cadence is the
// one the silence setting's starting value gives (the constants sweep, 2026-10-21).
func TestStatusEveryFor_ANodesCadenceBeforeACoreSaysIsTheSilenceSettingsStart(t *testing.T) {
	t.Parallel()
	if every := StatusEveryFor(settings.StartingDuration(settings.NodeSilentAfterSeconds)); every !=
		nodeproto.StartingStatusEverySeconds {
		t.Errorf("a node posts every %d s before a core says; nodeSilentAfterSeconds' start gives %d s",
			nodeproto.StartingStatusEverySeconds, every)
	}
}
