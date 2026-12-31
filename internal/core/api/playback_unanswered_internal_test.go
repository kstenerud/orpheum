// SPDX-License-Identifier: AGPL-3.0-or-later

package api

import (
	"context"
	"log/slog"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/playback"
	"github.com/kstenerud/orpheum/internal/testutil"
)

// leaves is a stand-in for the playback service that keeps each leave it is told.
type leaves struct {
	tokens       []string
	dispositions []playback.Disposition
	isAskDone    []bool
}

func (stand *leaves) Leave(
	ctx context.Context, token string, _ playback.Holder, gone playback.Disposition,
) (playback.Identity, error) {
	stand.tokens = append(stand.tokens, token)
	stand.dispositions = append(stand.dispositions, gone)
	stand.isAskDone = append(stand.isAskDone, ctx.Err() != nil)
	return playback.Identity{}, nil
}

// A playback started for an ask its player gave up on (the owner's production, 2026-12-31), or one
// whose answer failed after its start, is let go of as left, by a context of its own; one answered to
// an ask still waiting is kept.
func TestStartPlayback_LetsGoOfAPlaybackWhoseAskNoAnswerReaches(t *testing.T) {
	t.Parallel()
	server := NewServer(slog.New(slog.NewJSONHandler(&testutil.Log{}, nil)))
	given := map[string]struct {
		isAnswered, isGivenUp bool
		wantLeft              bool
	}{
		"answered":                   {isAnswered: true, isGivenUp: false, wantLeft: false},
		"answered, its ask given up": {isAnswered: true, isGivenUp: true, wantLeft: true},
		"failed after its start":     {isAnswered: false, isGivenUp: false, wantLeft: true},
		"failed, its ask given up":   {isAnswered: false, isGivenUp: true, wantLeft: true},
	}
	for name, each := range given {
		ctx, cancel := context.WithCancel(t.Context())
		if each.isGivenUp {
			cancel()
		}
		stand := &leaves{}
		server.leaveUnanswered(ctx, stand, "t", playback.Holder{}, each.isAnswered, nil)
		cancel()
		if !each.wantLeft {
			if len(stand.tokens) != 0 {
				t.Errorf("%s: let go of %v; want kept", name, stand.tokens)
			}
			continue
		}
		if len(stand.tokens) != 1 || stand.tokens[0] != "t" || stand.dispositions[0] != playback.Left {
			t.Errorf("%s: let go of %v as %v; want t as left", name, stand.tokens, stand.dispositions)
			continue
		}
		if stand.isAskDone[0] {
			t.Errorf("%s: let go of by the given-up ask's own context; want one of its own", name)
		}
	}
}
