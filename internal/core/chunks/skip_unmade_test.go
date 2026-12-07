// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"encoding/json"
	"errors"
	"os"
	"testing"
)

// skipUnmadeVectors is testdata/skip-unmade.json, which web/packages/player's skip-unmade.test.ts
// reads too: the cap, and stretches of chunks given up from where a start is.
type skipUnmadeVectors struct {
	SkipsAtMostMs int64 `json:"skipsAtMostMs"`
	Stretches     []struct {
		Name    string `json:"name"`
		GivenUp int    `json:"givenUp"`
		Stops   bool   `json:"stops"`
	} `json:"stretches"`
}

// A start steps over at most the stretch of chunks given up its player steps over, 120 s, and past
// it is refused, ErrCannotBeMade, as its player stops past it (the owner, 2026-12-07: "Stop skipping
// at 120s"). Before, a start stepped over every chunk given up to the film's end. The cap is the
// file's, the player's too, so one side's changed alone fails a test.
func TestStartOnLadder_AStartSkipsAtMostWhatItsPlayerSkips(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("testdata/skip-unmade.json")
	if err != nil {
		t.Fatal(err)
	}
	var vectors skipUnmadeVectors
	if err := json.Unmarshal(data, &vectors); err != nil {
		t.Fatal(err)
	}
	if vectors.SkipsAtMostMs != skipUnmadeMostMs || len(vectors.Stretches) == 0 {
		t.Fatalf("the file's cap = %d; the start's is %d", vectors.SkipsAtMostMs, skipUnmadeMostMs)
	}
	for _, stretch := range vectors.Stretches {
		t.Run(stretch.Name, func(t *testing.T) {
			t.Parallel()
			service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
			givenUp := []int{}
			for chunk := 9; chunk < 9+stretch.GivenUp; chunk++ { // the start's chunk, at 90 s
				givenUp = append(givenUp, chunk)
			}
			giveUpTwin(t, service, givenUp...)
			offer, err := service.StartOnLadder(t.Context(), Playback{FileID: 1, HasStartingAudio: true}, 95_000, 0)
			if stretch.Stops {
				if !errors.Is(err, ErrCannotBeMade) {
					t.Errorf("a start past %d chunks given up = %+v, %v; want ErrCannotBeMade",
						stretch.GivenUp, offer, err)
				}
				return
			}
			if want := int64(90_000 + 10_000*stretch.GivenUp); err != nil || offer.FromMs != want {
				t.Errorf("a start past %d chunks given up = %+v, %v; want it from %d ms",
					stretch.GivenUp, offer, err, want)
			}
		})
	}
}
