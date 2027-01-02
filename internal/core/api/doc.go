// SPDX-License-Identifier: AGPL-3.0-or-later

// Package api is the client API: the huma handlers under /api/v1, from which the OpenAPI document
// (api/openapi.json) is generated, committed and diffed. It authenticates, validates and
// translates; the decisions belong to the packages it calls. It also relays media bytes from the
// node to the client for direct play and chunks.
//
// Every error leaves in the one shape of cut-a §5.2, with a code from its enumeration, which a later
// server may extend (D432 §2). Credentials travel in a header or a cookie, never in a URL (D154).
//
// # Invariants
//
//   - Every error answer under the API's prefix is in the one shape, {"error":{"code","message"}}
//     (D675 §8): huma's own (UseErrorShape) and, outside huma, every one written by
//     writeErrorAnswer, the one writer of it there: a path or method no route serves (notFound), the
//     plain listener's host refusal (invalidRequest at header.Host, 421), the socket asked for before
//     the server is ready (migrating), the scan-paths refusal (notFound), and an error whose body
//     cannot be encoded (internal). Enforced by
//     TestErrorShape_AnUnknownPathOrMethodUnderThePrefixIsNotFound,
//     TestErrorShape_TheLANHostRefusalUnderThePrefixIsInvalidRequest,
//     TestErrorShape_TheSocketBeforeTheServerIsReadyIsMigrating,
//     TestErrorShape_TheScanPathsRefusalIsNotFound and
//     TestErrorShape_AnErrorThatCannotBeEncodedIsStillInTheShape.
//
//   - A page on the client origin the core's discovery names may call the API and open the session
//     socket, by header alone, and so may a Cast receiver at its loader's origin, which may not read
//     the core's client (D467); no other origin may, nor "null", and no answer allows credentials
//     (the discovery protocol's §3.4; discovery-core.md K10). Enforced by
//     TestCrossOrigin_LetsTheDiscoverysClientCallTheAPIByHeaderAlone,
//     TestCrossOrigin_TheLoadersOriginCallsTheAPIAsACastReceiverThere,
//     TestCrossOrigin_TheClientOriginReadsTheCoresClientAndTheLoadersDoesNot and
//     TestCrossOrigin_TheSessionSocketOpensFromTheDiscoverysClientAlone.
//
//   - A wrong secret for a link, in /registration/link, /registration, Watch Together's join and link
//     check and /link-proof, is answered 404 and counted; for auth.LinkWait after it every such
//     request from its address is answered the same 404 unread, a right secret too, with nothing to
//     say which it was; GET /system/discovery shows the core's count (D778 §1, §2).
//     TestLinkFailures_AWrongSecretIs404AndItsAddressGetsOnly404ForFiveSeconds.
//
//   - A client reaching the core directly by a link is answered by /link-proof with the core's id and
//     key and the link's MAC over them and its nonce (D776 §10, §12).
//     TestLinkProof_ProvesTheCoresKeyToTheLinksHolder.
//
//   - The one question that never changes, compat.Path, is answered from the server's start to
//     anyone, signed in or not, any origin, in words naming which side is too old (D586 §3, §6); the
//     API's major it says is the one Prefix names, and the loader interface beside it the one its
//     built-in client's build names (D586 §9). The asker's name and release are logged at the debug
//     level, capped as a hello's claims are (D675 §6), and askers are counted by the version they
//     asked, their role and their release, each kind logged at the info level at its first and each
//     doubling (D785 §3). TestCompat_AnsweredWithoutSignIn,
//     TestCompat_TheCoreLogsTheAskersClaimsCapped, TestCompat_TheCoreCountsAskersByVersionRoleAndRelease,
//     TestCompat_TheCoreSaysWhichSideIsTooOldInWordsNamingItsRelease,
//     TestCompat_TheCoreSpeaksTheAPIItsPrefixNames,
//     TestCompat_TheCoreStatesTheLoaderInterfaceItsClientSpeaks.
//
//   - A page's start is one request, GET /start (D723 §1): each part of its answer is what that
//     part's own endpoint answers, read by the same code (the compatibility answer, the signed
//     manifest, the client's page, GET /me?shell=true, GET /home, GET /items/{id}, GET /me/together,
//     the live connection's first sending message), so the two cannot differ; a session the core does
//     not know gets no first read, and a part that cannot be read is left out for the client to read.
//     The first read travels as bytes the loader hands on unread (D723 §2). The core names the screen
//     of an address as the client's router does, by testdata/start-screens.json, which the client's
//     twin test reads too (D723 §3, D642). The compatibility answer is in the version the question
//     asks, under that version's key: compat for version 1, compatibilityAnswer for version 2 (D785
//     §2). TestStart_AnswersTheCompatibilityQuestionInTheVersionItAsks,
//     TestStart_AnswersTheCompatibilityManifestAndPageAsTheirOwnEndpointsDo,
//     TestStart_TheFirstReadIsMeWithTheShellAndHomeAsTheirEndpointsAnswer,
//     TestStart_ATitlesOrASeriesPageCarriesTheItemAsGetItemsAnswersIt,
//     TestStart_SaysTheCastThisDeviceSendsAndTheSessionsAsMeTogetherDoes,
//     TestStart_NamesTheScreensTheClientRoutes.
//
//   - The plain-HTTP listener answers only the names a household reaches it by (its addresses,
//     localhost, names public DNS never answers, the configured names and the core's names at its
//     discovery) and refuses any other with 421, against DNS rebinding (S15). Enforced by
//     TestLANHandler_AnswersTheHousesNamesAndRefusesAnyOther.
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//
//   - A POST carrying an Idempotency-Key is done once and its answer kept for repeats, at most
//     idempotentAnswersAtMost answers, idempotentAnswersSignedOutAtMost of them for requests no one
//     signed in made; past a bound it is done without keeping its answer (D244 §4). Enforced by
//     TestIdempotentAnswers_AreBounded and
//     TestIdempotentAnswers_PastTheirTimeAreSweptOut.
//
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//
//   - A direct read whose node has no file at the place read, or not the one named, goes on to the
//     next place its holder reaches, which the reads after it go to first; with none left the file
//     is no longer there (D363 §8). TestPlayback_ADirectReadOfAFileGoneFromItsPlaceReadsItsCopy.
//
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//
//   - Every JSON field on the wire is camelCase and every marshalled struct has explicit tags.
//     Enforced by tagliatelle (json: camel) and musttag.
//
//   - Never branches on the User-Agent. Enforced by the forbidigo rule tagged [client-identity].
//
//   - Being at home, or on the port only the server's own machine reaches, is a condition on a
//     signed-in session, never one: every function asking isFromHome takes an auth.Principal or
//     authenticates first (the log's pathOf alone excepted). Enforced by
//     TestArch_HomeIsNeverACredential.
//
//   - The one exception is the outside tools' request for scans, POST /libraries/scan-paths
//     (takeScanPaths, D619): answered from home alone, and from away or with an Origin header as a
//     route that does not exist; 202 whatever its paths matched; 429 with Retry-After past 60
//     requests a minute or 600 paths an hour from one address, which Overview shows, as it
//     does an address whose last 3 requests matched no library folder.
//     TestScanPaths_AnsweredFromHomeAloneAndNeverToABrowser,
//     TestScanPaths_RefusesAnAddressPastItsLimitsAndSaysSo,
//     TestScanPaths_SaysWhenAnAddressAsksOnlyForFoldersInNoLibrary.
//
//   - Every handler is the Server method its operation's OperationID names, so the API document
//     and the code say one name. Enforced by TestArch_APIHandlersAreNamedForTheirOperations.
//
//   - A device's rights are one list, GET /me's rights (rights.go, D871 §12): browse, signOut and
//     administer. A person who is a guest in a Watch Together session has browsing masked on every
//     device of theirs until the session ends for them, and the library's reads refuse them with
//     browsingMasked; a host keeps browsing, and administering is an admin's right where they may
//     administer from. Enforced by TestRights_AGuestSignedInBrowsesNoLibraryUntilTheSessionEndsForThem
//     and TestRights_AdministeringIsAnAdminsRight.
//
//   - A request that needs an administrator, requireAdmin's and an activation for someone else, reads
//     its session, person and role from the database as they stand (principalNow), never memory's
//     copy, so a demoted administrator or an ended session is refused at once (D893 §2). Enforced by
//     TestRequireAdmin_RefusesAnAdministratorDemotedOutsideTheServerAtOnce and
//     TestRequireAdmin_RefusesASessionEndedOutsideTheServerAtOnce.
//
//   - Every operation declares who may call it where it is registered (callableBy, access.go): its
//     capability as x-orpheum-capability (signedIn, admin, accountSecurity, editMetadata,
//     hostTogether, member, media, or none for a secret in the request itself) and
//     its OpenAPI security, of the schemes session, membership and media; the Authorization
//     header is read for the handler and
//     documented by the security alone (D425 §6). Each handler checks its caller as its operation
//     declares, and one declaring none names the secret it checks itself. Enforced by
//     TestArch_EveryHandlerChecksTheCallersItsOperationDeclares.
//
//   - Every error, huma's own included, leaves as {"error": {...}} with a code from the
//     enumeration, and never echoes a submitted value. Enforced by the tests' wantError and
//     TestSecrets_AreWriteOnly.
//
//   - Responses are open and requests closed: no schema only a response uses refuses a field it
//     does not name, its kind enumerations and the error codes are marked x-extensible-enum, and
//     the document says a client ignores what it does not know; a request body still refuses an
//     unknown field (D432 §2; openResponses). Enforced by
//     TestDocument_ResponsesAreOpenAndRequestsClosed.
//
//   - Every error the API answers with, huma's own included, is logged at debug with its operation,
//     method, path, status, code and message, never the submitted value, since a client shows only
//     words chosen by the code. Enforced by TestErrorAnswers_AreLoggedWithTheirOperationAndCode.
//
//   - A request's path reaches a log line only through rtcapi.LoggedPath, over HTTP as over WebRTC,
//     which puts out a playback token and an AirPlay grant, bearer credentials (D194), wherever the
//     route table carries one in a path: the slow-request and large-answer lines, an error answer's
//     and, outside the package, a front door's panicking request (guard.HTTPServer's LoggedPath;
//     D891 §3). Enforced by TestLoggedPath_HidesTheSecretOfEveryRouteThatCarriesOne and
//     TestLoggingSlow_SaysAPathWithoutTheTokenItCarries.
//
//   - A read of a node's bytes the node refused, for its status or for its root's disk that does not
//     answer, is said at warn with the node's answer, the node, the file and the playback; one that
//     broke off on the node's side as it was relayed is said at info with the bytes sent and how long
//     it took, and a player that stopped reading is no failure (the logging drill of 2026-12-01).
//     Enforced by TestPlaybackLog_SaysADirectReadTheNodeRefusedOrThatBrokeOff.
//
//   - A read of a node's bytes the node does not answer is held, the node asked again every
//     chunkAskEvery, while its film can still be read by the one rule a player's "can it be read?"
//     is answered by (playback.Service.Unreadable, D241 §3, §7): a node whose container restarts is
//     back within the time it counts as connected. A chunk's is held no longer than one not made yet,
//     then 425; a direct read's until the node answers, the request ends, or the film can no longer
//     be read, which only then is 503 nodeSilent. One line at info says each hold and how it ended.
//     Enforced by TestNodeHold_AChunkAskedWhileItsNodeIsSilentIsRelayedOnceItAnswersAgain,
//     TestNodeHold_AChunkHeldForASilentNodeIs503OnceTheNodeNoLongerCountsAsConnected and
//     TestNodeHold_AReadHeldForASilentNodeEndsWithItsRequest.
//
//   - A reachability check is logged at info when a hop's outcome changed since the last, with whether
//     the server is reached from outside and by which way, and at debug when it repeats (the logging
//     drill of 2026-12-01). Enforced by TestReachability_LogsAChangedOutcomeAtInfoAndARepeatAtDebug.
//
//   - A refused sign-in, and a presented session that is not accepted, are said at info with a
//     closed outcome, never the name, password or token presented; a request presenting no session
//     is not said, nor a Watch Together guest's membership credential where a route takes it, which
//     is no session. Enforced by
//     TestRefusals_ARefusedSignInAndARefusedSessionAreSaidWithoutTheirSecrets and
//     TestRefusals_AGuestsOwnRequestsAreNoRefusedSession.
//
//   - An error's detail is typed by its code, and the document gives every code its form, so a
//     client that narrows by code reads typed detail (cut-a §5.2). An error takes its code from its
//     detail's type (newDetailedError). Enforced by
//     TestProblemBody_TheDocumentNamesEveryCodeOnceAndTypesItsDetail and
//     TestInvalidRequest_NamesEachProblemByWhereItIsInTheDetail.
//
//   - Every invalidRequest names where each problem is: a field (body.rootPaths, query.cursor,
//     body.valuesByKey.<key>) or body for the request as a whole, so a form names the field in its
//     own words (D188 §1). A handler builds one only with invalidRequestAt. Enforced by
//     TestArch_EveryInvalidRequestSaysWhere and by the tests' wantError, which fails an
//     invalidRequest without a location.
//
//   - A credential is read from the Authorization header only, never the URL; the byte paths
//     (under /bytes/, D216) also take the media cookie, HttpOnly and SameSite Strict, which the API
//     never does (D154). Enforced by TestSession_TheTokenWorksInTheHeaderOnlyUntilSignOut and
//     TestMediaCookie_SignInSetsItOnlyTheBytePathsTakeItAndSignOutClearsIt.
//
//   - A byte path takes a cookie only on a load from the core's own pages, and over TLS only by its
//     host-only name, so no other core, all being one site, can use or set one (the D308 audit's
//     F-6). Enforced by TestMediaCookie_ALoadFromAnotherSitesPageIsNotSignedInByIt and
//     TestMediaCookie_OverTLSItIsHostOnlyAndThePlainNameNoLongerCounts.
//
//   - An admin administers from any network while the server's setting shouldAdministerFromAway is
//     on, as it starts, changed by an admin and read at every request; no admin has a setting of
//     their own (D856 §2, D860 §1). Enforced by
//     TestAdmin_AdministersFromAwayWhileTheServersSettingAllowsIt. /me tells an admin, and nobody
//     else, whether they are at home, so Network asks before an admin away turns it off (D860 §4).
//     Enforced by TestMe_TellsAnAdminWhetherTheyAreAtHome. Kept to home, an admin administers
//     only from the house's network: at home a sign-in from any origin carries
//     the whole role, directly or over a WebRTC connection whose selected pair is direct and reaches
//     the core from the house, which rtcapi alone judges (rtcapi.IsDirectlyFromHome, D439); from any
//     other network, over WebRTC too, it carries a person's (D297 §6, D300 §3, revising D294 §1, §4;
//     D302 §2). Enforced by
//     TestSignIn_AnAdminAdministersFromAnyOrigin and
//     TestAdmin_AdministersOnlyFromTheHousesNetworkDirectlyOrOverWebRTCFromIt. A punched, hairpinned
//     or relayed pair is never from home (D439 §1, D354 §4). Nor is a house network the discovery is
//     told, which only places the LAN name among its paths (D356 §7).
//     TestMarkingHome_AHouseNetworkGrantsNoAdmin. The house is what internal/core/home's rule holds,
//     the one rtcapi judges a pair by: any private address but the tunnel's and the core's own
//     interfaces' (Docker's bridge), and the core's own public IPv6 /64, never a typed /24 alone, so a
//     new lease locks no admin out (D452 §1, §2). TestMarkingHome_ADirectRequestIsHomeByTheSharedRule.
//
//   - A request on the away port (SetAwayPort), the HTTPS port the router forwards to, is away
//     whatever its address, and so administers nothing from home and logs "direct from away", as
//     Docker's VM on a Mac hands the core every request from one address; on the home port, it is
//     judged by its address as before (D593 §2). TestMarkingHome_TheAwayPortIsAwayFromAnyAddress.
//
//   - Nor does it teach the address at home (D593 §2).
//     TestMarkingHome_TheAwayPortNeverTeachesTheAddressAtHome.
//
//   - On a deployment with an away port, the door the discovery's outside probe came in by is where
//     the router forwards the internet: its nonce recognised on the house's HTTPS or plain port marks
//     every direct request away, whatever its address, until a probe comes in by the away port again;
//     this machine's port stays home, WebRTC keeps rtcapi's judgement, each change is logged once
//     (homePortExposed, homePortNoLongerExposed), and the Network page's report and Needs you say it
//     (D593 §5). TestEchoReachability_AProbeOnTheHomePortMarksEveryAddressAway,
//     TestStandingBody_SaysTheHomePortIsExposedAndWhereToForward.
//
//   - The core's own check's nonce on the home port, which a public name resolving to the house's
//     address rightly brings there, judges nothing; nor does any probe with no away port (D593 §5).
//     TestEchoReachability_TheCoresOwnCheckOnTheHomePortExposesNothing,
//     TestEchoReachability_WithNoAwayPortNothingIsExposed.
//
//   - While the home port is exposed, nothing teaches the address at home (D593 §5).
//     TestMarkingHome_NothingTeachesTheAddressAtHomeWhileTheHomePortIsExposed.
//
//   - While setup is required, a request from home is offered the address at home known (learned or
//     set); else the private IPv4 address it named the server by on a port that teaches, though a core
//     that cannot hold it to its own interfaces (Docker in a VM) learns nothing from it; else the guess,
//     each offered as unknown, for the admin to confirm (D452 §4, D588 §1). A request from away is
//     offered none. TestHomeAddress_TheSetupPageIsOfferedTheGuessFromHome,
//     TestHomeAddress_TheSetupPageIsOfferedTheAddressTheBrowserReachedItAt.
//
//   - A restore onto a new server (restore_setup.go, file-picker.md §9.4) is the admin's restore
//     (restore.go), the same functions behind a different first step: the setup code, from the body
//     alone, checked under a limit of its own before any file is opened, and refused once any
//     account exists; its order is written while still none does, and the setup code goes with it.
//     TestSetupRestore_ANewServerRestoresABackupByTheSetupCode,
//     TestSetupRestore_AWrongCodeIsRefusedBeforeAnyFileAndIsLimited,
//     TestSetupRestore_EachRefusesOnceAnAccountExists,
//     TestSetupRestore_TheCodeIsNeverTakenFromTheAddress.
//
//   - A restore's picker lists any folder the process can read, and its check takes any file, by an
//     absolute, clean path alone (D888): admin-only, or the setup code's on a new server; a relative
//     path or a . or .. step is refused at the path's field. Enforced by
//     TestRestore_ThePickerBrowsesAnyFolderByAnAbsolutePathAlone and
//     TestRestore_ACheckTakesAnAbsolutePathWithABackupsEnding.
//
//   - The Network page is told a guessed address at home may be wrong once a direct request from home
//     named the server by a private IPv4 address no interface of it holds (D588 §2).
//     TestHomeAddress_TheSystemPageIsToldTheGuessMayBeWrong.
//
//   - The Network page reads the address at home at GET /system/address-at-home and the public
//     name's certificate on GET /system/discovery's answer, and /system carries neither; a
//     certificate not yet obtained is Network's problem (D834 §5).
//     TestNetwork_TheCertificateAndTheAddressAtHomeAreReadForTheNetworkPage,
//     TestNetwork_ShowsWhenThePublicNamesCertificateExpires,
//     TestNeedsAttention_TheCertificateWaitingIsNetworksProblem.
//
//   - GET /system/discovery carries how many wrong link secrets came in the last hour, and /system
//     does not; thirty or more are Network's problem (D834 §6). A connected machine's stuck work is
//     Diagnostics' problem, its runs counted and no path named (K15), and its being too slow to
//     convert is Diagnostics' notice (D837 §8).
//     TestNeedsAttention_ThirtyWrongLinkSecretsInAnHourAreNetworksProblem,
//     TestNeedsAttention_AMachinesStuckWorkIsDiagnosticsProblemWithoutItsPaths,
//     TestNeedsAttention_AMachineTooSlowToConvertIsDiagnosticsNotice.
//
//   - The Network page is told the house's IPv6 networks, how each was had, and for a learnt one by
//     which device and when (D356 §10). TestDiscoveryStatusBody_CarriesTheHouseNetworks.
//
//   - Doctor warns while devices reach the server through the provider and back, naming the UDP port
//     and the house's address a device at home could not reach (D354 §2).
//     TestHairpinFinding_WarnsThatDevicesAtHomeReachTheServerThroughTheProvider.
//
//   - A page's choice of its path to the core, with its reasons and its WebRTC pairs as the browser sees
//     them, is logged in one bounded line from a signed-in page (D354 §5).
//     TestClientPaths_APagesChoiceOfPathIsLoggedWithItsReasonsAndItsPairs.
//
//   - Only an admin rescans: every library, one of any kind, or one film, series, episode or other
//     video; the Libraries page shows an admin each library's rescan as it runs (D357 §1, §5, D535
//     §3, §4). A rescan is of one kind, every file in its scope read again first (D392, D535 §5).
//     TestRescan_IsForAnAdminOnly.
//
//   - Only an admin sees doctor's findings; its artwork finding warns at high water with the ceiling to set
//     (D212 §7). TestDoctor_AnAdminSeesTheArtworkCacheAgainstItsCeiling.
//
//   - Only an admin reads and keeps the house's network settings, a wrong one refused naming its
//     setting, kept ones pending until the next start, and a port that would not bind at the start
//     said to have fallen back; only an admin restarts a server a compose file started (D462 §2,
//     §10.11). TestNetwork_AnAdminKeepsTheSettingsForTheNextStartAndIsToldWhatIsWrong,
//     TestNetwork_APortThatWouldNotBindAtTheStartIsSaidToHaveFallenBack,
//     TestNetwork_AnAdminRestartsAServerItsComposeFileStarted.
//
//   - Only an admin's Check now has the server read the release record at once, one under a minute
//     after the last refused as too soon; a compose file pinning a version is said (D462 §8, §10.7).
//     TestUpdate_AnAdminChecksNowAndIsToldWhatTheServerFound,
//     TestUpdate_SaysWhenTheComposeFilePinsAVersion.
//
//   - Only an admin sees /system: the server's facts, doctor's findings and each node's, with the
//     encoder trials each node made (D225), which This machine, Checks and Overview read (D837).
//     TestSystem_ShowsTheServersFactsEachNodesAndDoctorsFindings. Doctor warns when a node has a
//     GPU and no hardware encoder works on it. TestHardwareFinding_WarnsWhenANodeHasAGPUButEncodesOnTheProcessor.
//     Doctor warns when a node runs another build than the server's (D225 §5).
//     TestNodeBuildFinding_WarnsWhenANodeRunsAnotherBuildThanTheServer. Doctor warns when a node's
//     FFmpeg reads films by their paths, without the dead-share protection (D330).
//     TestFilmReadingFinding_WarnsOfANodeWhoseFFmpegReadsFilmsByTheirPaths.
//
//   - GET /jobs' first page lists what is down, each with why, since when and its next check, for
//     Activity; GET /system, each outside host's provider: its rate, its background share, its quota
//     and its credentials (D231 §5, §12). Each node says whether it is connected, silent or awaiting
//     its hello (D231 §11). TestSystem_ListsWhatIsDownAndEachOutsideHostsProvider. Activity reads the
//     queue's health and what each node is doing from the same page, so it reads them in one place.
//     TestJobs_ActivityShowsTheQueuesHealth, TestJobs_ActivityShowsWhatEachNodeIsDoing. The
//     Diagnostics index's one read carries its rows' resource use and problem reports, each as its
//     own endpoint answers it. TestDiagnostics_TheIndexsReadCarriesWhatItsRowsReadApart. It lists
//     each root and disk a scan found missing with since when (D41, D231 §7).
//     TestLibraries_SaysSinceWhenEachFolderAndDiskHasBeenOffline.
//
//   - An admin is told how many folders and disks are offline, wait for them or could not be read,
//     which the status tray's warning sign shows (D280). TestNeedsAttention_CountsTheFoldersAndDisksOffline.
//     Beside the counts, never in their place, the same read lists everything that needs an admin
//     by the page it is fixed on, each item with where it links, problems first (D538 §12); a part
//     of it that cannot be read leaves the pages out and the counts answering. The count the
//     navigation shows is the pages' problems and the notices that end when an admin looks, never a
//     standing notice (D831).
//     TestNeedsAttention_PagesListEachPlaceOfflineWithItsMachineAndPath,
//     TestNeedsAttention_PagesPutDiagnosticsWorkFailingBeforeItsChecks,
//     TestNeedsAttention_PagesCountTitlesToCheckAsNotices,
//     TestAttentionPage_ListsItsProblemsFirstAndAHundredAtMost,
//     TestAttentionPages_NetworkListsWhatTheDiscoverySaysNeedsTheAdmin,
//     TestAttentionPages_UpdateNoticesAPinnedTag.
//
//   - Updates and backups has a problem while the newest backup the server made is older than
//     backupAgeWarningHours, judged as orpheum doctor judges it (backup.Newest.IsOld), and while the
//     last copy into the backup copies folder was not written, said without its text (D835 §3–4,
//     K15); GET /backups says when that newest backup was made, never a copy kept before a restore
//     or a migration. TestNeedsAttention_UpdateSaysTheNewestBackupIsOld,
//     TestNeedsAttention_UpdateSaysABackupsCopyFailedUntilOneIsWritten,
//     TestBackups_SayWhenTheNewestBackupTheServerMadeWasMade,
//     TestAttentionPages_BackupsSayNothingWithoutABackupsService.
//
//   - The Jobs view counts the jobs failed within the job health window, and says the window
//     (D538 §12, D233 §8). TestJobs_TheViewCountsTheJobsFailedWithinTheHealthWindow.
//
//   - The people list and a person's page say nothing of what the person watches: not when they
//     last watched, nor how much (D643 §7). TestPeople_TheAdminsPagesSayNothingOfAPersonsWatching.
//
//   - A library checks for changes every 1 to 168 hours, a week at most; more is refused (D538 §12).
//     TestLibraries_TheHoursBetweenChecksAreAWeekAtMost.
//
//   - An admin alone reads the files that failed, each with a text to copy that names the file by
//     its id and holds no path; what needs an admin counts those failed since that admin's own last
//     look, as a notice, and looking clears it for them alone (D583). Enforced by
//     TestFailedFiles_AnAdminReadsTheListWithATextToCopyThatHoldsNoPathAndNoOneElseDoes and
//     TestFailedFiles_WhatNeedsAnAdminCountsThoseFailedSinceTheirOwnLastLook.
//
//   - An admin alone reads which kinds of work raise the alert of failures of unknown cause, and
//     every such failure by kind with all it said, for the page and the export (D509, D511).
//     TestUnknownFailures_AnAdminReadsTheAlertAndEveryFailureInFullAndNoOneElseDoes.
//
//   - A job waiting on a destination that is down says which, as a person reads it, why, since
//     when, and when it is looked at next, if a check brings it back (D231 §12).
//     TestJobs_AJobWaitingOnADestinationThatIsDownSaysWhatWhySinceWhenAndTheNextCheck.
//
//   - A queued job that waits on something that is none of its own failures (a snooze, a bump, a
//     give-back) says what as `waitingOn` and still says its `lastFailure`; the wait does not write
//     over the failure. TestJobs_AQueuedJobThatWaitsSaysWhatItWaitsOnAndStillItsLastFailure.
//
//   - Why a subtitle could not be listed or fetched is said in OpenSubtitles' terms: no login, a
//     refused login, or a spent quota with its reset time (D224).
//     TestSubtitleCandidates_SayWhyInTheProvidersTerms.
//
//   - A provider that is not answering (a refused connection, a timeout, a 502, 503 or 504) is 503
//     providerError with detail.reason unavailable, whichever provider, never internal (cut-a
//     §5.2); the code names the provider as the failing leg, as nodeSilent names the node's
//     (D675 §8). TestSubtitleCandidates_SayWhyInTheProvidersTerms,
//     TestIdentification_AMissingOrRefusedKeySaysWhyWithTheProviderAsTheFailingLeg.
//
//   - A provider's rate limit leaves the same way whichever provider it is and whatever asked it:
//     rateLimited at 503, naming the provider, with detail.retryAfterMs (cut-a §5.2); a limit of the
//     core's own answers 429. TestIdentification_AProvidersRateLimitSaysWhichAndHowLongAsSubtitlesDo.
//
//   - A person with editMetadata may refresh a title or series whenever they like (D213 §2).
//     TestIdentification_APersonMayRefreshATitleWheneverTheyLike.
//
//   - /health answers before the database is ready, and the rest answers "migrating" until then.
//     Enforced by TestHealth_AnswersBeforeTheDatabaseIsReady.
//
//   - Secrets are write-only. Enforced by TestSecrets_AreWriteOnly.
//
//   - /config shows every setting beside its starting value, filters to the changed ones, seeds
//     and resets, and only an admin changes it (D200). Enforced by
//     TestConfig_ShowsEverySettingAndTheFileAndResets, TestConfig_ListsAndDeletesOnlyUnusedRows,
//     TestConfig_FiltersToWhatDiffersFromTheStartingValue
//     and TestSettings_OnlyAnAdminChangesTheServersAndABadValueChangesNothing.
//
//   - Any signed-in user sees which titles and series are ambiguous; only a role with editMetadata sees
//     candidates, chooses a match or sets an override. Enforced by
//     TestIdentification_OnlyARoleThatEditsMetadataMayChange.
//
//   - Only an admin reads a filing or problem report as it would be sent to the project and sends
//     it, and a send names the digest of the text shown: the text sent is made again and sent only
//     when its digest is that one, else 409 stale and nothing is sent; each of Connect's refusals is
//     a problem a page has words for (D920 §2, §5). Enforced by
//     TestReportSend_AnAdminSendsAFilingReportExactlyAsShown,
//     TestReportSend_AnAdminSendsAProblemReportExactlyAsShown and
//     TestReportSend_EachOfConnectsRefusalsIsAProblemThePageSays.
//
//   - An admin creates a library only over roots its node configured, lists roots and filings,
//     asks for scans and pages the scanner's view; a user sees only the libraries. Enforced by
//     TestLibraries_AnAdminCreatesOneOverTheNodesRoots,
//     TestLibraries_AUserSeesTheLibrariesButNotTheirMachinery, TestFiles_PagesWhatTheScannerSaw
//     and TestLibraries_AnAdminApprovesWithheldRemovalsAndForgetsAGoneDisk. An admin retires a
//     root or a node, or deletes a library, and its work is cancelled (D231 §7); a retired folder's
//     or deleted library's files are left to no library and no item is deleted (D363 §10).
//     TestScenario_S22_ARetiredRootsFilesAreLeftToNoLibraryItsWorkIsCancelledAndItsHistoryStays,
//     TestScenario_S23_ARetiredNodesRootsAreRetiredAndItsParkedWorkCancelled,
//     TestScenario_S24_ADeletedLibrarysWorkIsCancelledAndItsTitlesListedByNoLibraryWithTheirHistory.
//     The doctor names each file found at more than one place and warns of an item whose places' NFO
//     files disagree (D363 §8, §9).
//     TestDoctor_NamesAFileAtTwoPlacesAndWarnsWhenTheirNFOFilesDisagree. An admin,
//     and no one else, browses the folders inside a node's configured roots, makes a library over
//     one and adds one to a library, which is scanned (D359).
//     TestLibraries_AnAdminBrowsesTheFoldersInsideANodesRoots,
//     TestLibraries_AnAdminAddsAFolderInsideANodesRootToALibrary. A folder's listing gives its folders
//     and then, where asked, its files, the same whole as in pages of any size, a cursor given before
//     files were listed still reading; read whole it has every file, and asked not to count it carries
//     no count (file-picker.md §4). TestLibraries_ANodesFolderListsItsFilesWholeOrInPagesOfAnySize,
//     TestLibraries_ANodesFolderReadWholeHasEveryFileAndCountsOnlyWhenAsked. Each node lists its roots,
//     those it opened and those it could not, its system folder marked, and the user it reads them as.
//     TestNodes_AnAdminSeesEachNodeAndTheRootsItConfigured. An admin, and no one else, walks a
//     node's folders' paths a page at a time for the file picker's search, from a cursor inside its
//     roots alone (file-picker.md §6). TestLibraries_AnAdminWalksANodesFoldersAPageAtATime.
//
//   - Any signed-in user browses films and series, a title's detail, a series and search; a
//     file's path is shown to an admin only. Enforced by TestBrowse_ListsDetailsSeriesAndSearch.
//     A list of one library is of one the user reaches, and a search finds only what they reach
//     (D349). Enforced by TestBrowse_OneLibrarysListAndALibraryNotReached.
//
//   - Each library says how many titles it holds, to every person who reaches it, when asked
//     (GET /libraries?titleCounts=true, the admin's Libraries page), and the count is its page's:
//     the total of the list of everything in it (D722 §5). Unasked, as the shell's read and the
//     libraries' poll ask, none is counted (D723 §5). Enforced by
//     TestLibraries_EachSaysHowManyTitlesItsPageLists.
//
//   - The shell's read carries only what lays a page out (D723 §5): each library's id, name and
//     kind, and for an admin how many things need them, not the lists. Enforced by
//     TestMe_TheShellsReadCarriesWhatTheShellReadsApart and
//     TestMe_TheShellsLibrariesAreEachItsIDNameAndKindAlone.
//
//   - A person's preferences carry their order of libraries, every library they reach, and a
//     write of one is whole or a 422 at body.libraryOrder (D722 §4). Enforced by
//     TestMyPreferences_TheLibraryOrderIsEveryLibraryThePersonReaches and
//     TestMyPreferences_ALibraryOrderOfLibrariesNotReachedIsRefused.
//
//   - Home's rows, Continue Watching and the newest films and series (GET /home, D476 §6), draw on
//     every library the person reaches less those they left out of Home, apart from those left out
//     of Films and Series; an item two libraries reach is on Home while either is left in (D366
//     §5). Enforced by TestHome_ALibraryLeftOutOfHomeAddsNothingToItsRows.
//
//   - A chosen match is confirmed, and an override is set and removed, through the identify
//     package (D172, D183). Enforced by TestIdentification_APersonChoosesAnAmbiguousTitlesMatch and
//     TestIdentification_OverridesAreSetAndRemoved.
//
//   - A chunk route's init or chunk asked for with a Range is answered with that part, 206, and the
//     whole's length in Content-Range, relayed from its node, which serves a store's file only once
//     it is whole: a client over WebRTC fetches a large chunk in parts over several of its
//     connections (D613). Enforced by TestChunks_AChunkIsAnsweredInThePartItsRangeAsksFor.
//
//   - Each init or chunk a chunk route's GET sends its player is logged with its playback (chunkSent,
//     D761 §3): the bytes written to the player's connection, which is all the core sees, not what
//     the player received, the connection's buffers taking what its link has yet to carry, as the
//     line's message says; the time from its request to its last byte written, of which waitedMs
//     until its node's answer began, its making and its node's part, and writeBlockedMs held writing
//     to the player, its link's part, the rest reading its node; and how the player reached the core.
//     One taking chunkSentSlowMs or more, or left by its player, is said at info, the others at
//     debug and summed up at info on their playback's lines (playback.Service.ChunkSent). A file
//     route's bytes are left out of the slow-request log (isTimedRequest) and of this. Enforced by
//     TestChunks_ASlowChunkSentIsSaidInFullAtInfo,
//     TestChunks_AQuickChunkSentIsSummedUpOnItsPlaybacksLines and
//     TestTimedWriter_CountsTheTimeItsWritesHeldAndAPlayerGone.
//
//   - A playback's start line says its route plainly (D761 §6): directHome, directInternet,
//     householdRelay when its WebRTC connection goes through the relay paired at the address its
//     relayed candidate names, else paidRelay. Enforced by TestRouteFrom_SaysTheRouteAPlaybacksBytesTake
//     and TestPlayback_LogsEachStartAndRefusalButNeverTheToken.
//
//   - An AirPlay grant (GET /bytes/media/g/{grant}/..., D473) is made only for a playback the
//     caller's session holds (POST /airplay/grants) and serves that playback's film alone, with no
//     credential, its playlists' URIs relative so the grant carries on; it signs no one in, and is
//     refused on every other path. Stop (DELETE /airplay/grants) revokes the session's grants and
//     says how many. It lasts a day, ends with the sign-in that made it, and is bound to the
//     connection's address that first presents it, never a header's: from another it is answered
//     as a grant unknown. These are the one exception to D154 §6: no other operation callable with
//     no credential reads a path or query parameter but the reachability echo's nonce. A master or
//     chunk not made yet is held for airPlayHold under a grant, as AVPlayer does not honour a 425.
//     Each request under a grant, a refused one's too, is logged at debug with its file, outcome,
//     status, bytes and times, a receiver gone before its answer as gone with no status, and the
//     grant, a bearer credential, is in no log line, an error's path included (loggingAirPlay).
//     Enforced by TestAirPlay_AGrantInThePathServesItsPlaybackToAReceiverWithNoCredential,
//     TestAirPlay_AGrantIsForItsSessionsPlaybackAloneAndSignsNoOneIn,
//     TestAirPlay_StopRevokesTheGrant, TestAirPlay_AGrantEndsWithTheSignInThatMadeIt,
//     TestAirPlay_AGrantIsBoundToTheConnectionsAddressAndNoHeaders,
//     TestAirPlay_OnlyTheMediaUnderGTakesACredentialInThePath,
//     TestAirPlay_AMasterWithNoGridIsHeldForTheReceiver,
//     TestAirPlay_AChunkNotMadeYetIsHeldUntilItIsMade, TestAirPlay_AReceiverGoneWhileHeldIsLoggedAsGone,
//     TestAirPlay_AReceiverGoneBeforeItsAnswerIsNoInternalError and
//     TestAirPlay_EachRequestUnderAGrantIsLoggedWithoutTheGrant. A grant's master playlist offers
//     one sound, one rendition in each audio group: the audio track the page asked the grant with,
//     or with none, or one the film does not have, the playback's own; the page's own master offers
//     every sound (D521 §2, D522 §1). Enforced by
//     TestAirPlay_AGrantsMasterDefaultsToTheTrackThePagePlays and
//     TestTogetherAirPlay_AGuestsGrantsMasterDefaultsToTheTrackTheirPagePlays. A Watch Together guest by link,
//     signed in to nothing, asks for one by their membership credential (POST /together/airplay-grants,
//     for the playback POST /together/playback started) and revokes theirs (DELETE
//     /together/airplay-grants) (D519 §1); its receiver plays as the membership, the session's film
//     alone, until the guest's Stop, the next cast of the device that asked, their removal or the
//     session's end, after which it is a grant unknown; the host's credential gets none. Enforced by
//     TestTogetherAirPlay_AGuestByLinkAirPlaysAsTheirMembershipWhileTheyAreIn. A device being cast to
//     casts nothing itself (D520 §1): a Google Cast device's credential of a guest's part is refused
//     POST /together/cast-grants and POST /together/airplay-grants, enforced by
//     TestGuestReceiver_AWatchTogetherGuestsCastDeviceIsRefusedACastOfItsOwn.
//
//   - The presence socket is the session socket's address with a live hello (live_socket.go): a
//     signed-in page's device is listed to its person while it is open and gone after the silence
//     limit, and a hello of no sign-in is closed for policy (D337 §2). Enforced by
//     TestLive_ADeviceIsListedWhileItsSocketIsOpenAndGoneAfterTheSilenceLimit.
//
//   - The presence socket acts on no message with a key no live message has: it is answered
//     refused in an error that does not end, unknownKey, naming the key (live.UnknownKeyRefusal),
//     the connection going on, and a hello with one registers nothing and is closed (1008); a
//     message of a type it does not know is logged, not refused. A message is decoded by
//     strictjson.UnmarshalKnownKeys over a WebSocket and a data channel alike; which channel a first
//     message opens is read leniently (D673).
//     TestLive_AMessageWithAnUnknownKeyIsRefusedNamingItAndActedOnNot,
//     TestLive_AHelloWithAnUnknownKeyIsRefusedAndRegistersNothing,
//     TestLive_AMessageOfAnUnknownTypeIsNotRefusedForItsKeys.
//
//   - A device casts only to another of its person's devices connected now; the receiver is handed
//     the cast on its live socket and joins the sender device's own session, which the sender commands
//     (D841), and either may end it, the other told why (D337). The last cast to a receiver wins, the
//     one it replaced ending as receiverTakenByAnother (D867 §8), and a cast back to a device casting
//     to the asker is refused as casting_here. Enforced by
//     TestCast_ADeviceCastsOnlyToAnotherOfItsPersonsConnectedNow,
//     TestCast_TheLastCastToAReceiverWinsAndTheOneItReplacedIsToldSo and
//     TestCast_AReceiversCastBackToItsSenderIsRefused.
//
//   - A cast's answer (its list, play, Use and moves along its sequence) hands the asking device the
//     credential its page sends back for that cast, with the session it was made for, in the
//     Orpheum-Cast-Memberships header, never the URL, while the cast stays in that session and the hub
//     admits it, as its receiver is handed its own (HandCast); a new one for none, for a pair not as
//     described, for another session, or for one the hub let go, never an error (the owner,
//     2026-12-03). A pair is read only for a cast of the asker's. Enforced by
//     TestCast_AListHandsBackTheCredentialItsPageKeeps,
//     TestCast_AListHandsANewCredentialForAPairItCannotKeep,
//     TestCast_AListHandsANewCredentialForOneTheHubLetGo and
//     TestCast_PlayHandsBackTheCredentialItsPageKeeps.
//
//   - Every operation checks the caller's reach, is an admin's, or holds no library content
//     (D243 §4). TestReach_EveryOperationChecksReachIsAnAdminsOrHoldsNoLibraryContent.
//
//   - Every answer names its request's ID, the core's own, in X-Request-ID (RequestIDHeader), and every
//     line the request causes, logged with its context, carries it as requestId (D347). Enforced by
//     TestRequestID_EveryAnswerNamesItAndTheLinesItCausedCarryIt.
//
//   - The answers of compressedOperations alone (lists, titles, search, the admin's views) are sent
//     gzipped to a client that accepts it, varying by Accept-Encoding; none of them holds a
//     credential, so no answer carrying a token, a session's, a device's, a pairing's or a link's
//     is ever compressed beside text a request chose (BREACH, D342).
//     TestCompress_AListIsGzippedToAClientThatAcceptsIt, TestCompress_ASignInIsNeverGzipped and
//     TestArch_NoCompressedOperationAnswersWithACredential.
//
//   - A GET's successful JSON or playlist answer under Prefix carries a strong ETag, the hash of the
//     bytes sent (gzipped or not), and a request naming it in If-None-Match is answered 304 with no
//     body; any other answer, a chunk or a file's bytes above all, passes through unheld (D891 §3).
//     One middleware (etag.go's etagging), none per handler.
//     TestETag_AnUnchangedAnswerIsNotSentAgain and TestETag_APlaylistIsTaggedAndAChunkPassesThrough.
//
//   - Every operation answers a wrong credential, in its header, its media or viewer cookie or its
//     viewer header, no better than none: a token no one was given, one off a live one, a signed-out,
//     lapsed or removed person's session, or a device secret.
//     TestCredentials_EveryOperationAnswersAWrongCredentialNoBetterThanNone.
//
//   - One protocol version, ProtocolVersion (protocol.go), covers the API, Watch Together and the
//     live connection (D675 §1), and is raised by any change to their wire: the OpenAPI document and
//     the sockets' message types are recorded beside it, in testdata/protocol-surface.json, and a
//     change to either without the version raised fails. TestProtocol_TheWireChangesOnlyWithTheVersion.
//     The core's version is the web client's. TestTogether_TheCoreAndTheClientSpeakOneVersion.
//
//   - A client of OldestProtocolVersion loses nothing it relies on (D891 §4): the oldest version's
//     wire is recorded as facts in testdata/protocol-oldest-surface.json, and a removal, a newly
//     required input or a new value of an answer's closed enum fails until the oldest is raised.
//     In the beta the oldest follows the current version. TestProtocol_AClientOfTheOldestVersionLosesNothingItReliesOn,
//     TestProtocol_TheWindowsJudgeTellsABreakFromAnAddition.
//
//   - Each socket's hello, and it alone, says the version (v), and the client's name and release
//     (D675 §4, §6). A hello of a version outside the core's range, or of none, is answered with an
//     ending error, versionMismatch, and closed 1008, the close's reason the code, attaching the device
//     to nothing (D675 §7); a later message saying v is refused for the key, unknownKey, the
//     connection going on. The welcome answers each hello, the live one too (amending D673 §1), with
//     the range the core speaks, its name and its release.
//     TestTogether_AHelloOfAnotherVersionIsRefusedAndAttachesNothing,
//     TestTogether_AHelloOfNoVersionIsRefusedVersionMismatch,
//     TestTogether_AVersionAfterTheHelloIsRefusedAndActedOnNot,
//     TestSocketError_AVersionAfterTheHelloIsAnUnknownKeyThatDoesNotEnd,
//     TestTogether_TheWelcomeSaysTheVersionsNameAndReleaseOfTheCore,
//     TestLive_AHelloOfAnotherVersionEndsVersionMismatch,
//     TestLive_AVersionAfterTheHelloIsAnUnknownKey and
//     TestLive_TheWelcomeSaysTheVersionsNameAndReleaseOfTheCore. The live welcome is the frame of
//     the shared vectors testdata/live-welcome.json, which the web client's live connection is
//     tested reading as its welcome (D642). TestLive_TheWelcomeIsTheFrameTheClientReads.
//
//   - Both sockets, Watch Together's and the live one, refuse in the API's one error shape, an
//     error message saying whether it ends the connection (D675 §8): a refused command is an error
//     that does not end, and every close the server makes is told first by an ending error, whose
//     code is the close's reason. TestSocketError_NoHelloFirstEndsInvalidRequest,
//     TestSocketError_AHelloOfNoSessionEndsNotFound,
//     TestSocketError_AHelloOfAnotherVersionEndsVersionMismatch,
//     TestSocketError_AnUnknownKeyAfterTheHelloIsARefusalThatDoesNotEnd,
//     TestSocketError_ALiveHelloSignedInByNoOneEndsAuthRequired,
//     TestSocketError_ALiveHelloWithAnUnknownKeyEndsUnknownKey,
//     TestTogether_ADeviceWhoseSignInCannotBeCheckedIsClosed and
//     TestSocketError_TheSocketsCodesAreTheAPIs.
//
//   - The session socket acts on no message with a key no message has: it is refused in an error
//     that does not end, unknownKey, naming the key (together.UnknownKeyRefusal), the device staying
//     attached, and a hello with one attaches the device to nothing; a hello's version is said
//     before its keys (D670). A message is decoded by strictjson.UnmarshalKnownKeys over a
//     WebSocket and a data channel alike.
//     TestTogether_AMessageWithAnUnknownKeyIsRefusedNamingItAndActedOnNot,
//     TestTogether_AHelloWithAnUnknownKeyIsRefusedAndAttachesNothing,
//     TestTogether_AnUnknownKeyBesideALaterVersionIsRefusedForAKey.
//
//   - A guest receiver's session (D465 §2) is refused at every route requireSignedIn guards; only
//     its cast's routes (accept, end, playing nothing in it at its film's end, playback of its cast's
//     films, the byte paths, reports, the failures it meets (D590 §4) and the sockets) take it,
//     through requireSignedInOrGuest, and
//     the grant that made it is in no log.
//     TestGuestReceiver_ReachesItsCastAlone,
//     TestGuestReceiver_EndsItsOwnCastAloneAsAReceiverDoes,
//     TestCast_AReceiverRefusedForItsVersionEndsItsCastAtOnceAfterItsLastReport (refused for its
//     version on both sockets, it still reports and ends its cast, receiverRefusedForVersion, its
//     receiver's alone, as no single request is version-checked, D675 §4, §9),
//     TestCast_AReceiverTakenByAnotherSenderEndsTheCastItLeavesAtOnce (receiverTakenByAnother, its
//     receiver's alone too, its sender's remote told it with where its film stood, D804),
//     TestCast_AReceiverCastingOnwardEndsTheCastItTookAtOnce (receiverCastOnward, its receiver's
//     alone, D809 §1),
//     TestGuestReceiver_PlaysNothingInItsOwnCastAlone,
//     TestGuestReceiver_IsSignedInByAGrantTradedOnceAndCastToByItsSenderAlone and
//     TestClientProblems_ACastReceiversGuestSessionReportsItsFailures.
//
//   - Cast to this device (D469 §1, §4) signs the device that showed a code its person scanned in as
//     a guest receiver the answering device alone casts to; GET /me and its session's body say it is
//     one and nothing of the person.
//     TestGuestReceiver_ByCodeIsCastToByTheDeviceThatAnsweredTheCodeAlone.
//
//   - A guest receiver's session outlives its cast while its page is connected, for
//     live.GuestLeavesWithin at most, so the leaving and last report it sends as it is told the cast
//     ended are taken; it starts no film and reads no segments then, its cast gone, and is refused
//     after. TestGuestReceiver_ItsLeavingAndLastReportAreTakenAfterStopCasting.
//
//   - A Google Cast device's sound range, chosen from its sender's remote, is kept by its person and
//     its name, and the guest receiver their next grant to a Cast device of that name makes starts at
//     it: each cast's receiver is a device made for that cast alone (D602 §1; D465 §1). Two Cast
//     devices of one name share it.
//     TestGuestReceiver_ACastDevicesRangeIsKeptForThePersonsNextCastToItsName.
//
//   - A page with no grant reports a failure as a stranger (D590 §3), and every answer is the same
//     empty one, whether its report was kept, dropped or refused: only a code off a closed list, a
//     message of one line of at most 120 characters, one of the client's routes, a release's version
//     and a trace of at most ten entries, no other field and no file; a body past 2 KB is dropped
//     before it is read as JSON.
//     TestStrangerProblems_OnlyAReportKeepingEveryRuleIsKeptAndEveryAnswerIsTheSame,
//     TestStrangerProblems_ABodyPastTwoKilobytesIsDropped and TestStrangerRoutes_AreTheClientsRoutes.
//
//   - A stranger's reports are taken under one limit for all and one for each site beside it, kept
//     apart from a signed-in page's and from the log, in a capped file of their own in the cache's
//     stranger-reports directory (D591 §2); the log holds one line a period counting the kept and
//     the dropped. TestStrangerProblems_EachSiteAndAllTogetherAreLimited and
//     TestStrangerProblems_DropsAreLoggedAsOneLineAPeriod; discovery/strangerreport takes them, by the
//     rules Connect takes them by too (D591 §1), and keeps them (TestTaker_OnlyTheNewestAreKept).
//
//   - A page's report, signed in or not, holds one line of plain text in each text, and its trace
//     holds only entries of a function, one of the client's own scripts, a line and a column; others
//     are dropped (D590 §3). TestClientProblems_ItsTextsAreOneLineAndItsTraceIsOfTheClientsOwnScripts
//     and TestStrangerProblems_ATracesEntriesNotOfTheFormAreDropped.
//
//   - A signed-in page's, or a guest receiver's, report of a player's failure with its code and file
//     is handed to the list of files that failed, which keeps those that are the file's fault
//     (D590 §1, internal/core/failedfiles); a stranger's never is.
//     TestClientProblems_APlayersFailureThatIsTheFilesFaultListsTheFileAndAStrangersNever.
//
//   - A page's failures and notes reach the log in one upload of its waiting entries, a log archive
//     of at least one and at most 50 (D901 §1): each entry is logged as its own line, the line a
//     report of its own was, with when the device met it, and what its device dropped before them is
//     one line counting them. An archive of none, past 50 or with one entry not of the form is
//     refused whole, and one resent under its Idempotency-Key is logged once (D244 §4). A person's
//     session, a guest receiver's and a Watch Together guest's membership upload; POST
//     /client-problems is gone (D901 §5).
//     TestClientLogArchives_EachEntryIsLoggedAsItsOwnLineWithWhenTheDeviceMetIt,
//     TestClientLogArchives_AnUploadOfNoEntriesOrMoreThanFiftyOrABadOneIsRefused and
//     TestClientLogArchives_AnUploadResentWithItsKeyIsLoggedOnce.
//
//   - Every server in a process after the first shares the first's schemas, which nothing writes
//     to once it is built, and serves the document a server built on new schemas serves, byte for
//     byte. TestNewServer_ALaterServerSharesTheFirstsSchemas and
//     TestNewServer_ALaterServerServesTheDocumentOfOneBuiltAnew.
//
//   - A chunk held for while its node makes it is asked of the node again as soon as the node says it
//     made it (chunks.MadeWatch), and every chunkAskEvery only when no word comes, a notice being best
//     effort (the owner, 2026-12-06). TestChunks_AHeldChunkIsAskedAgainAsSoonAsItsNodeSaysItMadeIt.
//
//   - A chunk whose run is measured slower than playback is not held for: its quality's players are
//     moved down a quality (chunks.Service.MoveOffTooSlow) and the player answered 425 at once with
//     its ceiling, the quality below (movedDown, D662 §2).
//     TestChunks_AWaitForAChunkOfARunMeasuredTooSlowIsAnsweredAtOnceWithTheQualityBelow.
//
//   - A socket's message is a unit of work of its own (pkg/guard): one whose handling panics is
//     dropped and logged, and the connection reads on; a socket's writer that panics ends its
//     connection. TestReadLive_AMessageThatPanicsIsDroppedAndTheNextIsAnswered,
//     TestReadInto_AMessageThatPanicsIsDroppedAndTheConnectionReadsOn.
//
// # Read before changing
//
//   - D85: the API has a compatibility contract covering three protocols.
//   - D154: one grant table; the credential never appears in a URL.
//   - D58: never hand out a URL the client may not use.
//   - D193 §1: the core relays media bytes from the node; it never opens a media file.
//   - D194 §5: secrets are write-only over the API.
//   - D172: an ambiguous match is never guessed; choosing is permanent.
//   - docs/contributors/design/plans/cut-a.md §5: every endpoint, and the error model.
//
// # Where to change
//
//   - reach.go: sign-in for a request about one file or item, which the caller must reach.
//     roles.go: the roles and a person's role (admin).
//   - One file per endpoint group of cut-a §5: session.go (setup and auth), settings.go,
//     config.go, secrets.go, health.go, identification.go, libraries.go, browse.go, item.go (one
//     item of any kind, D416 §2), art.go, doctor.go, system.go, playback.go, subtitle.go,
//     subtitle_fetch.go, preferences.go, report.go, home.go, watched.go (marking by hand, D370),
//     accounts.go, devices.go and jobs.go. restore.go is a restore an admin asks, and
//     restore_setup.go the same restore asked by the setup code on a new server.
//   - access.go: who may call an operation, its capability and security schemes (callableBy, D425 §6).
//   - server.go holds the readiness gate and the authentication helpers: requireSignedIn,
//     requireAdmin and requireAccountManager; requireMetadataEditor is in identification.go,
//     requireTogetherHost in together.go, and requireSignedInForMedia, the one sign-in of every
//     byte path, in media_cookie.go, with the byte paths' Cache-Control values.
//   - One refusal leaves with one code and one message: a package's errors are mapped by that
//     package's one mapper, which every handler calling it answers through: authError
//     (server.go), playbackError (playback.go), libraryError (libraries.go), identifyError
//     (identification.go), settingsError (settings.go) and secretError (secrets.go); a
//     provider's rate limit by providerRateLimited (errors_provider.go). A new refusal is a case
//     there.
//   - api/openapi.json is generated with `orpheum openapi`; regenerate it after any change here.
//   - The error codes live in errors.go, the one list of them. The OpenAPI document
//     types code as plain strings, so the SDK reads them as strings; it has no
//     generated copy of the list.
//   - idempotency.go: a POST carrying an Idempotency-Key, done once (D244 §4); backups.go:
//     listing and making backups (D242 §5); client_settings.go: the settings every client reads
//     (D237); destinations.go: a destination that is down, as what waits on it says (D231 §12);
//     needs_attention.go: what needs the admin, counted for the status tray (D280);
//     compress.go: which answers are sent gzipped (D342); etag.go: a GET's answer tagged and
//     revalidated (D891 §3); request_id.go: each request's ID (D347).
//   - The tests are package api_test, so their harness (api_test.go's newHarness) builds the API's
//     dependencies by internal/core/assembly, as the server does, with fakes of the node, its bytes
//     and OpenSubtitles and TMDB (D351 §4); export_test.go names what they read of the package's
//     internals. A test of the internals alone, needing no harness, stays in package api.
package api
