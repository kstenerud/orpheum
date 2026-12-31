// SPDX-License-Identifier: AGPL-3.0-or-later

// Package assembly assembles the core's services: Build makes every service the core runs over its
// stores and wires them to each other, the API's dependencies among them, and the jobs table, each
// kind's runner and each sweep (D351). cmd/orpheum, the composition root, calls it, and so do the
// API's test harness and the metadata scenarios, so the tests run the server's own wiring; the root
// opens what Build is given, adds what its config alone makes (the certificates, the discovery, port
// mapping, the reachability check, the relay) and runs the lifecycle: the node channel, the runners
// and the loops on their tickers.
//
// # Invariants
//
//   - Build starts nothing: no goroutine, listener or ticker; the composition root runs what it
//     returns (D351 §2).
//   - It is core code under every core rule: it reads no environment, opens no file but through
//     internal/core/instancedir, makes no root context and builds no logger (D351 §5). Enforced by
//     the forbidigo rules tagged [ambient], [core-fs] and [context], and the depguard rule
//     core-boundary.
//   - What a test fakes is a part, nil in production: the node channel (Nodes, the union of what each
//     service asks of nodes.Service and the setters that wire them to it), its bytes, the scan
//     requests, the file reads, OpenSubtitles and the metadata providers (D351 §3). A faked node
//     channel with real bytes is refused, since only the core's own reads them. Enforced by
//     TestBuild_AFakedNodeChannelNeedsItsBytesFakedToo.
//   - The metadata scenarios run the queue, TMDB's provider service and the matcher made as Build
//     makes them (newMetadataJobs), against a TMDB on loopback:
//     TestScenario_S25_ATMDBOutageOvernightParksAndMatchesAllByMorning,
//     TestScenario_S70_APersonsRefreshWhileTMDBIsParkedLooksAtOnceAndRunsFirstWhenItReturns,
//     TestScenario_S73_ARefusedKeyParksUntilTheKeyChanges and
//     TestScenario_S78_DiscardingCacheDBLosesOnlyTiming.
//   - Every kind of job runs one at a time, and its work is derived by a sweep or asked for again by
//     a play or a scan request; a failed job is its item's own fact where it records one (D231 §3,
//     §4). Enforced by TestRunners_EveryKindRunsOneAtATime and
//     TestRunners_EveryKindsWorkIsDerivedByASweepOrAskedForByAPlayAndItsOwnFailureIsAFact.
//   - The queue keeps its failures of unknown cause through one recorder, named by this start, and
//     Build, once every kind's retry is registered, tries once more those of an earlier start: for
//     fetch_metadata, by clearing the item's own failure (D511 §4).
//     TestBuild_TriesOnceMoreTheFetchesAnEarlierStartGaveUpForAnUnknownCause.
//   - The problem reports the API makes hold the files that failed: Build gives the keeper the API's
//     list of them (D583 §5). TestProblemReports_AReportMadeByTheAssembledServerHoldsTheFilesThatFailed.
//   - The one event bus (internal/core/events) is made here, its listeners subscribed here alone, and
//     sealed as Build ends, so none is added while the server runs (D621 §3): sessions ended, told by
//     auth, closes the live sockets of the sessions that ended. Enforced through the API by
//     TestLive_AChangedPasswordSignsTheOtherSessionsLiveSocketsOut in internal/core/api, whose harness
//     is made by Build, and the seal by TestTopic_ASubscribeAfterSealIsRefused in internal/core/events.
//   - A cast leaving its caster's Watch Together part ends for its film only where its caster is
//     found not to reach it, never for a read of their rights that failed, which plays it on alone
//     with a warning (D555 §7). TestCastMoved_ACastWhoseCastersRightsCannotBeReadPlaysOnAlone and
//     TestCastMoved_ACastWhoseFilmIsNotItsCastersEndsWithTheSession.
//   - At a start, each kind of derived work files owe at its version is logged once, with what it is,
//     the version wanted and why it was raised, by the raises in force, and for how many files a raise
//     of that kind owes it; a kind no file owes logs nothing, and a count that fails is warned of and
//     the start goes on (D649 §6). TestBuild_LogsWhatTheRaisesWillRedoAndForHowManyFiles,
//     TestLogOwedWork_NamesTheVersionAndWhyOfTheRaisesInForce,
//     TestOwedWork_EachKindWhoseFilesAreChosenByTheRaisesIsCounted, and each kind's own:
//     TestTrickplay_AStartLogsHowManyFilesARaiseLeavesOwingTheirPictures and
//     TestLoudness_AStartLogsHowManyFilesARaiseLeavesOwingAMeasurement (internal/core/api),
//     TestCountFilesOwingAStill_CountsOnlyTheStillsARaiseOwes (internal/core/artwork),
//     TestCountFilesOwingAMeasurement_CountsOnlyTheVideosARaiseOwes (internal/core/repeats).
//   - The identification pass after a scan, run on the node's request that ended it, cannot end
//     the core: one that panics fails as one that errs does (guard.Call), logged at error with
//     the panic's value and stack, the scan's result still taken, and the next scan's pass runs
//     (2026-12-11). TestNewIngester_APassThatPanicsAfterAScanIsLoggedAndTheNextScansPassRuns.
//
// # Read before changing
//
//   - D351: why the assembly is a package of its own, and what stays in cmd/orpheum.
//   - D621: the event bus, and what it does not replace: the hooks wired here stay hooks.
//   - D231 §3, §4: the sweeps and the runners.
//   - D234 §7: the exchanges, which give the nodes their work.
//   - D212: the artwork service and identify never import each other; the wiring here joins them.
//
// # Where to change
//
//   - assembly.go: Parts, Services and Build; the accounts, the Watch Together sessions, the jobs'
//     services, the library admin, and what is wired into the API. together_reads.go: what the
//     Watch Together hub reads of the library and the playbacks (a film next, its name, a castee's tracks).
//   - nodes.go: the node channel (Nodes), the exchanges, the ingest and the scans, and the byte
//     socket.
//   - metadata.go: the metadata jobs' queue, pass and matcher, made one way for Build and the
//     scenarios (newMetadataJobs), and the outside hosts' provider services.
//   - artwork.go: the artwork service, and the images identify found handed to it.
//   - playback.go: the playback service and what it asks of the nodes: read-throughs, subtitles,
//     chunks.
//   - jobs.go: the jobs table, each kind's runner (KindRunners) and each sweep (AddSweeps).
//   - raises.go: the owners that count the files owing their kind's work at a start (owedWork), one
//     line each, and the start's log of them.
package assembly
