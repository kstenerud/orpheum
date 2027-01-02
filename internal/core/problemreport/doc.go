// SPDX-License-Identifier: AGPL-3.0-or-later

// Package problemreport turns a gathered problem report into Markdown, in the form the household's
// admin downloads it: shareable, every identifying value replaced by a tag, or full, everything as
// gathered with the table of what each tag stands for (D74, D524 §4), and keeps the reports.
//
// Render is pure: it is given the report (the person's words, the device's facts, the playback,
// the core's and each node's recent log, the values known to identify) with the time and the
// report's salt, and touches no store, no network and no clock.
//
// The Keeper gathers and keeps (keeper.go, gathered.go). Make draws the salt, takes the core's
// recent log and asks each connected node for its own, all at once, each within NodeAnswerWithin;
// a node not connected, or that does not answer, is named absent with why and when it was last
// heard (D524 §3). It adds the played file's path, size and kept probe, and stores one row in
// problem_report: who, when, which version, the words, and the rest as gathered_json, nothing made
// safe. Download renders the row in the form asked for, looking up then every name the database
// holds that can say whose the report is (titles, roots, libraries, people, devices, nodes, the
// house's name), so a name added since is hidden too. A report past KeptFor is neither listed nor
// downloaded; Expiring's sweep deletes it, as the core starts and each hour after, logging
// EventExpired. The API (internal/core/api/problem_reports.go) makes a report for anyone signed in
// and lists, downloads and deletes them for the admin; the assembly hands the keeper the process's
// recent log, the node byte socket's client as its NodeLogs and the strangers' taker's Newest as its
// Strangers. The household's own relay and discovery are opened after the keeper, so the command
// that serves hands them over (AskOwnServices, own_services.go) and each report asks them beside
// the nodes, within the same NodeAnswerWithin (proposals-2026-12-02 E3d); a hosted discovery and
// the paid relay are never asked (D524 §1). `orpheum bugreport` (cmd/orpheum,
// D524 §5) gathers a report itself for a core that does not start, and renders it the same way,
// with the same names looked up (AddKnown) and the command that made it in place of the page.
//
// A tag is `kind:xxxxxx`, a salted hash's first hex digits, lengthened where two values would share
// one; one salt per report, so the core's and the nodes' lines name one file by one tag, and every
// report's tags differ. A path's tag tags each component and keeps its depth and its file's
// extension: /media/a/b.mkv is three tags under slashes, the last ending in .mkv.
//
// A log field's string is named whole (default deny) unless its key's last dotted segment is on
// shapeKeys, a short list of keys whose values the code chooses from a few (the event, a request's
// ID, a kind, a state, an outcome...); under a free-text key (err, why, reason...) or when it holds
// a URL it is scrubbed instead. Numbers, durations, times and booleans are kept. Free text is
// scrubbed, in order: what a media file says of itself in FFmpeg's account of it (each value under
// a "Metadata:" line is dropped in both forms, but for the tags that say how the file was made),
// URLs (host and path named, user, query and fragment dropped in both forms),
// e-mail addresses, known paths, any other absolute path, IP addresses (not loopback), then every
// known value and every value named elsewhere in the report, the longest first and as whole words
// (a value under five letters only in its own case; one under two not at all).
//
// # Invariants
//
//   - The shareable form shows no title, path, person's, device's, node's or house's name, or
//     address the report knows or finds, in fields or free text, and keeps the file's shape.
//     Enforced by TestRender_TheShareableFormNamesNoTitlePathPersonOrAddress and
//     TestRender_ScrubsFreeTextByWholeWordsAndEachKindOfName.
//   - One value has one tag throughout a report: in fields, free text, the core's lines and the
//     nodes'; another salt gives other tags; no two values share one. Enforced by
//     TestRender_OneValueHasOneTagInFieldsFreeTextAndEveryComponent,
//     TestRender_AnotherSaltGivesOtherTags and TestNames_NoTwoValuesShareATag.
//   - The full form names everything, carries the do-not-share banner, and its table says what
//     every tag of the shareable form stands for; the shareable form says to review it, that it is
//     best-effort, and not to share a credential problem. Enforced by
//     TestRender_TheFullFormNamesEverythingAndMapsEachTag.
//   - An other library's names stay tags, out of the full form's table, unless the download asks
//     for them, and the report says which it did (D349 §10). Enforced by
//     TestRender_AnOtherLibrarysNamesStayTagsUnlessTheDownloadAsks.
//   - A field's string is named unless its key is shape; numbers, durations and booleans are kept.
//     Enforced by TestRender_AFieldsStringIsNamedUnlessItsKeyIsShape and
//     TestRender_TheWordsThatSayWhatHappenedAreKept; that every logger call gives a shape key a value
//     the code chose, by TestShapeKeys_EveryLoggerCallGivesThemAValueTheCodeChose.
//   - No secret reaches either form: a secrets.Value is already "[redacted]", and a URL's user,
//     query and fragment are dropped in both (D194 §5). Enforced by
//     TestRender_NoSecretReachesEitherForm.
//   - The summary is at most SummaryLimit bytes, shows the newest lines, says how many it leaves
//     out; a component with no log is listed as absent with its reason. Enforced by
//     TestRender_TheSummaryFitsAnIssueAndSaysWhatItLeavesOut.
//   - A report holds the files that failed (D583 §5), at most MaxFailedFiles of them, saying how
//     many it left out, each by its id; the shareable form scrubs each error as free text, and so
//     does the text an admin copies for a report of one file. Enforced by
//     TestMake_AReportHoldsTheFilesThatFailedAndTheShareableFormNamesNoPath,
//     TestMake_AReportHoldsTheFirstFilesThatFailedAndSaysHowManyItLeftOut and
//     TestFailedFileReports_NameTheFileByItsIDAndNoPathOrName; a title the file carries in its own
//     tags is dropped from both, by TestFailedFileReports_DropWhatTheFileSaysOfItselfInFFmpegsAccount.
//   - A report holds the page's own recent failures, its newest MaxClientFailures, each with its
//     code, what failed and when, sent to the log or not (D590 §2); they are one section of an
//     indented code block, a line each, escaped, so no word of the page's is read as Markdown, HTML
//     or a link, and the shareable form scrubs them as free text; the API refuses a text with a
//     control character or line end (D590 §3). Enforced by
//     TestRender_APagesOwnFailuresArePlainTextScrubbedInTheShareableForm,
//     TestMake_KeepsThePagesNewestFailuresAndAReportWithNoneHasNoSection and
//     TestProblemReports_AReportCarriesThePagesOwnFailuresAndRefusesAnyNotOneLine (internal/core/api).
//   - A report made from the player holds its last ten minutes, its newest MaxPlayerHistory moments
//     (D761 §2), as one section of an indented code block, a line each, in numbers, ids and the
//     player's words scrubbed as free text in the shareable form; its playback says the route its
//     chunks came by in words (D761 §6). Enforced by
//     TestRender_ThePlayersHistoryIsPlainTextScrubbedAndThePlaybackSaysItsRoute,
//     TestMake_KeepsThePlayersNewestHistoryAndAReportWithNoneHasNoSection and
//     TestProblemReports_AReportCarriesThePlayersHistoryAndRouteAndRefusesAWhyNotOneLine
//     (internal/core/api).
//   - A report holds the newest MaxStrangerReports (50) of the strangers' reports the core's taker
//     kept (strangerreport.Taker.Newest), the oldest first, as one section saying their sender is
//     not known: each only as the taker vetted it (time, code, page, version, message, trace), a
//     line of an indented code block, escaped, scrubbed in the shareable form as free text; nothing
//     of theirs goes to the log. A report with none says so, a core with no taker still makes one
//     and says it keeps none, and a report kept from before has no section (D590 §3, D591 §2).
//     Enforced by TestMake_AReportHoldsTheNewestStrangersReportsOldestFirstAndSaysTheirSenderIsNotKnown,
//     TestMake_AReportWithNoStrangersReportsSaysSo, TestMake_ACoreWithNoTakerStillMakesAReportThatSaysItKeepsNone,
//     TestRender_AStrangersReportIsPlainTextScrubbedInTheShareableForm and
//     TestProblemReports_AReportMadeByTheAssembledServerHoldsTheStrangersReports (internal/core/assembly).
//   - A downloaded report lists every folder of the live nodes in a Folders section, joining the
//     rootId its lines name a folder by to its node and path, both tagged in the shareable form
//     (proposals-2026-12-02 E1). Enforced by TestDownload_TheFoldersSectionJoinsAFoldersIDToItsPath.
//   - A downloaded report lists in a Devices section the account devices it names, its reporter's
//     first and then each its lines name by deviceId or a key ending in DeviceId, at most
//     MaxDevices, saying how many more; each row is its id, name (tagged in the shareable form),
//     platform, when added, last signed in and removed, and nothing of its credentials
//     (proposals-2026-12-02 E3c). Enforced by
//     TestDownload_TheDevicesSectionListsTheReportersDeviceAndEachItsLinesName.
//   - A downloaded report, in either form, carries only the lines that name its reporter alone or
//     no person, and says in each component how many it left out (D643 §7). A line names a person
//     by userId or a key ending in UserId, by a device (deviceId or a key ending in DeviceId) as
//     the device's owner, and by its doing: every line sharing a requestId, playbackId, castId or
//     sessionId names everyone the others name. A device the database does not hold, or holds
//     with no owner, is someone else's; a report whose reporter's account is gone keeps only the
//     lines naming no person. The gathering is kept whole; the lines go at download, so a report
//     kept from before is filtered too. Enforced by
//     TestLeaveOutOthersLines_KeepsOnlyTheReportersLinesAndThoseNamingNoOne and
//     TestDownload_TheFullFormLeavesOutAnotherPersonsLinesAndSaysHowMany.
//   - The form has no default: an empty or unknown one is an error. Enforced by
//     TestRender_TheFormIsRequired.
//   - The sent form, what an admin sends the project (D920 §3), and SentText, a filing report as it
//     is sent, tag only people's names, e-mail addresses and public IP addresses, through the same
//     tags as the shareable form; titles, paths, private and LAN addresses, logs and probes are kept,
//     and the sent form fits SentLimit, saying what it left out. Enforced by
//     TestRender_TheSentFormTagsOnlyPeopleEmailsAndPublicAddresses,
//     TestRender_TheSentFormFitsWhatTheProjectTakes and
//     TestSentText_TagsOnlyPeopleEmailsAndPublicAddresses.
//   - Free text looks a known value up by its first two words, so a common first word ("the")
//     does not compare every title it starts at each of its uses: a download of a day's log with a
//     household's titles takes a fraction of a second. Enforced by
//     TestScrub_LooksUpATitleByItsFirstTwoWords.
//   - Nothing gathered is read as HTML: a person's words cannot end the report's `<details>`.
//     Enforced by TestRender_AWordCannotEndTheReportsHTML.
//   - A report holds the core's recent log at every level and each connected node's; a node that
//     gave none is named absent with why and when it was last heard. Enforced by
//     TestMake_KeepsTheCoresAndEachNodesLogAndNamesANodeThatGaveNoneAbsent.
//   - A report holds a playback's own lines at info and above from up to 7 days before, as the
//     recent log keeps them, though its other lines of then are gone (D761 §7). Enforced by
//     TestMake_HoldsAPlaybacksLinesFromDaysBefore.
//   - A report holds too the newest EarlierLinesMost lines of the core's recent log files from before
//     it last started, under a name of their own before the core's, made safe as its own lines are
//     (D524 §3); and each node's that sends them (protocol 88) before the node's own
//     (proposals-2026-12-02 E4). Enforced by TestMake_TakesTheCoresLinesFromBeforeItLastStarted,
//     TestMake_TakesANodesLinesFromBeforeItLastStarted.
//   - A report asks the household's own relay and own discovery beside the nodes, and names each
//     that gave none absent with why: no own relay paired, enrolled with no discovery, a hosted
//     discovery, or the error said with no host, address or URL (proposals-2026-12-02 E3d).
//     Enforced by TestMake_NamesEachHouseholdServiceAbsentWithWhy and
//     TestProblemReports_AReportMadeByTheAssembledServerNamesTheHouseholdsOwnServices
//     (internal/core/assembly).
//   - A discovery that does not say it is a household's own (D638) is never asked for its log,
//     whatever else it gave, nor the paid relay, which the keeper is never handed (D524 §1).
//     Enforced by TestMake_NeverAsksAHostedDiscoveryOrThePaidRelay.
//   - A relay or discovery that does not answer holds the report no longer than NodeAnswerWithin,
//     and is named absent for it. Enforced by
//     TestMake_ASlowHouseholdServiceDoesNotHoldTheReportPastTheAnswerTime.
//   - A relay line's client address is pseudonymised in a field and scrubbed in free text in the
//     shareable form, by the path every component's lines take (D524 "How", D604 §4). Enforced by
//     TestDownload_TheShareableFormHidesARelayLinesClientAddress.
//   - The shareable download hides every name the database holds that says whose the report is,
//     in the person's words too. Enforced by
//     TestDownload_TheShareableFormHidesTheNamesTheDatabaseHolds.
//   - A report may suggest a file's sound offset, a file the person reaches, and the admin's list
//     says the file and the offset, to apply as every person's (D537). Enforced by
//     TestProblemReports_AReportSuggestsAFilesSoundOffsetAndTheListSaysIt (internal/core/api).
//   - One person makes at most PerPersonPerHour reports in an hour. Enforced by
//     TestMake_RefusesAPersonPastTheirReportsInAnHour.
//   - A report is kept KeptFor (60 days), then neither listed nor downloaded and deleted by the
//     sweep; Delete takes one at once (D524 §4). Enforced by TestList_AReportGoesAfterSixtyDays and
//     TestDelete_TakesOneReportAtOnce.
//   - A played file's shape keeps codecs, depths, sizes, rates, layouts and languages, and no
//     container's or track's title (D74). Enforced by
//     TestShape_KeepsTheFilesShapeAndLeavesItsTitlesBehind.
//   - A report made on the command line says the command that made it, and its facts are the
//     machine's, not a page's device's. Enforced by
//     TestRender_AReportFromTheCommandLineSaysTheCommandThatMadeIt.
//
// # Read before changing
//
//   - D74: pseudonymise rather than redact; keep the shape, drop the identity; the outer
//     `<details>`, the 64,000-byte summary, absent components named with a reason.
//   - D524: the report from inside the app, its two downloads, and how a log's values are named.
//   - D349 §10: nothing about an other video leaves the server unless the admin asks.
//   - D194: secrets log as "[redacted]"; the canary test covers the report.
//   - D643 §7: the interface gives an admin no view of another person's watching; a report keeps
//     only its reporter's lines and those naming no one.
//
// # Where to change
//
//   - fields.go: which log keys are shape (shapeKeys) and which free text (freeTextKeys). A key
//     goes on shapeKeys only if no caller can log a title, path, name, address, URL or free text
//     under it.
//   - scrub.go: what free text is scrubbed of, and in what order. names.go: tags.
//   - markdown.go: the report's sections and the summary's cut; client_failures.go: the page's
//     own failures, as kept and as listed; strangers.go: the strangers' reports, as kept and as
//     listed; folders.go: the Folders section, the folders by the id the log names them by;
//     devices.go: the Devices section, the account devices the report names; whose.go: which
//     lines name a person other than the reporter, and leaving them out (D643 §7). A key that
//     names a person under another shape (a device under "by" or "sender") is not seen by it.
//   - keeper.go: what is gathered, the rate limit and how long a report is kept; gathered.go: the
//     stored shape (gathered_json), which a report already kept must still read.
package problemreport
