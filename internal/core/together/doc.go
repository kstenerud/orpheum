// SPDX-License-Identifier: AGPL-3.0-or-later

// Package together is Watch Together's sessions (cut-a §5.1): who is in each, what their devices
// report, the group's state, and the messages each device is sent. Sessions live in memory; a
// restart ends them. A session is the host's: it starts with nothing on, and a film the host plays
// is on for everyone (D122, D246 §5). Each person joins by a link of their own, once, which the
// host notes who it is for; the viewer it admits is an ephemeral account that sees only the
// playback, and its membership credential is what its player plays by (D246 §3). The WebSocket
// and the endpoints are internal/core/api's (together.go, together_socket.go); this package holds
// no connection.
//
// # Invariants
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//   - Imports no database/sql or SQLite driver; it keeps nothing past the process (sessions end
//     with it). Enforced by the depguard rule sql-only-in-store and
//     TestArch_OnlyStoreImportsDatabaseSQL.
//   - Keeping nothing, it still gives no id a hub before it gave: its ids, one count for sessions,
//     links, members, devices and casts, start at the microsecond it was made, so a page that
//     still holds an id from before the core started again never meets it on something new.
//     Enforced by TestHub_AHubMadeAfterAnotherGivesNoIDTheFirstGave.
//   - Every switch over a message type or group state names every value. Enforced by exhaustive.
//   - Starts no goroutine: a device's reading and writing are the API's, and the hub sends to a
//     device through the Sender it attached with, which must never block. Review-only (standards/go.md,
//     Concurrency); the race detector runs in make test-all.
//   - A session has at most one leader, the screen that is the film (D371 §1), chosen among its
//     contenders alone: the devices whose player has the session's film, as its latest state says
//     (its fileId) or as it put it on, on a page its browser shows (D374 §1, contends); attached in
//     a playing role is not enough, and with nothing on no one leads. Every choice of leader goes
//     through the one predicate. The host's contenders are preferred (D372 §3, D374 §2): the one
//     that put the film on, and the newest as it first contends; as it leaves, the host's newest
//     other contender. While none of the host's contends, the guest's contender whose current run
//     started earliest leads (D377 §2): a run starts as the core first hears the device playing or
//     ready with the session's film, by the core's clock to the microsecond, ties to the lower id;
//     connecting alone starts none; it ends, the device to the back of the line, as the device
//     disconnects, its page is hidden, its player leaves the film, or it stays stalled or paused past
//     stalledLeaderGrace, each start and end logged (runStarted, runEnded why). A host's player
//     coming back while a guest's leads a film follows until it plays within the drift a follower
//     leaves alone, then leads (D372 §3, D377 §6). No panel, no hidden page and no player without the
//     film leads: a cast's sender whose page keeps its connection says it plays no film, and its
//     receiver contends in its place. The roster says who leads, and each change of leader is logged
//     with why, when the new leader's run started, and each player passed over and why (passedOver).
//     Enforced by TestHub_TheHostsPlayerLeadsAndAnotherTakesTheLeadAsItLeaves,
//     TestHub_NoPanelLeadsAndAGuestsLeadsWhileNoneOfTheHostsCan,
//     TestHub_TheLeadPassesToThePlayerPresentLongest,
//     TestHub_TheLineForTheLeadIsByRunNotByArrival,
//     TestHub_ADeviceThatComesBackIsPresentOnlySinceItCameBack,
//     TestHub_TheHostsPlayerComingBackFollowsUntilInStepThenLeads,
//     TestHub_ACastingSenderNeverLeadsAndItsReceiverDoes,
//     TestHub_APlayerNotPlayingTheFilmIsPassedOverForTheLead and
//     TestHub_TheHostsPlayerPuttingAFilmOnLeadsItWhileItLoads.
//   - A leader whose connection closes or goes silent, whose page its browser hides, whose member
//     is removed, or whose player no longer has the film (goneBecause noFilm or otherFilm) is gone,
//     and the lead passes at once (D372 §5, D374 §1); a Watch Together leader stalled while its
//     group plays is gone once its stall outlasts stalledLeaderGrace, and the lead passes to a
//     contender that plays on, the log saying goneBecause=stalled and how long (D373 §2). A shorter
//     stall keeps the lead, and the leader, playing again behind its group, catches up to it as a
//     follower does, its states placing the group only once in step, so the group never steps back
//     for it (D374; leaderCaughtUp). The core alone judges when it is in step (inStep), and its
//     roster device says it catches up (isCatchingUp) from its stall's end until then, or until a
//     change of the group or the lead passing ends it, so its page follows the group until the core
//     says it leads (D908). In step is within the drift its page says, in each state, that it
//     leaves alone (leavesDriftUpToMs: its rate's, its seeks' or its receiver's), held between the
//     drift a follower leaves alone and a receiver's (driftLeftAloneBy), plus half its round trip
//     where its position is estimated (estimatedPart, as reportedPosition places it), so a page
//     that leaves more drift alone than a follower's is not held catching up forever (D911). The
//     host's player stalled follows, and takes the lead back once in step by the same judge; a
//     guest's just follows (D373 §3). Leading carries the clock only: every right stays the host's
//     or the link's (D372 §4). Enforced by
//     TestHub_ALeaderHiddenOrSilentIsGoneAndAStalledOneIsNot,
//     TestHub_ALeaderStalledPastItsGracePassesTheLeadAndTheGroupPlaysOn,
//     TestHub_ALeadersStallWithinItsGraceKeepsTheLead,
//     TestHub_TheLeadersPageIsToldItCatchesUpUntilTheCoreHoldsItInStep,
//     TestHub_AChangeOfTheGroupTellsTheLeadersPageItsCatchUpIsOver,
//     TestHub_TheLeadPassingTellsTheCatchingUpLeadersPageItIsOver,
//     TestHub_TheHostsStalledPlayerTakesTheLeadBackInStepAndAGuestsFollows,
//     TestHub_ASeekOnlyLeaderIsInStepWithinTheDriftItsPageLeavesAlone,
//     TestHub_TheHostsSeekOnlyPlayerTakesTheLeadBackWithinItsDrift,
//     TestHub_AReceiversLeaderIsInStepWithinTheReceiversDrift,
//     TestHub_ADeviceSayingMoreThanTheReceiversDriftIsHeldToIt,
//     TestHub_ALeaderPastItsDriftByItsRoundTripIsInStep,
//     TestHub_ASoundSwitchsRefillKeepsTheLeadUntilItsOwnGrace (a stall its player says is its refill
//     after a seek it made to switch its sound has soundSwitchGrace in place of stalledLeaderGrace,
//     the log saying forSoundSwitch, D906),
//     TestHub_ACastingSenderNeverLeadsAndItsReceiverDoes and
//     TestHub_AGuestsLeadingPlayerCarriesTheClockOnly.
//   - With no one left who can lead, a Watch Together group with a film on is held Paused where it
//     stood as its last contender went, its clock still, and keeps whether it was playing (to play or
//     standing for its leader) or a person had paused it: the hold is no person's pause, and the group
//     says it (isHeldPlaying), the log too (heldPlaying). The first contender back leads it on as it
//     was, with no time limit: one held playing stands where it was held for its leader (Waiting,
//     resumedOnReturn), then plays as the leader plays; one a person paused stays paused (D375 §1,
//     §2). A held group is idle, and ends by its idle end; a cast is left to its receiver's return
//     (D372 §7, D375 §3). Enforced by TestHub_WithEveryoneGoneTheGroupPausesWhereItStandsThenEndsIdle,
//     TestHub_AGroupLeftWhilePlayingIsHeldAndPlaysOnAsAPlayerReturns,
//     TestHub_AGroupLeftWhilePausedStaysPausedAsAPlayerReturns and
//     TestHub_AGroupHeldForWantOfAPlayerEndsIdle.
//   - A device's own position becomes the group's only as it is chosen to lead a group no one leads
//     (D377 §4): every change of leader goes through one rule (placeByNewLeader), and its
//     leaderChanged line says positionFrom=leader|core. A handover from a live leader takes no
//     position, its successor in step; chosen while none led, held for want of a player or not, a
//     device presents its position if it has one of its own (its latest state has the session's film,
//     says remembersPlace, which a page loaded afresh says only once it has played along, and is no
//     older than the group's last change), else the core's stands. Enforced by
//     TestHub_AFollowerTakingOverFromALiveLeaderMovesNoOne and
//     TestHub_ALeaderlessGroupGoesOnFromThePositionItsNewLeaderPresents.
//   - Play or pause is the session's (D377 §5): a leader paused by its browser, not its person, while
//     another plays the film neither stops the group nor keeps the lead past stalledLeaderGrace
//     (goneBecause=paused). Enforced by TestHub_ALeadersOwnPauseNeitherStopsTheGroupNorHoldsTheLead.
//   - The group's position is its leader's, which nothing steers (D371 §1): while the group plays,
//     the leader's reports of its last 15 s place it where the one that puts it furthest on says,
//     a report reaching the server only ever late, once that is 20 ms or more from where it was
//     (D587 §2, §3; leader_reports.go), and a group to play (a film put on, a play, a seek) stands
//     where it is until its leader plays, then plays from there at once: starting still waits (D373
//     §4), and loading before the group plays is no stall. Enforced by
//     TestHub_AFilmPutOnStandsForItsLeaderAloneAndPlaysAsTheLeaderPlays,
//     TestHub_AHostsSeekStillWaitsForItsLeaderAndPassesNoLead,
//     TestHub_TheGroupIsWhereItsLeaderIsAndAFollowersStallChangesNothing and
//     TestHub_ALeaderReportPlacedLateIsCorrectedByTheNextPlacedBetter.
//   - No one's stall holds a Watch Together group that plays while another contender plays the film
//     (D373 §1): neither its leader's nor a follower's moves it to Waiting, and each stall is logged
//     as it ends, who and how long (stallNotWaitedFor). The only contender's stall its group stands
//     for, where it stalled, its clock still, as a film played alone waits (D374 §3); a cast's
//     receiver at home, its only contender, is that case, one rule. Enforced by
//     TestHub_TheGroupIsWhereItsLeaderIsAndAFollowersStallChangesNothing,
//     TestHub_ALeaderStalledPastItsGracePassesTheLeadAndTheGroupPlaysOn,
//     TestHub_TheOnlyContendersStallIsWaitedFor and TestCast_AReceiversStallStandsItsGroupForIt.
//   - The group waits for no one but its leader as it starts (D371 §2): a follower loading,
//     stalling or dropping changes nothing, its trouble its own to catch up on; without a leader a
//     play or a seek plays at once. Enforced by TestHub_AJoiningViewerHoldsNoOneUp,
//     TestHub_ADroppedPlayerStopsNoOne and TestHub_ACommandOfAnotherDeviceStandsForTheLeaderToCarryItOut.
//   - A group that starts playing moves on from where it stands at once, with no lead to start on
//     and no run-up, with a leader or without, everyone else catching up (D371 §2, §6). Enforced by
//     TestHub_AGroupWithNoLeaderPlaysAtOnceFromWhereItStands and
//     TestHub_AFilmPutOnStandsForItsLeaderAloneAndPlaysAsTheLeaderPlays.
//   - Each follower's move to catch up to its leader, a seek or a nudge, is logged at info with how
//     far behind the leader it was, and the leader is named at each change of the group and of who
//     leads (D371). Enforced by TestHub_LogsEachFollowersCatchUpAndHowFarBehindItsLeader and
//     TestHub_LogsEachChangeOfTheGroupAndWhoLeadsIt.
//   - A castee's playback (MessagePlayback) may say how it plays the film, its delivery, quality and
//     link, which the roster shows everyone, its cast's remote among them (D371 §4), and how its film sounds, the
//     dialogue boost, the audio track among the file's own, each channel's level and
//     mute, the film's alone so far (D440 §2), and the range its device plays sound at, one of the
//     preferences package's (D598 §3). The roster carries a castee's playback alone, none of any other
//     device's (D905 §3). A state says no playback: one it carries is not taken, and the core keeps
//     the last playback said, for a device says it only as it changes (D905 §4). Enforced by
//     TestHub_TheRosterSaysHowEachPlayerPlaysTheFilm, TestHub_TheRosterSaysHowEachPlayersFilmSounds,
//     TestHub_OnlyACasteesPlaybackIsInTheRoster and TestHub_AStatesPlaybackIsNotTaken.
//   - A playback's report names no list of tracks: the core sends its cast's session, once for each
//     playback, the audio tracks and subtitles the playbacks kept as it started (MessageTracks, by
//     ListsTracksBy), each cut to its bound and never dropped, as a castee's playback first names the
//     playback of the session's film or as the session puts on the film of the playback it said, and
//     to a device joining while it plays (D905 §1, §4). Enforced by
//     TestHub_ACasteesTracksAreSentOnceForEachPlayback, TestHub_ACasteesTracksAreSentAsItsFilmComesOn,
//     TestHub_ADeviceJoiningACastIsSentItsTracks,
//     TestHub_NoTracksAreSentForAPlaybackNotTheSessionsFilms and
//     TestTextBounds_TheCoreCutsTheTracksItSends.
//   - The roster gives each member their place in the order the session's people joined it, the
//     host's 0, given once as they are admitted and kept while they are in, whoever leaves, so every
//     device colours each person alike (D740 §2). Enforced by TestHub_TheRosterKeepsEachMembersJoinOrder.
//   - A link for a new person takes the next join order as it is made, and whoever joins by it is
//     admitted in that place, not a new one, so their invited chip has the colour they keep; a link
//     ended unused leaves its place unused (D742 §2). Enforced by
//     TestHub_ALinkKeepsTheJoinOrderItTookForWhoeverJoinsByIt.
//   - The roster names each member's device by the first of theirs whose hello named itself, the one
//     they joined on, one line capped at deviceNameMost characters, and no later device renames them,
//     so every device tells two people of one name apart alike (D742 §3); a session the host moves
//     to another device of theirs (HostHere) names it by that device's sign-in, and its guests are told
//     the move (MessageHostMoved) before the roster showing the host on no device, and its old device
//     where it went (D740 §4). Enforced by
//     TestHub_TheRosterNamesTheDeviceEachMemberJoinedOn and
//     TestHostHere_TellsTheGuestsAndTheOldDeviceWhereTheHostMoved.
//   - Each device judges its own link and says only poor or fine (MessageLink); the roster carries
//     it per device (IsLinkPoor) and sends a roster only as it changes; any other word is refused. The
//     server measures nothing of a link itself (D740 §10). Enforced by
//     TestHub_TheRosterSaysWhoseLinkIsPoor.
//   - Each device's voice says whether it sends (MessageVoiceSending); the roster carries it per
//     device (IsSendingVoice) and sends a roster only as it changes. The others' devices judge by it
//     that they cannot hear it; the server hears nothing of a call itself (D867 §12). Enforced by
//     TestHub_TheRosterSaysWhoseVoiceSends.
//   - Each device may say the cast its browser makes itself (MessageCasting): its kind, and a Google
//     Cast device's name. A move that cuts the device off offers the device moved to that cast again
//     (CastAgain), which only its person's tap starts; a word no browser makes is refused (D871 §8).
//     Enforced by TestGuestHere_OffersTheCastTheDeviceMovedFromSaidItMade,
//     TestHostHere_OffersTheCastTheDeviceMovedFromSaidItMade and
//     TestHub_RefusesACastingNoBrowserMakes.
//   - A member's choice of their film's sound made on a device of theirs (MessageSound), a cast's
//     remote, is relayed to their own other devices that play it, which carry it out as their own
//     press, and to no one else's; one no remote may make is refused. The server keeps nothing of
//     it. In a cast it reaches the receiver whatever its part, and the receiver may say its playback
//     alone (MessagePlayback), so the remote works it in the one session the cast is in, its own or
//     its person's Watch Together session. Enforced by TestCast_TheRemoteChoosesTheReceiversSound and
//     TestCast_TheRemoteWorksTheReceiverInTheCastWhileItLeadsWatchTogether.
//   - A player's playback may say what it shows, its subtitle and whether it may play the
//     original, and its person's choice of them on a cast's remote (MessagePicture) is relayed as a
//     sound's is, to their own other devices that play it, and to no one else's; a picture or a
//     choice past the bounds is refused (D440 §5). Enforced by
//     TestCast_TheRemoteChoosesTheReceiversPicture and TestHub_TheRosterSaysWhatEachPlayerShows.
//   - A guest plays and pauses, changes the position, and puts on the episode after or before, only
//     as the host gives them, each right apart; any other film, stopping it and its rate are the
//     host's alone. A guest starts with none at every join, a link carrying no rights, and the host
//     gives and takes them at any time, every device told by the roster at once (R24, D752 §7,
//     amending D740 §3). A next or a previous names no film: the
//     hub finds it in the host's ordering, one the host may play, and puts it on at 0:00, wherever
//     the host left it (the owner, 2026-12-04, amending D471 §2), and refuses one found from a film
//     since changed as stale. Stopping leaves nothing on; a seek made against a group another seek
//     has changed is refused as stale (D246 §5, §8), and so is a play, pause, seek or rate made
//     against the group before its film was put on, about the film before. Enforced by
//     TestHub_OnlyTheHostControlsPlayback, TestHub_ACommandAboutTheFilmBeforeIsRefusedAsStale,
//     TestHub_AGuestStartsWithNoControlAndKeepsItWhenTheirPlaceMoves,
//     TestHub_TheHostGivesAndTakesAGuestsControlAtOnce,
//     TestHub_AGuestDoesToPlaybackWhatTheHostGives,
//     TestHub_OnlyTheHostGivesRightsAndOnlyToAGuestWhoIsIn, TestTogether_TheHostGivesAGuestTheirRights,
//     TestHub_AGuestPutsOnTheNextOrPreviousEpisodeOnlyWithTheRight,
//     TestHub_TheHostStoppingLeavesNothingPlaying and TestHub_ASeekAgainstAnotherSeekIsRefusedAsStale.
//   - The group's film played to its end on its leader's player, the host's or a guest's, with
//     nothing after it in the host's ordering, the hub stops it as the host's Stop does, for the
//     host; a player that does not lead saying it ended changes nothing, and no guest may stop the
//     group (D516). A cast's own session is its receiver's to move on. Enforced by
//     TestHub_AFilmEndingOnItsLeadersPlayerWithNothingNextStopsTheGroup and
//     TestHub_AFollowersEndOfTheFilmChangesNothing.
//   - A guest's link opened again, as on another device, gives their place, not a second one: it is
//     refused (ErrPlaceElsewhere) until its holder says to move the place here, and then moves it,
//     the devices it was on told it moved away and cut off, keeping its name and the control the host
//     gave it (D867 §5, §12); removed, their place's links admit no one (D318). Enforced by
//     TestHub_AGuestsLinkMovesTheirPlaceOnlyWhenTheySayTo,
//     TestHub_AGuestStartsWithNoControlAndKeepsItWhenTheirPlaceMoves and, through the API,
//     TestTogether_AGuestsLinkMovesTheirPlaceWhenTheySayTo.
//   - Each link admits the one place it was made for, its note the host's alone; a withdrawn link
//     admits no one; an ejected member's credential admits nothing. Enforced by
//     TestHub_EachLinkAdmitsOnePlace, TestHub_AnEjectedMemberIsGone and, through the API,
//     TestTogether_OnlyAHostOpensMakesLinksAndEnds.
//   - A person is in one session at most, as host or guest (D372 §8): starting one ends the one
//     they host, its devices told the host ended it, and takes them out of one they joined; a join
//     by someone in another, signed in or by the membership their browser keeps, is refused, saying
//     whose, until they say to leave it. A cast is not among a person's sessions. Enforced by
//     TestHub_StartingASessionEndsTheOneThePersonHostsAndLeavesTheOneTheyJoined,
//     TestHub_JoiningAnotherSessionIsRefusedUntilThePersonSaysToLeaveTheirs and, through the API,
//     TestTogether_JoiningAnotherSessionAsksToLeaveTheOneYouAreIn.
//   - Every way a Watch Together session ends, its host's end, its host starting or joining another,
//     its hosting device signed out, or its idle end, goes through one (endSession): each device told
//     why, and each person whose part ended with it told (OnPartChanged) once the hub's lock is let
//     go; CastPart says which session a cast is a part in. A cast's own end is no Watch Together
//     session's. Enforced by
//     TestHub_EveryWayASessionEndsLeavesNoSessionAndEndsThePartsCastsEndWith.
//   - The device hosting a Watch Together session signed out by any route, on itself, elsewhere, from
//     its person's list, by a changed password or with its person removed, ends the session as its
//     host's end does, every device told hostEnded; another of the person's devices signed out leaves
//     it on (DevicesSignedOut, D877, D879). Enforced by
//     TestDevicesSignedOut_EndsTheSessionTheSignedOutDeviceHosts,
//     TestDevicesSignedOut_LeavesASessionHostedOnAnotherDevice and, through the API,
//     TestTogether_TheHostingDeviceSigningOutEndsTheSession.
//   - Every way a cast ends, its remote's Stop, its castee silent or never answering, its caster's
//     seat moved, the session it was a part in ending, its caster's place moved by their link
//     (forgetGone), goes through one (forget), which the hub
//     publishes to events.CastEnded (TellsCastsEndedTo) by the context of the call that ended it, once
//     its lock is let go: a listener may call the hub, and a cast that call ends is told after the one
//     under way, not within it (D621 §6, step 2); the live registry tells the cast's sender. Enforced
//     by TestCastEnded_AListenerEndingAnotherCastHasItsEndToldAfterTheOneUnderWay and, with the
//     registry, by TestEndGoneCasts_ACastWhoseCasteeIsSilentEndsAndItsSendersPagesAreTold and
//     TestEndGoneCasts_ACastNeverAnsweredEndsAndItsSendersPagesAreTold and
//     TestEndGoneCasts_ACastFromAPlaceTakenOverEndsAndItsSendersPagesAreTold in cmd/orpheum.
//   - A signed-in person's part in a session, as Mine lists it, changing by any path, a start, a
//     join, a leave, a move to another device, a device attached or gone, the session's end, is told
//     whoever registered (OnPartChanged), once for each person, once the hub's lock is let go: the
//     hub compares each session's parts with those last told (partsChanged) as every method that may
//     change one lets its lock go (unlockTelling), rather than each path saying so. Enforced by
//     TestOnPartChanged_TellsEachPersonWhosePartChangedByAnyPath and
//     TestOnPartChanged_TellsEveryoneInASessionAsItEnds.
//   - What each of a person's devices plays in its own session (Playing), a film put on, played or
//     paused, the device come or gone, a cast from it, is told whoever registered (OnPlayingChanged),
//     once for each person, as the hub's lock is let go by either way (playingChanged), never for
//     where it stands alone (D872 §1). Enforced by
//     TestOnPlayingChanged_TellsThePersonWhatTheirDevicesPlayAsItChanges.
//   - Every hook the hub asks or tells outside it is set by a setter, since what it calls is made after
//     the hub, and starts as a named no-op (hooks.go), so no call site checks for an unset one. Those
//     the server needs, SnapSeeksBy, MovesAlongBy, NamesFilmsBy, ListsTracksBy, OnCastMoved, OnCastMovedAlong,
//     OnPartChanged, OnPlayingChanged and TellsCastsEndedTo, are named by Unwired while unset, and the server's
//     wiring leaves none: enforced by TestBuild_WiresEveryHookTheServerNeeds in
//     internal/core/assembly. One is optional:
//     OnLinksChanged, set only where the core runs a discovery (cmd/orpheum).
//   - The hub's mutex is let go in one place, no method choosing its unlock: a method with a ctx
//     lets it go telling (unlockTelling), and one without, which may end, move or change nothing it
//     would have to tell, by unlockNothingToTell, which logs anything it finds left untold
//     (togetherUntold) and leaves it for the next to tell. Enforced by
//     TestArch_TheHubsMutexIsLetGoInOnePlace, and, for each test whose hub newStage made, by its
//     check of the log.
//   - The castee goes where its member goes (D555 §7): a signed-in person's cast that is a part in
//     a session plays on at home, in its sender device's own session (D841 §1), as the session ends
//     or they leave it (castsLeave), whoever registered (OnCastMoved) told once the lock is let go,
//     to hand it again or end it where the film is not the caster's by right without the session; a
//     guest's by link ends with it.
//     Opening a session takes a running cast into the new part (HandCast, which
//     makes its receiver and its remote a new credential as it moves and keeps the one each holds
//     while it stays: the receiver's kept by the registry, the remote's by its page), leading with its
//     film; joining one by link takes it in at the join (Joined.CastsMoved), following the session's
//     film from where the session stands; leaving, it plays on with the session's film from where the
//     session stood as they left. A cast moving into a part leaves its device's own session, each
//     of its devices told castMoved (CastMoved), no reason a cast ends, and a hello by that
//     session's credential within endedCastKept told so too, so each reads its credential anew and
//     its remote shows the cast live (TestCast_MovingIntoAPartTellsTheOwnSessionsDevicesTheCastMoved).
//     Enforced by TestHub_LeavingASessionMovesTheGuestsCastToPlayAlone,
//     TestCast_ACastJoiningASessionByLinkFollowsTheSessionAndLeavesWithItsFilm and, through the API,
//     TestCast_ACastPlaysOnAloneAsTheSessionItTookAPartInEnds,
//     TestCast_AGuestsCastOfTheHostsFilmEndsWithTheSession, TestCast_JoiningASessionTakesTheCastIntoIt,
//     TestCast_JoiningASessionWhileCastingAFilmPutsTheSessionsFilmOn and
//     TestCast_AHostOpeningAnotherSessionKeepsTheCast in internal/core/api.
//   - A film put on takes along each cast handed the film it moved on from that is a guest's part,
//     and one that is the host's playing device where another member put it on for everyone by a
//     next or a previous (castsMoveAlong): the cast hands the film put on, from where it was put on,
//     and whoever registered (OnCastMovedAlong) is told once the lock is let go, to name it and hand
//     it again, so the castee and its remote follow the session (D471 §2, D555 §1); a browser's
//     receiver plays only the film it is handed. A film put on starts where it is put on (changeItem
//     stands the group still then). Enforced by TestCast_AGuestsNextMovesTheHostsCastAlongWithTheSession,
//     TestCast_AFilmTheHostPutsOnMovesAGuestsCastAlong, TestHub_AFilmPutOnStartsWhereItIsPutOn
//     and, through the API, TestCast_AGuestsNextTakesTheHostsCastAlong in internal/core/api.
//   - A device takes part in one session at a time (D771 §2, D842 §2): its own, or another's it
//     joined from it (member.fromDevices). A join takes along only the casts at home sent from that
//     device (castsGoAlong), and a cast plays in the part its sender device takes (partOfCast). The
//     device's own session is suspended meanwhile, by nothing but that member: OpenOwn refuses it
//     (ErrOwnSuspended) and its idle end keeps it, and the part's end in any way clears it. Enforced
//     by TestOwn_AJoinSuspendsTheDevicesOwnSessionUntilItsLeave and
//     TestCast_AJoinTakesAlongTheCastsOfItsDeviceAlone.
//   - End on a device's own session opened to others closes it (closeOwn), never ends it (D841 §1):
//     the others leave, and the host's devices and their casts play on in it. Enforced by
//     TestOwnClose_EndClosesItAndItsDevicePlaysOn.
//   - A link admits its person, as often as it is opened, until the session ends: it does not expire
//     and is not spent by its use, and stays in the host's list and the discovery's links (D867 §4,
//     amending D346); a session idle for its idle end, neither played to a player nor acted in by a
//     member, is ended as the host's end would, each device told "idle". Enforced by
//     TestHub_ALinkDoesNotExpireAndStaysLiveOnceUsed, TestHub_ASessionIdleForItsIdleEndIsEnded and
//     TestHub_AGroupPlayingToNoPlayerIsIdle.
//   - A cast is a relation in the hub (casting, D555 §2): a member's playing device, the castee, and
//     its remote, the caster's page, in one session under the one membership. By a person in no
//     Watch Together session it plays at home, in its sender device's own session (D841 §1): its host is
//     the person who cast, its receiver plays beside that device's own players, taking the film off
//     the session only while no other player plays it, and its remote, a device with no
//     player, commands it, each command standing for the receiver to carry out (D371 §4, §5); it has
//     no links and is never among the person's sessions; a party they start takes it in as their
//     part. By a person in a Watch Together session it is their part in it, no second session
//     beside it, the castee playing the session's film. Ending it tells each of its devices why and
//     takes its credentials back, the session it was a part in going on. Enforced by
//     TestCast_AtHomeIsFoundByNoOneUntilStartOpensIt, TestCast_AnEndedCastLeavesTheWatchTogetherSessionGoingOn
//     and TestCast_TheRemoteCommandsTheReceiverAndEndingTellsBothWhy; a device saying hello with
//     one of its credentials within a minute of its end is told why too (CastEndedError), enforced
//     by TestCast_AHelloJustAfterTheEndIsToldWhyForAMinute. A cast whose castee has said nothing
//     for CastSilentAfter, from its first word or its taking the cast on, ends by its own deadline,
//     receiverGone, the hub's end alone, no sender's (D555 §3), enforced by
//     TestCast_ACastWhoseCasteeIsSilentForItsWaitEnds; anything the device a cast was sent to says,
//     signed in, is its castee heard, a ready page's pings as a panel too, enforced by
//     TestCast_ACastIsHeardByAnythingTheDeviceItWasSentToSays; a guest receiver's connection shut with a
//     close frame, its page shut down, ends the cast it plays at once, stopped, on the same end path,
//     where one lost waits out the silence and a signed-in receiver's page keeps its cast (Detach's
//     GoneShut, D826 §1), enforced by TestGuestReceiver_ItsConnectionShutCleanlyEndsItsCastAtOnceStopped,
//     TestGuestReceiver_ItsConnectionLostKeepsItsCast and
//     TestCast_ASignedInReceiversConnectionShutCleanlyKeepsItsCast; a receiver the core refused for its version
//     ends its cast itself at once, CastReceiverRefusedForVersion, on the same end path (D675 §9),
//     as does one taking another sender's cast in its place, CastReceiverTakenByAnother (D804),
//     and one casting the film onward, CastReceiverCastOnward (D809 §1),
//     enforced by TestCast_AnEndedCastLeavesTheWatchTogetherSessionGoingOn; one its castee has not taken within
//     CastUnansweredAfter of its start ends by its deadline beside that one, unanswered, and one taken
//     never does by this (D358 §4, principles §28), enforced by
//     TestCast_ACastNeverAnsweredEndsAndOneAcceptedGoesOn. What a cast hands its castee, the film from
//     where it was put or from where the cast's group stands once it plays that film on, and whether
//     the castee took it, is the hub's alone (D555 §2), enforced by
//     TestCast_ACastHandsItsCasteeTheFilmFromWhereItsGroupStands and
//     TestCast_ACastMovingIntoItsCastersPartPlaysOnFromWhereItStood. A cast is starting, waiting for its OK (D468
//     §2) or running as its castee says, kept with the cast and shown in the roster on the castee
//     alone (D555 §4), enforced by TestCast_TheCasteeSaysWhatStateTheCastIsIn. A person's seat taken
//     on another device, the host's or a signed-in guest's, ends their cast there, movedAway, on
//     the one end path, its castee told and its credentials taken back: a castee carried over could
//     be left with no remote that works it (the owner, 2026-11-25), enforced by
//     TestHostHere_EndsTheHostsCast and
//     TestGuestHere_MakesTheAskingDeviceTheGuestsOneAndEndsTheirCast. Ready between videos it plays
//     nothing, so the next is put on afresh (D364 §5), enforced by
//     TestCast_ReadyPlaysNothingSoTheNextIsPutOnAfresh; a receiver takes its person's part in the
//     Watch Together session they are in, by the cast's own credential, a host's leading it (D364
//     §11), a signed-in guest's following as just another follower (D371 §4), enforced by
//     TestCast_AHostsReceiverHasACredentialForTheirSession and
//     TestCast_AGuestsReceiverTakesTheirPartAsAFollower. CastIn names the session a cast is in now,
//     read from that session, its own of one or its person's part, which the live registry hands its
//     receiver: nothing outside the hub reads a cast's id for its session's (D555 §7), enforced by
//     TestCast_CastInNamesTheSessionTheCastIsIn. A Google Cast device a guest by link, signed
//     in to nothing, cast to is given a credential of the guest's own membership, a follower with
//     their rights alone, found by its locator, and ends as the membership does (D518 §1); it is a
//     cast as any other, on the one end path, its castee's silence, its hello never said and its
//     session idle ending it, each end taking its credential back (D555 §2, §5), enforced by
//     TestGuestCastPart_EndsAsEveryCastEnds and TestGuestCastPart_IsAnotherDeviceOfTheGuestsWithTheirRights,
//     TestGuestCastPart_ItsLocatorFindsTheGuestsMember and
//     TestGuestCastPart_EndsAsTheMembershipEnds. One device casts to one other at a time (D520 §1): a
//     cast's credential is the sending device's, whose new cast replaces its last alone, that receiver
//     told its place moved away and cut off, so casting again and again never pushes a browser out of
//     the newest credentials kept, enforced by
//     TestGuestCastPart_ADevicesNewCastReplacesThatDevicesLastCastAlone; it ends as the sending
//     device's credential goes, cut off as the part is taken over elsewhere, enforced by
//     TestGuestCastPart_EndsAsItsSendingDevicesCredentialGoes;
//     and a device being cast to casts nothing itself, enforced by
//     TestGuestCastPart_ADeviceBeingCastToCastsNothing. A guest's AirPlay grant is a cast too
//     (D519 §1): GuestAirPlayHold makes it a credential of its own, with no locator, which takes the
//     sending device's one cast's place, and ViewerHeldBy names the membership it holds while it
//     admits them, enforced by TestGuestAirPlayHold_HoldsTheGuestsMembershipAsTheirOneCast.
//   - When the server's upload cannot carry every player at its lowest quality, the member who
//     joined most recently with a player, never the host, is told the session ended for them with
//     uploadFull, and their membership still admits them (D286 §5). Enforced by
//     TestHub_SendAwayNewestTellsTheNewestPlayerAndKeepsTheirMembership and
//     TestHub_SendAwayNewestSendsNoHost.
//   - A session a signed-in person joined is listed on any device they sign in on, and their part in
//     it stays on the device it is on: their other devices are told which and given no credential, so
//     loading a page takes nothing; one on no device is had back by the device that asks (D267 §2;
//     D555, the owner's point 3). Taken over there (GuestHere), that device is the guest's one, every
//     other told it moved away and cut off. Enforced by
//     TestMine_IsEverySessionAPersonIsInAsHostOrSignedInMember, TestMine_AGuestsPartStaysOnTheDeviceItIsOn,
//     TestMine_AGuestsPartOnNoDeviceIsHadBackByTheDeviceThatAsks,
//     TestGuestHere_MakesTheAskingDeviceTheGuestsOneAndEndsTheirCast and, through the API,
//     TestTogether_ASessionFollowsWhoeverJoinedSignedIn and
//     TestTogether_AGuestsOtherDeviceIsToldWhereTheirPartIsAndTakesItHere.
//   - The session a person hosts stays on the device that started it: their other devices are told
//     which devices it is on and given no credential; moved to one (HostHere), that device is the
//     host's one, every other told it moved away, to that device by its sign-in's name, and cut off,
//     and every guest staying, told the host moved there (MessageHostMoved) (D442, amending D267 §2;
//     D740 §4). A device's own session opened to others moves the same, one device hosting at a
//     time, and is the asking device's own from now; the device it
//     was on holds none until one is opened anew (hostOwnHere; D867 §7, reversing D842 §1). A cast
//     of a moved part to an Orpheum receiver of its account, a Google Cast device's among them,
//     follows it, sent from the asking device now, its receiver told nothing and keeping its
//     credential, as the cast is lent from the seat and not from a device (D871 §3, §5, §6); any
//     other ends (D867 §7), and only then is the cast the device's browser made offered again
//     (D871 §8). A cast's credential is kept for
//     the device it was handed to alone, and the device the seat leaves lets go of the following
//     cast's, its remote told movedAway, so it controls the cast no more (D871 §10). A move names
//     its button (HereAsk.Move, D875 §20) and is checked whole before anything changes, a refusal
//     changing nothing (prepareMove, D875 §5): what the asking device was shown must still be so;
//     Take over cast needs a cast that may follow, and Move to a cast of the asking device's. Only a
//     take over's cast follows. The asking device's own cast ends, but at Move to, where it comes
//     into the session as the host's handed the film taken over, never its own (D875 §4, §7 item 7,
//     amending D555 §7); a cast to the asking device ends as receiverPlaysOther (item 8). Enforced
//     by TestMove_WhatChangedSinceItWasShownIsRefusedAndChangesNothing,
//     TestMove_ATakeOverWithNothingToFollowIsRefusedAndTheAskersCastPlaysOn,
//     TestMove_MoveHereEndsTheFilmsCastAndTheAskersOwn,
//     TestMove_MoveToTakesTheAskersCastAlongHandedTheFilmTakenOver,
//     TestMove_MoveToFromADeviceCastingNothingIsRefused,
//     TestMove_ADeviceCastToEndsThatCastAsItPlaysSomethingElse, and by
//     TestMine_TheHostsSessionStaysOnTheDeviceThatStartedIt,
//     TestOwnHostHere_LeavesTheFollowingCastsReceiverAsItWas,
//     TestOwnHostHere_LetsGoOfTheLeftDevicesHoldOnTheFollowingCast,
//     TestCast_HandCastKeepsACredentialForTheDeviceItWasHandedToAlone,
//     TestHostHere_MakesTheAskingDeviceTheHostsOne,
//     TestHostHere_TellsTheGuestsAndTheOldDeviceWhereTheHostMoved,
//     TestOwnHostHere_MovesTheSessionToTheAskingDeviceItsOrpheumCastFollowing,
//     TestOwnHostHere_EndsACastThatCannotFollow,
//     TestHostHere_OffersNoCastAgainWhereTheCastFollowed and, through the API,
//     TestTogether_TheHostsOtherDeviceIsToldWhereTheSessionIsAndHostsItHere.
//   - A host's device that takes over another device's own session, with no guests of its own, puts
//     its film on in the session it hosts as a change of film: the guests stay, told of no move,
//     a cast that follows plays on in it handed the film, and the session taken ends (hostingOn,
//     filmIntoHosting; D875 §6, §7 item 9, amending D867 §7). The device taken from takes the film
//     alone back while it is on as it was put on (filmTakenBackBy): the guests stay with the host,
//     whose session plays nothing and whose devices are told who took it (MessageFilmTaken).
//     Enforced by TestHostFilm_ATakeOverWhileHostingKeepsTheGuestsAndLeavesNoSession,
//     TestHostFilm_TakeOverCastWhileHostingBringsTheCastAlong,
//     TestHostFilm_TakeBackReturnsTheFilmAndTheGuestStays and
//     TestHostFilm_TakeBackAfterAnotherFilmIsRefused.
//   - No one both hosts and guests in a session: no guest's place ever holds its host's account, as
//     Join and a move by link refuse the host (ErrOwnSession) and GuestHere finds none of theirs
//     (D867 §12, §13). Enforced by TestHub_NoGuestPlaceHoldsTheHostsAccount.
//   - The host puts on only a film their role reaches (D243 §4), and a viewer plays only what is on,
//     while they are in. Enforced by TestHub_TheHostChangesWhatPlaysOnlyToAFilmTheyMayPlay,
//     TestHub_AViewerPlaysWhatTheSessionPlaysWhileTheyAreIn and, through the API,
//     TestTogether_AViewerPlaysOnlyTheFilmOnInTheHostsLibraries.
//   - A group's change is a code a client words, never words, and a seek says where it jumped from
//     (D188). Enforced by TestHub_AnEventIsACodeAndASeekSaysWhereItJumpedFrom.
//   - The core keeps the round trip each device last reported, by which it places the group; only
//     the device measures it (D66), and the roster does not carry it, no client reading another's
//     (D905 §5). Enforced by TestHub_TheRosterCarriesNoDevicesRoundTrip.
//   - A device's state report sends the roster only when it changed what every device was last
//     told, and a message to every device is encoded once for them all. Enforced by
//     TestHub_AStateThatChangesNothingSendsNoRoster and TestBroadcast_IsEncodedOnceForEveryDevice.
//   - A device's role changes in place as it says a new one (MessageRole, D759): a page holds one
//     connection per membership, whose role is what the page does now. Coming to play it starts as a
//     hello in that role would, loading, and contends for the lead as its state brings the film;
//     ceasing to play ends its run and, leading, hands the lead on as a leader gone does
//     (goneBecause panel). The roster says the new role; a role that is none of the three is
//     refused. Enforced by TestHub_ADevicesRoleMessageChangesItsRoleInTheRoster,
//     TestHub_APanelBecomingAPlayerContendsForTheLead,
//     TestHub_ALeaderBecomingAPanelPassesTheLeadAsALeavingLeaderDoes and
//     TestHub_AnUnknownRoleIsRefused.
//   - Voice signalling goes only to the device it names. Enforced by
//     TestHub_RelaysVoiceSignallingToTheDeviceItNames.
//   - A person's connection is lost when the last device of their own goes, and found when one comes
//     back; a device attached by a cast's credential (a castee) never counts, and its going or coming
//     changes nothing (D867 §1, §12). Enforced by
//     TestHub_APersonIsLostWhenTheLastDeviceOfTheirOwnGoesAndACasteeNeverCounts and
//     TestHub_APersonWithADeviceOfTheirOwnBesideTheOneGoneIsNotLost.
//   - A discovery finds the core by each link's locate hash, used or not, as a link admits until its
//     session ends (D867 §4), its offers proven under the link's key, and by each membership device's
//     locator, its offers proven under the device's credential; the host's device has its own
//     session's locator, and ending a session or a membership drops its own (discovery-core.md K7;
//     A12). Enforced by
//     TestLiveLinks_AreEveryLinkUsedOrNotAndEachMembershipDeviceIsFoundByItsLocator,
//     TestLiveLocators_GoWithAMemberWhoLeaves, TestLiveLocators_EndWithTheSessionAndEachDeviceHasItsOwn
//     and, through the wiring, TestLinksOf_TheDiscoveryFindsTheCoreByWatchTogethersLinksAndLocators.
//   - A credential admits by what it is, never by being there: no membership is found, viewed,
//     attached to, left or joined by one empty, no one's, one character off, of the other kind (a
//     link's for a membership's and back), an ejected member's or an ended session's; a session and
//     a cast are managed by their host alone, by ID. TestHub_NoCredentialButTheLiveOneItIsAdmitsAnyone,
//     TestHub_OnlyItsHostManagesASessionByItsID, TestCast_OnlyItsSenderHasACredentialForItOrEndsIt.
//   - A device's own session (OpenOwn, D829) is its alone, found again by its registered id and never
//     by another device of the person's; each OpenOwn hands a new credential and lets none go while the
//     session lasts, so the device's tabs share it (D829 §3). It is no place of its person's and
//     changes no part they are told of; it ends by its idle end alone (D829 §4), a film's end and its
//     device going leaving it paused (D829 §5, §6), and one opened after is a fresh session. Enforced
//     by TestOwn_ADeviceFindsItsSessionAgainByItsRegisteredId, TestOwn_EachDeviceOfAPersonHasItsOwn,
//     TestOwn_IsNoPlaceOfThePerson, TestOwn_ChangesNoPartTold, TestOwn_EndsByItsIdleEndAloneAndOpensAfresh,
//     TestOwn_AFilmPlayedToItsEndIsLeftToItsPage, TestOwn_ItsDeviceGoneMidFilmHoldsItPaused and, through
//     the API, TestLiveSocket_OpensTheDevicesOwnSessionAndSaysItsCredential and
//     TestLiveSocket_AgainFindsTheSameOwnSession in internal/core/api.
//   - Watch Together is a device's own session opened to others (own_open.go, D841 §1): Start on a
//     device opens its own, what it plays playing on, closing any other of the person's open (D842
//     §1), and End closes it, never ending it: its guests, links and Start's credentials go, and the
//     device's own players play on in it alone. Enforced by
//     TestOwnOpen_StartOpensTheDevicesOwnSessionAndItPlaysOn,
//     TestOwnOpen_StartOnAnotherDeviceClosesTheFirstsAndItPlaysOn and
//     TestOwnClose_EndClosesItAndItsDevicePlaysOn.
//   - A signed-in guest's part holds one seat, the one device it is on (seat.go, D867 §14): from
//     any other of the person's devices Open refuses with ErrSeatElsewhere, and Join takes the seat
//     only by the answer to its one question, moving the place here or leaving the session it is in
//     (D869); otherwise the way in is to take the seat (GuestHere). Mine, handing a part on no
//     device its credential, makes the asking device its seat. A host, and a person in no session,
//     are never refused. Enforced by TestOpen_RefusesASignedInGuestsDeviceOffTheirSeat,
//     TestJoin_ASignedInGuestsDeviceOffTheirSeatTakesItByTheLinksOneQuestion and
//     TestMine_TheDeviceThatHasBackAPartOnNoDeviceIsItsSeat.
//   - A person signed in is a guest (IsGuestIn), on every device of theirs, from their joining a
//     session until it ends for them, and a host never is: the API masks their browsing meanwhile
//     (D871 §12). Enforced by TestHub_IsGuestInHoldsFromJoiningUntilTheSessionEndsForThem.
//
// # Read before changing
//
//   - D841, D842: casts in the device's own session, and Watch Together as opening it.
//   - D877: a session ends with the device that hosts it, signed out or removed.
//   - D829: each registered device's own hidden session, which a film played alone plays through
//     (D771 §1): who has one, its tabs, and its only end.
//   - D62: Watch Together is first-class; the client surface is six methods.
//   - D66: no clock synchronisation.
//   - D117, D119, D122, D125: the session, its link and its guests, as D246 revised them.
//   - D246 §3, §5, §6, §8: the viewer, the host's session, joining and control, as D271 §4 revised
//     it: a guest's rights.
//   - D471: who may take each action and where it is only shown: a guest's next and previous.
//   - D516: a film ending on its leader's player with nothing next stops the group, for the host.
//   - D752 §7: a guest's control starts off at every join, the host's one switch giving the rights
//     that stay separate here (amending D740 §3).
//   - D371: a session's leader plays as a device plays alone; everyone else catches up to it, and a
//     cast takes its sender's part. It revises D250 §2–§3 (no sync points but the leader's) and
//     D247 §4 (no group waits for a stalled viewer).
//   - D372: the lead passes to the longest-present player while the host's screen is gone, and a
//     person is in one session at most.
//   - D373: no one's stall holds a Watch Together group; a leader stalled past a short grace passes
//     the lead. It amends D372 §5 and D371's resolution that the group stands for its leader's stall.
//   - D374: only a device playing the film contends for the lead, a cast's sender never; a lone
//     contender's stall is waited for (amending D373 §1); a leader recovered within the grace catches
//     up to its group.
//   - D908: the core alone judges when a leader's catch-up after its stall is over, and tells the
//     leader's page (amending D374).
//   - D375: a session left with no player keeps its playing state, and goes on as it was when a
//     leader returns (amending D372 §7).
//   - D377: who leads and from where, one procedure: contenders, the line by run, a device's own
//     position official only when no one leads, play or pause the session's (replacing D372 §1–§3
//     and D376).
//   - D250 §4–§5: a member's trouble is theirs to catch up on, from what is already being made.
//   - D191: the session behaves as if nobody has an account.
//   - D264, D268 §1: a pong carries where the group is, by which a follower places it.
//   - D587: a playing leader reports every 5 s, and the best placed of its last 15 s of reports
//     places the group, so one placed late is corrected (amending D261 §1's means, not its 150 ms).
//   - D267: a membership kept by the browser that joined or a signed-in person's account, on
//     several devices at once; its §2 amended by D442: the session a person hosts stays on the
//     device that started it until they move it to another.
//   - D268: drift corrected as the device measures it, and the notes that say how a follower
//     follows; its §3, the group's named start, gone with D371.
//   - D346: a link admits for an hour, and a session idle for six hours is ended.
//   - D243 §1, §3 and §9: a guest's cookie, secrets after #, and the numbers it is held to, as
//     D261 §1, §7 revised them; a signed-in member's viewing is deferred (D261 §3).
//   - docs/contributors/design/plans/watch-together.md, and cut-a §5.1: the messages.
//
// # Where to change
//
//   - messages.go: the wire messages, as cut-a §5.1 lists them; views.go, the group, members and
//     devices a welcome and a roster show; note_voice.go, voice's notes and a
//     call's statistics; note_known.go, which of a device's notes the server logs.
//   - hub.go: sessions, memberships and devices; details.go, a session as its host sees it;
//     moves.go, its seek's keyframe and a next or a previous film's lookup. links.go: the links a
//     person joins by, and the place each gives (D267 §4 amended, D318).
//   - discovery.go: what a discovery finds the core by: links' locate hashes and devices' locators.
//   - group.go: the group's state machine: the commands, and following the leader.
//   - leader.go: who contends for the lead, who leads, and how the lead passes (D371, D372, D374).
//   - places.go: a person in one session at most (D372 §8).
//   - lifetimes.go: when an idle session ends (D346).
//   - cast.go: a cast, at home in its sender device's own session (D841), in a Watch Together
//     session its person's part (D555 §2).
//   - cast_ends.go: the hub's own ends of a cast, its castee silent (D555 §3), its guest receiver's
//     page shut (D826 §1), a guest's cast unanswered or idle (D358 §4, D469 §3).
package together
