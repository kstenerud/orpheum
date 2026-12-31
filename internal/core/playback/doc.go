// SPDX-License-Identifier: AGPL-3.0-or-later

// Package playback turns a decision into something playable and records what was watched: it
// starts a playback with the person's choices, issues single-playback media tokens, starts a film
// its device cannot play as it is on its ladder of chunks (internal/core/chunks), and keeps play state
// (positions and watched spans, reported with the device's sequence) against the source file.
// Continue Watching, Next Up, hide and undo read from here.
//
// # Invariants
//
//   - A link speed a player measured is kept by player, a device or a deviceless session, and by
//     network, an IPv6 /64 or an IPv4 address, for a day (D257), with the spread of the samples it
//     rested on, in the store (link_memory), so a restart keeps it, by
//     TestLinkSpeeds_OutliveTheCoreThatHeardThem; a start's offer hands it to the player as a prior
//     counting as two of its own samples while under an hour old, fading to none at
//     linkSpeedFreshHours (bandwidth-sampling-2026-10-29.md P2), by
//     TestRememberedLink_CountsAsTwoSamplesFadingWithItsAge; and beside it the
//     steadiness level its chunked player last reported, which every ladder offer hands back
//     relaxed by one for each `linkSteadinessRelaxesSeconds` since, an hour to start (D352 Q2), by
//     TestLinkSteadiness_IsKeptBesideTheSpeedAndRelaxesAnHourAtATime,
//     TestLinkSteadiness_RelaxesAsOftenAsItsSettingSays and
//     TestPlayback_ADeviceStartsAtTheSteadinessItsLastPlaybackOnTheNetworkReported
//     (internal/core/api). A film cut into chunks starts on
//     its ladder, at the top, or where its player's speed on its network calls for, and no prepared
//     copy is made for it; its stalls start nothing (D260). A film not cut yet within
//     playLadderWaitMs is cut on time where its device cannot play it as it is, keeping that grid,
//     and plays as it is where it can (D344 §2), by
//     TestStartOnLadder_WaitsForAFilmsKeyframesUpToTheLadderWaitThenStartsOnTime.
//     internal/core/clientnet's TestOf_IsAnIPv6AddressesSlash64OrAnIPv4AddressWhole,
//     TestLinkSpeeds_AreFreshForADayOnTheirOwnNetwork,
//     TestPlayback_ADeviceRememberedSlowStartsOnALowerQualityOnTheSameNetwork,
//     TestPlayback_AFilmItsDeviceCannotPlayStartsOnItsLadderAtItsMasterPlaylist and
//     TestReport_AStallOnTheLadderIsOfferedNothing (internal/core/api).
//
//   - Each playback holds what its player wants of its film's chunks, which decides the runs that go
//     on (D309): one picture and its sound, each from its own position, moved by its own stream's
//     chunks its player asks for, and both by its player's word, a picture asked for where a seek took
//     it, paused or not, and its start on its ladder (D355), with its stall's offer beside it; none
//     moves the position its player reports, which it resumes from; and where its player stands: playing, lapsing
//     after chunkInterestLapsesAfterSeconds of silence; paused or gone from its page, wanting
//     only what it keeps ahead; gone to another film, said so or by starting one, wanting nothing.
//     Beside its picture, while it plays, the picture it moved off, from where its picture is, for
//     leftPictureKeptFor; and a picture it says it will step down to, from where it will, until it
//     asks for it or says its wants without it, its run started at its word (D532).
//     TestInterestsIn_AreWhatEachPlayerLastAskedFor,
//     TestInterestsIn_APictureLeftIsWantedFromWhereThePictureIsForFiveMinutes,
//     TestSayInterest_APictureItWillStepDownToIsWantedFromWhereItWillUntilItDoes,
//     TestInterestsIn_EachStreamIsWhereItsOwnAsksPutItAndASeekMovesBoth,
//     TestSayInterest_ReplacesWhatThePlayerWantedAndLeavingSaysWhy,
//     TestReplaceOthers_APlayerStartingAnotherFilmLeavesTheOthersForGood; through the API,
//     TestInterest_ARunOfAQualityThePlayerLeftStops,
//     TestInterest_APlayersWordOfAStepDownStartsThatQualitysRun and
//     TestInterest_APausedPlayersSoughtAskBehindWhereItPausedStartsARunThere (internal/core/api).
//     A paused player's ask not sought, for a chunk behind where its stream is wanted from, moves
//     that stream back to it; one at or ahead of it moves nothing (D632).
//     TestInterest_APausedPlayersAskBehindWhereItPausedStartsARunThere (internal/core/api).
//     A chunk its player waits for, its GET or its HEAD held, behind where its stream is wanted from,
//     is wanted from its start beside the stream for as long as the request is held, whatever moves
//     the stream meanwhile (Awaits; file 18554 on staging, 2026-12-12).
//     TestInterestsIn_AChunkItsPlayerWaitsForBehindItsStreamIsWantedWhileItWaits;
//     TestInterest_APlayingPlayersWaitForTheChunkBehindItsPlaceStartsARunThere (internal/core/api).
//
//   - Each chunk store a player asked for is kept at the highest tier any playback gives it, by
//     where its player stands and how long since it was heard (D309 §8), and every answer to a node's
//     poll says them. TestStoreTiers_AreTheHighestAnyPlayerGivesEachStore and
//     TestCommands_EachAnswerCarriesHowStronglyEachChunkStoreIsKept (internal/core/nodes).
//
//   - What a playback needs of the server's upload is the average rates of the picture and sound
//     its player asked for within askedWithin, or, for one that asks for no chunks, what it was
//     sent; every byte of a film the server sends is counted to its playback, and the need, the
//     bytes sent and the films' share of serverUploadMbps are logged while anyone plays (D286 §5),
//     at info only when the line is news: the first, another count of playbacks or share, the need
//     crossing the share or moved by uploadNewsShare. Enforced by
//     TestUpload_IsEachPlaybacksRatesOrWhatItWasSent,
//     TestWatchUpload_LogsTheNeedBesideTheFilmsShareWhileAnyonePlays,
//     TestWatchUpload_LogsAtInfoOnlyWhatIsNews and
//     TestUpload_APlaybacksNeedAndTheBytesSentItAreCounted (internal/core/api).
//
//   - Each chunk sent to a playback's player is summed up (ChunkSent, D761 §3): its bytes written,
//     not known delivered, its time from request to last byte, its node's and its link's parts, and
//     whether it was slow or left by its player; said every sendSummaryEvery while it plays and, for
//     the whole playback, on its ended line. Enforced by
//     TestChunks_AQuickChunkSentIsSummedUpOnItsPlaybacksLines (internal/core/api).
//
//   - While the need is over the films' share of serverUploadMbps, the playback needing most is
//     lowered a quality at a time, the newest of those needing the same, onto a quality another
//     playback of its film loads where the next lower is made for no one; a lowered playback is
//     raised a quality at a time once the need has had room for 30 s; every chunk's answer tells the
//     player its ceiling, and an unanswered setting lifts every one (D286 §4, §5). Enforced by
//     TestUploadControl_LowersTheOneNeedingMostOntoAQualityAlreadyMade,
//     TestUploadControl_LowersTheNewestOfThoseNeedingTheSame,
//     TestUploadControl_RaisesOneQualityAtATimeOnceThereIsRoom,
//     TestUploadControl_SaysWhenEveryoneIsAtTheirLowestAndItIsStillOver and
//     TestUpload_APlaybackOverTheShareIsToldItsCeilingWithEachChunk (internal/core/api).
//
//   - The films' share is lowered by a fifth at most every 10 s, to a tenth of the setting's at
//     least, while two players at once report links too slow for what they need and the films need no
//     more than the share, and grown back a tenth every 30 s a minute after; a Watch Together group's
//     players each start within an even part of what other films leave (D286 §5), and a start held
//     within it is held under the highest quality within it, though its node's speed started it lower
//     (start-quality-by-node-speed.md §2). Enforced by
//     TestCrowding_LowersTheShareWhileCrowdedAndGrowsItBackOnceItStops,
//     TestIsCrowded_IsTwoSlowPlayersWhileTheFilmsAreWithinTheShare,
//     TestStartAtMostKbps_IsAnEvenPartForAGroupsPlayers and
//     TestKeepStartsNeed_ACeilingIsTheUploadsThoughTheNodeStartedItLower.
//
//   - A video filed anew by a library of another kind, its old kind's item owned by no library of
//     that kind, gets each person's watched mark of that item with one carried play, unless they
//     marked the new one themselves; the identification pass asks for it once a library is filed,
//     and playback writes it (D671 §7). It queues nothing for the person's Trakt. Enforced by
//     TestPass_AVideoMovedToALibraryOfAnotherKindCarriesWhatWasWatched,
//     TestPass_AWatchCarriedToAnotherKindQueuesNothingForTrakt (internal/core/identify) and
//     TestMetadataJobs_ThePassCarriesWhatWasWatchedToAVideoFiledAsAnotherKind (internal/core/assembly).
//
//   - One viewing reaches a person's Trakt at most once. A carried play is the viewing the person had
//     of the film or episode its file was filed as before, so the offer at linking sends it only
//     where that title's own plays cannot go (no film or episode, no id Trakt accepts, refused);
//     otherwise they hold it there, whether sent before, waiting or sent by the same offer, and
//     whether or not that title is still filed (QueueTraktBackfill, ListTraktBackfillPlays). A play
//     migration 0110 made "carried" is a title's own and is sent. Enforced by
//     TestOffer_AWatchCarriedFromAFilmToAnEpisodeIsSentOnce,
//     TestOffer_AWatchCarriedAfterItsFilmWasSentIsNotSentAgain,
//     TestOffer_AWatchCarriedFromAFilmRemovedSinceIsSentOnce,
//     TestOffer_AWatchCarriedFromAFilmWithNoIDIsSentAsTheEpisode,
//     TestOffer_AWatchCarriedFromAnOtherVideoToAFilmIsSentOnceAtItsTime and
//     TestOffer_APlayTheUpgradeCarriedIsSent (internal/core/providers/trakt).
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//
//   - Play state records against the source file, never a converted copy of it, and a position moves
//     only for a report about a later moment of watching, anchored from the device's monotonic
//     clock, so two devices reporting out of order never rewind it; a report sent again changes
//     nothing; and only for a playback that has played, which a report says by its started event
//     or a span, never one whose player, not yet loaded, reads 0 (D217 §7, D165). Enforced by
//     TestPlayState_TwoDevicesReportingOutOfOrderNeverRewindThePosition,
//     TestPlayState_APlaybackThatHasNotPlayedMovesNoPosition and
//     TestPlayState_ChangesAndSpansAreLoggedAtTheServersTimeOfTheWatching.
//
//   - A playback not on its ladder: its first stall starts the lower quality its link carries where its player was, and
//     the answer to that report and to every report after it offers it, saying whether it is ready;
//     a Watch Together viewer reports by their membership, which keeps their watching as their
//     person's own when a device of theirs joined signed in, and nothing of a guest's by link alone
//     (D253 §1, D191, D243 §2; the owner, 2026-12-04). Enforced by
//     TestReport_AFirstStallIsAnsweredWithTheLowerQualityItStartedAndSoIsEveryReportAfter,
//     TestIsReadyAt_AnOfferIsReadyOnceItsPictureAndSoundAreMadeTenSecondsOnFromThePlayer
//     (internal/core/chunks) and
//     TestReport_AGuestByLinksReportKeepsNothingAndTheirStallsAreAnswered and
//     TestReport_ASignedInViewersWatchingIsKeptAsTheirOwn (internal/core/api).
//
//   - A playback starts with the subtitle and audio tracks internal/core/preferences works out
//     from the file's tracks as they are now, and a play report keeps what it started with as what
//     the started file used (D230). Enforced by
//     TestSubtitleChoice_TheLastLanguageChosenFollowsTheSeriesUnwatchedEpisodes and
//     TestAudioChoice_TheLastLanguageChosenFollowsTheSeriesUnwatchedEpisodes (internal/core/api).
//     A chosen audio track that is not the one the original starts with is played converted, since a
//     browser plays the original's first (decide's audio_track). A choice or a subtitle offset is
//     kept only for a file, and among tracks, the transaction that keeps it reads, so it never
//     decides on what that transaction does not see. Enforced by
//     TestKeepSubtitleOffset_RefusesAFileItsTransactionRemoved.
//
//   - A decision never reads how the asking device makes sound, and no one is asked: a film's sound
//     plays as it is where the browser plays it, and the person's dialogue boost, on, over a sound of
//     more than two channels converts it with its boosted mix (D336 §1, §2, §4). Enforced by
//     TestPlayback_ASurroundSoundPlaysAsItIsUntilThePersonTurnsTheBoostOn and
//     TestDevices_NothingTheAPIDocumentsAsksHowADeviceMakesSound.
//
//   - The dialogue boost is the person's, in every file, off until they turn it on (D83, D222).
//     Enforced by TestFilePreferences_TheDialogueBoostIsThePersonsInEveryFile. A start with it on makes
//     the boosted mix its player starts on beside its picture (D624 §1). Enforced by
//     TestPlayback_ABoostedStartMakesTheBoostedMixBesideItsPicture.
//
//   - A Watch Together viewer's sound range and dialogue boost are the ones their ask says
//     (Request.ViewersSound), not a person's or a device's kept on the server: a guest by link has
//     no device the server knows, so their browser keeps them (D598 §2). Enforced by
//     TestTogetherPlayback_AGuestChoosesTheirSoundsRangeAndBoost.
//
//   - A playback starts where the person left the file, unless that is before inProgressAfterPercent
//     of a known length or at the file's finish (library's IsFinished: its credits' start where they
//     are known, else after finishedAfterPercent of a known length, D615), or was watched before they
//     last marked its title by hand (D370 §4); an unknown length with unknown credits is never read
//     as finished. Enforced by TestPlayState_APositionResumesOnlyBetweenTheThresholdsOfAKnownLength,
//     TestWatched_KnownCreditsFinishAFilmAtTheirStartBeforeThePercentage and
//     TestWatched_AMarkByHandIsAFreshStartAndUndoPutsItBack (internal/core/api).
//
//   - A title is watched per person (D370 §1): a report that plays one of its files to its finish
//     (library's IsFinished, the one rule of it: the credits' start where they are known, the point
//     Up next is offered at, else past finishedAfterPercent of a known length, D615), or to its end,
//     makes every film, episode and other video the file is filed as watched, never an extra, and
//     never a report of unattended watching or a far position in a file of unknown length and unknown
//     credits; the report's position decides, played or sought to; playing it again keeps it watched. A mark by hand
//     marks titles watched, or unwatched, and answers with each one's mark before, which
//     RestoreWatched puts back: its Undo (§4). Only this package writes work_watched and work_play
//     (TestArch_EachTableHasOneWritingPackage). Enforced by
//     TestWatched_APlayToItsFinishMarksItWatchedAndARestartKeepsIt,
//     TestWatched_KnownCreditsFinishAFilmAtTheirStartBeforeThePercentage,
//     TestWatched_KnownCreditsPastThePercentageFinishAFilmOnlyAtTheirStart and
//     TestWatched_AMarkByHandIsAFreshStartAndUndoPutsItBack (internal/core/api).
//
//   - A title's play count is its live plays (D622 §6; work_watched keeps only when it became
//     watched and when it was last marked by hand, 0114): each playback that reaches its watched
//     point counts once, however many of its reports pass it, by the plays it made since it started
//     (MarkWatchedByPlay, Orpheum's clock alone, §10); a mark by hand counts one only for a title not
//     watched; a mark unwatched retires them all, its Undo brings them back. An entry at Trakt
//     watches a title whenever it was marked unwatched here: no time here is compared with one of
//     Trakt's (KeepWatchedFromTrakt; D622 §10). Enforced by
//     TestPlayCount_EachPlaybackToItsFinishCountsOnceAndAMarkByHandOnlyWhenNotWatched
//     (internal/core/api) and TestImport_AnEntryAtTraktWatchesATitleMarkedUnwatchedHereSince
//     (internal/core/providers/trakt).
//
//   - A person holds a title's plays (D622 §6, stage 2), for everyone, linked to Trakt or not: each
//     playback to its finish writes one play, in the transaction and at the moment it counts a watch
//     (MarkWatchedByPlay's answer), so the two never part; a mark watched by hand writes one only to
//     a title that holds none; a mark unwatched retires every play of it (§3). A mark's answer
//     carries the ids of the plays held before, so its Undo brings back exactly the plays the
//     unwatch retired, as they were, and only those the server finds are the person's of that
//     title retired as unwatched, and deletes the play a mark watched added. A play read from Trakt
//     (KeepWatchedFromTrakt) is held once, at Trakt's time, referencing its entry; no title a
//     removal waits for comes back from Trakt, and a play an add waits for is neither deleted nor
//     held twice. A mark of a season or a series is its episodes' marks, each its play and its add.
//     The count a title shows is the plays held. Enforced by
//     TestPlays_EachPlaybackToItsFinishIsOnePlay, TestPlays_ASeasonMarkGivesEachEpisodeAPlay,
//     TestPlays_AMarkByHandAddsAPlayOnlyToAnUnwatchedTitle, TestPlays_AMarkUnwatchedRemovesEveryPlay,
//     TestPlays_UndoPutsThePlaysBack, TestPlays_TheCountShownIsThePlaysHeld (internal/core/api) and
//     TestPlays_APlayFromTraktIsHeldOnce (internal/core/providers/trakt).
//
//   - A play that goes is retired, not deleted (D622 settled list, 0112): kept with when and why
//     (unwatched by a mark, gone from Trakt, superseded by an entry there), and every reader of the
//     plays reads the live ones (live_work_play) but the two that mean the retired: the entry seen
//     again at Trakt, which brings back the play retired as unwatched or gone that references it, as
//     it was, a superseded one never; and an Undo's check of the plays it names. A play whose write
//     waits to be sent is never retired as gone, and a write goes with its play retired (0112's
//     trigger). Plays retired as unwatched or gone are deleted after RetiredPlaysKeptFor (30 days),
//     superseded ones never; a person's removal deletes them all. A title whose last live play is
//     retired as gone is no longer watched: its watch forgotten, a mark by hand kept
//     (ForgetWatchedWithoutPlays, TestPull_AnEntryGoneRetiresItsPlay in the trakt package). Enforced by
//     TestRetire_AMarkUnwatchedRetiresAndThePlaysNoLongerCount,
//     TestRetire_UndoBringsBackWhatTheMarkRetired, TestRetire_ASupersededPlayIsKept,
//     TestRetire_AnEntryShowingAgainBringsItsPlayBack,
//     TestRetire_UnwatchedAndGonePlaysAreDeletedAfter30DaysSupersededNever,
//     TestRetire_APersonsRemovalDeletesTheRetiredToo and
//     TestStep0112_CarriesThePlaysAndHoldsAnEntryOnceAmongTheLive (internal/store).
//
//   - Playback alone writes the queue to a person's Trakt (trakt_write, D622 §8), in the
//     transaction of the play or mark it sends, and only while the person has a link, the admin's
//     switch is on and the title is due: a finished play an add by stop, a mark by hand an add by
//     history, an unmark one removal of the title, its plays' adds going with them, an Undo of a
//     mark a removal of its entry. A write goes with the play it names (0111's cascade). Enforced
//     by TestWrites_AWriteGoesWithItsPlay (internal/store), TestWrites_AMarkByHandIsSentAndReadBack,
//     TestWrites_AnUnmarkRemovesEveryPlayAtTrakt, TestWrites_UndoOfAMarkRemovesItsEntry and
//     TestWrites_TheSwitchOffDropsAndEmpties (internal/core/providers/trakt), and
//     TestPlayCount_ATitleSaysAWriteToTraktWaits (internal/core/api).
//
//   - The plays from before a person linked are queued only when they answer the offer at linking
//     yes (QueueTraktBackfill, D622 §9), oldest first, each a history add; once a supersede shows
//     their Trakt holds one entry a title, only the last waiting of each title stays queued.
//     Unlinking keeps every play, live and retired, and forgets the entries they referenced
//     (ForgetTraktEntriesOf, D622 §12), each keeping Trakt's time of its entry; an entry read after
//     linking again at that time is that play's, not another play (referenceFormerEntry,
//     2026-12-11). Enforced by TestOffer_YesQueuesEarlierPlaysAndEndsDone,
//     TestOffer_AfterASupersedeOnlyTheLastPlayOfATitleIsSent,
//     TestUnlink_KeepsThePlaysAndClearsTheirEntries,
//     TestOffer_LinkingAgainToTheSameAccountSendsNothingTwice and
//     TestOffer_LinkingAgainToAnotherAccountSendsTheHistory (internal/core/providers/trakt).
//
//   - A resume point from Trakt (KeepResumeFromTrakt) moves a position only through the same guard
//     as a play report, as of this server's taking it (Trakt's time is compared only with Trakt's,
//     D622 §10), and logs no play: nothing marks a title watched by it, and nothing of it is sent
//     back to Trakt. Enforced by
//     TestResume_APositionHereWatchedAfterThePauseStaysAndAnOlderOneMoves,
//     TestResume_OrpheumsClockBeingWrongChangesNoOutcome and
//     TestResume_APauseAtTraktIsTakenWhereThereIsNoPositionHereAtItsShareOfTheLength
//     (internal/core/providers/trakt).
//
//   - A media token grants nothing alone: its bytes are served only to the person and session
//     that started the playback, and only until it has been idle for mediaTokenIdleExpiryHours (D217
//     §2). Enforced by TestPlayback_AMediaAddressPlaysOnlyForItsSessionAndOnlyWhileInUse.
//
//   - A direct playback's bytes come from the file's node, named by root, path and payload
//     hash; the core never opens the file (D193 §1). Enforced by
//     TestPlayback_AFilePlaysFromTheNodesSocketThroughTheCore.
//
//   - A play of a file that cannot be read now, its node away or its root or a disk inside it
//     missing, is refused before anything is queued (library.RefuseUnreadable, D241 §4).
//     TestScenario_S29_APlayWhoseNodeIsAwayIsRefusedAtOnceAndQueuesNothing,
//     TestPlayback_APlayOfAFileUnderAMissingRootIsRefusedAtOnceAndQueuesNothing (internal/core/api).
//     Alone among them, a node that has not said hello since the core started is waited for while
//     the core is younger than nodeSilentAfterSeconds, so a play asked for at a core's restart plays
//     once its node is back. TestPlaceAwaitingItsNode_WaitsForANodesFirstHelloAfterTheCoresStartAlone.
//
//   - Levelling is always on, no person's switch, and a levelling switch kept off before D754 §2 is
//     ignored. Enforced by TestLoudness_LevellingIsAlwaysOnWhateverWasKept (internal/core/api).
//
//   - A playback's levelling is its starting track's as it is, never the main track's, and each sound
//     its tracks name says what levels it, its own track's levelling and the gain its chunks carry,
//     so a track switched to in place, on the ladder or by the element off it, plays at its own level
//     (audio-switch-and-retiming-2026-11-01.md §1.2). Enforced by
//     TestStartingLevelling_IsTheStartingTracksOwnNotTheMainTracks,
//     TestTracks_OffTheLadderEachTrackIsLevelledByItsOwn and
//     TestOffered_EachSoundIsLevelledByItsOwnTrack (internal/core/chunks).
//
//   - Each audio track's levelling as it is, which a player whose film was measured as it played takes
//     up from its file's waits, is what a playback started then would level it by (TrackLevellings).
//     Enforced by TestFileWaits_SayTheLevellingOnceTheFileIsMeasured (internal/core/api).
//
//   - The sound a playback plays is the one its player last asked for or said, which a stall's offer
//     starts in place of its starting track's; a player playing its file as it is that says the sound
//     it switched to wants none of the film's chunks for it. Enforced by
//     TestSayInterest_APlayerOffTheLadderSaysTheSoundAStallStartsAndWantsNoChunks and
//     TestStalled_StartsTheSoundThePlayerPlaysNotTheOneItStartedWith (internal/core/chunks).
//
//   - A media token is held by the person and session that started it while they reach its file's
//     library: one taken back stops the playback at its next byte or report request (D243 §4).
//     TestReach_ALibraryTakenBackIsGoneAtTheNextRequestEverywhere.
//
//   - A playback's chunks are served only to the holder of its token, as its other bytes are, and
//     only while its holder reaches the film's library. Enforced by
//     TestChunks_AnotherPersonsTokenIsRefused and
//     TestReach_ALibraryTakenBackIsGoneAtTheNextRequestEverywhere (internal/core/api).
//
//   - What was watched of a removed file outlives it: before library's purge deletes the file, how
//     often each person finished it, how long they watched and when they last did are kept on its
//     version (D306 §8). The position does not carry.
//     TestPurgeRemovedFiles_KeepsWhatWasWatchedOnTheVersion.
//
//   - A device's settings are the core's (D493): a start reads the device's sound offset. A start
//     on a limited network plays under its device's quality for limited networks (D850 §1), from the
//     film's ladder, but for its own file chosen within the cap, starting on a rung under the cap; a
//     start on a network not limited is uncapped. A phone's start says whether its network is
//     limited; a cast receiver's is decided by the core (D850 §4). The cap is the playback's ceiling,
//     told with each chunk, so a quality or a network's word changed while it plays reaches its player
//     at the next chunk (ChangeDataCap); one playing its own file is not moved off it. A device's
//     data saver lists the rungs of the ladder its latest playback plays (LadderOfDevice), for a
//     cast's remote, which has no picture to read them from, to choose the receiver's quality by
//     (D850 §3); none while it plays its own file.
//     TestDevices_ADevicesDataSaverListsItsPlaybacksRungs (internal/core/api),
//     TestDeliveryUnderCap_IsTheLadderButForAnOriginalChosenWithinTheCap,
//     TestWithinDataCap_IsTheLowerOfTheUploadLeftAndTheCap,
//     TestCeilingOf_IsTheDataCapWhereNothingLowerHoldsIt,
//     TestPlayback_AStartOnALimitedNetworkStartsOnItsLadderUnderTheDevicesQuality and
//     TestDevices_ACastReceiversDataSaverIsChosenFromThePhoneAndAppliedByTheCore (internal/core/api).
//
//   - The films whose own picture a device gave up are kept in the store, by device, so a restart
//     keeps them, and its next playback of one is not offered the picture; a deviceless session's
//     give-up holds for the playback that reported it alone (D266, D493). A rescan that discards
//     what was made throws out every device's give-up of its files, through
//     DiscardOwnPicturesGivenUpOfFiles (D535 §10).
//     TestChunks_AnOwnPictureGivenUpOutlivesTheCoreThatHeardIt,
//     TestChunks_AFilmsOwnPictureGivenUpIsNotOfferedToThePlayersNextPlayback and
//     TestRescan_ADiscardingRescanThrowsOutWhatTheAppMadeAndKeepsWhatAPersonDid (internal/core/api).
//
//   - Every picture a playback's tracks state, the file's own and each on its ladder, is stated at
//     the size it is shown, its pixels made square by nodeproto.ProbeVideo's DisplayWidth and
//     DisplayWidthAt, so its player's stage holds the film's shape from the start; a probe kept
//     before probes read the pixels' shape reads as square (D579).
//     TestTracks_AFilmOfPixelsNotSquareStatesEachPictureAtTheShapeItIsShown; that a chunk is shown
//     at that size, internal/node/chunks' TestMake_AFilmOfPixelsNotSquareIsShownAtTheSizeItsAnswerStates.
//
//   - A play that copies its film's picture, as the file's own bytes or its ladder's copied
//     picture, whose report dropped more than a tenth of its frames with no stall and no jump, asks
//     once for a sample of its picture's fields where it stands (FieldSamples, D676 §2–§3); a picture
//     found interlaced has every play copying it told it is gone at its next report, so its page asks
//     again where it stands and is given the converted, deinterlaced twin (MoveCopiesOf, D676 §6).
//     TestIsFieldsSuspected_APlayThatCopiesAndDropsMoreThanATenthWithItsBufferFull,
//     TestAskFieldsWhereSuspected_APlayAsksOnce,
//     TestMoveCopiesOf_APlayCopyingAPictureFoundInterlacedIsGoneAtItsNextReport; through the API,
//     internal/core/api's TestReport_ADirectPlayDroppingFramesWithItsBufferFullAsksForAFieldSample.
//
//   - A playback keeps, from its start to its token's end, what a cast's remote lists of it (ListedOf):
//     the file's audio tracks its ladder has a standard mix of, and its subtitles that have a key,
//     each by its facts and never a label; the together hub sends them once (D905 §1). Enforced by
//     TestListedOf_AnIssuedPlaybackKeepsTheTracksARemoteLists.
//
// # Read before changing
//
//   - D217: the menu, the media token, and what M3 decided about playback.
//   - D370: whether a person watched a title, kept per person, by playing and by hand. D622: the
//     plays a person holds of a title, and Trakt as the truth of them for a linked person.
//   - D230: the last language chosen in a work follows its unwatched files; D24: what a choice is.
//   - D157: a position belongs to the File. D355: a playback's picture and sound are wanted each from
//     its own position, apart from the one it reports and resumes from.
//   - D165: the log records state changes and spans; an offline device must not rewind.
//   - D180: a prepared rendition's play state is its source's.
//   - D81: play state is an event log plus a guarded position. The log is not append-only: a report
//     appends to it (playLog.appendEvent, appendSpan), but FoldWatchingOfPurgedFiles deletes a purged
//     file's events and spans (D306 §8), MoveWatchingToCopysFile re-keys a copy's onto the file it
//     is confirmed to be (D363 §2), and ForgetWatchingOf deletes a removed person's (D173 §4.6).
//   - D191: signed-in Watch Together viewing is also recorded.
//   - D83, D222: the dialogue boost is a person's. D336: it alone of how a person hears a film needs
//     the sound made; how a device makes sound is asked of no one.
//   - D226: loudness is measured by the node (internal/core/loudness) and levelled by the player.
//   - D493: a device's settings, its sound offset, are the core's, its browser keeping a copy; D769:
//     limited networks; D850: the cap a start on one plays under is its device's own quality, a cast
//     receiver's applied by the core; D491: what a data cap chooses.
//   - docs/contributors/design/plans/play-state.md, docs/contributors/design/plans/cut-a.md §6.
//
// # Where to change
//
//   - tokens.go: media tokens, in memory. speeds.go: each player's link on each network, kept in
//     the store. playback.go: starting a playback, finding a direct
//     playback's bytes, and a playback's subtitles through internal/core/subtitles. chunks.go: a playback as its
//     film's chunks are served to it, through internal/core/chunks (D247 §10). report.go: the play report, its
//     log and the guarded position. resume.go: where a playback starts. watched.go: a title watched
//     by playing to its finish, and marked by hand with its undo (D370). from_trakt.go: what a
//     person's Trakt says they watched, as marks and plays, and where they paused, kept here (D622).
//     hide.go: hiding a work from Continue Watching, which library's home.go lists. choices.go: a
//     person's choices in a file, kept through internal/core/preferences, a file's audio tracks, and
//     the subtitle tracks internal/core/subtitles offers. data_cap.go: what the cap a start is under
//     chooses, and a change of it while a device plays (D493, D850).
//     device_settings.go: what a start reads from the device it is for (D493).
//     unplayable.go: the own pictures each device gave up, kept in the store. Next Up comes after M3.
package playback
