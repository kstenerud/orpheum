// SPDX-License-Identifier: AGPL-3.0-or-later

package fdproxy

import (
	"errors"
	"testing"

	"github.com/kstenerud/orpheum/pkg/guard"
)

// A panic in the node's own code serving a channel fails its run, and the node goes on: the run's
// account holds the panic as its failure.
func TestChannel_APanicServingTheFilmFailsTheRun(t *testing.T) {
	t.Parallel()
	config := testConfig(newFilm(1000))
	proceed := make(chan struct{})
	config.OnOpened = func() {
		// The open is answered before the panic, so the fake's read is not cut short.
		select {
		case <-proceed:
		case <-t.Context().Done():
		}
		panic("the node's own code serving the film")
	}
	channel, fake := startFake(t, config)
	fake.open(256, 4)
	close(proceed)
	fake.exit()
	account := channel.Finish()
	panicked := (*guard.PanicError)(nil)
	if !errors.As(account.Failure, &panicked) {
		t.Errorf("the run's failure is %v; want the panic", account.Failure)
	}
}
