// SPDX-License-Identifier: AGPL-3.0-or-later

// Package trickplay has each live video's scrub-bar pictures made once by its node, one picture of
// every 10 s at its keyframe, 320 px wide, in sheets of 10 × 10 (trickplay.md), and keeps them by the
// file's payload hash and trickplay version in cache.db, since they are rebuilt from the file: each
// run's end in trickplay, each sheet in trickplay_sheet, its image content-addressed by SHA-256 in
// the cache directory's trickplay folder (instancedir). It owns the trickplay job, its sweep, the
// sweep that forgets the pictures of files gone, and its node's sheets and answer. The version a
// file's pictures are wanted at is its own, by the trickplay and trickplayRecipe raises that concern
// it (StoredVersionOf, D649 §1), and each version kept is written beside its sheets as an index file
// too, from which a start keeps the rows again when cache.db's were thrown out (D649 §5).
//
// # Invariants
//
//   - Each live video with a picture is asked once per payload hash and version, a file of covers
//     never, at background priority behind every cheaper pass; once made, or failed, its bytes are
//     not asked again. TestTrickplay_EachVideoHasItsPicturesMadeOnceAndEachSheetKeptAsItArrives
//     (internal/core/api).
//
//   - The version a file's pictures are wanted at is the newest of the raises that concern it, so a
//     raise for some files has the sweep ask for theirs alone (D649 §1).
//     TestTrickplay_ARaiseRemakesOnlyThePicturesOfTheFilesItConcerns (internal/core/api).
//
//   - The pictures of an older version of the same sizes are served until those of the version
//     wanted are made (D649 §3). TestTrickplay_TheOldPicturesAreServedUntilTheNewAreMade
//     (internal/core/api).
//
//   - A version's run done removes the older versions of its bytes, their rows, index files and the
//     images no other row names; the removed files' sweep removes any a newer version done
//     supersedes (D649 §3). TestTrickplay_APicturesNewVersionDoneRemovesTheOldsSheets,
//     TestTrickplay_TheSweepRemovesTheVersionsANewerDoneSupersedes (internal/core/api).
//
//   - The sweep asks in order of use: part-way through, then the latest played, then the newest
//     found (library.FilesByUse, D649 §4). TestTrickplay_TheSweepQueuesTheLatestWatchedFirst
//     (internal/core/api).
//
//   - Each version kept has its index file, cache/trickplay/index/<payload hash>-<version>.json,
//     written atomically as its rows change and removed with them; a start whose cache.db has no
//     picture's row keeps them again from the index files, before the removed files' sweep removes
//     any image no row names, and a bad index, or one of bytes no file names, is dropped with a
//     warning, never failing the start (D649 §5).
//     TestTrickplay_ACacheWhosePicturesPartWasDiscardedKeepsItsSheetsFromTheirIndex
//     (internal/core/api).
//
//   - The removed files' sweep writes the index of a version kept without one, as pictures made
//     before the index files were (D649 §5). TestTrickplay_PicturesMadeBeforeTheIndexGetOne
//     (internal/core/api).
//
//   - A play queues the pictures of its film as the sweep would, where none is made, failed nor
//     queued, so a film played before the sweep after its scan has a job for the play to raise
//     (QueueForPlay, D582 §1). TestTrickplay_APlayQueuesThePicturesOfAFilmThatHasNone
//     (internal/core/api).
//
//   - Each sheet a node posts is kept as it arrives, its image before its row, so a row never names
//     an image not there; a sheet posted again changes nothing, and one for a run the core no longer
//     holds is refused, which stops its node. A run refused or lost keeps its sheets, and the next
//     starts after them (nodeproto.MakeTrickplay.SheetsMade).
//     TestTrickplay_ARunStoppedPartWayResumesAfterTheSheetsKept (internal/core/api),
//     TestTrickplay_ASheetIsTakenOnlyForAnAttemptTheCoreHolds and
//     TestTrickplaySheet_IsAcknowledgedOnceKeptAndRejectedForARunNoLongerWanted (internal/core/nodes).
//
//   - Only FFmpeg's word on a file, or two stalls in a row, is kept as its bytes' failure; a refusal
//     or one stall is tried again (D244 §1).
//     TestTrickplay_FFmpegsFailureAndTwoStallsInARowAreKeptAndNotAskedAgain (internal/core/api).
//
//   - A kept failure is forgotten, pictures made kept, by every rescan of its files' scope and by
//     their node's new FFmpeg, each through identify.GivenUpForgetters (ForgetFailuresOfFiles, D535
//     §8, §9), so the sweep asks for them again.
//     TestRescan_ForgetsTheTrickplaysThatFailedOfItsFiles (internal/core/api),
//     TestBuild_ANodesNewFFmpegForgetsTheTrickplaysFFmpegFailedOfItsFiles (internal/core/assembly).
//
//   - A file under a root or disk that is unavailable is not swept, and its job parks on the root
//     (library.Unavailability, D231 §5). TestTrickplay_AFileUnderAMissingRootIsNotSwept
//     (internal/core/api).
//
//   - A raised trickplay's node is told a priority below a person's, so its run never takes the CPU
//     from the playback that raised it (trickplay.md §4, question 4); only a played film's is sent
//     play-driven (D580).
//     TestTrickplay_ARaisedRunIsNeverSentAtAPersonsPriorityAndOnlyAPlayedFilmsPlayDriven (internal/core/nodes).
//
//   - A played film's run is a part of its playback: sent play-driven, it waits for no slot, reader
//     or scan, and the background work reading its disk pauses for it (D580).
//     TestAssign_APlayedFilmsTrickplayGoesAheadOfAScanOnItsDisk (internal/core/nodes).
//
//   - A film whose picture is coded as interlaced fields has its run say so, for the node to
//     deinterlace each picture (D645). TestTrickplay_AnInterlacedPictureIsSaidToBe (internal/core/api).
//
//   - The pictures are forgotten, with every image no other row names, when the probe facts they were
//     made from change (library.DerivedDroppers.Trickplay, D392 §3) and once no file names their
//     bytes; an image no row names, as a cache.db thrown out leaves, is removed by the same sweep.
//     TestTrickplay_PicturesOfChangedOrRemovedBytesAreForgottenWithTheirImages (internal/core/api),
//     TestScans_ADiscardingRescanThrowsOutEverythingMadeOfAnUnchangedFile (internal/core/library).
//
//   - A file's pictures are served only to those reaching it, 404 until its first sheet is kept, and
//     each sheet by its content's hash, kept for a year; a sheet's picture height is the node's
//     reading of its WebP canvas, and a sheet of no height is refused.
//     TestTrickplay_AFilesPicturesAreItsSheetsKeptServedByContentToThoseReachingIt
//     (internal/core/api), TestAgent_ASheetWhoseSizeCannotBeReadIsTheRunsFailure
//     (internal/node/agent).
//
// # Read before changing
//
// docs/contributors/design/plans/trickplay.md; D231 (jobs as facts), D244 §1 (failures kept), D324
// (interest's raise), D392 §3 (derived things dropped), D535 §8, §9 (failures forgotten), D530
// (the cache's eviction, not yet built), D649 (raises that concern some files, the old served, the
// index files).
//
// # Where to change
//
//   - trickplay.go: the job, what a file's bytes lack, the sweep, the sheets a node posts and its
//     answer, and how each is kept.
//   - pictures.go: a file's pictures and sheets as the API serves them.
//   - forget.go: the pictures forgotten when a file's facts change or no file names its bytes, the
//     images no row names, the older versions a newer one done supersedes, and the failures a
//     rescan or a node's new FFmpeg forgets.
//   - index.go: each version's index file, written as its rows change, the rows kept again from the
//     index files at a start, and the sweep's indexing of the versions without one.
package trickplay
