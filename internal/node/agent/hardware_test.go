// SPDX-License-Identifier: AGPL-3.0-or-later

package agent

import (
	"log/slog"
	"slices"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/confine"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/platform/clock/clocktest"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// Hardware found once the trials the card refused an encode session at the start were tried again is
// said to the core at once, in a hello under the same start, without waiting for a tick and without
// ending the node's run, so the core and the System page have the answer (D668).
func TestAgent_HardwareTakenIsSaidAtOnceInAHelloUnderTheSameStart(t *testing.T) {
	t.Parallel()
	core, socket := startFakeCore(t)
	now := clocktest.NewFake(time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC))
	refused := nodeproto.Hardware{
		ChosenEncoder: "h264_nvenc", Trials: []nodeproto.EncoderTrial{{Encoder: "h264_nvenc"}},
	}
	hello := nodeproto.Hello{Name: "local", StartID: "start-1", Capacity: testCapacity, Hardware: refused}
	node := New(socket, hello, []*confine.MediaRoot{}, Workers{Scanner: fakeScanner{}, Artworker: fakeArtworker{}},
		now, slog.New(slog.DiscardHandler))
	finished := make(chan error, 1)
	go func() { finished <- node.Run(t.Context(), make(chan time.Time)) }()
	testutil.Receive(t, core.helloHeard, "the first hello")
	failed := nodeproto.Hardware{ChosenEncoder: "libx264", EncodeSpeedPercent: 40, Trials: []nodeproto.EncoderTrial{
		{Encoder: "h264_nvenc", Failure: "no CUDA-capable device is detected"},
	}}
	node.TakeHardware(failed, []string{"remux", "aac"})
	testutil.Receive(t, core.helloHeard, "the hello saying the hardware again")
	core.mutex.Lock()
	hellos := slices.Clone(core.hellos)
	core.mutex.Unlock()
	again := hellos[len(hellos)-1]
	if again.StartID != "start-1" || !slices.Equal(again.Capabilities, []string{"remux", "aac"}) ||
		again.Hardware.ChosenEncoder != "libx264" || again.Hardware.EncodeSpeedPercent != 40 ||
		len(again.Hardware.Trials) != 1 || again.Hardware.Trials[0].Failure == "" {
		t.Errorf("the hello again said %+v; want the hardware taken under start-1", again)
	}
	select {
	case err := <-finished:
		t.Errorf("the node's run ended with %v; want it going", err)
	default:
	}
}
