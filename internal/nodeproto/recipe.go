// SPDX-License-Identifier: AGPL-3.0-or-later

package nodeproto

// The recipe of each thing the node makes of a file and the core keeps: the version of how it is
// made, raised with any change to what the node makes of the same file, so what an older recipe made
// is never served as this one's (D536). Each is named in the key of what it made (the core's
// chunks.StoreKey, artwork's frame still's ref, the loudness table's recipe), so a raise makes it
// again, once, where it is next wanted. A change to the FFmpeg arguments the node builds for one of
// a fixed set of commands fails until a raise of the thing's recipe concerning the file it stands
// for records them (D649 §7): the node's TestChunkRecipes_HoldEachRaiseToTheFilesItConcerns
// (internal/node/chunks), TestFrameStillRecipe_HoldsEachRaiseToTheFilesItConcerns
// (internal/node/artwork), TestTrickplayRecipe_HoldsEachRaiseToTheFilesItConcerns
// (internal/node/trickplay) and TestLoudnessRecipe_HoldsEachRaiseToTheTracksItConcerns
// (internal/node/readthrough). A change to
// what the node does with FFmpeg's output is the review's. The wire's shape counts every recipe, so
// a core and its nodes always make at one recipe.
//
// 1 is each recipe as it was when recipes were first counted, which adds nothing to a key: the deploy
// that brought them in made nothing again (D536).
const (
	// PictureRecipe is the copied picture's. 2 holds its last picture to its run's end, so a picture
	// ending before its film keeps its last frame to the film's end (D578). 3 holds the picture before a
	// hole in it over the hole, where its container times each picture by its own length (D904; file
	// 14660).
	PictureRecipe = 3
	// QualityRecipe is an encoded quality's, on every encoder, counted from the core's encodeRecipe
	// "sourceTimeBase" (D392 §3). 2 starts an encode's times at its first picture, so its keyframes
	// fall where the segment muxer cuts on a film whose picture starts after its sound (file 1282). 3
	// decodes and scales a VAAPI node's picture on the GPU where the card can (encode.Decoding). 4 holds
	// its last picture to its run's end, as the copied picture's 2 does (D578). 5 changes no argument:
	// it makes every quality's store anew, once, as a node choosing VAAPI over Quick Sync (D663 §1)
	// would otherwise continue the stores its old encoder made, and the key names no encoder. 6 holds
	// the picture before a hole over it, as the copied picture's 3 does (D904).
	QualityRecipe = 6
	// SoundRecipe is a sound's, a track's mix encoded as stereo AAC, its gaps filled (D533 §1). 2 pads
	// it with silence to its run's end, so a sound ending before its film has every chunk (D577; file
	// 18306).
	SoundRecipe = 2
	// SoundCopiedRecipe is a track's sound copied as it is (D368 §1).
	SoundCopiedRecipe = 1
	// LoudnessRecipe is a loudness measurement's (D226 §1), held in the loudness table's key since
	// migration step 0100; a newer than wanted levels nothing (D536 §3), an older levels until the
	// wanted is made (D649 §8):
	// TestLoudnessRecipe_AMeasurementOfAnotherRecipeIsNoneAndTheFileIsReadAgain
	// (internal/core/readthrough).
	LoudnessRecipe = 1
	// FrameStillRecipe is a frame still's (D362 §1).
	FrameStillRecipe = 1
	// TrickplayRecipe is a trickplay sheet's (trickplay.md §3): the core keeps it in a version's
	// key, so sheets of another recipe are made again.
	TrickplayRecipe = 1
)
