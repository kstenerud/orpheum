// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"strconv"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/raises/raisestest"
)

// argumentsByFixture is, for each kind of stream, the hash of each of recipeFixtures' arguments at
// each version of its recipe wanted of the file or track it stands for (D649 §7). A version is added
// for a fixture with each raise that concerns it, and never changed after.
var argumentsByFixture = map[nodeproto.ChunkStreamKind]map[string]map[int]string{
	nodeproto.StreamPicture: {
		"H.264, the first chunks": {
			2: "6dc10f25d95b070e1df2f16984cc640311c29f45a1e484c7f571ec112c13bd25",
			3: "d9cf9cf2f6ca487fbcda1c3ffb61a7195293f6046897cba2a5f9604e462faefa",
		},
		"H.264, later chunks": {
			2: "ab6cbf1068dc60d2e96e1031120d6e9ea1cbe86ac6c6a763b63af79b64e69e41",
			3: "c5645ce5dcabd35bb9cd8f7e3ecb386deb5a26555ab3a76181ccde4ff7b84a92",
		},
		"H.264, led in": {
			2: "42b63a0f755a6f5757bca8905e8cf08c5fbda7fdfbd59dfeef63c649760ed927",
			3: "684711d5bbd6812908f2b5d2de182d6102cb4bdb97a285bd6cd00aed2c5e4144",
		},
		"HEVC re-timed, later chunks": {
			2: "95210813d9036c8d0d2975062a0f16923401ae50ac84e449414550ba5464e16b",
			3: "95210813d9036c8d0d2975062a0f16923401ae50ac84e449414550ba5464e16b",
		},
		"HEVC re-timed, led in": {
			2: "88b74859ebbdfa271955312b001288c4707210592944172bbfeb3038a7dd13dc",
			3: "88b74859ebbdfa271955312b001288c4707210592944172bbfeb3038a7dd13dc",
		},
	},
	// 5 changes no argument and concerns every file: every quality's store is made anew, once, as a node
	// whose encoder changes would continue its old encoder's stores (D663 §1). Its hashes, and 4's, were
	// recorded anew once, when Quick Sync was retired (D663 §2) and left the encoders hashed: the
	// arguments of those that remain did not change.
	nodeproto.StreamQuality: {
		"H.264, the first chunks": {
			4: "a8e69a6a852b60d6587457b4287d6978f4cdc5c46910424f937d35392744f4dc",
			5: "a8e69a6a852b60d6587457b4287d6978f4cdc5c46910424f937d35392744f4dc",
			6: "f04c063afd1d87ea7438ad7fe312276352389c966915c68b8e31c5cacf4ea27f",
		},
		"H.264, later chunks": {
			4: "5f1f64cde906362ace3090062bf96b1304dc13b7814a068dd4a4821b5e448030",
			5: "5f1f64cde906362ace3090062bf96b1304dc13b7814a068dd4a4821b5e448030",
			6: "b61efe43f7070a1b3edfa16e50e6f80c6be7bbb97cc9ffafa142ffc62ac4d83e",
		},
		"H.264, led in": {
			4: "3b62ba749a0ba8e3314a6d7ff18fb7812158d1dcabe32cc8f2e574d8fad38006",
			5: "3b62ba749a0ba8e3314a6d7ff18fb7812158d1dcabe32cc8f2e574d8fad38006",
			6: "5e44796f08a815f5b7df46aca385311873315f8bf08819589be32a53059b2ed2",
		},
		"HEVC re-timed, later chunks": {
			4: "4e6e3f15560bd8ce389f29c61a8ba8b6ab2e891be04269f1fc1a490d0b56cc1d",
			5: "4e6e3f15560bd8ce389f29c61a8ba8b6ab2e891be04269f1fc1a490d0b56cc1d",
			6: "3b189e5f2967aa333b19e5d45f608940f4f09a544bdfdcb929fc5d90b94116f7",
		},
	},
	nodeproto.StreamSound: {
		"stereo, the first chunks": {
			2: "5217988504c5b2e45e04bdd4ce54ea6d11bc5eb22a6d8e0e6b5512343321cf6c",
		},
		"stereo, later chunks": {
			2: "0acefab9158b513d4f2d3ea8f3fdf6483456df6a3b9c072e8d8cbef3265c0c9a",
		},
		"stereo boosted, led in": {
			2: "98565071cd60fb065dd4757aba3b06f518cd78ed94b6213d6f3a677bce10f64e",
		},
		"5.1 with a gain, later chunks": {
			2: "a441ed69a6182f1ddc2219cba910ffcae182405f899c0f42dc437088c8ca8f4b",
		},
		"5.1 with a gain boosted, led in": {
			2: "6b0ff3a3c7d174a6e3c47f6d23be26181a7749464a893d22ef2ff7b5bdd31516",
		},
		"5.1 with a gain read late and interleaved, led in": {
			2: "70d813d043a032d1971d1a1d825c10c91172c5fdce2d64f10b45e53d89580a22",
		},
		"stereo read late and interleaved, the first chunks": {
			2: "f0a6a7df1d39f215e3be85fc8edcc616271431186b966860399ad6b26d3fcd05",
		},
	},
	nodeproto.StreamSoundCopied: {
		"5.1, the first chunks": {
			1: "51509dea5c420135bc112acffeb85433a90fdee199ace9d740bfd41059c63f76",
		},
		"5.1, later chunks": {
			1: "029c9203d689d9aa364996fbab0a7857bbd5535173ea42092d037e2782d8f97f",
		},
		"5.1, led in": {
			1: "95ecdc12c75a97d69901212077c0abc43d5087db1f4a4757d4778fc95519c860",
		},
		"5.1 read late and interleaved, led in": {
			1: "95ecdc12c75a97d69901212077c0abc43d5087db1f4a4757d4778fc95519c860",
		},
		"5.1 read late and interleaved, the first chunks": {
			1: "51509dea5c420135bc112acffeb85433a90fdee199ace9d740bfd41059c63f76",
		},
	},
}

// raisedKindOf is the kind of raise of a kind of stream's recipe.
func raisedKindOf(kind nodeproto.ChunkStreamKind) raises.Kind {
	switch kind {
	case nodeproto.StreamPicture:
		return raises.PictureRecipe
	case nodeproto.StreamQuality:
		return raises.QualityRecipe
	case nodeproto.StreamSound:
		return raises.SoundRecipe
	case nodeproto.StreamSoundCopied:
		return raises.SoundCopiedRecipe
	}
	return raises.Kind(kind)
}

// chunkFixture is a run the recipes' tests build, and the facts of the file, and of the track for a
// sound, it stands for.
type chunkFixture struct {
	name    string
	facts   raises.Facts
	command nodeproto.MakeChunks
}

// recipeFixtures are the runs whose arguments stand for each kind's recipe: of the film's first
// chunks and later ones, led in and not, the picture H.264 and HEVC, re-timed and not, a quality on
// every encoder, a sound of two and of six channels, boosted, carrying a gain, read late and
// interleaved, and a track copied, of a Matroska film. Add a run here when a new kind of command
// changes what is made; the hashes change with it, so its recipe is raised.
func recipeFixtures() map[nodeproto.ChunkStreamKind][]chunkFixture {
	later := func(stream nodeproto.ChunkStream) nodeproto.MakeChunks {
		command := run(stream)
		command.LeadInMs, command.IsLedIn = 88_839, true
		return command
	}
	first := func(stream nodeproto.ChunkStream) nodeproto.MakeChunks {
		command := run(stream)
		command.FirstChunk, command.BoundsMs = 0, []int64{21, 3_236, 6_400}
		return command
	}
	retimed := func(command nodeproto.MakeChunks) nodeproto.MakeChunks {
		command.VideoCodec, command.NeedsPictureRetiming = "hevc", true
		return command
	}
	film := func(codec string) raises.Facts {
		return raises.Facts{"format.formatNames": `["matroska","webm"]`, "picture.codec": `"` + codec + `"`}
	}
	h264, hevc := film("h264"), film("hevc")
	ofTrack := func(codec string, channels int) raises.Facts {
		facts := film("h264")
		facts["sound.codec"], facts["sound.audio.channelCount"] = `"`+codec+`"`, strconv.Itoa(channels)
		return facts
	}
	picture := nodeproto.ChunkStream{Kind: nodeproto.StreamPicture}
	quality := nodeproto.ChunkStream{Kind: nodeproto.StreamQuality, BitRateKbps: 1200, Height: 480}
	stereo := nodeproto.SoundTrack{AudioTrackIndex: 0, ChannelCount: 2}
	surround := nodeproto.SoundTrack{AudioTrackIndex: 1, ChannelCount: 6, CarriedGainDB: -3.5}
	stereoFacts, surroundFacts := ofTrack("aac", 2), ofTrack("ac3", 6)
	sound := func(track nodeproto.SoundTrack, isBoosted bool) nodeproto.ChunkStream {
		return nodeproto.ChunkStream{Kind: nodeproto.StreamSound, Sound: &track, IsBoosted: isBoosted, SoundKbps: 96}
	}
	lateAndInterleaved := func(command nodeproto.MakeChunks) nodeproto.MakeChunks {
		command.SoundFirstPacketStretchMs, command.IsSoundInterleaved = 1_200, true
		return command
	}
	copied := nodeproto.ChunkStream{Kind: nodeproto.StreamSoundCopied, Sound: &surround}
	return map[nodeproto.ChunkStreamKind][]chunkFixture{
		nodeproto.StreamPicture: {
			{"H.264, the first chunks", h264, first(picture)},
			{"H.264, later chunks", h264, run(picture)},
			{"H.264, led in", h264, later(picture)},
			{"HEVC re-timed, later chunks", hevc, retimed(run(picture))},
			{"HEVC re-timed, led in", hevc, retimed(later(picture))},
		},
		nodeproto.StreamQuality: {
			{"H.264, the first chunks", h264, first(quality)},
			{"H.264, later chunks", h264, run(quality)},
			{"H.264, led in", h264, later(quality)},
			{"HEVC re-timed, later chunks", hevc, retimed(run(quality))},
		},
		nodeproto.StreamSound: {
			{"stereo, the first chunks", stereoFacts, first(sound(stereo, false))},
			{"stereo, later chunks", stereoFacts, run(sound(stereo, false))},
			{"stereo boosted, led in", stereoFacts, later(sound(stereo, true))},
			{"5.1 with a gain, later chunks", surroundFacts, run(sound(surround, false))},
			{"5.1 with a gain boosted, led in", surroundFacts, later(sound(surround, true))},
			{
				"5.1 with a gain read late and interleaved, led in", surroundFacts,
				lateAndInterleaved(later(sound(surround, false))),
			},
			{
				"stereo read late and interleaved, the first chunks", stereoFacts,
				lateAndInterleaved(first(sound(stereo, false))),
			},
		},
		nodeproto.StreamSoundCopied: {
			{"5.1, the first chunks", surroundFacts, first(copied)},
			{"5.1, later chunks", surroundFacts, run(copied)},
			{"5.1, led in", surroundFacts, later(copied)},
			{"5.1 read late and interleaved, led in", surroundFacts, lateAndInterleaved(later(copied))},
			{"5.1 read late and interleaved, the first chunks", surroundFacts, lateAndInterleaved(first(copied))},
		},
	}
}

// recipeArguments is the hash of the arguments the node builds for a fixture's command: an encoded
// quality's on every encoder, and on VAAPI decoded on the GPU too.
func recipeArguments(command nodeproto.MakeChunks) string {
	film := execx.Film{Path: "/films/a.mkv"}
	encoders := []encode.Encoder{encode.EncoderX264}
	if command.Stream.Kind == nodeproto.StreamQuality {
		encoders = append(encoders, encode.EncoderNVENC, encode.EncoderVAAPI)
	}
	var runs [][]string
	for _, encoder := range encoders {
		for _, decoding := range []encode.Decoding{encode.DecodedOnCPU, encode.DecodedOnGPU} {
			if decoding == encode.DecodedOnGPU && encoder != encode.EncoderVAAPI {
				continue
			}
			encoding := encode.Encoding{Encoder: encoder}
			runs = append(runs, Arguments(film, "/prepared/7/chunks-x/k/raw-1", command, encoding, decoding))
		}
	}
	return raisestest.HashOf(runs...)
}

// TestChunkRecipes_HoldEachRaiseToTheFilesItConcerns holds each run's arguments to the version of its
// kind's recipe wanted of the file, or the track, it stands for (D649 §7): a change to a run the
// newest raise does not concern fails, as its file keeps the store made before; one it concerns is
// recorded at the version raised to.
func TestChunkRecipes_HoldEachRaiseToTheFilesItConcerns(t *testing.T) {
	t.Parallel()
	for kind, each := range recipeFixtures() {
		var fixtures []raisestest.Fixture
		for _, fixture := range each {
			fixtures = append(fixtures, raisestest.Fixture{
				Name: fixture.name, Facts: []raises.Facts{fixture.facts},
				Hash: recipeArguments(fixture.command),
			})
		}
		raisestest.HoldToTheirWord(t, raises.Set{}, raisedKindOf(kind), argumentsByFixture[kind], fixtures)
	}
}
