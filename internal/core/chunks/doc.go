// SPDX-License-Identifier: AGPL-3.0-or-later

// Package chunks cuts a film into chunks made when a player first asks for one, so a slow link
// gets lower qualities, among which the player's own bitrate controller chooses (D247 §10, D265,
// chunks.md). It holds the grid, a film's chunk boundaries: on its main picture's keyframes, from
// the file's own index or a read-through kept in persistent.db (internal/core/readthrough), each
// chunk starting at the first keyframe at or after the next multiple of
// hlsSegmentLengthSeconds, so a chunk may be shorter or longer than that (D259 §1); or, for a
// file with no index not yet read through, on time, at each multiple (D269 §1). It holds too the
// streams a film is cut into, its picture copied, a quality of chunkQualities or a sound, each a
// store on the film's node; the playlists a playback is offered; the make_chunks job, a run of one
// store's chunks given to the node; and, in memory, each store's chunks known made and its runs on
// their way. A film plays from its chunks from the start (D260).
//
// # Invariants
//
//   - A playback starts on its film's ladder at the top, the film's own picture where its player
//     decodes it, its twin, H.264 at its own height, where it does not (D323 §1), or, with its link
//     remembered, at the highest picture within linkShareForQualityPercent of it, the lowest when none is
//     (D260 §2). Enforced by TestStartOnLadder_StartsAtTheFilmsOwnPictureWithNoLinkRemembered,
//     TestStartOnLadder_StartsAtTheHighestPictureTheRememberedLinkCarries and
//     TestStartOnLadder_APlayerThatCannotDecodeThePictureStartsAtItsTwin.
//
//   - A start on a ladder begins on a chunk's start, its one keyframe: the one closest to its point,
//     either side, within the window its player asked for, the earlier where two lie as close, or,
//     where the window holds none, the start of the chunk holding the point (D628 §2, D626). Enforced
//     by TestStartOnLadder_StartsOnTheChunkStartClosestToItsPointWithinItsWindow and, through the API,
//     internal/core/api's TestPlayback_AResumeOnItsLadderStartsOnTheChunkStartClosestWithinItsWindow.
//
//   - The qualities below the top step down from the twin's rate where it plays, not the original's,
//     and are chunkQualitiesHardware's where the film's node encodes on a GPU (D323 §1, §3).
//     Enforced by TestOffered_BelowTheTwinTheQualitiesStepDownFromItsRate and
//     TestOffered_TheLadderFollowsTheFilmsNodesEncoder.
//
//   - A start on the ladder is held, never raised, to the highest quality its node's speed trials
//     expect it to make at startSpeedPercent of real time or faster, the lowest when none is, beside
//     the link's choice and StartAtMostKbps: judged by the trials of the film's kind, else of the
//     nearest kind no easier, else of the slowest; a quality between a kind's two measured judged by
//     the time its pixels put on the line between them; the film's own picture copied, and a node whose
//     trials measured nothing, not held (start-quality-by-node-speed.md §2). Enforced by
//     TestStartOnLadder_AStartIsHeldToAQualityItsNodeMakesFast and
//     TestTrialLineFor_TakesTheNearestKindNoEasierElseTheSlowest.
//
//   - A node's fair runs of a quality, finished, alone on it over their speed window and of its film,
//     nodeproto.SpeedWindowFilmMs, are
//     kept in cache.db's node_run_speed under its speed key, the film's kind and the quality, the
//     last runSpeedsKept; once runsToTakeOver of a kind and quality are kept their median judges that
//     quality at a start, over the trials', which judge the rest; a run under another key starts
//     them over; the start's log line says which judged it (start-quality-by-node-speed.md §3).
//     Enforced by TestStartOnLadder_ANodesFairRunsTakeOverFromItsTrials,
//     TestKeepRunSpeed_KeepsOnlyTheLastRuns and
//     TestKeepRunSpeed_FiguresOutlastAReopenedCacheAndStartOverOnANewKey.
//
//   - A played run of a quality, of the speed window's film or more, on a node whose runs are kept
//     and have not taken over for the film's kind and the quality, holds the node's other work back
//     (HoldBack) before the run is given, so the run is measured alone: until twice the window's
//     expected time at the speed it is expected at, with measuringHoldStartup, never past
//     measuringHoldMost; a node that encodes on a GPU too, beside the D324 §5 hold, which skips it.
//     Nothing is held once the runs have taken over (D572), nor while the film's own trickplay job
//     is open, its scrub-bar pictures still to be made: the first play goes before a fair reading
//     (D573). The hold ends as soon as the core hears the run made its window's film, or the run
//     ends, whichever is first (D573), its time run out included, which lets go too of the speed
//     window its progress carried. Enforced by
//     TestHandleMakeChunks_APlayedRunNotYetMeasuredHoldsItsNodesOtherWorkBackForItsWindow,
//     TestTakeProgress_AHoldToMeasureEndsAsTheRunsWindowIsMade and
//     TestOverdue_ARunThatRanOutOfTimeEndsItsHoldAndForgetsItsWindow.
//
//   - A film whose node encodes the lowest quality slower than chunkRunSlowestSpeedPercent
//     offers only its own picture, copied; a player that cannot decode it is ErrTooSlowToEncode
//     (D457). A node whose speed is not known offers its whole ladder. Enforced by
//     TestStartOnLadder_ANodeTooSlowToEncodeOffersOnlyThePictureCopied.
//
//   - A start on the ladder names every picture offered, highest first, and why the lowest is the
//     lowest (LowestBecause), for its playback's line (D761 §5). Enforced by
//     TestStartOnLadder_NamesThePicturesOfferedAndWhyTheLowestIsTheLowest.
//
//   - A run's command names the playback whose ask queued it, so the node's line of each chunk it
//     makes is kept with that playback's lines (D761 §4). Enforced by
//     TestHandleMakeChunks_NamesThePlaybackWhoseAskQueuedTheRun.
//
//   - The film's own picture, copied, says each chunk's bit rate in its media playlist
//     (EXT-X-BITRATE), from its read-through's bytes in each second, rounded up, so a player whose
//     picture buffer cannot hold a heavy chunk beside the one playing steps down for it alone
//     (D464 §1); a made stream says none. Enforced by
//     TestMediaPlaylist_TheCopiedPictureSaysEachChunksBitRate and
//     TestMediaPlaylist_SaysEachChunksBitRateWhereItsBytesAreKnown.
//
//   - A film whose loudness is not measured offers its sounds unlevelled, each a store of its own
//     ("-raw"), so a levelled chunk never follows an unlevelled one; a playback goes on with the
//     sounds its playlist named once the loudness is measured (D259 §2).
//     TestChunks_ASoundOfferedBeforeItsLoudnessIsUnlevelledAndAPlaybackKeepsIt (internal/core/api).
//
//   - A grid starts at the picture's first keyframe, and each next start is the first keyframe at or
//     after the next multiple of the segment length, so a stretch cut alone agrees with the whole
//     film's (D259 §1); so a chunk may be shorter than the length, down to the gap between two
//     keyframes, and only a last chunk shorter than that is merged into the one before; a picture
//     with no keyframe before its end cannot be cut (ErrCannotBeCut).
//     Enforced by TestGridOf_StartsAChunkAtTheFirstKeyframeAtOrAfterEachMultipleOfTheLength,
//     TestGridOf_AStretchCutAloneAgreesWithTheWholeFilmsGrid and
//     TestGridOf_APictureWithNoKeyframeBeforeItsEndCannotBeCut.
//
//   - A film whose picture's bytes in each second are read is cut at more of its keyframes where a
//     chunk would hold more than largestChunkBytes, the smallest picture buffer's share, so a heavy
//     stretch plays at full quality on a device with little memory; the cut is at the keyframe
//     before the one that would pass it, so a stretch cut alone still agrees with the whole film's
//     grid, and a short last chunk is merged only within it. A playback begun before the bytes were
//     read stays on its keyframes alone to its end, as its chunks would otherwise move under it.
//     Enforced by TestSizedGridOf_EndsAChunkAtTheKeyframeBeforeItWouldHoldMoreThanTheLargest,
//     TestSizedGridOf_NeverSplitsTheStretchBetweenTwoKeyframes,
//     TestSizedGridOf_MergesAShortLastChunkOnlyWithinTheLargest, TestSizedGridOf_WithNoBytesIsGridOf,
//     TestSizedGridOf_AStretchCutAloneAgreesWithTheWholeFilmsGrid and
//     TestMasterPlaylist_APlaybackBegunBeforeThePicturesBytesAreReadStaysOnItsKeyframesAlone.
//
//   - A film whose picture's bytes in each second are read is cut at more of its keyframes where a
//     chunk would hold more than largestChunkBytes, the smallest picture buffer's share, so a heavy
//     stretch plays at full quality on a device with little memory; the cut is at the keyframe
//     before the one that would pass it, so a stretch cut alone still agrees with the whole film's
//     grid, and a short last chunk is merged only within it. A playback begun before the bytes were
//     read stays on its keyframes alone to its end, as its chunks would otherwise move under it.
//     Enforced by TestSizedGridOf_EndsAChunkAtTheKeyframeBeforeItWouldHoldMoreThanTheLargest,
//     TestSizedGridOf_NeverSplitsTheStretchBetweenTwoKeyframes,
//     TestSizedGridOf_MergesAShortLastChunkOnlyWithinTheLargest, TestSizedGridOf_WithNoBytesIsGridOf,
//     TestSizedGridOf_AStretchCutAloneAgreesWithTheWholeFilmsGrid and
//     TestMasterPlaylist_APlaybackBegunBeforeThePicturesBytesAreReadStaysOnItsKeyframesAlone.
//
//   - A copied picture's run past the film's first chunk is led in from the chunk before, so FFmpeg
//     times an open GOP's pictures shown before the run's first keyframe as the film does, and says
//     so (IsLedIn), as a lead-in from a chunk 0 at the film's start is at zero; where it seeks is
//     the node's, a little before that keyframe in any container (D500 §1). Enforced by
//     TestHandleMakeChunks_APictureRunIsLedInFromTheChunkBeforeIt. A sound run of a RealMedia
//     film's cook, ATRAC3, SIPR or 28.8, interleaved in super-blocks, says so, as FFmpeg loses the
//     super-block a seek lands in. Enforced by
//     TestHandleMakeChunks_ARealMediaSoundInterleavedInSuperBlocksIsSaidToBe. A run of a picture,
//     copied or encoded, whose probe says its B-frames carry no display times, says it is to be
//     re-timed; a sound's never (design/plans/audio-switch-and-retiming-2026-11-01.md, Part 2).
//     Enforced by TestHandleMakeChunks_APictureWhoseBFramesCarryNoDisplayTimesIsReTimed. A run of a
//     quality of a picture whose probe says it is coded as interlaced fields says so, which the node
//     deinterlaces (D645). Enforced by TestHandleMakeChunks_AQualityOfAnInterlacedPictureSaysSo.
//
//   - A film whose picture is coded as interlaced fields is never offered it copied, whatever its
//     player decodes or its playback's decision: its twin, encoded and deinterlaced, tops its ladder.
//     Its picture's stores, copied and at each quality, are named by its field order with its other
//     facts, so none made before its file was read as interlaced is served again; a progressive
//     picture's field order is none, and its stores are named as before (D645; file 3133). Enforced by
//     TestOffered_AnInterlacedPictureIsNeverCopied.
//
//   - A film's grid is its main picture's timeline, a cover's never, by its bytes' payload hash;
//     while there is none it says so without an error, and a film FFmpeg could not read through,
//     or with no picture, cannot be cut. Enforced by
//     TestGrid_IsTheMainPicturesKeptTimelineMergedToTheSegmentLength and
//     TestGrid_SaysThereIsNoneYetOrThatTheFilmCannotBeCut.
//
//   - A stream's name reads back as the stream, a store is <file_id>/chunks-<stream>/<store_key>, and
//     a store's key is its grid's id, the hash of its starts and the film's length, then the key of the
//     facts of the film's probe the stream is made from (StoreKey, library.PictureChunksFactsKey and
//     library.SoundChunksFactsKey), so a changed grid is a new store, and so is a stream whose facts
//     changed when its file was read again: a picture newly marked for re-timing is made into new
//     stores, its sounds' kept, and a run of a store made before ends for good (D392 §3). A quality's
//     key hashes its encode's recipe with the facts (encodeRecipe), so a store made by an earlier
//     recipe, whose init another run would rewrite at another timescale, is made again. Every stream's
//     key holds its recipe besides (nodeproto's recipes), its first version adding nothing,
//     so the stores made before recipes were counted are kept and one an older recipe made is never
//     served or continued as a raised one's (D536 §1, §4). The recipe is at the version the raises
//     want of the file's facts, a sound's of its track's (raises.Wanted), so a raise renames only the
//     stores of the files it concerns and every other is served still (D649 §1, §2). Enforced by
//     TestStoreKey_EachStreamsStoreIsNamedByItsRecipeItsFirstVersionAsBefore,
//     TestStoreKey_ARaiseRenamesOnlyTheStoresOfTheFilesItConcerns,
//     TestStreamNamed_ReadsEachStreamsNameBackAndRefusesOthers,
//     TestGridID_IsTheHashOfItsStartsAndLengthAndNamesTheStore,
//     TestStoreFileNamed_IsTheInitOrAChunkByItsNumber,
//     TestStoreKey_AFilmWhosePicturesFactsChangedHasItsPictureMadeIntoNewStores and
//     TestStoreKey_AQualitysStoreIsNamedByItsEncodesRecipeToo.
//
//   - A film's stores of a stream whose probe's facts changed are thrown out when its file is read
//     again (library.DerivedDroppers): the picture's, copied and at each quality, or one audio track's,
//     every mix and its copy, their chunk_store rows and what the tracker holds of them but a run on its
//     way, and no other stream's (D392 §3). Enforced by
//     TestForgetStores_ThrowsOutTheStoresOfTheChangedStreamAlone.
//
//   - A film whose file has no index of its keyframes is cut on time, a chunk at each multiple of the
//     segment length, and its playback offered its twin at the top and the qualities below it, not
//     the picture copied; it is read through ahead of the sweep, and a playback that began on time
//     keeps that grid to its end, a run on it made on it (D269, D344 §3). So is a film FFmpeg could
//     not read through, or with no keyframe before its end, for a play and for a run (D344 §2).
//     Enforced by TestTimeGridOf_StartsAChunkAtEachMultipleOfTheLengthAndMergesAShortLastOne,
//     TestMasterPlaylist_AFilmWhoseFileHasNoIndexIsCutOnTimeWithoutItsPictureCopied,
//     TestMasterPlaylist_APlaybackThatBeganOnTimeStaysOnTimeOnceTheKeyframesAreKnown,
//     TestMasterPlaylist_APlayTriesAgainAReadThroughThatFailedBeforeIt,
//     TestHandleMakeChunks_ARunOnTimeIsMadeOnTheTimeGrid and
//     TestHandleMakeChunks_ARunOfAFilmItsKeyframesCannotCutIsMadeOnTime; through the API by
//     TestChunks_AFilmWithNoIndexIsCutOnTimeAndItsPlaybackStaysSo (internal/core/api).
//
//   - A picture too small for a twin, which its player cannot decode, is offered one quality, as a
//     film cut on time with none below its picture is (D344 §4). Enforced by
//     TestStartOnLadder_APictureTooSmallForATwinIsOfferedOneQuality.
//
//   - A playback is offered the picture copied unless its player cannot decode it, each quality
//     below the film's own picture in bit rate and height, and every sound of its tracks (SoundsOf), its
//     starting track's standard mix the default; any other stream or file is ErrNoStream, before the
//     node is asked for anything. A film with no grid yet is read through at play priority.
//     Enforced by TestMasterPlaylist_OffersThePictureAndEachQualityBelowTheFilmsOwnWithEverySound,
//     TestMasterPlaylist_AFilmWithNoGridIsReadThroughForOne,
//     TestStoreFileOf_OffersOnlyTheStreamsAndFilesThePlaybackHas,
//     TestMasterPlaylist_ListsEachSoundThenEachPictureHighestFirst and
//     TestMediaPlaylist_ListsEveryChunkAtItsExactLengthAfterTheInit; through the API by
//     TestChunks_AFilmWithNoGridIsTooEarlyAndReadThroughThenListsWhatThePlaybackIsOffered
//     (internal/core/api).
//
//   - A track whose first packet alone lasts seconds (its probe's FirstPacketStretchMs) is never
//     copied, whatever its player plays: a player takes a copy's times and played it that much late;
//     the sound made of it is sent its stretch, which its runs read past, so it starts with the picture
//     (D534 §1–§2). Enforced by TestStoreFileOf_ATrackWhoseFirstPacketIsStretchedIsNeverCopied.
//
//   - Nor is a track whose sound, as its probe measured it (ProbeStream.DataEndMs, less its stretch),
//     ends more than nodeproto.TrackEndToleranceMs before its film does: a copy cannot be filled with
//     silence; the sound made of it is silent to the film's end (D578, D577). And a film cut on time
//     starts no chunk past where its picture ends, its last chunk running from there to the film's
//     end, its last picture held by the node (D578). Enforced by
//     TestStoreFileOf_ATrackWhoseSoundEndsBeforeItsFilmIsNeverCopied and
//     TestMediaPlaylist_AFilmCutOnTimeStartsNoChunkPastItsPicturesEnd.
//
//   - The top of a ladder, the film's own picture copied, plays in an audio group of its own each
//     track its player plays as it is (Playback.OwnSoundTracks) copied, "sound<track>-own", its
//     channels said, and every other sound as the lower qualities do, the light stereo track at
//     chunkSoundKbps; every group lists its sounds in one order, one name to a place. A track played
//     copied has its mixes made as loud as it ("-ownlevel") once the film's loudness was measured,
//     levelling or not, and a start on it carries no gain for the player to take back out; a sound
//     copied is offered only of such a track (D368 §1–§4). Enforced by
//     TestMasterPlaylist_TheTopPlaysTheTracksItsPlayerPlaysAsTheyAreCopied,
//     TestMasterPlaylist_ATrackPlayedCopiedIsMadeAtItsOwnLevelLevellingOrNot,
//     TestMasterPlaylist_EachPictureNamesTheSoundsItPlays,
//     TestStoreFileOf_OffersASoundCopiedOnlyOfATrackTheTopPlaysCopied,
//     TestStartOnLadder_StartsTheTopOnTheFilmsOwnSoundCopied,
//     TestHandleMakeChunks_ACopiedSoundIsSentAsItsTrackAndAMixAtItsLevelCarriesTheDifference and
//     TestStreamNamed_ReadsTheSoundsCopiedAndAtTheirOwnLevelBack.
//
//   - A start makes beside its picture the sound its player starts on: the one it last played, else
//     its starting track's boosted mix where its person plays with the boost and the film has one,
//     else its standard sound (Playback.IsDialogueBoostOn; D624 §1). Enforced by
//     TestStartOnLadder_ABoostedPersonStartsOnTheTracksBoostedMix.
//
//   - A stall is offered the highest quality within 70% of its link, the lowest when the link is not
//     measured or too slow for any (said so), or the one below whose chunks another stall is already
//     making there; the quality's run and the starting sound's are started from the stall's chunk
//     (D247 §2, §6–§8). Enforced by
//     TestStalled_OffersTheHighestQualityTheLinkCarriesAndStartsItWhereThePlayerIs,
//     TestStalled_OffersTheLowestWhenTheLinkIsUnknownOrTooSlowForAny,
//     TestStalled_TakesTheQualityBelowThatAnotherStallIsAlreadyMaking and
//     TestStalled_AFilmWithNoLowerQualitySaysSo.
//
//   - A chunk asked for queues at most one run, at play priority on the film's node, from the first
//     chunk in the minute of film from it that is neither made nor on its way, through at most five
//     minutes of film and never over a chunk made or a run's. Its job targets the store's chunk_store
//     row, so the runs of a film's streams queue side by side, and a run asked for while another of
//     its store waits queued is folded into that one and asked for again at the next ask. Enforced by
//     TestEnsure_QueuesOneRunFromTheChunkThroughFiveMinutesOfFilmAtPlayPriority,
//     TestEnsure_NeverQueuesARunOverChunksARunWillMakeOrThatAreMade,
//     TestEnsure_TwoStreamsOfOneFilmWarmedTogetherEachQueueARun,
//     TestEnsure_ARunTheQueueDidNotTakeIsAskedForAgainAtTheNextAsk and
//     TestEnsure_AFilmWithNoGridYetIsSaidSo; through the API by
//     TestChunks_AChunkTheNodeHasNotMadeIsAskedForAndRelayedOnceItIs (internal/core/api).
//
//   - A run stands as on a node only while its job is given to one: one its node ended to be tried
//     again, parked, or not given, or whose job the queue ended as overdue (Assignee.Overdue), waits
//     as one queued (runTracker.requeued), and an ask for its chunks asks the queue for it again,
//     which wakes it from a retry's wait, or queues it again when its job is gone, an admin's cancel
//     telling the tracker nothing. Enforced by
//     TestEnsure_AnAskForARunWaitingOutItsRetryReachesTheQueue,
//     TestEnsure_AnAskForARunWhoseJobRanOutOfTimeReachesTheQueue and
//     TestEnsure_ARunWhoseQueuedJobAnAdminCancelsIsAskedForAgain. A run cancelled is held as cancelled by its
//     job's row, read at each progress, past its end, so no progress of it, one already past its
//     attempt as the cancel came included, takes it as on its way again; the tracker keeps no mark of
//     its own (node-work-design-2026-12-07 phase 2). Enforced by
//     TestTakeProgress_AProgressInFlightAcrossACancelLeavesNoRunOnItsWay,
//     TestTakeProgress_ARunEvictedIsNotTakenAsRunningAgainByItsJobsRow and
//     TestStopUnwanted_ACancelOfARunHoldingNoAttemptIsItsJobsRowAlone. A run learned from its progress
//     alone, after the core starts again, is cancelled by its store's row:
//     TestTakeProgress_ARunLearnedFromProgressAloneIsCancelledByItsStore.
//
//   - A chunk known made that its node answers it does not have, dropped as missing or damaged against
//     its record (D392 §4) or evicted, is made again as one never made, a run of it alone between made
//     ones; an init so answered with the chunk it is asked from; one a run on its way has made since is
//     asked for again, never made twice. Enforced by
//     TestWant_AChunkKnownMadeThatItsNodeDroppedIsMadeAgain.
//
//   - A chunk the node served, whose next is known made or on its way, looks the same minute ahead,
//     so a run made faster than played has the next on its way before the player reaches it; after a
//     restart nothing past a served chunk is known, and nothing is queued over it. Enforced by
//     TestServed_AChunkOfARunMadeAheadStartsTheNextRunAMinuteBeforeThePlayerReachesIt.
//     That look finding a chunk given up on fails nothing: the chunk served is served, and its
//     player is told when it asks for the one that cannot be made (D577). Enforced by
//     TestServed_AChunkServedIsNotFailedByAChunkGivenUpOnAheadOfIt.
//
//   - What is kept in memory of a film's stores is forgotten once no playback of it is left
//     (ForgetFile, which the playbacks call as the film's last token idles out), but for a store
//     with a run on its way: the tracker grows with the films being played, not with every film
//     ever played; one played again starts as after a restart. Enforced by
//     TestForgetFile_ForgetsAFilmsStoresButOnesMaking and playback's
//     TestIssueToken_HasTheChunksForgetAFilmNoPlaybackIsLeftOf.
//
//   - A run goes on while a player wants it, and stops at once when none does (D309 §2): each
//     player wants one picture and its sound, each from its own position (InterestsBy, which
//     internal/core/playback keeps from its word, its requests and its stall's offer, D355), and a
//     run is wanted, judged by the interests in its own stream alone, by one playing from a chunk it
//     has not passed, starting within the minute of film after
//     the first chunk not made from there, or by one stopped, paused or gone from its page, whose
//     chunkKeptAheadSeconds ahead it is still making (§7); never by one that jumped away from it
//     (§2, D353): the first chunk it needs not made is so far past the one the run makes next that
//     waiting, the gap over the run's speed, costs more than its store's last run took to make its
//     first chunk; 24 s of film, Jellyfin's rule, while either is unmeasured; never two chunks or
//     fewer. Each stop for a jump says its numbers at debug. A player's ask stops the film's
//     unwanted runs before its own is planned (Want), as does
//     each step of a run, for an interest that lapsed (§3); a run the server starts for a player, as
//     it starts or stalls, stops nothing. A queued run that begins just past an ask's chunk, with
//     nothing between, is cancelled for one run from the ask's, only when the ask plans that run
//     (TestEnsure_AnAskThatPlansNothingLeavesTheQueuedRunAhead). A cancel that fails stops none of the
//     others (TestStopUnwanted_ACancelThatFailsStopsTheOthersAllTheSame), and one a run's step makes
//     is said, never that run's refusal (TestTakeProgress_AnotherRunsStopFailingRefusesNothing). A
//     stop says what the players of its stream want and where every player of its film wants each
//     stream from, as does an ask that planned no run. Enforced by
//     TestStopUnwanted_AJumpAheadOfAMeasuredRunWaitsWhileWaitingCostsLessThanRestarting,
//     TestStopUnwanted_AJumpIsJudgedByTheStartOfItsStoresLastRun,
//     TestStopUnwanted_ARunLearnedFromItsProgressIsJudgedByJellyfinsGap,
//     TestStopUnwanted_ARunIsNeverStoppedForAPlayerTwoChunksPastIt,
//     TestStopUnwanted_ARunItsOwnStreamWaitsOnGoesOnWhereverTheOtherStreamIs,
//     TestStopUnwanted_AWordOfASeekStopsTheRunItLeftThoughTheStoresLastAskWasNearIt,
//     TestWantAlongside_ASoughtPicturesSoundStopsTheSoundsRunWhereThePlayerWas,
//     TestStopUnwanted_SaysTheNumbersAJumpWasJudgedBy,
//     TestStopUnwanted_APlayerThatSeeksFarIntoARunStopsItAndStartsItsOwn,
//     TestWant_AnInitAskedForFarBehindWhereThePlayerIsStartsNoRunThere,
//     TestStopUnwanted_SaysWhatThePlayersOfTheStreamWant,
//     TestStopUnwanted_SaysWhereEachStreamOfTheFilmIsWanted,
//     TestStopUnwanted_APlayerThatSeeksAwayStopsTheRunItLeft,
//     TestStopUnwanted_ARunItsPlayerWillReachWithinAMinuteGoesOn,
//     TestStopUnwanted_APlayerOnMadeChunksWantsTheRunThatMakesWhatFollowsThem,
//     TestStopUnwanted_ARunOfAQualityItsPlayerLeftStops,
//     TestStopUnwanted_APausedPlayersRunStopsOnceWhatItKeepsAheadIsMade and
//     TestEnsure_AJumpJustBeforeAQueuedRunStartsOneRunWhereItLanded; through the API by
//     TestInterest_ARunOfAQualityThePlayerLeftStops (internal/core/api). A player's word that it
//     will step down to a picture plans that picture's run from there as its ask would (Foresee,
//     D532 §1): TestForesee_PlansThePicturesRunFromWhereThePlayerWillStepDown.
//
//   - A chunk asked of a quality's run measured below chunkRunSlowestSpeedPercent of playback moves
//     that quality's players down a quality at once (MoveOffTooSlow, D662 §2), by the one move
//     (MovePlayersBy, D309 §6), and logs chunkAskMovedDown; a run not yet measured, a sound's and one
//     whose players cannot move are left be:
//     TestMoveOffTooSlow_MovesTheQualitysPlayersDownWhenItsRunIsMeasuredTooSlow.
//
//   - Every run on a node stays faster than playback (D250 §6): when one of two or more measures
//     below chunkRunSlowestSpeedPercent of it over chunkRunSpeedWindowSeconds, one is cancelled: the oldest no
//     player wants, its store refusing no one, so a player that comes to its chunks later starts a
//     run of its own; or else the newest of those measured too slow, or the newest where none is
//     measured (D662 §3), by TestKeepRunsFast_CutsTheRunMeasuredTooSlowNotTheNewest, its players
//     moved down a quality (MovePlayersBy, D309 §6) and its store not evicted, by
//     TestKeepRunsFast_MovesARunsPlayersOntoAQualityAlreadyMadeRatherThanEvictIt; or, when one is at
//     the lowest, evicted, its store refusing its players with ErrNoRoomToMake until a stall asks for
//     it again: the chunks it was to make, not those made or another of its runs is making, and it
//     starts no run, by TestEnsure_AnEvictedStoreGivesWhatIsMadeOrOnItsWayAndStartsNoRun. The node is
//     then left chunkRunSpeedWindowSeconds to settle, a run cancelled for no player as an evicted one
//     (TestKeepRunsFast_ARunCancelledForNoPlayerLeavesItsNodeToSettle). Which run is cut is judged
//     here; the cut and the hold are the exchanges' (Preemptions: CancelForRoom, HoldBackFor), which
//     keep when each node last gave room (node-work-design-2026-12-07 §3.4,
//     TestArch_OnlyNodesPreemptsNodeWork). A run cut whose job is no longer
//     open fails nothing, and what the watch fails at is said, never the refusal of the progress that
//     asked.
//
//   - While a node's prepared directory is parked for want of room, a player's ask for a chunk no
//     run on the node is making is refused at once, ErrDiskFull, queuing nothing; once its status
//     unparks it, the next ask queues the run (D543).
//     TestEnsure_ANodeWithNoRoomRefusesAtOnceAndAsksAgainOnceItHasRoom.
//     Enforced by TestKeepRunsFast_CuttingARunWhoseJobEndedFailsNothing,
//     TestKeepRunsFast_EvictsTheNewestWhenEveryRunIsInUse,
//     TestKeepRunsFast_CancelsTheOldestRunNoOneIsPlayingFromRefusingNoOne,
//     TestKeepRunsFast_EvictsARunASeekLeftThoughItsQualityIsStillPlayed and
//     TestKeepRunsFast_EvictsNothingWhileEveryRunKeepsUpOrOneRunsAlone. Before any is evicted, a run
//     players want of a quality that is behind holds its node back for a speed window, its other
//     work paused (Preemptions.HoldBackFor, D324 §5, D582 §4), and the node settles; a node that encodes on a GPU
//     is held back as one in software is (D582 §6), and the hold is judged on two chunks made, the
//     evidence a jump is judged on (D353), where an eviction still waits for half the window
//     (D582 §7); a run still behind when measured under its hold is not held for again, and one is
//     evicted. Enforced by
//     TestKeepRunsFast_APlayedEncodeBehindPlaybackHoldsItsNodeBackBeforeAnyRunIsEvicted,
//     TestKeepRunsFast_HoldsBackANodeThatEncodesOnAGPUToo,
//     TestKeepRunsFast_HoldsBackOnTheEvidenceAJumpIsJudgedOn,
//     TestKeepRunsFast_AHoldThatDidNotHelpIsNotTakenAgainAndARunIsEvicted and
//     TestKeepRunsFast_ARunNoOneWantsHoldsNothingBack; through the API, the refusal
//     is a 429 by TestChunks_AnEvictedQualityIsRefusedWithItsOwnStatusAndCode (internal/core/api).
//
//   - A run is sent as its film's main picture by identity, its stream's recipe, a sound with the
//     track's mix and levelling gain and led in from the chunk before, and the grid's
//     bounds; a run on a grid the film no longer has ends for good, and its node's word ends it, done,
//     failed, stalled or refused. Enforced by
//     TestHandleMakeChunks_SendsTheRunOfTheFilmsPictureAndTakesItsChunksAsTheyAreMade,
//     TestHandleMakeChunks_ASoundRunStartsAChunkEarlyWithItsTracksGainAndMix,
//     TestHandleMakeChunks_ARunOnAGridTheFilmNoLongerHasEndsForGood and
//     TestHandleMakeChunks_EachEndOfARunIsTakenAsItsNodeSays. The chunks a run's end says it made are
//     known made whether or not a job still waits for it (node-work-design-2026-12-07 D3); its speed
//     and failure count by its job's attempt alone, once.
//     TestRecordEnd_ARunsEndForAnAttemptNoLongerHeldHasItsChunksKnownMade. A run refused because its film is not
//     at the place it read is tried again at once at a copy beside it, which the runs after it read
//     until a scan sees the film there again (D363 §8).
//     TestHandleMakeChunks_ARunRefusedForItsFilmGoneFromItsPlaceReadsTheCopyBesideIt. A store whose
//     runs FFmpeg failed on twice at the same chunk makes no run from there again until its film is
//     forgotten (ForgetFile): its players are refused, ErrCannotBeMade, and FFmpeg's word is logged
//     once. Enforced by TestEnsure_AChunkWhoseRunsFailedTwiceIsNotMadeAgain; through the API, the
//     refusal is a 422 by TestChunks_AChunkThatCannotBeMadeIsRefusedForGood (internal/core/api). A
//     run its node's card refused an encode session, its sessions all open (nodeproto.RefusedBusy),
//     never counts toward that: its job waits, at no cost of an attempt, 2 s after each
//     refusal of its store in a row, which its players' asks do not bring forward; refused for 4 s,
//     the tries at 0, 2 and 4 s, its store is given up, its players refused ErrNoRoomToMake until it
//     is offered again a minute later, by the service's clock, or a stall asks for it sooner (busy.go,
//     D667, D682, D683). Enforced by
//     TestHandleMakeChunks_ARunTheCardRefusedWaitsAndIsNeverGivenUpAsFailing,
//     TestHandleMakeChunks_ARunTheCardRefusedPastTheBoundIsGivenUpAsTooBusyNotAsFailing and
//     TestHandleMakeChunks_AStoreTheBusyCardGaveUpIsOfferedAgainAMinuteLater. Its
//     init, the same from any run of the store, is never refused for it: asked for from a chunk given
//     up on, it starts the run from the first after it that is not. Enforced by
//     TestWant_AnInitAskedForFromAChunkGivenUpOnStartsTheRunAfterIt. Nor is a playback's start: one
//     at a chunk of its picture given up on starts its runs, and is wanted from, the first chunk after
//     it that is not, as its player steps over the chunks refused (the owner, 2026-11-18: "skip it");
//     with every chunk from there given up, or more than 120 s of them, the cap its player steps
//     over (the owner, 2026-12-07: "Stop skipping at 120s"), it is refused, ErrCannotBeMade, which
//     the API answers as the chunk's refusal. A chunk given up on past the start's own, the first its
//     run would make with those between made, refuses nothing of the start: its player is refused
//     that chunk when it gets there. Enforced by
//     TestStartOnLadder_AStartSkipsAtMostWhatItsPlayerSkips (testdata/skip-unmade.json, which the
//     player's skip-unmade.test.ts reads too),
//     TestStartOnLadder_AStartSkipsTheChunksOfItsPictureGivenUpOn,
//     TestStartOnLadder_AStartAtAChunkMadeIsNotRefusedForOneGivenUpOnAhead,
//     TestStartOnLadder_AStartWhoseEveryChunkAheadIsGivenUpCannotBeMade and
//     TestPlayback_AStartWithEveryChunkGivenUpCannotBeConverted (internal/core/api). A run
//     planned stops before a chunk given up on, never making it again to fail once more. Enforced
//     by TestWant_ARunPlannedBeforeAChunkGivenUpOnStopsBeforeIt. A
//     track whose copy is so given up on is offered no more copied meanwhile: a playback started anew
//     plays the top with the sound the server makes; one offered the copy before keeps it, its player
//     refused the chunk given up, ErrCannotBeMade, not ErrNoStream, so it starts the playback again
//     where it was (D533 §2). Enforced by
//     TestStartOnLadder_ATrackWhoseCopyCannotBeMadePlaysTheSoundTheServerMakes and
//     TestStoreFileOf_ASoundWhoseCopyIsGivenUpIsRefusedAsOneThatCannotBeMade. A picture whose copy
//     is so given up, as one its node refuses at its bounds, is encoded instead where its node encodes
//     as fast as it plays: a playback started anew is offered its twin at the top; one offered the
//     copy before keeps it, its player refused the chunk given up, so it gives the copy up for the
//     twin (D500 §2). Enforced by TestStartOnLadder_APictureWhoseCopyCannotBeMadeStartsAtItsTwin.
//
//   - It reads the timelines and never writes them: internal/core/readthrough writes
//     video_timeline. Enforced by TestArch_EachTableHasOneWritingPackage.
//
//   - Imports nothing from internal/node, never os/exec, no database/sql: the depguard rules
//     core-boundary and sql-only-in-store, TestArch_CoreNeverImportsNode and
//     TestArch_OnlyStoreImportsDatabaseSQL.
//
//   - A master playlist's RESOLUTION is each picture's size as it is shown, its pixels made square
//     (nodeproto.ProbeVideo.DisplayWidth, DisplayWidthAt; D579).
//     TestVariantOf_AFilmOfPixelsNotSquareIsOfferedAtTheShapeItIsShown.
//
//   - A run cancelled with its jobs, cut ahead of an ask or stopped as no player wants it, is said at
//     info by its store's row, and its store's directory, which may hold a path, at debug alone (the
//     logging drill of 2026-12-01).
//     TestStopUnwanted_ARunStoppedIsLoggedByItsStoreNotItsDirectoryAboveDebug.
//
//   - A watch on a store's file being made (MadeWatch) is told as the node says a run made its chunk,
//     any chunk of the store for an init, or as the chunk is served, and not before; a wait on it ends
//     then, not when its time has passed (the owner, 2026-12-06). Enforced by
//     TestMadeWatch_IsToldWhenItsChunkIsMadeAndNotBefore,
//     TestMadeWatch_AnInitIsToldByAnyChunkAndAChunkByItsServing and
//     TestMadeWatch_ASleepEndsWhenItsChunkIsMade.
//
// # Read before changing
//
//   - D247 §6 and §10: the qualities, and chunks cut at the source's keyframes, made on request.
//   - D368: the top quality plays the film's own sound copied; D336 §1: which sound a device plays.
//   - docs/contributors/design/plans/chunks.md §1 (the words) and §3 (the core).
//   - docs/contributors/design/research/slow-links.md §10: the measured recipe.
//   - D234 §7: work given to a node, resolved by its word.
//
// # Where to change
//
//   - grid.go: GridOf, the merging of keyframes, and Service.Grid, a film's grid from its timeline.
//   - streams.go: the streams' names, the grid's id and the store's directory.
//   - offer.go and playlists.go: what a playback is offered, and its playlists. ownsound.go: the
//     sounds each picture plays, the top's own copied (D368).
//   - files.go: a store's file a player asks for. ensure.go and runs.go: the runs a player's asks
//     queue, and the chunks known made; made.go: a watch on a file being made (the owner, 2026-12-06). job.go: the
//     make_chunks job. interest.go: which runs the
//     players want; jump.go: when a player jumped away from a run (D353); norun.go: why a player's
//     ask planned no run, kept for the wait it leaves uncovered.
//   - qualities/: the setting chunkQualities, read and checked by one function.
package chunks
