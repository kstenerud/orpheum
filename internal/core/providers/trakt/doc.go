// SPDX-License-Identifier: AGPL-3.0-or-later

// Package trakt is a person's own link to their Trakt account (D610; plans/trakt.md, stages a to
// c): Trakt's device-code sign-in, the link's tokens kept sealed, refreshed before they expire and
// revoked on unlink; what the person plays, sent to their Trakt as scrobbles; and what they watched
// and where they paused at Trakt, read back into the titles here.
//
// # Invariants
//
//   - Every request carries trakt-api-version 2, Orpheum's client id as trakt-api-key, and the
//     outbound client's User-Agent; the app has no client secret, so none is sent.
//     TestClient_EveryRequestCarriesTraktsHeaders.
//   - A poll reads each of Trakt's answers as what it means: 200 the tokens, 400 pending, 429 slow
//     down (the interval lengthens), 404, 409, 410, 418 and 420 an ending, each shown to the person
//     as why. TestClient_PollTokenReadsEveryAnswer, TestLinks_ASlowDownLengthensTheInterval,
//     TestLinks_EachAnswerThatEndsALinkShowsWhy.
//   - A started link is polled no faster than Trakt's interval and ends at its expiry; a person has
//     at most one, held in memory alone, so none survives a restart.
//     TestLinks_AStartedLinkIsPolledAtTheIntervalUntilTraktAnswersTheTokens,
//     TestLinks_ACodeNotEnteredInTimeExpires, TestLinks_OneStartedLinkPerPersonAndCancelForgetsIt.
//   - The code's address is shown only when it is https at trakt.tv or a name under it.
//     TestLinks_AnAddressNotTraktsIsRefused, TestIsTraktAddress_IsHTTPSAtTraktTVAlone.
//   - The tokens and the device's code are secrets.Value, revealed only in this package's client
//     (D194 §5), sealed each to its own row (secrets.SealBoundValue), and never logged.
//     TestLinks_AStartedLinkIsPolledAtTheIntervalUntilTraktAnswersTheTokens (the fixture fails on
//     a token in any log line), the forbidigo rule tagged [reveal], the M1 canary test.
//   - A link is refreshed within a day of its expiry; a refresh Trakt refuses marks it needs
//     linking again, and one Trakt failed waits before the next.
//     TestClient_RefreshTradesTheRefreshTokenAndARefusedOneIsErrRefused,
//     TestLinks_ALinkIsRefreshedBeforeItExpiresAndARefusedOneNeedsLinkingAgain,
//     TestLinks_ARefreshTraktFailedWaitsBeforeTheNext.
//   - Unlink revokes at Trakt, then deletes the row whatever Trakt answered.
//     TestClient_RevokeSendsTheAccessToken,
//     TestLinks_UnlinkRevokesAtTraktThenDeletesWhateverTraktAnswered.
//   - Unlinking keeps the person's plays, live and retired, and how often each title was watched,
//     and forgets the entries at Trakt they referenced, the writes waiting and what was kept of
//     their titles there (D622 §12), each play keeping Trakt's time of its entry; linking again
//     starts from the offer. That time is no play sent to the account linked since.
//     TestUnlink_KeepsThePlaysAndClearsTheirEntries, TestUnlink_EmptiesThePersonsQueue,
//     TestResume_APlaySentBeforeUnlinkingHoldsBackNoPauseOfAnotherAccount.
//   - The offer at linking (D622 §9): until the person answers, the plays from before they linked
//     wait; yes queues them, oldest first, sent a write a second, and the offer is done once none
//     waits; no sends none of them, and may be answered yes later. Once Trakt is seen to hold one
//     entry a title (a supersede), only the last waiting play of each title is sent.
//     TestOffer_UntilAnsweredEarlierPlaysWait, TestOffer_YesQueuesEarlierPlaysAndEndsDone,
//     TestOffer_NoSendsNothingEarlier, TestOffer_AfterASupersedeOnlyTheLastPlayOfATitleIsSent.
//   - One viewing is at Trakt once and in the history here once, across an unlink and a link again
//     (2026-12-11): the plays from before linking are queued only once the new link's first pass is
//     kept (keepStamps), a yes before it waiting for it, and that pass ties each entry Trakt dates as
//     a play here kept from its former entry to that play rather than adding one. Trakt's times alone
//     are compared (D622 §10): another account's entries, and another app's, are other viewings.
//     TestOffer_LinkingAgainToTheSameAccountSendsNothingTwice,
//     TestOffer_LinkingAgainToAnotherAccountSendsTheHistory,
//     TestOffer_AFirstLinkSendsNothingTraktHeldAlready.
//   - The admin's shouldUseTrakt off keeps every link and sends Trakt nothing, a revoke included.
//     TestLinks_TraktTurnedOffKeepsLinksAndSendsNothing.
//   - A film's or an episode's play is sent as Trakt's start and pause, by the title's own ids
//     (TMDB, IMDb, TVDB), from the play log, off the request path, at most one write a second per
//     person and sendsPerTick a tick; a seek is not sent. A title with no id is not sent, and the
//     log says so at DEBUG by its id. TestScrobble_AFilmsPlayIsSentAsItStartsAndPausesByItsIDs,
//     TestScrobble_ATitleWithNoIDIsNotSentAndSaysSoByItsID.
//   - A stop is sent only once the title became watched here by playing (D615 §3), with the
//     person's real progress, never under 80: below that point a pause, never a stop; a rewatch is
//     sent as any play, its finish as another stop.
//     TestScrobble_AStopIsSentOnceTheTitleBecameWatchedHereAndNeverBelowIt,
//     TestScrobble_AStopCarriesTheRealProgressAndNeverUnder80,
//     TestScrobble_ARewatchIsSentAsAnyPlayAndItsFinishAsAnotherStop,
//     TestTrakt_APlayIsSentAsItPausesAndAsWatchedOnlyOnceFinishedHere,
//     TestScrobble_AStopTraktAlreadyTookIsKeptAsSent.
//   - What becomes watched or unwatched here goes to the person's Trakt through their queue
//     (trakt_write, D622 §8), which playback writes in the play's transaction and this package
//     sends, oldest first, one write a second a person, while Trakt answers: a finished play's
//     first try is a stop, any later try or a mark by hand a history add at Orpheum's time for
//     the play, read back for its entry, which the play then references; a stop Trakt held is
//     tied to the entry at the time Trakt named, though not the title's newest; an entry another
//     play references passes to the newer play, the older retired as superseded and kept (D622
//     settled list; TestWrites_AHeldStopReferencesTheEntryItNamesNotTheNewest,
//     TestRetire_ASupersededPlayIsKept in internal/core/playback). A write whose outcome is unknown
//     is kept uncertain and first, and the title's entries are read before it is sent again: an entry not
//     there before its first try and referenced by no play is its own, so it is never sent twice;
//     Orpheum's clock is never compared with Trakt's. An unmark removes the title at Trakt, an Undo of a
//     mark its entry, and one whose add's outcome is unknown the entry not there before that add's first
//     try that no play references; a title Trakt finds by none of its ids is said once by its id, kept
//     refused and never queued again. The queue outlasts a restart and an outage; the switch off empties
//     it. TestWrites_AFinishedPlayReferencesTheEntryTraktAnswered,
//     TestWrites_ASupersedeReplacesTheOlderPlay, TestWrites_AHeldStopIsNoFailure,
//     TestWrites_AMarkByHandIsSentAndReadBack, TestWrites_ALaterTryCarriesOrpheumsTime,
//     TestWrites_AnUnknownOutcomeIsReadBeforeResending, TestWrites_AnUnmarkRemovesEveryPlayAtTrakt,
//     TestWrites_UndoOfAMarkRemovesItsEntry, TestWrites_UndoOfAnUncertainMarkRemovesWhatTraktTook,
//     TestWrites_ARefusedTitleLeavesWithALogLine, TestWrites_TheQueueOutlivesARestartAndAnOutage,
//     TestWrites_TheSwitchOffDropsAndEmpties.
//   - Nothing is sent for a person with no working link, for a play from before they linked unless
//     they answer the offer at linking yes, for
//     a mark from Trakt, for an extra, another video or a file of several titles, nor while the
//     switch is off, and what happened meanwhile is never sent later.
//     TestScrobble_NothingIsSentWithoutALink,
//     TestScrobble_AMarkByHandIsSentAndAPlayFromBeforeLinkingIsNot,
//     TestImport_WhatThePersonWatchedAtTraktIsMarkedWatchedHereAndNotSentBack,
//     TestScrobble_OnlyAFilmOrAnEpisodeIsSent,
//     TestScrobble_WhileTheSwitchIsOffNothingIsSentThenOrLater.
//   - A signed-in Watch Together viewer's play, recorded as their own, goes to their own Trakt.
//     TestTrakt_AWatchTogetherViewersWatchingGoesToTheirOwnTrakt.
//   - A token Trakt refuses to a scrobble ends the link (needs linking again); any other failure
//     leaves the person's Trakt a minute, doubling to an hour, drops their starts and pauses, and
//     keeps their stops to send after. TestScrobble_ARefusedTokenEndsTheLink,
//     TestScrobble_AStopWaitsOutTraktFailingAndIsSentAfter.
//   - A pause under 1 % of a title is not sent, Trakt ignoring one with a 422; and a scrobble Trakt
//     ignores is that scrobble's answer, no failure: nothing waits after it.
//     TestScrobble_APauseInTheFirstHundredthIsNotSent,
//     TestScrobble_AScrobbleTraktIgnoresHoldsBackNothingAfterIt.
//   - A scrobble Trakt took is said at DEBUG by its title's id, action and progress.
//     TestScrobble_AScrobbleTraktTookIsSaidAtDebug.
//   - A refresh keeps when the person linked; unlinking forgets what was kept of the person's titles
//     at Trakt and what was still to be sent (D622 §12).
//     TestScrobble_ARefreshKeepsWhenThePersonLinked, TestScrobble_UnlinkingForgetsWhatWasSent.
//   - The OAuth routes (the device link's, a refresh, a revoke) are asked at Trakt's sign-in host,
//     and everything else at its API's.
//     TestClient_TheOAuthRoutesAreAskedAtTraktsSignInHostAndTheRestAtItsAPI.
//   - What a person changes at their own Trakt comes here in two steps (D622 §7): last_activities
//     at most hourly, or at the next tick after they open Home, at most once a minute
//     (homeAskInterval); the watched list only when its watched stamps are unequal to the kept ones,
//     its shows without their seasons; and a title's entries only where its line in the list (its
//     plays, last watch and Trakt's last_updated_at) is new, changed or gone (D748). The stamps are
//     kept only once the whole pass is, so a failed pass is made again; the admin's switch off reads
//     nothing. TestPull_NothingIsReadWhenLastActivitiesIsUnchanged,
//     TestPull_OnlyChangedTitlesEntriesAreRead, TestPull_AShowWithoutSeasonsIsRead,
//     TestClient_TheWatchedListReadsShowsWithoutSeasons, TestPull_AnEntrySwappedForAnotherIsRead,
//     TestPull_AFailedPassRepeats, TestPull_OpeningHomeAsksAtMostOnceAMinute,
//     TestPull_TheSwitchOffReadsNothing, TestImport_AnUnchangedTraktIsAskedHourlyAndItsHistoryNotReadAgain.
//   - Each changed title is applied by D622 §5: an entry no live play references becomes a play
//     'trakt' at Trakt's time, or brings back the retired play that references it; a play whose
//     entry is gone, or whose title left the list, is retired as gone, a play referencing no entry
//     never, and nothing with a write waiting. The watched state follows from the live plays.
//     TestPull_AnEntryAddedElsewhereBecomesAPlay, TestPull_AnEntryGoneRetiresItsPlay,
//     TestPull_ATitleGoneFromTraktRetiresItsReferencedPlaysAlone, TestPull_APlayWaitingToBeSentIsLeftAlone,
//     TestImport_WhatThePersonWatchedAtTraktIsMarkedWatchedHereAndNotSentBack,
//     TestImport_AnEntryAtTraktWatchesATitleMarkedUnwatchedHereSince.
//   - What a person's Trakt names is matched, and a play sent, by every id a title has at TMDB, IMDb
//     and TVDB: the one it follows as well as those it was found with (item_source_id), an
//     episode's own and never its series' (D746). TestImport_AnEpisodeIsMatchedAndSentByTheTMDBIDItFollows.
//   - A pass is kept with the matcher's version (matcherVersion) and the mark of the library's
//     matchable titles (GetTraktLibraryMark), each read again on the next hourly ask though nothing
//     changed at Trakt, so a matcher fixed or a title identified since is applied within the hour: a
//     raised version reads every title's entries again (D746); a moved mark reads the watched list,
//     and a title's entries only where what it matches here grew, a film matching a title it held
//     none of, a show whose series' mark (MatchTraktShows, kept on its line) moved (D748).
//     TestPull_ARaisedMatcherVersionReadsAShowKeptUnmatchedAgain,
//     TestImport_ATitleAddedLaterIsWatchedWithinTheHour, TestPull_ATitleAddedToTheLibraryReadsItsEntriesAlone,
//     TestPull_ASeriesGainingAnEpisodeReadsItsShowAgain.
//   - A show is matched by its own ids to a series here, and its entries are read only when it
//     matches one or held titles here when last read: one matching nothing is never read (D748).
//     TestPull_AShowMatchingNoSeriesHereIsNeverRead.
//   - Unlinking forgets what was read (the lines and entries kept); what it marked watched stays; a
//     refused token on a read ends the link. TestImport_UnlinkingForgetsWhatWasReadAndARefusedReadEndsTheLink.
//   - A resume point at Trakt is read with the history it changes with, matched by the same one
//     matcher (MatchTraktTitles), and taken only when Trakt's paused_at is newer than Trakt's time
//     of the last play or pause this server sent of the title (trakt_work.sent_trakt_at, a sent
//     play's trakt_watched_at), or none was sent; no time of this server's is compared with one of
//     Trakt's (D622 §10, §11). A pause sent is read back from /sync/playback once, on the next
//     pass, inside the one pacing, and Trakt's time of it kept: it is this server's own, never
//     taken. Taken, it moves the position at its percentage of the length of a file known in
//     length, of one part and one title, the latest pause of the title, watched as of its taking;
//     never sent back; what it moved stays on unlink (the owner, 2026-12-04). A pause taken is
//     settled, Trakt's time of it kept as a sent one's is, and read again takes nothing (the owner,
//     2026-12-20: each read took it anew, and the bar's last thing played became it).
//     TestResume_APauseAtTraktIsTakenWhereThereIsNoPositionHereAtItsShareOfTheLength,
//     TestResume_APositionHereWatchedAfterThePauseStaysAndAnOlderOneMoves,
//     TestResume_APositionHereAfterThePauseInAnotherFileOfTheTitleKeepsItFromTakingIt,
//     TestResume_AWatchedTitleTakesOnlyAPauseAfterItsLastWatchHere,
//     TestResume_APauseAtTraktNewerThanOursMovesTheResumePoint, TestResume_OurOwnPauseReadBackChangesNothing,
//     TestResume_AnOlderPauseAtTraktChangesNothing, TestResume_OrpheumsClockBeingWrongChangesNoOutcome,
//     TestResume_ASentPauseIsReadBackOnce, TestResume_APauseAtTraktIsTakenOnce.
//   - The Date of each answer of Trakt's, read in the client's one request path, is measured against
//     this server's clock: more than clockApartWarned (two minutes, D622 settled list) apart is
//     Links.ClockApart, the admin's traktClockApart problem on Settings, logged once as it begins
//     (traktClockApart) and once as it ends (traktClockTogether) with the seconds apart; an answer
//     with no readable Date changes nothing. No outcome depends on it.
//     TestDrift_ADateHeaderMoreThanTwoMinutesOffWarnsAndClears, TestDrift_NoDateHeaderChangesNothing,
//     TestTrakt_TheClockApartFromTraktsIsOneItemOnSettings (internal/core/api).
//   - Trakt down for everyone (not reached, timed out, a 5xx, an answer too long or not its JSON,
//     or this server's app refused) is learnt by asking Answers, which needs no person's token, so
//     one person's refused token or one failed request stays theirs. While it lasts no person's
//     request is made: Answers alone is asked, at a wait doubling from a minute to an hour, longer
//     for Trakt's Retry-After; it is logged once as it begins and once as it ends; no link ends;
//     writes wait in the queue (trakt_write) and are sent after; Unlink ends the link here without a revoke;
//     a start fails (asking nothing while the app is refused); the admin's Needs attention and
//     each card say it, Trakt not answering only after a quarter of an hour.
//     TestOutage_TraktNotAnsweringIsAskedAloneAndWhatWasWatchedIsSentAfter,
//     TestOutage_ABlipIsNotSaid, TestOutage_ARateLimitDoublesItsWaitAndHonoursRetryAfter,
//     TestOutage_ARateLimitedRefreshWaitsRetryAfter, TestOutage_ARefusedAppEndsNoLinkAndIsSaidOnce,
//     TestOutage_OnePersonsRefusedTokenEndsOnlyTheirLink,
//     TestOutage_ARefreshRefusingTheClientIsTheAppRefused,
//     TestOutage_UnlinkWhileTraktIsDownUnlinksHere,
//     TestOutage_AGarbledOrOverlongAnswerIsAFailureSaidOnce,
//     TestOutage_StartingWhileTraktIsNotAnsweringFails, TestTrakt_ARefusedAppIsOneItemAndTheLinkStays.
//   - Imports nothing from internal/node; only this package writes trakt_link, trakt_work and
//     trakt_show, and it changes trakt_write and work_play only through playback's functions.
//     TestArch_CoreNeverImportsNode, TestArch_EachTableHasOneWritingPackage.
//
// # Read before changing
//
//   - D610: Trakt, each person's own link.
//   - docs/contributors/design/plans/trakt.md: the stages, and what the API allows and requires.
//   - D194: secrets.
//
// # Where to change
//
//   - client.go: Trakt's requests, their headers and what each answer means. links.go: a person's
//     link, started, polled, stored, refreshed and unlinked, and the switch. scrobble.go: what is
//     sent of what was played, when, and what a failure does. watched_in.go: when a person's
//     Trakt is asked and read, and what is kept. history.go: the history's pages. resume_in.go:
//     the resume points' pages, the one matcher's use and what a pause moves.
package trakt
