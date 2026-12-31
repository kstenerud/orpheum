// SPDX-License-Identifier: AGPL-3.0-or-later

// Package nodes is the core's side of the node channel (D207): it enrols a node by name on its
// hello, queues its commands for the long-poll and takes its status, results and progress. It starts
// no node: each is a service of its own that dials the core's
// socket (D233 §2, D235 §4).
//
// # Invariants
//
//   - A node is served only with the secret its enrolment made (D894 §1): its hello or locked report
//     trades a one-time pairing code, an admin's for its name or the core's local one, for a secret
//     whose SHA-256 alone persistent.db keeps, and every other request carries it as a bearer token.
//     A request without a secret the core knows, or with another node's, is refused 401 and recorded for
//     the machines page. Enforced by TestEnrolment_AHelloWithNeitherSecretNorCodeIsRefusedAndRecorded,
//     TestEnrolment_AnAdminsCodeIsTradedForASecretOnce, TestEnrolment_AnAdminsCodeExpires,
//     TestEnrolment_TheLocalCodeIsRenewedAfterEachTrade,
//     TestEnrolment_ARequestWithoutItsNodesSecretIsRefused and
//     TestEnrolment_ARestartedCoreKnowsTheSecretsItTraded.
//
//   - A node's result is recorded, and resolves a job, only by work the core sealed for that node when
//     it gave it (Command.WorkSeal, echoed as Result.WorkSeal): an HMAC under a key derived from the
//     server's secret key over the node's id, the attempt (its job's id and token) and the work
//     without its bytes. A result echoing another node's seal, another attempt's, work changed or no
//     seal is refused whole, ErrUnsealedWork, before any recorder runs, so no node can write facts
//     about another's files (the API integrity audit, 2026-12-31, H1), nor resolve one attempt by the
//     result of another (the audit of 2026-12-30, §2). A result sent again after its attempt ended
//     still opens, and is recorded again (S81), but resolves nothing. Enforced by
//     TestExchanges_RecordNothingButWorkTheCoreSealedForTheNode,
//     TestExchanges_ASealOpensOnlyForTheAttemptItWasGivenWith and
//     TestKey_AWorkSealIsTheNodesTheAttemptsAndTheWorksAlone.
//
//   - A folder on a node has one id, FolderID, made the first time the core meets its node and path,
//     never deleted nor reused; a line at INFO or above names a folder by it as rootId, never by its
//     path, and the DEBUG line folderIs says the path beside it; every library folder added has one
//     at once (node_folder, proposals-2026-12-02 E1). Enforced by
//     TestFolderID_IsMadeOnceForANodesPathAndALibraryFolderHasOne.
//
//   - The core never reaches os/exec, and starts no process. Enforced by the depguard rule
//     core-boundary and TestArch_CoreNeverExecs.
//
//   - A node's speed trials are kept from its last status, in memory, for the start's choice of quality
//     (start-quality-by-node-speed.md §1). TestSpeedTrials_AreKeptFromTheNodesLastStatus.
//
//   - A node's speed key, which its runs' figures are kept under, changes with its FFmpeg's version or
//     build, its chosen encoder and the quality recipe (start-quality-by-node-speed.md §3).
//     TestSpeedKey_ChangesWithTheNodesFFmpegAndEncoder.
//
//   - A node is enrolled once per name (D207), and its hello asks for a scan of each of its roots a
//     library covers, and no other, when shouldScanOnNodeHello says so: a folder is scanned only
//     once it is in a library, which says what kind of thing it holds (the owner, 2026-10-02).
//     TestHello_EnrolsANodeByNameOnceAndQueuesAScanOfEachRootALibraryCovers,
//     TestHello_ScansNothingWhenTheSettingSaysNot. A library folder inside a root the hello or the
//     status names is that root's: scanned at the hello, unavailable when the root is not named or its
//     disk is not answering, and scanned again when the disk answers (D359 §4).
//     TestHello_TheLibraryFoldersInsideARootItNamesAreItsAsTheRootsOwnWere.
//
//   - The FFmpeg build each node last said in its hello it runs (the SHA-256 of its binary) is kept in
//     its row; a hello naming another, before its work resumes, forgets the failures FFmpeg made of
//     the files at a live place on it (loudness, the picture timeline, repeat measurements, subtitle
//     text, the scrub bar's pictures), each by the package that keeps them, and asks the background
//     passes to try each again; what succeeded, and what is not FFmpeg's, stays. A node's first build
//     and a hello that says none forget nothing (D535 §9).
//     TestHello_AnotherFFmpegForgetsTheFailuresOfTheNodesFilesAlone,
//     TestHello_TheSameFFmpegNoneOrAFirstForgetsNothing,
//     TestBuild_ANodesNewFFmpegForgetsTheTrickplaysFFmpegFailedOfItsFiles (internal/core/assembly).
//
//   - A locked node is enrolled by its report and shown locked until its hello; an admin's leave to run
//     it unconfined is in the database with who gave it and when, and in its report's reply (D450 §1).
//     TestLocked_ANodeIsHeldUntilAnAdminLetsItRunUnconfined.
//
//   - The folders in a folder on a node, and its files where asked, are asked of its byte socket,
//     outside every queue (D359 §2, file-picker.md §4).
//     TestListFolders_AsksTheNodesByteSocket.
//
//   - What a node's machine can do is its config's, told in its hello: after each hello the
//     encode and remux slots of every node that said one are added up for whoever runs work in them, and
//     each node's slowest read is kept for waiting on its measurements (nodeproto.Capacity).
//     TestHello_TellsTheCoreEachNodesSlotsAndHowFastItReads.
//
//   - Each status a node posts is taken as it arrives: the node is heard, and its last status kept;
//     one that is not a status is refused. TestStatus_TheLastIsKeptAndTheNodeHeard,
//     TestStatus_ABodyThatIsNotAStatusIsRefused.
//
//   - A node silent for nodeSilentAfterSeconds is reported as silent; restarting a node that
//     hangs or exits is its service manager's (D234 §4).
//     TestNodeConnection_IsConnectedWhileItPollsOrWasHeardLatelyAndSilentOtherwise.
//
//   - The log says once, at warn, that a node went silent, and once that it answers again, each with
//     how long it was not heard. Silence is judged when the core asks, the resource use's minute
//     among them, so no timer of its own runs.
//     TestNodeConnection_TheLogSaysOnceThatANodeWentSilentAndOnceThatItAnswersAgain.
//
//   - A node's word on how a job ended, bounded, is one Result posted to one path, whichever the
//     work: it goes to the result sink (Exchanges) and nowhere else, and one from a node that has
//     not said hello is refused. An artwork result is the artwork store's one way in (D212 §8).
//     TestResult_AResultReachesTheResultSinkFromAKnownNodeOnly. Acknowledged means recorded (D234
//     §5, D238 §2): each result is recorded by its kind's Recorder, by the content its echoed work
//     names, as it arrives and whether or not a job still waits (S81), before any job hears it and
//     before the node is answered; a result not recorded is refused, and the node sends it again.
//     TestExchanges_RecordEveryResultBeforeAnyJobHearsIt. Every kind of work has its Recorder but
//     those its exceptions name (internal/core/assembly) TestArch_EveryNodeCommandHasARecorder. One
//     refused for what it is (ErrMalformedResult), which would be refused at every send, fails its
//     attempt as its kind takes a silence and is answered nodeproto.StatusResultRejected, so the node stops sending it.
//     TestResult_IsAcknowledgedOnlyOnceTheSinkRecordedIt,
//     TestReject_FailsTheAttemptOfAResultRefusedForWhatItIs. A result too large to post is fetched from
//     the node's byte socket by its attempt's token and taken only at the size and SHA-256 its post
//     named, for the same job and attempt; one that cannot be fetched leaves the post unacknowledged.
//     TestResult_AHeldResultIsFetchedWholeBeforeItIsTaken,
//     TestTakeHeld_TakesOnlyTheBytesThePostNamedForItsAttempt,
//     TestReadHeldResult_FetchesItFromTheNodesByteSocket. Its word on where a job is, its
//     progress, has a path of its own, best effort: it renews its attempt's lease and reaches the
//     job's OnProgress, its own attempt's only (D234 §5).
//     TestProgress_ReachesTheResultSinkFromAKnownNodeOnly,
//     TestExchange_ProgressKeepsTheWaitAliveAndOnlyItsOwnReachesTheJob. A post its node cut off,
//     ending the run, refuses nothing, whatever the kind's Progress said of it:
//     TestExchange_ProgressItsNodeCutOffIsNoRefusal.
//
//   - How far a running attempt is, as its node measured it (nodeproto.Progress.Fraction), is handed
//     to the queue as its job's progress, for every kind; a waiting attempt's is not, and one out of
//     range is held to 0..1 (node-work-design-2026-12-07 §3.6):
//     TestExchange_AWholeFileHashsFractionIsKeptAsItsJobsProgress. The queue keeps the
//     progress of a job given to a node as of one the core runs, so the jobs API shows it (D639):
//     TestJobs_ARunOfChunksGivenToItsNodeShowsTheShareOfItsChunksMade (api).
//
//   - A job gives a node work through Exchanges, the one way it is done: the command sent, named
//     by an attempt token made for that sending, the node's results resolving the job by that
//     token and only from the node it was given to, never by the job's id alone, which an earlier
//     attempt and a discarded cache.db share (S83, S84), its lease kept by the core's clock,
//     and the node sent CancelCommand, naming the attempt, on every way out that leaves it working —
//     a cancel, a silence, progress refused (audit-2026-09-30 §3). Playback and artwork both give
//     work this way. TestExchange_AResultReachesTheJobThatAskedAndAFinishedOneIsNotCancelled,
//     TestExchange_ASilenceTellsTheNodeToStopAndParksOnlyWhenItWentAway,
//     TestExchange_ACancelTellsTheNodeToStop,
//     TestExchanges_AResultForNoWaitingJobIsLoggedByItsJobID,
//     TestService_ACancelledJobTellsTheNodeToStopItByItsID.
//
//   - A job whose work a node does is given to it, not waited for (D234 §7): Assign's answer
//     (jobqueue.AssignTo) names who holds the attempt, its token, work and the start of its node
//     (D238 §3), which the queue writes to cache.db in the transaction that records the job
//     assigned until assignedJobLimitHours, so no attempt is kept that no job is assigned to
//     (TestArch_OnlyTheQueueWritesWhoHoldsAJob); the command is sent once that write is done. A
//     core that starts again takes the attempts back (Load) at their jobs' priority, read from
//     each job's row (D1 of node-work-design-2026-12-07,
//     TestAssign_AfterACoreRestartAPlayedRunKeepsAPlaysPriority).
//     A job whose time ran out, or whose assignment was not written, tells its node to stop the
//     work and its kind that it is overdue (Assignee.Overdue, which may hear of it twice), and its
//     attempt is forgotten (Overdue, G4, D244 §6). TestExchange_AJobWhoseTimeRanOutTellsTheNodeToStop.
//     The node's word on how it ended resolves it, by the token, with its kind's answers (Assignee),
//     after a restart too (Load); an attempt whose lease lapsed, or whose node started again, is
//     unanswered, and its node told to stop; a cancel tells its node to stop and
//     its kind (Cancelled); progress its kind refuses ends it. A kept attempt whose work no longer
//     reads is forgotten with a warning, and the core starts; one whose kind no assignee resolves is
//     forgotten at Watch's tick, its node told to stop; each one's job fails when its time runs out.
//     TestAssign_AJobGivenToANodeIsResolvedByItsWordAndForgotten,
//     TestLoad_AnAttemptKeptThroughARestartIsResolvedByItsNodesWord,
//     TestLoad_AnAttemptWhoseWorkNoLongerReadsIsForgottenAndTheRestAreLoaded,
//     TestWatch_AnAttemptWhoseKindNoAssigneeResolvesIsForgottenAndItsNodeToldToStop,
//     TestDeliver_AResultBeforeItsKindIsResolvedIsNotTaken,
//     TestWatch_ASilentAttemptIsUnansweredAndProgressKeepsItHeard,
//     TestCancelledAndInterrupt_EndTheAttemptsOfTheirJobAndNode. An attempt is kept whole whatever
//     becomes of its job's context, and one kept as its job is cancelled, after the cancel looked
//     for it, is forgotten and the cancel answered: never sent, it filled the node's window (D540
//     §8). TestAssign_AnAttemptKeptAsItsJobIsCancelledIsForgotten.
//
//   - A job that ends while its command waits for the node's next poll has the command withdrawn,
//     its work and its cancel, and never sent (S27, G4); a stop of work the node never took sends
//     nothing. TestWithdraw_TakesAnEndedAttemptsCommandsOutBeforeTheNodeTakesThem,
//     TestExchange_ACancelBeforeTheNodeTookTheWorkSendsItNothing.
//
//   - Each status is reconciled with what the node was given (D234 §6): one held is adopted, heard
//     of (S82); one not held is judged by no status, whether its command was taken, on its way, or
//     not queued yet; work held that no job was given, or wants, is a broken invariant, and the node
//     told to drop it (S91, G4), unless its command is on its way or the node was told to stop it,
//     or its result settled it, less than one lease ago; work whose result is on its way is left to it.
//     TestReconcile_ReconcilesWhatANodeWasGivenWithWhatItHolds,
//     TestReconcile_AStatusReadBeforeItsWorkEndedArrivingAfterItsResultBreaksNothing,
//     TestStatus_IsReconciledWithWhatTheNodeWasGivenButForCommandsOnTheirWay,
//     TestAssign_AnAttemptIsNotJudgedByAStatusBeforeItsCommandIsQueued,
//     TestReconcile_AStoppedAttemptItsNodeStillListsIsABrokenInvariantFromTheGrace.
//
//   - Each attempt given to a node is held by one lease, in memory, renewed by each status that
//     lists it and each progress on it, and from its giving, or from Load after a restart: three of
//     the node's status intervals and never under thirty seconds (leaseFor; thirty seconds at
//     nodeSilentAfterSeconds' starting value; TestLeaseFor_IsNeverUnderItsFloor), so a status lost
//     or late lapses none, nor a stopped attempt inside its node's kill grace. One lapsed is
//     settled at Watch's tick, the one
//     sweep: parked on its node when the node went away (ErrNodeSilent), and otherwise lost, a
//     broken invariant logged and counted, its job resolved as work lost, costing no attempt and
//     never the file's (ErrWorkLost, D248, D640); its node is told to stop it either way. A lost attempt is
//     so noticed one lease after its node last listed it, by every path (B3 of
//     node-work-design-2026-12-07). Lost needs the node's word: a status since the attempt was last
//     heard of that does not list it. A node that gave none is going away, and its attempts wait
//     for it to be away, or for its status, two leases at most.
//     TestWatch_AnAttemptIsSettledWhenItsLeaseLapsesAndNotBefore,
//     TestWatch_AnAttemptItsNodeGaveNoStatusSinceIsNotLostWhenItsLeaseLapses,
//     TestLeaseFor_IsThreeOfTheNodesStatusIntervals,
//     TestStatus_JudgesNoAttemptWhoseCommandIsNotQueuedYetUntilItsLeaseLapses,
//     TestExchange_ASilenceTellsTheNodeToStopAndParksOnlyWhenItWentAway.
//
//   - Work its node lost is a loss (UnansweredOutcome answers jobs.MarkWorkLost): it costs no
//     attempt, and the fifth in a row gives its job up as the job's own failure alone (D640).
//     TestUnansweredOutcome_WorkARestartedNodeLostIsALossThatCostsNoAttempt. A job so given up is
//     counted, since the core started, for the node whose attempt was held as the queue settled it
//     (LossesGivenUp, the queue's OnLossesGivenUp hook), for System.
//     TestExchanges_AJobGivenUpForLossesIsCountedForTheNodeThatLostIt.
//
//   - The core holds work only while its node says it moves: work held that the status says has not
//     moved for MovementWindow, past every window the node judges its own work by, is stopped and
//     resolved as ErrNotMoving, which UnansweredOutcome takes as a stall (D233 §5).
//     TestReconcile_WorkItsNodeSaysHasNotMovedForTheWindowIsStopped.
//
//   - A hello makes each library root on its node that it does not name unavailable, whether or not
//     it asks for scans (D241 §2). TestHello_MakesALibraryRootItNoLongerNamesUnavailable.
//
//   - Work that stalls waiting on its disk the first time makes the root it reads unavailable
//     (DiskStalls, which asks for a scan) and parks on the root as the tool's failure; a listing
//     or an examining, the scan itself, is tried again instead. The same stall after is the
//     target's own failure, its disk unreadable (D233 §10).
//     TestExchange_AStallOnTheDiskParksOnItsRootTheFirstTimeAndIsTheKindsToAnswerAfter,
//     TestStallOutcome_ASecondStallOnTheDiskIsTheTargetsUnreadableDisk.
//
//   - Work whose run waited on a file outside its root, as its node said, as a run of chunks on its
//     prepared directory's disk, leaves its root available; the stall is its kind's to answer (D344).
//     TestExchange_AStallOutsideTheRootLeavesTheRootAndIsTheKindsToAnswer.
//
//   - A node whose hello names another start than the one an attempt given to it keeps started again
//     and lost the work it held in memory (D238 §3), whether or not the core started again too: at
//     each hello every job given to another start of its node learns so at once (ErrNodeRestarted),
//     no broken invariant, nothing is sent to stop what it no longer has, and each handler answers
//     it as work lost, costing no attempt and never the file's (D248, D640). The start kept with the
//     attempt in cache.db is the one way a restart is known.
//     TestHello_ANodeThatStartedAgainInterruptsTheJobsWaitingOnIt,
//     TestHello_ANodeThatStartedAgainWithTheCoreInterruptsTheWorkItsLastStartWasGiven,
//     TestLoad_AnAttemptKeptThroughARestartKeepsTheStartOfItsNode,
//     TestExchange_ANodeThatStartedAgainEndsTheWaitOfItsJobsOnly.
//
//   - A command carries its job's priority, by which the node orders what waits (D234 §3).
//     TestExchange_PlayPriorityWorkIsSentPlayDrivenAndBackgroundWorkIsNot.
//
//   - The core gives a node only as many jobs of a slot as it runs at once, and as many reading a
//     device as may read it, each with nodeJobsBeyondFreeSlots more; work beyond waits, parked at no
//     cost on the slot or device that is full, brought back when one of the node's jobs there ends
//     or the node says hello (D240 §5), a hello that no longer names a device bringing back its
//     work too; play-driven work is never held back for its device's readers, the node pausing
//     background work for it (D240 §6).
//     TestAssign_WorkBeyondANodesWindowWaitsForTheSlotOrDeviceThatIsFull,
//     TestAssign_PlayDrivenWorkIsNotHeldBackForItsDevicesReaders,
//     TestHello_BringsBackTheWorkParkedOnTheNodeAndOnAnyNode,
//     TestHello_BringsBackTheWorkParkedOnADeviceTheNodeNoLongerNames.
//
//   - A look gives its film's work no tier: work at a priority between a person's own request and a
//     play's is tiered by what it is, so it neither bumps, nor passes a scan's quick pass, nor takes
//     the kept last reader, as a person's request and a play's do (jobs.HasAPersonsClaim, D582 §2).
//     TestTier_ALookedAtFilmsWorkIsTieredByWhatItIs.
//
//   - Work is in one of four tiers (D255 §1, D739): a person's, by its job's priority or for being
//     play-driven, as a played film's trickplay run is (D741 §2); idle, work its
//     node runs in the idle scheduling class (nodeproto.Work.RunsIdle, the one list the node reads
//     too) and no play drives, a look at a picture's pixels and a trickplay run not played, raised by
//     a look or not; slow, reading whole films or encoding them;
//     and fast, the rest, as a scan's examining. Where a slot or device is
//     full, work of a higher tier takes the room of the lowest held there, the lowest priority of it,
//     then the newest (D255 §2, D324 §4): its command names that attempt (TakesRoomOf), which its
//     node pauses while it holds the taker and which goes on from where it was after, and the
//     attempt is not stopped, counts for no room in the window meanwhile, gives its room to no
//     second taker, and holds its own again once the taker is forgotten (D582 §3). Work of the same
//     tier or lower waits.
//     TestAssign_WorkOfAHigherTierTakesTheRoomOfTheLowestWhichIsNotStopped,
//     TestAssign_OfOneTierTheLowestPriorityIsBumpedFirst, TestAssign_TwoTakersTakeTheRoomOfTwoAttempts,
//     TestReconcile_AJobWhoseRoomWasTakenIsHeldByItsNodeAndBreaksNothing,
//     TestTier_WorkTheNodeRunsIdleIsBelowSlowWorkUnlessPlayedOrAsked,
//     TestRunsIdle_TheCoreTheWorkListAndTheMakersReadTheOneList (internal/nodeproto),
//     TestAssign_APlayedFilmsTrickplayKeepsItsReaderFromSlowWork,
//     TestAssign_AfterACoreRestartAPlayedFilmsTrickplayKeepsItsReader.
//
//   - Work above idle takes the room of an idle run its node holds reading a disk as soon as the
//     disk's readers are all held, though the window has a reader more: its node would hold it
//     waiting behind a run a busy machine gives no CPU. An idle run its node says waits keeps its
//     room (D739 §3).
//     TestAssign_SlowWorkTakesTheRoomOfAnIdleRunHoldingADisksReaders,
//     TestAssign_AnIdleRunItsNodeSaysWaitsKeepsItsRoom.
//
//   - A played film's trickplay run, raised by its play, displaces every trickplay run on its node
//     that no one plays the film of, running or waiting, whose room it takes as a higher tier's work
//     does, so the played film's scrub-bar pictures are made first (D573, D582 §3); all stay in the
//     idle class on the node.
//     TestAssign_APlayedFilmsTrickplayDisplacesTheBackgroundTrickplayOnItsNode,
//     TestReprioritize_ATrickplayRaisedToAPlayedFilmsDisplacesTheBackgroundTrickplayOnItsNode.
//
//   - Slow or idle work leaves a device's last reader to work of a higher tier that came for it within the
//     last five seconds, waiting on the device's last reader, its own destination, until then, so
//     that work's next piece is not given the reader by bumping a read-through just started (D255
//     §4). A person's work is never held for it.
//     TestAssign_SlowWorkLeavesADisksLastReaderToFasterWorkThatCameLately,
//     TestAssign_SlowWorkTakesTheLastReaderOnceFasterWorkIsQuiet.
//
//   - Background work that reads whole films, a read-through or a subtitle extracted from inside one,
//     waits while a scan is on its quick pass of the film's disk, on that disk's quick pass rather
//     than its readers, asking again every half minute (D255); a person's goes ahead (D324 §4).
//     TestAssign_ABackgroundReadThroughWaitsForAScansQuickPassOfItsDisk,
//     TestAssign_APersonsReadThroughGoesAheadOfAScansQuickPass and, for when a root is on it,
//     TestScans_ARootIsOnItsQuickPassUntilItsNewFilesAreRead (internal/core/library).
//
//   - Playing is not starved (D324 §5): a node that encodes in software and holds a played encode
//     is given no other encode, which waits on its encode slot; held back (HoldBackFor), its played
//     encode behind playback, it is told to pause the work no one plays for as long as the hold
//     lasts (nodeproto.CommandHoldBack), which goes on from where it was after and is not stopped
//     (D582 §4), and is given none until the hold ends, on its playing destination. A node that
//     encodes on a GPU is given other encodes beside its played one, and is held back the same when
//     that one is behind (D582 §6). A hold of the same kind measures a played run alone
//     (HoldBackToMeasure, D572, internal/core/chunks): it pauses a trickplay run, on a GPU too, and
//     gives none until it ends; a played run is never held. It is kept apart from the hold for an
//     encode behind playback, so EndHoldToMeasure lifts it, tells the node the hold that still
//     stands or none, and brings its work back, as soon as the run's window is made, never
//     shortening the other (D573).
//     TestAssign_NoOtherEncodeIsGivenBesideAPlayedEncodeInSoftware,
//     TestHoldBackFor_PausesWhatIsNotPlayedAndGivesNoneUntilItEnds,
//     TestHoldBackFor_PausesATrickplayRunAndGivesNoneUntilItEndsOnAGPUToo,
//     TestEndHoldToMeasure_LiftsItsHoldAtOnceButNeverAHoldForAnEncodeBehindPlayback; whether a node encodes in software
//     is its last hello's, TestHello_TellsTheCoreWhetherEachNodeEncodesInSoftware.
//
//   - Node work is preempted for room here alone, in three verbs on the attempts a node holds
//     (preempt.go, node-work-design-2026-12-07 §3.4): pause (TakesRoomOf, D582 §3), hold (one
//     held-until per node and reason, HoldBackFor and HoldBackToMeasure, D324 §5, D572) and cancel
//     for room (CancelForRoom, D250 §6), which internal/core/chunks asks for and never makes through
//     the queue itself. When each node last gave room, by a cancel or a hold that paused work, is
//     kept here (LastRoomGivenOn, LastHeldBackOn). TestArch_OnlyNodesPreemptsNodeWork. A cancel for
//     room within its settling of the node's last room given is refused, the check and the mark one
//     step, so two preemptions judged at once on one node do one thing:
//     TestCancelForRoom_TwoAtOnceOnOneNodeCancelOneJob,
//     TestCancelForRoom_IsRefusedWhileAHoldThatPausedWorkSettles and, in internal/core/chunks,
//     TestKeepRunsFast_ARunWhoseCutIsRefusedIsLeftRunning.
//
//   - A job no one waits for any more is told to its node at its new priority, no longer
//     play-driven (D234 §3). TestReprioritize_TellsTheNodeHoldingAJobsAttemptItsNewPriority.
//
//   - Work a person waits for, to play, is sent play-driven (D240 §6), and each answer to a poll for
//     commands carries the reader limits the settings say then. Where a node last said a job's work
//     is, by its progress or status, is kept for the job view (ReportedProgressOf).
//     TestExchange_PlayPriorityWorkIsSentPlayDrivenAndBackgroundWorkIsNot,
//     TestCommands_EachAnswerCarriesTheReaderLimitsTheSettingsSayNow,
//     TestReportedProgressOf_IsWhereTheNodeLastSaidAJobsWorkIs.
//
//   - A device's reader limit an admin set wins over its kind's setting until cleared, in the hello's
//     reply, each poll's answer and This machine (D240 §5).
//     TestSetReaderLimit_ADevicesSetLimitWinsOverItsKindsUntilCleared.
//
//   - The reply to a hello gives each device it lists the reader limit of its kind's setting
//     (device_readers_*), an unknown kind's for one the core does not know (D240 §5).
//     TestHello_RepliesWithEachDevicesReaderLimitByItsKind.
//
//   - What a node's last hello said about its FFmpeg's confinement is kept while the core runs,
//     for doctor and the admin to say out loud (D112).
//     TestHello_KeepsWhatTheNodeSaidAboutItsConfinement.
//
//   - A node that says hello in another version of the node protocol is refused, shown as needing
//     an update, and its work parks with that reason until it says hello in the core's version; a
//     command it refused, not knowing it, parks its job the same way (D233 §9).
//     TestHello_ANodeOnAnotherProtocolIsRefusedAndItsWorkWaitsUntilItIsUpdated,
//     TestExchange_ARefusalParksTheJobUntilTheNodeIsUpdatedAndStopsNothing.
//
//   - A node's last hello and last status are kept whole, for This machine (D225): its
//     hardware, disks and prepared directory. TestFacts_KeepTheHellosHardwareAndTheLastStatussDisks.
//
//   - A node is connected while a long-poll for its commands is open or it was heard within
//     nodeSilentAfterSeconds, silent after, and awaiting its hello until it says one since the
//     core started (D231 §11). TestNodeConnection_IsConnectedWhileItPollsOrWasHeardLatelyAndSilentOtherwise.
//
//   - Work is sent with Send, which parks its job on a node that is not connected and sends
//     nothing; a wait for an answer that runs out parks the job when the node went away, and is
//     the job's own failure when it did not. TestSend_ACommandToANodeNotConnectedParksItsJobAndSendsNothing,
//     TestUnanswered_ParksOnANodeThatWentAwayAndIsTheJobsOwnFailureOtherwise.
//
//   - A node's hello brings back the work parked on it and on any node, and so does its being heard
//     again with no hello after it was judged silent (race B of core-node-handoff-2026-12-08); its
//     status showing room brings back the runs parked on its prepared directory (D231 §5, §6).
//     TestHello_BringsBackTheWorkParkedOnTheNodeAndOnAnyNode,
//     TestNodeConnection_ANodeHeardAgainWithNoHelloBringsBackTheWorkParkedOnItWhileSilent,
//     TestStatus_ShowingRoomBringsBackTheRunsParkedOnThePreparedDirectory. Room is the disk
//     within its fullness limit and keeping its floor of free space.
//
//   - Work parked on a node that is connected, which no signal answered, is brought back by the
//     next sweep and said once, at warn (event parkedWhileConnected), as a fault: the sweep is a
//     safety net, run at every sweep check (core-node-handoff-2026-12-08, Option C step 3).
//     TestUnparkParkedWhileConnected_TheNextSweepBringsBackWorkParkedOnAConnectedNodeAndSaysSoOnce.
//
//   - A node an admin retired is removed and forgotten: it is told to say hello first, and its
//     name, saying hello again, enrols a new node (D231 §7); a long-poll it holds open is told so
//     at once. TestRemoveNode_ARetiredNodeIsToldToSayHelloAgainAndItsNameEnrolsANewNode,
//     TestRemoveNode_ALongPollWaitingForTheRetiredNodeIsToldAtOnceToSayHelloFirst.
//
//   - A node watcher's notice of a change is handed to what scans it, and each root's watch its
//     last status said is kept for the libraries page (D272 §9).
//     TestChanged_AWatchersNoticeIsHandedOnAndItsRootsWatchesKept. The hello's reply and each poll's
//     answer name the library folders the node watches, and a change of them answers a waiting poll
//     at once (D359's amendment of 2026-10-27).
//     TestHelloAndCommands_NameTheFoldersTheNodeWatchesAtOnceWhenTheyChange.
//
// # Read before changing
//
//   - D43, D44: one process per role, and never exit when you could report; D233 §2 and D235 §4
//     made the node a service of its own.
//   - D107: the socket's permissions are the authentication in Cut A.
//   - D34, D37: liveness is judged from what the core observes.
//   - D238: each fact has one owner; the node holds its work in memory, and a restart loses it.
//   - D231 §5, §6, §11: a node not connected is a destination that parks its work, and its hello
//     brings the work back.
//   - docs/contributors/design/plans/cut-a.md §2 and §4.
//
// # Where to change
//
//   - service.go: the service, its parts and its paths; enrol.go: hello, enrolment and retiring a
//     node; connection.go: whether each node is connected and when it was last heard; send.go:
//     sending a node work, and what a wait for it that ran out means; facts.go: what each node
//     last said about itself — its roots, slots, hardware and status;
//     channel.go: commands, the status and the nodes' results; bytes.go:
//     reading a file's bytes from a node's byte socket (cut-a §4); exchange.go: the exchanges,
//     and the results and progress nodes send; assign.go: a job given to a node, assigned, and
//     resolved by its word; reconcile.go: what a node was given reconciled with what it holds.
//   - devices.go: how many may read each of a node's devices, by its kind's setting or an admin's
//     limit (D240 §5); disk.go: work stalled on its disk, which parks its root (D233 §10).
package nodes
