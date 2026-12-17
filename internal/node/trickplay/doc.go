// SPDX-License-Identifier: AGPL-3.0-or-later

// Package trickplay makes a video's trickplay pictures (trickplay.md §3): a picture every interval
// of its time, the keyframe at or before each mark, decoding keyframes alone, scaled to the version's
// width and laid in sheets of columns × rows, each sheet a WebP. It is one FFmpeg run per video, in
// the idle scheduling class (execx.WatchedRun.IsIdle), whose sheets it gives one by one as FFmpeg
// finishes them; a run stopped partway resumes at the first sheet not made, sought to without
// decoding there, and gives none made already. A video FFmpeg fails by its keyframes alone, or makes
// no picture of, is run once more decoding every frame, each picture then the frame at its mark
// (D576).
//
// # Invariants
//
//   - Each picture is the keyframe at or before its mark, within one keyframe gap of it, on a
//     generated fixture whose frames show their time; the last sheet is short.
//     TestMake_EachPictureIsTheKeyframeAtOrBeforeItsMark (integration tier).
//   - A resume makes each sheet not made as a run from the start makes it, and gives none made
//     again. TestMake_AResumeMakesEachSheetNotMadeAsARunFromTheStartDoesAndNoneMadeAgain
//     (integration tier), TestMake_GivesEachSheetAsItIsCutFromTheOutputAndNoneAlreadyMade.
//   - The run is idle; one from the start seeks nowhere.
//     TestMake_ARunFromTheStartSeeksNowhereAndIsIdle.
//   - A run leaves the idle class once its film is played, and one stopped running idle for that is
//     resumed from the first sheet not given, decoding as it did (D741 §1).
//     TestMake_ARunStoppedForAPlayIsResumedFromTheFirstSheetNotGiven.
//   - A sheet refused, output that is not a WebP and output that ends partway through one end the
//     run with that error, never leaving FFmpeg blocked on its pipe.
//     TestMake_ASheetRefusedOrOutputThatIsNotWholeSheetsEndsTheRun.
//   - Each run's arguments, of either kind of run, change only with a raise of
//     nodeproto.TrickplayRecipe concerning its file (D536, D649 §7).
//     TestTrickplayRecipe_HoldsEachRaiseToTheFilesItConcerns.
//   - A run over a picture coded as interlaced fields deinterlaces each picture first
//     (execx.Deinterlace), its arguments otherwise a progressive picture's, which are as before
//     (D645). TestMakeArguments_AnInterlacedPictureIsDeinterlacedFirst.
//   - A run FFmpeg fails, or that makes no picture, is run again decoding every frame, from the first
//     sheet not made; one that still makes none fails with ErrNoPicture; a stalled run and a refused
//     sheet are not run again (D576).
//     TestMake_AFilmFFmpegFailsByItsKeyframesIsMadeAgainDecodingEveryFrame,
//     TestMake_AFilmNoPictureIsMadeOfIsTriedDecodingEveryFrameAndThenFails,
//     TestMake_AStalledRunAndARefusedSheetAreNotRunAgain,
//     TestMake_ARunDecodingEveryFrameTakesTheFrameAtEachMark (integration tier).
//   - A sheet may take as long as its stretch of the film plays before its run is a stalled one, and
//     no less than three minutes (D576 §3). TestMake_ASheetMayTakeAsLongAsItsStretchOfTheFilmPlays.
//
// # Read before changing
//
//   - docs/contributors/design/plans/trickplay.md §1, §3, §7: the sizes, the node's part, the tests.
//   - D536: a recipe for each thing the node makes.
//   - D576: the second run decoding every frame, and a sheet's window.
//   - docs/contributors/idiosyncrasies.md, "FFmpeg's `-skip_frame nokey` and `-discard nokey`".
//
// # Where to change
//
//   - make.go: the run and its arguments. sheets.go: cutting FFmpeg's output into its sheets.
package trickplay
