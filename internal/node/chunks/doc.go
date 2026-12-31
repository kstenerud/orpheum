// SPDX-License-Identifier: AGPL-3.0-or-later

// Package chunks makes runs of chunks: one stream of a film, the copied picture, a quality, a
// sound made or a sound copied, cut at the film's grid and written into a store in the node's
// prepared directory, chunk by chunk, each at its time in the film (D247 §10; plans/chunks.md §2).
// A run is one FFmpeg command through execx, whose segment muxer writes raw fragmented MP4 files;
// each, once FFmpeg lists it finished, is split into the store's init and the chunk, its decode
// times moved to the film's.
//
// # Invariants
//
//   - Imports nothing from internal/core and never touches the database. Enforced by the depguard
//     rule node-boundary and, transitively, TestArch_NodeNeverImportsCore.
//   - Starts no process except through internal/node/execx. Enforced by the depguard rule exec-
//     only-in-execx, the forbidigo rules tagged [exec] and [execve], and
//     TestArch_OnlyExecxImportsOsExec.
//   - FFmpeg writes only in the store a run names, inside the node's prepared directory: the one
//     directory its confinement may write, and every path its arguments name. A store named any
//     other way, absolute, climbing or not of a store's shape, is refused before anything is made.
//     TestMake_FFmpegWritesOnlyInItsStoreInsideThePreparedDirectory.
//   - Removes, renames and truncates nothing itself: the store, its files and the raw files are
//     the prepared directory's keeper's (prepared.Shelf). Enforced by the forbidigo rule tagged
//     [delete].
//   - A run reads its chunks and cuts at each bound after its first and at its end, a picture a
//     little early so its keyframe is not missed, a re-timed copy early enough for dts2pts showing
//     its keyframes each its own while after their decode times; an encode keyframes at its chunks'
//     starts and nowhere else; a sound past the film's first chunk starts a chunk early. Enforced by
//     TestArguments_ReadTheRunsChunksAndCutAtEachAndAtTheEnd,
//     TestMake_ARetimedCopyIsCutAtAKeyframeShownSoonerThanItsFirst,
//     TestArguments_EncodeAQualityWithKeyframesAtItsChunksStarts and
//     TestArguments_StartASoundAChunkEarlyAndCutItAtTheBounds.
//   - A raw file holds its run's one stream, never a timecode track the MP4 muxer would add for a
//     picture carrying a timecode, as an MXF's or a camera's MOV does (D360).
//     TestArguments_WriteNoTimecodeTrackBesideTheStream.
//   - Each chunk is put in its store whole, as FFmpeg finishes it, at its time in the film plus
//     TimelineOffsetMs: a picture's shown at its bound, a sound's after the run's samples before
//     it less the encoder's priming; a lead-in and what FFmpeg wrote past the run are dropped.
//     Enforced by TestMake_PutsEachChunkAtItsTimeAsFFmpegFinishesIt and
//     TestMake_TimesASoundBySamplesAfterItsLeadIn; with the pinned FFmpeg, two runs' chunks join
//     into one stream at the film's times, by TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes
//     (integration tier).
//   - A copied picture's run starts at its first keyframe in any container, whatever the demuxer's
//     seek lands on (D500 §1): it seeks a little before the keyframe, and the copy drops every
//     packet before a keyframe shown at or after the seek (-copypriorss 0). A seek lands by the
//     file's index, and FFmpeg moves one into Matroska 130 ms earlier, onto the keyframe before;
//     MPEG-TS lands on any frame, and an AVI whose index marks every frame a keyframe on the frame
//     at the seek, from which a copy seeking past its keyframe began at the next and the node
//     refused every run at its bounds (file 17099; idiosyncrasies.md). A decoded stream seeks to
//     its start. Every copied picture's times start at its first keyframe (-avoid_negative_ts
//     make_zero), so the muxer's cuts and list count from it; an MPEG-TS's chunks are the film's,
//     its one keyframe its first included. Enforced by
//     TestArguments_ACopiedPictureStartsAtItsKeyframeWhereverItsSeekLands,
//     TestArguments_ReadTheRunsChunksAndCutAtEachAndAtTheEnd,
//     TestArguments_ACopiedPictureIsTimedFromItsFirstKeyframe and, with the pinned FFmpeg,
//     TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes, whose MP4, Matroska, MPEG-TS and open
//     GOP's pictures' packets must be the film's,
//     TestMake_ACopiedPictureOfAnAVIIndexingEveryFrameAKeyframeStartsAtItsKeyframe and
//     TestMake_AnMPEGTSWhoseOnlyKeyframeIsItsFirstIsOneChunkMadeWhole.
//   - A copied picture's run past the film's first chunk is led in from the chunk before, as the
//     core says: it seeks a little before that chunk's keyframe, starts there (D500 §1), cuts at the
//     run's first chunk too and drops
//     the lead-in's raw file uncounted, so FFmpeg times an open GOP's pictures shown before the run's
//     first keyframe and decoded after it as the film does; begun at that keyframe, it crushes their
//     times together and leaves a hole at the join (idiosyncrasies.md; an episode of the owner's series). A
//     run, a sound's too, is led in when the core says so (IsLedIn), from a chunk 0 at the film's
//     start, a lead-in at 0 ms, as well; a lead-in's time on a run not said to be led in is refused.
//     Enforced by TestArguments_ACopiedPictureIsLedInFromTheChunkBefore,
//     TestMake_DropsACopiedPicturesLeadIn, TestMake_ACopiedPictureIsLedInFromAChunkAtTheFilmsStart,
//     TestArguments_StartASoundAChunkEarlyAndCutItAtTheBounds,
//     TestMake_RefusesARunNotOfARunsShape and, with the pinned FFmpeg and an open GOP's HEVC,
//     TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes.
//   - A sound copied is the film's own track, every channel, packet for packet: run from a lead-in,
//     at the film's own times, its first packet put a tick before the film so the muxer, which counts
//     its cuts from a run's first packet, cuts every run at the same packets; each chunk is placed by
//     its listed end less its samples, and the init waits for the first packet, as AC-3 needs
//     (D368 §1, idiosyncrasies.md). A run of the film's chunk 0 starting more than the list's
//     tolerance into the film, its first keyframe before its start discarded, is led in from the
//     film's start and cut at chunk 0's start too, the lead-in named 00000 and each raw file a chunk
//     past its own. Enforced by
//     TestArguments_CopyASoundAtItsTimesInTheFilmAndCutItAtTheBounds,
//     TestArguments_ACopiedSoundWhoseFilmsFirstChunkStartsLateIsLedInFromTheFilmsStart,
//     TestMake_TimesACopiedSoundByItsListedEndInTheFilm,
//     TestMake_ACopiedSoundWhoseFilmsFirstChunkStartsLateDropsWhatIsBeforeIt and
//     TestDuration_IsEachSamplesOwnOrTheFragmentsOrTheTracksDefault; with the pinned FFmpeg, two
//     runs' chunks of a 5.1 AAC, a stereo AAC and a 5.1 AC-3 film are the film's packets bit for bit,
//     each once, at their times, by TestMake_ACopiedSoundIsTheFilmsOwnPacketsBitForBitAtTheirTimes,
//     and of a film whose grid starts past its start, from chunk 0's, by
//     TestMake_ACopiedSoundOfAFilmWhoseGridStartsPastItsStartIsCutAtItsFirstChunk (integration tier).
//   - A sound interleaved in super-blocks, as the core says RealMedia's cook is, decodes from ten
//     seconds before its run, not two, and from the film's start without a seek: FFmpeg loses the
//     super-block a seek lands in (idiosyncrasies.md). Enforced by
//     TestArguments_AnInterleavedSoundSeeksTenSecondsEarlyAndNeverToTheStart and, with the pinned
//     FFmpeg, TestMake_AnInterleavedRealMediaSoundIsWholeAndAtItsTimesInEveryRun.
//   - A sound made fills a gap in the film's own with silence, from where its decode starts, before
//     it is trimmed to its run, so its chunks are cut on their grid however the film's packets are
//     timed: the encoder counts samples, and a first packet lasting 31.9 s, read without the fill,
//     started chunk 1 at 31.9 s (D533 §1). Enforced by
//     TestArguments_StartASoundAChunkEarlyAndCutItAtTheBounds and, with the pinned FFmpeg, of a gap
//     partway through the sound, from the film's start and from a seek inside the gap, by
//     TestMake_AMadeSoundFillsAGapInTheFilmsSoundWithSilence (integration tier).
//   - A sound made is padded with silence to its run's end, so a sound that ends before its film
//     has every chunk of the film, a run begun past its end too: FFmpeg wrote its last chunk short
//     and none after it, and the run was refused (D577). Enforced by
//     TestArguments_StartASoundAChunkEarlyAndCutItAtTheBounds and, with the pinned FFmpeg,
//     TestMake_AMadeSoundThatEndsBeforeItsFilmIsSilenceToTheFilmsEnd (integration tier).
//   - A picture, copied or encoded, holds its last picture to its run's end: the run's last packet,
//     where it ends more than nodeproto.TrackEndToleranceMs before, lasts to there, so a picture that
//     ends before its film has its last chunk to the film's end, where a player had stood still
//     (D578). Enforced by TestArguments_EncodeAQualityDecodingItsFirstPictureAtItsShownTime,
//     TestArguments_ReTimeAPictureWhoseBFramesCarryNoDisplayTimes and, with the pinned FFmpeg,
//     TestMake_APictureThatEndsBeforeItsFilmHoldsItsLastPictureToTheFilmsEnd (integration tier).
//   - A picture, copied or encoded, holds the picture before a hole in it over the hole: each packet
//     lasts to the next one's shown time where that is later than its own end, so a chunk whose
//     picture ends in a hole before its bound reaches its bound, where a container that times each
//     picture by its own length (RealMedia, Matroska) had left it short and its run refused (D904;
//     file 14660). Enforced, with the pinned FFmpeg, by
//     TestMake_AHoleInAPictureBeforeAChunksBoundIsThePictureBeforeItHeld (integration tier).
//   - A sound made of a track whose first packet alone lasts seconds (its run's
//     SoundFirstPacketStretchMs, from the probe) is read that much later in the file than the film's
//     time, its seek and its read's end, and the stretch its MP4 index is cut to: what follows the
//     first packet follows straight on from it, so the sound starts with the picture, from the film's
//     start, which such a run always seeks from, and from any seek (D534 §1). Its trim and its cuts
//     are the film's; no other kind of run is moved. Enforced by
//     TestArguments_ASoundWhoseFirstPacketIsStretchedIsReadThatMuchLater and, with the pinned FFmpeg
//     and the probe, from the film's start and led in mid-film, by
//     TestMake_AMadeSoundOfAStretchedFirstPacketStartsWithThePicture (integration tier).
//   - No run seeks to the film's start; one reading from it reads unsought: FFmpeg moves a seek into a
//     film with B-frames 3/23 s earlier, before the start, and an AVI seeking there loses its first
//     keyframe and the sound interleaved ahead of its picture, which put a sound half a second early
//     (idiosyncrasies.md). Enforced by TestArguments_NoRunSeeksToTheFilmsStart and, with the pinned
//     FFmpeg, TestMake_AnAVIsSoundInterleavedAheadOfItsPictureIsAtItsTimesFromTheFilmsStart.
//   - A run of a picture marked to be re-timed, its B-frames carrying no display times, rebuilds them
//     with FFmpeg's dts2pts, a copy on its output and an encode on its picture's input, moved back so
//     its first keyframe is shown at its bound, and reads a second past its end, an encode keyframed
//     there too, so the frames before its end are timed from those after it and what is past it is cut
//     off; no other run is (design/plans/audio-switch-and-retiming-2026-11-01.md, Part 2). Enforced by
//     TestArguments_ReTimeAPictureWhoseBFramesCarryNoDisplayTimes; with the pinned FFmpeg, two runs'
//     chunks of a flattened H.264 and HEVC clip have the clip's own composition offsets, but its last
//     few pictures', and an encode of it every picture once, by
//     TestMake_APictureWhoseBFramesCarryNoDisplayTimesIsReTimedWhenMarked (integration tier).
//   - Every encode of a quality keeps its source's time base and passes each picture once: its
//     track counts in the copied picture's timescale, so a player stepping between the copy and an
//     encode keeps one timeline, and the segment muxer's constant frame rate, at that time base, would
//     repeat each picture once a tick (idiosyncrasies.md). Enforced by
//     TestArguments_EncodeAQualityInItsSourcesTimeBase; with the pinned FFmpeg, a Matroska and an
//     MPEG-TS clip's encodes count in their copies' timescales, every picture once, by
//     TestMake_TwoRunsChunksJoinIntoOneStreamAtTheFilmsTimes (integration tier).
//   - Every encode of a quality is cut by the muxer at the times its keyframes were forced at: FFmpeg
//     would move every packet later by its B-frames' first decode time below zero, as long as a gap
//     after its first picture, and a run from the film's start of a film whose second picture is a
//     third of a second after its first was cut past its bound and never made (idiosyncrasies.md).
//     Enforced by TestArguments_EncodeAQualityCutAtItsKeyframesOwnTimes; with the pinned FFmpeg, by
//     TestMake_AnEncodeOfAFilmWithAGapAfterItsFirstPictureIsCutAtItsBounds (integration tier).
//   - Every encode of a quality counts its times from its first picture, where its forced keyframes
//     and the muxer's cuts both count from: FFmpeg forces a keyframe at each time on its own clock,
//     from the file's start, and the muxer cuts from its first packet, so a run from the film's start
//     of a film whose picture starts after its sound had each keyframe forced that much before its cut,
//     which missed it, and never made its chunk 0 (file 1282; idiosyncrasies.md). Enforced by
//     TestQualityArguments_OnVAAPIScaleThenUploadWithTheChunksKeyframes; with the pinned FFmpeg, by
//     TestMake_AnEncodeOfAFilmWhosePictureStartsAfterItsSoundIsCutAtItsBounds (integration tier).
//   - Every encode of a quality decodes its run's first picture at its shown time when the encoder
//     put it more than 0.1 s before, past hls.js's maxBufferHole: hls.js places a stream by its first
//     decode time, and a film whose first picture is followed by a gap, decoded as long before it was
//     shown, began with a hole no paused start steps over and never started from Play (file 17477;
//     idiosyncrasies.md). Its shown times, and so its cuts, are the encoder's. Enforced by
//     TestArguments_EncodeAQualityDecodingItsFirstPictureAtItsShownTime; with the pinned FFmpeg, by
//     TestMake_AnEncodeOfAFilmWithAGapAfterItsFirstPictureDecodesItAtItsShownTime (integration tier).
//   - A raw file is made a chunk only when the span the muxer lists for it is its chunk's, ending no
//     more than a few frames past its bound, the run's last chunk too, and the run's last only once
//     FFmpeg has ended: FFmpeg stopped in a file closes it and lists it as
//     finished; the refusal says where the run read from and first cut. Enforced by
//     TestMake_NeverMakesAChunkOfAFileNotCutAtItsBounds and
//     TestMake_ACopiedSoundWhoseFilmsFirstChunkStartsLateDropsWhatIsBeforeIt. A copied picture's run
//     whose first keyframe is shown after it is decoded is listed that much late throughout, which
//     the check takes off, read from the run's first raw file (file 2893; idiosyncrasies.md).
//     Enforced by TestMake_ACopiedPicturesRunBegunOnAKeyframeShownLateIsMadeThoughItsListIsThatLate.
//   - On VAAPI a quality of a codec FFmpeg decodes through VAAPI, and on NVENC whose trial on its
//     card passed one FFmpeg decodes through NVDEC (D663 §3), is decoded and scaled on the GPU first
//     (encode.Encoding.DecodesOnGPU; the owner, 2026-11-27), its command line the CPU's but for
//     the decode's options and the filter, so its chunks start, are timed and are cut where the CPU's
//     are. When FFmpeg itself fails on it, as at the first picture of one the card cannot decode, the
//     video decodes on the CPU for the node's life, and a run that made no chunk is made again at once
//     on the CPU, exactly as before; a stall or a stop is not. Every run of a quality says where it
//     was decoded, and each failure on the GPU is logged with what FFmpeg said (D568). Enforced by
//     TestMake_AFailedDecodeOnTheGPUIsLoggedWithWhatFFmpegSaid,
//     TestArguments_AQualityDecodedOnTheGPUDiffersOnlyInItsDecodeAndItsFilter,
//     TestMake_AQualityTheCardCannotDecodeIsMadeAgainDecodedOnTheCPU,
//     TestMake_ARunDecodedOnTheGPUThatFailedAfterAChunkIsNotMadeAgain,
//     TestMake_AStoppedOrStalledRunOnTheGPUIsNotMadeAgain and TestMake_WhereARunsPictureIsDecoded.
//     That a real card's chunks are the CPU's in size, shape and time is VQ421's. A run on NVENC's
//     card reads and writes its own copy of the node's kernel cache, in its raw directory, gone with
//     it; a run on the CPU has none. Enforced by
//     TestMake_OnNVENCAQualityIsDecodedOnTheCardWithItsOwnKernelCacheOrMadeAgainOnTheCPU.
//   - A quality of a codec the node's speed trials found the card decodes no kind of
//     (CardCannotDecode, D663 §4) is decoded on the CPU from its first run, with no failed run on the
//     card before it; until the trials end, and for a codec the card decodes at one bit depth and not
//     another, a video still tries the card first. Enforced by
//     TestMake_ACodecTheCardCannotDecodeIsDecodedOnTheCPUFromTheFirstRun.
//   - A run the card refused an encode session, its sessions all open (encode.IsSessionRefused), is
//     no decode failure and marks nothing of its video, so its next run tries the card again (D663).
//     Where it made no chunk and its store holds no init, it is made again at once by x264
//     (encode.Software), decoded on the CPU, and that store's later runs encode so while it holds an
//     init, after a restart too (EncoderFileName, below), which every chunk of a store follows: the
//     chunks carry no parameter sets of their own
//     (GLOBAL_HEADER), and x264's are not NVENC's. One that made a chunk, or whose store holds the
//     card's init, keeps what it made and fails with the refusal, which the node tells the core as
//     busy (nodeproto.RefusedBusy), tried again later and not counted as the film failing (D667).
//     Each refusal is logged once, at INFO (encodeSessionRefused, with the refused encoder and whether
//     it was made again). Enforced by
//     TestMake_ARunTheCardRefusedAnEncodeSessionIsMadeAgainByX264AndItsVideoNotMarked,
//     TestMake_ARunTheCardRefusedIsNotMadeAgainWhereItsStoreHoldsTheCardsChunks and, for the word
//     the node sends, TestChunksRunEnd_ARunTheCardRefusedASessionEndsBusyKeepingWhatItMade
//     (internal/node/agent).
//   - The node's encoder chosen again once a trial its card refused a session at the start was
//     tried again (TakeEncoding, D668) is taken by the runs that start from then. The same encoder
//     on the same card, NVENC now decoding there, is taken by every store, whose chunks follow its
//     init wherever each was decoded. Another leaves every store holding an init, and every store
//     whose run was going, on the encoder its chunks were made by while it holds one, and a run going
//     keeps its encoding to its end (D663 note b); a store evicted and begun again takes the node's.
//     Enforced by TestTakeEncoding_NVENCNowOnItsCardIsTakenByEveryStoreBegunOrNot,
//     TestTakeEncoding_AnotherEncoderLeavesTheStoresBegunAndGoingOnTheirs and
//     TestTakeEncoding_AStoreBegunAgainAfterItsEvictionTakesTheNodesEncoder.
//   - A quality's store names the encoder its init and chunks are made by in a file beside its init,
//     EncoderFileName (encoder.json: {"encoder":"x264"}, or a card's encoder with its card where it
//     names one), put whole with its record through the shelf as each run starts, the software
//     fall-back's run too, and read at each run while the store holds an init, so a store the
//     fall-back made is continued by x264 after the node starts again, not by the card (12-13 batch
//     item 2, way iii; the owner, 2026-12-11). A store with no file, begun by a release before it, is
//     continued by the node's encoder, as it was then, and named so from that run. A file unreadable,
//     or naming an encoder this node cannot run now (another card, a retired encoder), leaves the
//     encoder of the store's init unknown: it is said at warn (storeEncoderUnknown), and the store is
//     dropped whole through the shelf (prepared.Shelf.DropStore, as eviction removes one) and begun
//     anew by the node's encoder, from a fresh init, with a new file, so no chunk of one encoder ever
//     follows another's init (the owner, 2026-12-11); one another run writes too is not dropped, and
//     the run fails. A store with no file when the node's encoder changes (TakeEncoding) is named the
//     encoder before. The file goes with its store, which the shelf removes whole. The core's store
//     key and the wire are unchanged. Enforced by
//     TestMake_AStoreWhoseRunFellBackToSoftwareRunsOnSoftwareAfterARestart,
//     TestMake_AStoreWithNoFileNamingItsEncoderRunsOnTheNodesEncoderAndNamesIt,
//     TestMake_AStoresFileUnreadableOrNamingAnEncoderNotTheNodesIsSaidAndTheStoreMadeAnew,
//     TestMake_AStoreOfAnEncoderUnknownIsNotDroppedWhileAnotherRunWritesIt and
//     TestTakeEncoding_AStoreWithNoFileIsNamedTheEncoderBefore.
//   - A quality of a picture coded as interlaced fields (nodeproto.MakeChunks.IsPictureInterlaced)
//     weaves each frame's fields into one picture before all else (execx.Deinterlace), one picture out
//     for each in, on every encoder, and is decoded on the CPU even on VAAPI and NVENC; its command line is a
//     progressive picture's but for its filter, so its keyframes and cuts fall where they would
//     (D645; file 3133). Enforced by TestArguments_AQualityOfAnInterlacedPictureIsDeinterlacedFirstOnTheCPU.
//   - A run not of a run's shape is refused before anything is made. Enforced by
//     TestMake_RefusesARunNotOfARunsShape.
//   - What is not a raw file of the muxer's is refused, never read past its end. Enforced by
//     TestFragments_RefuseWhatIsNotARawFile.
//   - The FFmpeg arguments of each run of a fixed set, a quality's on every encoder, are recorded at
//     the version of its kind's recipe (nodeproto's recipes) wanted of the file or track it stands
//     for, so a change to one fails until a raise concerning it records it (D536 §2, D649 §7).
//     Enforced by TestChunkRecipes_HoldEachRaiseToTheFilesItConcerns.
//   - A quality is scaled to its height with its source's shown shape: where the source's pixels are
//     not square, the scale sets its own pixels' shape so it is shown at the source's, so a chunk is
//     shown at the size the playback states (nodeproto.ProbeVideo.DisplayWidthAt, D579). Enforced, with the
//     pinned FFmpeg, by TestMake_AFilmOfPixelsNotSquareIsShownAtTheSizeItsAnswerStates.
//
// # Read before changing
//
//   - D247 §10: chunks made on request, cut at the source's keyframes.
//   - docs/contributors/design/research/slow-links.md §10: the recipe, measured.
//   - docs/contributors/design/plans/chunks.md: the build plan.
//   - D217 §5: the node owns its prepared directory and its budget.
//
// # Where to change
//
//   - arguments.go: the FFmpeg command line. maker.go: one run, its raw files and their times.
//     fmp4.go: reading and retiming fragmented MP4. listed.go: the muxer's list and the spans it
//     says.
package chunks
