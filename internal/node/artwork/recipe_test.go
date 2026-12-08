// SPDX-License-Identifier: AGPL-3.0-or-later

package artwork

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"
	"time"

	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/raises/raisestest"
)

// stillArgumentsByRecipe is a hash of the FFmpeg arguments the node builds for a frame still of a
// fixed set of videos at each nodeproto.FrameStillRecipe (D536). A version is added here with each
// raise of it, and never changed after.
var stillArgumentsByRecipe = map[int]string{
	// 1 is the recipe as it was when recipes were first counted (D536).
	1: "fec27885512c37955b638910df0db06ac221d2ea4b87445bff43dce5130be208",
}

// stillArgumentsByFixture is the hash of each of stillFixtures' arguments at each version of the
// recipe wanted of its file (D649 §7). A version is added for a fixture with each raise that
// concerns it, and never changed after.
var stillArgumentsByFixture = map[string]map[int]string{
	"an H.264 picture from its start": {
		1: "7ec6c050c1bc7b6f73153677365a8de67d7dd0f191c93420ca137b189e1ba8da",
	},
	"an HEVC picture a minute in": {
		1: "d0cc80a8fdeb136e4ac535077a003b9480c9551561606c4c3edd4187fa58fe93",
	},
	"an MPEG-2 picture an hour and a half in": {
		1: "f349fd0135c5aa992f4f02dde2b94beb5062a404ea2f1f922c393cd7abb6364e",
	},
}

// stillFixture is a frame still the recipe's tests take, and the facts of the file it stands for.
type stillFixture struct {
	name        string
	facts       raises.Facts
	streamIndex int
	from        time.Duration
}

// stillFixtures are the stills whose arguments stand for the recipe, of a Matroska film's picture.
func stillFixtures() []stillFixture {
	matroska := func(codec string) raises.Facts {
		return raises.Facts{"format.formatNames": `["matroska","webm"]`, "picture.codec": `"` + codec + `"`}
	}
	return []stillFixture{
		{"an H.264 picture from its start", matroska("h264"), 0, 0},
		{"an HEVC picture a minute in", matroska("hevc"), 2, 61 * time.Second},
		{
			"an MPEG-2 picture an hour and a half in", matroska("mpeg2video"), 1,
			90*time.Minute + 1500*time.Millisecond,
		},
	}
}

// arguments are the FFmpeg arguments of fixture's still.
func (fixture stillFixture) arguments() []string {
	return stillArguments(execx.Film{Path: "/films/a.mkv"}.Input(), fixture.streamIndex, false, fixture.from)
}

// TestFrameStillRecipe_IsRaisedWithAnyChangeToItsArguments holds that the FFmpeg arguments of a frame
// still are the ones nodeproto.FrameStillRecipe was raised for (D536): a change to how a still is
// chosen or written without raising it, which would leave every still taken before shown as this
// recipe's, or a raise without its arguments recorded, fails. A change to how Derive re-encodes the
// still into its sizes is the review's.
func TestFrameStillRecipe_IsRaisedWithAnyChangeToItsArguments(t *testing.T) {
	t.Parallel()
	var lines []string
	for _, still := range []struct {
		streamIndex int
		from        time.Duration
	}{{0, 0}, {2, 61 * time.Second}, {1, 90*time.Minute + 1500*time.Millisecond}} {
		arguments := stillArguments(execx.Film{Path: "/films/a.mkv"}.Input(), still.streamIndex, false, still.from)
		lines = append(lines, strings.Join(arguments, "\x00"))
	}
	sum := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	got := hex.EncodeToString(sum[:])
	if want, recorded := stillArgumentsByRecipe[nodeproto.FrameStillRecipe]; !recorded || want != got {
		t.Errorf("a frame still's arguments are %s; FrameStillRecipe %d records %q. Changing how a still is "+
			"taken raises nodeproto.FrameStillRecipe, and the new version's arguments are recorded in "+
			"stillArgumentsByRecipe", got, nodeproto.FrameStillRecipe, want)
	}
}

// TestFrameStillRecipe_HoldsEachRaiseToTheFilesItConcerns holds each still's arguments to the
// version of the recipe wanted of its file (D649 §7): a change to a still the newest raise does not
// concern fails, as its file keeps the still taken before; one it concerns is recorded at the
// version raised to.
func TestFrameStillRecipe_HoldsEachRaiseToTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	var fixtures []raisestest.Fixture
	for _, still := range stillFixtures() {
		fixtures = append(fixtures, raisestest.Fixture{
			Name: still.name, Facts: []raises.Facts{still.facts}, Hash: raisestest.HashOf(still.arguments()),
		})
	}
	raisestest.HoldToTheirWord(t, raises.Set{}, raises.FrameStillRecipe, stillArgumentsByFixture, fixtures)
}
