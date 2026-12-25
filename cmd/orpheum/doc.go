// SPDX-License-Identifier: AGPL-3.0-or-later

// Command orpheum is the Orpheum media server: one binary whose subcommand chooses the role
// (core, node, relay) or the operation (migrate, backup, restore, secrets rotate, doctor, bugreport,
// setup-code, reset-admin, openapi, version, and dev in dev builds). The core and each node are
// services of their own, `orpheum core` and `orpheum node`, which the runtime starts and restarts
// (D233 §2, D235 §4); the core starts no node. `orpheum start` is the core of a deployment
// installed from one compose file, which writes the deployment from its flags the first time (D447).
//
// This is the composition root. It is the only package that reads argv, the environment or the
// process's standard streams, and the only one that exits; it builds the logger and the clock, opens
// the instance's directories and databases, and runs the lifecycle: the listeners, the node channel,
// the job runners and loops on their tickers, the shutdown. The core's services are assembled by
// internal/core/assembly, which it gives what it opened and read, and which the tests share; what
// the config alone makes (the certificates, the discovery, port mapping, the reachability check, the
// relay, WebRTC, the debug endpoints) it makes here, beside them (D351).
//
// # Invariants
//
//   - Only this package reads the environment, argv or stdio, or calls os.Exit. Enforced by the
//     forbidigo rule tagged [ambient].
//   - A release build reads no environment but TZ, once, at the edge, as the default of the
//     server's time zone (D246 §7): its subcommands get an environment with TZ alone, and only a
//     dev build passes ORPHEUM_DEV_* on (D204). Enforced by TestEnvironmentLookup_SeesOnlyTZInARelease,
//     and by TestArch_ReleaseBinaryReadsNoEnvironment, which fails on any environment read in a
//     file a release build compiles but os.LookupEnv(timeZoneVariable). The zone found is
//     TestMachineZone_IsTZsElseTheSystemsElseUTC's.
//   - Every time the server formats is UTC, whatever TZ says (D204). Enforced by
//     TestUseUTC_TimesAreUTCWhateverTZSays.
//   - core starts no node, and node runs the node's loop on its own: a node's work is its own, which a
//     core restart does not touch (D233 §2). While node.confinement_policy is "require" and a
//     confinement mechanism is not in force, or it is "available" and a mechanism the kernel has
//     cannot be put in force, the node starts locked: it reports to the core and runs no FFmpeg and
//     reads no media until an admin lets it run unconfined (D112, D450 §1). Under "available" a
//     mechanism the kernel lacks is old hardware: the node runs without it, unasked, and says so
//     (D454 §3). Enforced by TestRunNode_StartsLockedWithoutLandlockUntilAnAdminLetsItRunUnconfined
//     and TestCheckConfinement_AKernelWithoutAMechanismRunsWithoutItButOneWhereItFailsIsLocked.
//   - A trial the card refused an encode session at the node's start is tried again in the background
//     after a minute, the wait doubling to a quarter of an hour, until it has a real answer, and the
//     choice then made again is taken by the chunk maker, the speed trials and the hello without the
//     node starting again (D668). Enforced by
//     TestTryRefusedAgain_WaitsDoublingToAQuarterHourUntilTheCardAnswers and
//     TestTryRefusedAgain_EndsWithTheNode. The node's encode speed measure the card refused a session
//     is a busy card, said at INFO, and is measured again by the same waits, on the encoder chosen
//     once any refused trial has answered, its answer said in the hello. Enforced by
//     TestMeasureEncodeSpeed_ACardRefusingTheMeasureASessionIsSaidAtInfo,
//     TestTryRefusedAgain_ASpeedMeasureTheCardRefusedIsMeasuredAgainUntilItAnswers and
//     TestTryRefusedAgain_ASpeedMeasureOwedBesideARefusedTrialWaitsForItsAnswer.
//   - The node role, node.go, imports nothing from internal/core or internal/store, as the node's
//     own packages do not (D33); what both roles need is in internal/platform. Enforced by the
//     depguard rule node-role-boundary.
//   - start writes the deployment's configs and values file from its flags at every start, the
//     values file last, making the instances only where missing, and nothing outside the
//     deployment's directory (D447, D449 §1). The house's network settings are the app's, not the
//     file's: kept in the core's network.toml, taken once from an older values file, every address
//     bound and the address at home learned once the core runs (D462 §2, §10.6); a port that will
//     not bind falls back to its default (D462 §10.11). A flag it does not take is skipped and said,
//     and an unknown route is docker's, so a newer file starts an older release (D462 §10.10).
//     Enforced by TestFirstStart_WritesTheDeploymentFromItsFlagsWhenThereIsNone,
//     TestStart_WritesTheConfigsAgainFromTheFlagsAtEveryStart,
//     TestStart_WritesTheDeploymentWithoutTheAddressAtHomeOnEveryAddress,
//     TestStart_TakesTheNetworkSettingsOnceFromTheValuesFileThenKeepsThem,
//     TestStart_APortThatWillNotBindFallsBackToItsDefault,
//     TestPortBinds_RefusesAPortHeldAndHoldsNoneItTried,
//     TestStart_SkipsAFlagItDoesNotTakeAndTakesAnUnknownRouteAsDockers and
//     TestFirstStart_RefusesWithoutTheDeploymentsDirectory. The core's config names the compose
//     file's --compose-version, 1 when it passes none, for Updates and backups to say when a newer file
//     brings something (D461 §3). Enforced by TestStart_TheCoreSaysTheComposeFilesVersion and
//     TestUpdate_SaysWhatANewerComposeFileBrings.
//   - The Network page's network settings are kept in the core's network.toml once each is good and
//     each port changed binds, a port the server holds not tried; a core no deployment started
//     keeps none (D462 §2, §10.11). Enforced by
//     TestNetworkSettings_KeepsGoodSettingsOnceEachChangedPortBinds and
//     TestNetworkSettings_ACoreNoDeploymentStartedKeepsNone.
//   - The Update page hands a Synology household the newest file with its own values under "Yours"
//     (media from server.compose_media, the uid:gid and time zone the server runs with, its ports),
//     any other compose route the published file, and the install script's none (D462 §4).
//     Enforced by TestComposeFileOf_ASynologyFileIsHandedOverWithTheHouseholdsValues.
//   - A compose file households were given keeps starting every later release (D455, D462 §6): each
//     version is frozen in testdata/released/compose-v<n>/ by make freeze-compose; start takes every
//     frozen file's command line, skipping none of its flags, and the core and the node find each
//     folder and socket where the frozen file mounts it. Enforced by
//     TestReleasedCompose_EveryReleasedFileStillStartsThisServer and
//     TestReleasedCompose_StartTakesEveryFlagAFrozenFilePasses. scripts/check_released_compose.py,
//     in check-source and in the release workflow before anything is built, fails a published file
//     that is not its version's frozen copy, comments aside, and a frozen version a tag published
//     that has since changed.
//   - The compose file a household runs its own discovery from, and its relay beside, keeps starting
//     both in every later release (D455, D603, D604): each version of deploy/discovery/compose.yaml
//     is frozen as testdata/released/discovery-v<n>/discovery.yaml by make freeze-compose, and each
//     command line is taken, the config the file's comments spell out is read whole, and the state,
//     the port and the relay's certificate are found where the file mounts or publishes them.
//     Enforced by TestReleasedCompose_EveryReleasedDiscoveryFileStillStartsThisDiscoveryAndRelay;
//     the same script fails a published file that is not its highest frozen version.
//   - While no admin exists, the core started by start keeps the setup code in SETUP-CODE.txt in
//     the deployment, mode 0600, naming the HTTP port start was given, the one the compose file
//     publishes, and removes it with the first admin (D449 §3). Enforced by
//     TestServe_ShowsTheSetupCodeInTheDataFolderUntilTheFirstAdmin.
//   - The setup code is also given as a magic link (D527 §1.2): one at the address at home when one is
//     known (learned, set or the deployment's seed, never the default route's guess, which in a VM is
//     the VM's: D588 §3), else one for each private IPv4 address of the machine (no loopback,
//     link-local or container network's), carrying the code after a #, so
//     no log sees it: in the start log, in SETUP-CODE.txt and on the standard error of `orpheum
//     setup-code`, whose standard output stays the code alone for the install script. Enforced by
//     TestSetupReach_LinksOneForEachAddressAtHomeWithTheCodeInTheFragment,
//     TestSetupReach_LinksTheAddressAtHomeAloneWhenOneIsKnown,
//     TestKnownAddressAtHome_IsTheOneLearnedOrSetButNotTheGuess, TestSetupCodesOf_LinkTheSeed and
//     TestSetupCode_PrintsTheCodeAloneAndTheLinksBesideIt.
//   - Links made from the interfaces alone are followed in the start log by a line in words, "if no
//     link opens (Docker in a VM, as on a Mac), open this instead, with this machine's address put
//     in", naming http://<this machine's address>:<port>/#code=…; none follows the address at home
//     known (D588 §4). Enforced by
//     TestLogIfNoLinkOpens_SaysTheAddressInWordsBesideTheInterfacesLinks and
//     TestServe_ShowsTheSetupCodeInTheDataFolderUntilTheFirstAdmin.
//   - Only this package prints. Enforced by the forbidigo rule tagged [print].
//   - A planned subcommand that is not built yet exits 2 and says so; it never exits 0.
//     Enforced by TestDispatch_PlannedSubcommandsAreNotImplementedYet in main_test.go.
//   - The dev subcommand, which seeds public passwords, exists only in -tags dev builds. Enforced
//     by TestDispatch_DevSubcommandExistsOnlyInDevBuilds.
//   - run answers /health before migrating, says "migrating" before each step, and stays up to
//     report a failed start rather than exiting. Enforced by
//     TestServe_HealthSaysMigratingBeforeTheMigrationStarts and
//     TestServe_ReportsAFailedStartInsteadOfExiting.
//   - Bootstrap sweeps the settings — writing missing rows, moving unmodified ones to a changed
//     starting value — before anything reads one or the server reports ready (D201). Enforced by
//     TestServe_SweepsUnmodifiedSettingsToTheirStartingValuesBeforeItIsReady.
//   - A secret appears in no API response, log, doctor output, backup or database file except as
//     ciphertext (D194 §5). Enforced by TestCanary_ASecretAppearsNowhereButAsCiphertext, seen to
//     fail against a planted leak.
//   - bugreport has no default form: safe hides every name the database holds and the instance's
//     paths, unsafe names them with the table of their tags, and a database that does not open, a
//     core whose log cannot be read and every node are named, with why, rather than refused; it
//     opens the database without migrating it (D524 §5). Enforced by
//     TestBugreport_SafeHidesTheNamesTheDatabaseHoldsAndUnsafeNamesThemWithTheirTags,
//     TestBugreport_RefusesAMissingOrWrongFormWord,
//     TestBugreport_ADatabaseThatDoesNotOpenStillGivesAReportSayingWhy and
//     TestBugreport_HoldsTheCoresRecentLogFromItsLogFile.
//   - The core and each node write their recent log, every level, as JSON, to the recent log files in
//     their instance directory's log folder too, whatever log.destination says, which is written as
//     before; bugreport reads a core that logs to standard error from them, and names its log absent
//     only when there are none (D524 §3, §5). Enforced by
//     TestBugreport_ReadsTheRecentLogFilesOfACoreLoggingToStandardError.
//   - The discovery's heartbeat sends the machine's public addresses and, of its private ones, the
//     address at home alone, never a container bridge's gateway (D452 §3). Enforced by
//     TestPublicOrAtHome_SendsNoPrivateAddressButTheAddressAtHome.
//   - HTTPS is served on https.away_listen beside https.listen, one listener, the port the router
//     forwards to and a request on which is away (D593 §1). Enforced by
//     TestListenForHTTPS_TakesTheAwayPortBesideTheHTTPSPort.
//   - Port mapping forwards to the away port where there is one, else to the HTTPS port; an away port
//     on a core sharing the machine's network, which the router never forwards to, is refused (D593
//     §3). Enforced by TestForwardTo_IsTheAwayPortWhereTheCoreHasOne and
//     TestConfig_TheAwayPortIsRefusedWhereTheRouterNeverForwardsToIt.
//   - A Mac's or Windows's core, in Docker's VM, maps ports as a container's: it asks the router
//     named, saying so when none is, never the VM's gateway, and forwards to the address at home
//     (D593 §4, D594 §1). Enforced by
//     TestPortMappingParts_OnAMacAskTheNamedRouterForTheAddressAtHome.
//   - The core's ready line and the node's start line say what runs: the build's version and
//     commit, Go's version, the OS and architecture, the level the log writes at and whether to
//     standard error or a file, never the file's path; each one's stopping line says why, the
//     signal or the error (processStarted, whyStopped). Enforced by
//     TestServe_ComesUpReadyAndStopsCleanly and TestRunNode_SaysWhatRunsAsItStartsAndWhyItStops.
//   - The core and the node each keep beside their recent log files a record of their run, its
//     version, start and an alive time refreshed each minute, marked stopped on a clean stop, and a
//     file of mode 0600 the runtime writes a crash's stacks to. A start says at warn a last run that
//     did not stop cleanly, with its version, start and last alive time; at error a crash it left,
//     its head alone, once; at info a version that changed since (the logging drill of 2026-12-01).
//     Enforced by TestBeginRun_SaysALastRunThatDidNotStopCleanlyAndAChangedVersion,
//     TestBeginRun_SaysTheLastRunsCrashOnce, TestKeepAlive_SaysTheRunIsAliveEachMinute,
//     TestServe_SaysHowTheLastRunEndedAndMarksItsOwnStopped and
//     TestRunNode_SaysHowTheLastRunEndedAndMarksItsOwnStopped.
//   - What the core's HTTP and HTTPS servers could not serve (a failed handshake, an accept that
//     failed, a handler's panic) is said on the process's log at warn. Enforced by
//     TestServe_SaysWhatTheHTTPServerCouldNotServeAtWarn and TestServeHTTPS_SaysAFailedHandshakeAtWarn.
//   - The core's HTTPS and a household's own discovery agree the hybrid post-quantum key exchange,
//     X25519MLKEM768, with a client that offers it, as Go's default does; no tls.Config of theirs
//     narrows the key exchange (the post-quantum batch of 2026-12-03). Enforced by
//     TestServeHTTPS_AgreesTheHybridKeyExchange and TestServeOwnDiscovery_AgreesTheHybridKeyExchange.
//
// # Read before changing
//
//   - D43: one binary, one process per role; D233 §2 and D235 §4 ended its thin supervisor.
//   - D44: prefer the platform's supervisor, and never exit when you could report.
//   - D181: migrate is also a command, so an operator can run it without starting the server.
//   - D351: the core's services are assembled in internal/core/assembly; this package reads the
//     outside world and runs the lifecycle.
//   - D195: the binary is named orpheum; environment variables take an ORPHEUM_ prefix.
//   - docs/contributors/design/plans/cut-a.md §2 and §3.
//
// # Where to change
//
//   - main.go: the subcommand table and dispatch. A subcommand's work lives in the package it
//     names (internal/store for migrate, internal/core/backup for backup and restore); main
//     only parses flags and passes what it read down.
//   - instance.go: an instance directory's top-level config, its kind and its directories, and
//     making one (default-config, D242). config.go: its full config (cut-a §2a); config_keys.go:
//     the keys of its kind, each with a starting value or none (D200, D201). configfill.go: running a missing key
//     on its starting value (D202). serve.go: orpheum core, which seeds the settings at start.
//     operations.go: default-config, migrate, backup, restore, setup-code and openapi.
//     secrets.go: secrets rotate, with the server stopped.
//     reset_admin.go: reset-admin, the operator's way back in (D294), terminal_linux.go its
//     password read without echo.
//     deployment.go: write-deployment and install-script; start.go: start, the first start (D447).
//     doctor.go: doctor, the one list of what to fix. bugreport.go: bugreport, a problem report
//     from the command line (D524 §5). relay.go: relay, the hosted TURN relay from its config file
//     and secrets file (D558), announcing to the discoveries it names (D567). dev_seed.go: orpheum dev seed, in dev
//     builds only.
//   - serve.go's openAndWire and wireCore: what is opened, seeded and read for the assembly, and what
//     is made beside it. A service of the core's, or its wiring to another, is
//     internal/core/assembly's.
//   - metadata.go: the runners, sweeps and loops the core runs on their tickers. artwork.go: the
//     artwork cache's upkeep. nodes.go: the node channel's listener. node.go: orpheum node, the media
//     node itself. last_run.go: the run's record and crash file, and the front doors' error log.
package main
