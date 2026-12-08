// SPDX-License-Identifier: AGPL-3.0-or-later

package readthrough

import (
	"strconv"
	"testing"

	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/raises/raisestest"
)

// loudnessArgumentsByFixture is the hash of each of loudnessFixtures' arguments at each version of
// the recipe wanted of its tracks (D649 §7). A version is added for a fixture with each raise that
// concerns it, and never changed after.
var loudnessArgumentsByFixture = map[string]map[int]string{
	"a stereo AAC track": {1: "034c7b10022c5b26f71ab0a2eccee584e2e427eac8963fc59ff53809bca1a033"},
	"a mono AAC track":   {1: "034c7b10022c5b26f71ab0a2eccee584e2e427eac8963fc59ff53809bca1a033"},
	"a 5.1 TrueHD, a stereo AC-3 and a 7.1 DTS track": {
		1: "4eebd1455367c5d506d91f155df492e4de61f6d83fbb17b2c7d962a35de17ac4",
	},
}

// loudnessFixture is a run of measurements the recipe's tests build, and the facts of each track it
// measures.
type loudnessFixture struct {
	name   string
	facts  []raises.Facts
	tracks []nodeproto.LoudnessTrack
}

// loudnessFixtures are the runs whose arguments stand for the recipe, of a Matroska film's tracks.
func loudnessFixtures() []loudnessFixture {
	track := func(codec string, channels int) raises.Facts {
		return raises.Facts{
			"format.formatNames": `["matroska","webm"]`, "sound.codec": `"` + codec + `"`,
			"sound.audio.channelCount": strconv.Itoa(channels),
		}
	}
	return []loudnessFixture{
		{"a stereo AAC track", []raises.Facts{track("aac", 2)}, []nodeproto.LoudnessTrack{
			{StreamIndex: 1, ChannelCount: 2},
		}},
		{"a mono AAC track", []raises.Facts{track("aac", 1)}, []nodeproto.LoudnessTrack{
			{StreamIndex: 1, ChannelCount: 1},
		}},
		{
			"a 5.1 TrueHD, a stereo AC-3 and a 7.1 DTS track",
			[]raises.Facts{track("truehd", 6), track("ac3", 2), track("dts", 8)},
			[]nodeproto.LoudnessTrack{
				{StreamIndex: 1, ChannelCount: 6}, {StreamIndex: 2, ChannelCount: 2}, {StreamIndex: 4, ChannelCount: 8},
			},
		},
	}
}

// TestLoudnessRecipe_HoldsEachRaiseToTheTracksItConcerns holds each run's arguments to the version of
// the recipe wanted of its tracks (D649 §7): a change to a run of tracks the newest raise does not
// concern fails, as they keep the measurement made before; one it concerns is recorded at the version
// raised to.
func TestLoudnessRecipe_HoldsEachRaiseToTheTracksItConcerns(t *testing.T) {
	t.Parallel()
	var fixtures []raisestest.Fixture
	for _, fixture := range loudnessFixtures() {
		fixtures = append(fixtures, raisestest.Fixture{
			Name: fixture.name, Facts: fixture.facts, Hash: raisestest.HashOf(loudnessOutput(fixture.tracks)),
		})
	}
	raisestest.HoldToTheirWord(t, raises.Set{}, raises.LoudnessRecipe, loudnessArgumentsByFixture, fixtures)
}
