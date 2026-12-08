// SPDX-License-Identifier: AGPL-3.0-or-later

package chunks

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"github.com/kstenerud/orpheum/internal/node/encode"
	"github.com/kstenerud/orpheum/internal/node/execx"
	"github.com/kstenerud/orpheum/internal/nodeproto"
	"github.com/kstenerud/orpheum/internal/raises"
	"github.com/kstenerud/orpheum/internal/raises/raisestest"
)

// argumentsByRecipe is, for each kind of stream the node makes, a hash of the FFmpeg arguments it
// builds for recipeCommands at each version of its recipe (nodeproto.PictureRecipe and the others,
// D536). A version is added here with each raise of its recipe, and never changed after.
var argumentsByRecipe = map[nodeproto.ChunkStreamKind]map[int]string{
	// 1 is each recipe as it was when recipes were first counted (D536).
	nodeproto.StreamPicture: {
		1: "24105f918eb0face5621f7a11e395f10cfdc6ec96f3505cc4c6d30dd53b98c42",
		// 2 holds the picture's last picture to its run's end (pictureToItsRunsEnd, D578; file 18306).
		2: "4da4a2345ce1b2c738ad62d06e3a17513fdfb8aae665ca92e67dac809d1ffc2f",
	},
	nodeproto.StreamQuality: {
		1: "3dae99adffc429ad6e1b43218dcebdba9872491d21de6284ce4b663e505e9a72",
		// 2 starts an encode's times at its first picture (encode's startAtZero; file 1282).
		2: "c0b8e05bfa25c9376524041e42639df2b9f0469c3823a24244aeab822438d273",
		// 3 decodes and scales a VAAPI node's picture on the GPU, where the card can (the owner, 2026-11-27).
		3: "41fbd942161c0054715102767263d4b8a07049dcbc7cd79e5003ddb923f814e8",
		// 4 holds the picture's last picture to its run's end, as the copied picture's 2 (D578).
		4: "24f92b8eb0a19406f7e44c5af9cafed18e720396939172656793fdea075a25f1",
	},
	nodeproto.StreamSound: {
		1: "169f1b599b8d85925f4efdeab2496fc4123af216b1e3e99f5785b94e6aee5615",
		// 2 pads a sound with silence to its run's end (soundToItsRunsEnd, D577; file 18306).
		2: "f454b0549e7ede4518e3953aa0f1ee649b5e60d96203fbf19f59c84fb16c5d67",
	},
	nodeproto.StreamSoundCopied: {1: "19ac78897a3cc6de988e058419c40f131722ee1acf5973b4b1a69548bb2feac4"},
}

// recipeOf is the recipe of a kind of stream, and its constant's name.
func recipeOf(kind nodeproto.ChunkStreamKind) (int, string) {
	switch kind {
	case nodeproto.StreamPicture:
		return nodeproto.PictureRecipe, "PictureRecipe"
	case nodeproto.StreamQuality:
		return nodeproto.QualityRecipe, "QualityRecipe"
	case nodeproto.StreamSound:
		return nodeproto.SoundRecipe, "SoundRecipe"
	case nodeproto.StreamSoundCopied:
		return nodeproto.SoundCopiedRecipe, "SoundCopiedRecipe"
	}
	return 0, string(kind)
}

// argumentsByFixture is, for each kind of stream, the hash of each of recipeFixtures' arguments at
// each version of its recipe wanted of the file or track it stands for (D649 §7). A version is added
// for a fixture with each raise that concerns it, and never changed after.
var argumentsByFixture = map[nodeproto.ChunkStreamKind]map[string]map[int]string{
	nodeproto.StreamPicture: {
		"H.264, the first chunks":     {2: "6dc10f25d95b070e1df2f16984cc640311c29f45a1e484c7f571ec112c13bd25"},
		"H.264, later chunks":         {2: "ab6cbf1068dc60d2e96e1031120d6e9ea1cbe86ac6c6a763b63af79b64e69e41"},
		"H.264, led in":               {2: "42b63a0f755a6f5757bca8905e8cf08c5fbda7fdfbd59dfeef63c649760ed927"},
		"HEVC re-timed, later chunks": {2: "95210813d9036c8d0d2975062a0f16923401ae50ac84e449414550ba5464e16b"},
		"HEVC re-timed, led in":       {2: "88b74859ebbdfa271955312b001288c4707210592944172bbfeb3038a7dd13dc"},
	},
	nodeproto.StreamQuality: {
		"H.264, the first chunks":     {4: "4118502e113b93d6620c440ca4f59b80b7415832345076d9bb5565efa0acd972"},
		"H.264, later chunks":         {4: "9924d6eb377c1cd6c34af8ed2b07f67f3bbae60aa7e06f7a8a802e97d63df2af"},
		"H.264, led in":               {4: "421e0c6da64dd71501598fe03c385170c76e5b0c8201c1d1b49646c7c224baab"},
		"HEVC re-timed, later chunks": {4: "9c7fe59dfbcc82e95792bc264c14d2a1eef3549482bd099857a8ae6e2591e585"},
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

// recipeCommands are recipeFixtures' runs, in their order, by kind.
func recipeCommands() map[nodeproto.ChunkStreamKind][]nodeproto.MakeChunks {
	commands := map[nodeproto.ChunkStreamKind][]nodeproto.MakeChunks{}
	for kind, fixtures := range recipeFixtures() {
		for _, fixture := range fixtures {
			commands[kind] = append(commands[kind], fixture.command)
		}
	}
	return commands
}

// recipeArguments is a hash of the arguments the node builds for each of a kind's recipeCommands,
// an encoded quality's on every encoder, and on VAAPI decoded on the GPU too.
func recipeArguments(commands []nodeproto.MakeChunks) string {
	film := execx.Film{Path: "/films/a.mkv"}
	var lines []string
	for _, command := range commands {
		encoders := []encode.Encoder{encode.EncoderX264}
		if command.Stream.Kind == nodeproto.StreamQuality {
			encoders = append(encoders, encode.EncoderQuickSync, encode.EncoderNVENC, encode.EncoderVAAPI)
		}
		for _, encoder := range encoders {
			for _, decoding := range []encode.Decoding{encode.DecodedOnCPU, encode.DecodedOnGPU} {
				if decoding == encode.DecodedOnGPU && encoder != encode.EncoderVAAPI {
					continue
				}
				encoding := encode.Encoding{Encoder: encoder}
				arguments := Arguments(film, "/prepared/7/chunks-x/k/raw-1", command, encoding, decoding)
				lines = append(lines, strings.Join(arguments, "\x00"))
			}
		}
	}
	sum := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	return hex.EncodeToString(sum[:])
}

// TestChunkRecipes_AreRaisedWithAnyChangeToTheirArguments holds that the FFmpeg arguments the node
// builds for each kind of stream are the ones its recipe was raised for (D536): a change to how the
// copied picture, a quality, a sound or a copied sound is made, without raising its recipe, which
// would have the core serve and continue a store the old arguments made as the new's, or a raise
// without its arguments recorded, fails. A change to what the maker does with FFmpeg's raw files is
// the review's.
func TestChunkRecipes_AreRaisedWithAnyChangeToTheirArguments(t *testing.T) {
	t.Parallel()
	for kind, commands := range recipeCommands() {
		recipe, name := recipeOf(kind)
		got := recipeArguments(commands)
		if want, recorded := argumentsByRecipe[kind][recipe]; !recorded || want != got {
			t.Errorf("%s's arguments are %s; %s %d records %q. Changing how it is made raises nodeproto.%s, "+
				"and the new version's arguments are recorded in argumentsByRecipe", kind, got, name, recipe, want,
				name)
		}
	}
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
				Hash: recipeArguments([]nodeproto.MakeChunks{fixture.command}),
			})
		}
		raisestest.HoldToTheirWord(t, raises.Set{}, raisedKindOf(kind), argumentsByFixture[kind], fixtures)
	}
}
