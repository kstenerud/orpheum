// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// An ask that planned no run says, and its store keeps for the wait it leaves uncovered, how the run
// from its chunk was judged against the player that jumped away from it (D353) and the chunk each
// player stands on: a cast receiver sat black for 40 s on a chunk no run was planned for, and at info
// nothing said why (production, 2026-12-07). A wait begun after the ask finds nothing kept for it.
func TestWant_AnAskThatPlansNoRunSaysAndKeepsWhy(t *testing.T) {
	t.Parallel()
	service, _ := chunksFixture(t, newFakeQueue(), fakeNode{})
	var logs bytes.Buffer
	service.logger = slog.New(slog.NewJSONHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	wanted := wantedBy(service)
	picture := Stream{Kind: nodeproto.StreamPicture}
	dir := testStoreDir(t, service, picture, mustGrid(t, service).ID())
	wanted.say(playingAt(picture, 20))
	askedAt := service.clock.Now()
	chunk := StoreFile{fileID: 1, kind: OnKeyframes, stream: picture, storeDir: dir, chunk: 3, runFrom: 3}
	if err := service.Want(t.Context(), chunk); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		testutil.EventInJSON("noRunPlanned"), `"wantedChunk":3,`, `"filmInterestChunks":[20]`,
		`"jumpsJudged":1,`, `"makingChunk":3,`, `"neededChunk":20,`,
	} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("the log lacks %s:\n%s", want, logs.String())
		}
	}
	planned, isKept := service.NoRunPlannedFor(chunk, askedAt)
	if !isKept || planned.wantedChunk != 3 || len(planned.jumps) != 1 || planned.jumps[0].needed != 20 {
		t.Errorf("the store kept %+v, %t; want the ask for chunk 3 judged against the jump to 20", planned, isKept)
	}
	if _, isKept = service.NoRunPlannedFor(chunk, askedAt.Add(1)); isKept {
		t.Error("a wait begun after the ask found it kept for it")
	}
}
