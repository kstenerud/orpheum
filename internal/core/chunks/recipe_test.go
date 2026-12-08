// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/core/chunks/qualities"
	"github.com/kstenerud/orpheum/internal/core/library"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
)

// Each stream's store is named by the recipe of how the node makes it too: at its first version, as
// it was named before recipes were counted, so the deploy that counted them made no store again; at
// a raised one, by another key of the same length on the same grid, so a store the old recipe made is
// never served or continued as the new's (D536).
func TestStoreKey_EachStreamsStoreIsNamedByItsRecipeItsFirstVersionAsBefore(t *testing.T) {
	t.Parallel()
	probe := nodeproto.Probe{
		Format: nodeproto.ProbeFormat{FormatNames: []string{"matroska"}},
		Streams: []nodeproto.ProbeStream{
			{StreamIndex: 0, Kind: "video", Codec: "h264", Video: nodeproto.ProbeVideo{Width: 1920, Height: 1080}},
			{StreamIndex: 1, Kind: "audio", Codec: "ac3", Audio: nodeproto.ProbeAudio{ChannelCount: 6}},
		},
	}
	const gridID = "0123456789abcdef"
	picture, sound := library.PictureChunksFactsKey(probe), library.SoundChunksFactsKey(probe, 0)
	encoded := sha256.Sum256([]byte(picture + ";encode=sourceTimeBase"))
	for _, each := range []struct {
		stream Stream
		recipe int
		before string
	}{
		{Stream{Kind: nodeproto.StreamPicture}, nodeproto.PictureRecipe, gridID + picture},
		{
			Stream{Kind: nodeproto.StreamQuality, Quality: qualities.Quality{Kbps: 1200, Height: 480}},
			nodeproto.QualityRecipe, gridID + hex.EncodeToString(encoded[:])[:gridIDHexLength],
		},
		{Stream{Kind: nodeproto.StreamSound, SoundKbps: 96}, nodeproto.SoundRecipe, gridID + sound},
		{Stream{Kind: nodeproto.StreamSoundCopied}, nodeproto.SoundCopiedRecipe, gridID + sound},
	} {
		name := each.stream.Name()
		if key := storeKeyAt(gridID, probe, each.stream, 1); key != each.before {
			t.Errorf("%s's store at its first recipe is %s; want it as before, %s", name, key, each.before)
		}
		if key, want := StoreKey(gridID, probe, each.stream), storeKeyAt(gridID, probe, each.stream,
			each.recipe); key != want {
			t.Errorf("%s's store is %s; want it at its recipe's version, %s", name, key, want)
		}
		raised := storeKeyAt(gridID, probe, each.stream, 2)
		if raised == each.before || len(raised) != len(each.before) || !strings.HasPrefix(raised, gridID) {
			t.Errorf("%s's store at a raised recipe is %s; want another on its grid, as long as %s",
				name, raised, each.before)
		}
	}
}

// raisedFor is the shipped raises with kind raised once more for the files whose fact is one of
// values.
func raisedFor(t *testing.T, kind raises.Kind, fact string, values ...string) raises.Set {
	t.Helper()
	set, err := raises.Set{}.Raised(kind, raises.Raise{
		Version: raises.Newest(kind) + 1, Why: "a test's: one kind of file is made anew",
		Concerns: []raises.Concern{{Facts: map[string][]string{fact: values}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	return set
}

// D649 §1, §2: a raise of a stream's recipe renames the stores only of the files, and for a sound
// only of the tracks, whose facts it concerns; every other store keeps its name, so it is served
// still, and the shipped raises name every store as before.
func TestStoreKey_ARaiseRenamesOnlyTheStoresOfTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	const gridID = "0123456789abcdef"
	filmOf := func(picture string, sounds ...string) nodeproto.Probe {
		probe := nodeproto.Probe{
			Format: nodeproto.ProbeFormat{FormatNames: []string{"matroska"}},
			Streams: []nodeproto.ProbeStream{
				{StreamIndex: 0, Kind: "video", Codec: picture, Video: nodeproto.ProbeVideo{Width: 1920, Height: 1080}},
			},
		}
		for index, codec := range sounds {
			probe.Streams = append(probe.Streams, nodeproto.ProbeStream{
				StreamIndex: index + 1, Kind: "audio", Codec: codec, Audio: nodeproto.ProbeAudio{ChannelCount: 6},
			})
		}
		return probe
	}
	mixed, plain := filmOf("hevc", "ac3", "aac"), filmOf("h264", "aac")
	picture := Stream{Kind: nodeproto.StreamPicture}
	quality := Stream{Kind: nodeproto.StreamQuality, Quality: qualities.Quality{Kbps: 1200, Height: 480}}
	soundOf := func(track int) Stream {
		return Stream{Kind: nodeproto.StreamSound, SoundKbps: 96, AudioTrackIndex: track}
	}
	for _, each := range []struct {
		name    string
		set     raises.Set
		probe   nodeproto.Probe
		stream  Stream
		renamed bool
	}{
		{"the AC-3 track's sound", raisedFor(t, raises.SoundRecipe, "sound.codec", "ac3"), mixed, soundOf(0), true},
		{"the AAC track's sound", raisedFor(t, raises.SoundRecipe, "sound.codec", "ac3"), mixed, soundOf(1), false},
		{"an AAC film's sound", raisedFor(t, raises.SoundRecipe, "sound.codec", "ac3"), plain, soundOf(0), false},
		{"the AC-3 film's picture", raisedFor(t, raises.SoundRecipe, "sound.codec", "ac3"), mixed, picture, false},
		{"the HEVC film's picture", raisedFor(t, raises.PictureRecipe, "picture.codec", "hevc"), mixed, picture, true},
		{"an H.264 film's picture", raisedFor(t, raises.PictureRecipe, "picture.codec", "hevc"), plain, picture, false},
		{"the HEVC film's quality", raisedFor(t, raises.QualityRecipe, "picture.codec", "hevc"), mixed, quality, true},
		{"an H.264 film's quality", raisedFor(t, raises.QualityRecipe, "picture.codec", "hevc"), plain, quality, false},
	} {
		shipped := StoreKey(gridID, each.probe, each.stream)
		if key := storeKeyWith(raises.Set{}, gridID, each.probe, each.stream); key != shipped {
			t.Errorf("%s's store under the shipped raises is %s; want it as StoreKey names it, %s",
				each.name, key, shipped)
		}
		if key := storeKeyWith(each.set, gridID, each.probe, each.stream); (key != shipped) != each.renamed {
			t.Errorf("after the raise, %s's store is %s, was %s; want it renamed: %t",
				each.name, key, shipped, each.renamed)
		}
	}
}
