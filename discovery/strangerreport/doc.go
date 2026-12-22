// SPDX-License-Identifier: AGPL-3.0-or-later

// Package strangerreport takes the failures a page with no sign-in reports, as a stranger's (D590
// §3): the one implementation every server that takes them uses (AGENTS.md rule 11), the core and
// Connect alike (D591 §1). A server mounts it at its API's /client-problems/stranger, hands Take the
// body (at most a byte past BodyMost of it) and the sender's site, and answers every report with the
// same empty answer. The server names the routes of the client it serves (ClientRoutes, the web
// client's, which both serve) and its own API's codes, and hands it a folder of its own, where the
// reports kept are written (D591 §2); Newest reads them back, for the core's problem report's section
// of them (internal/core/problemreport).
//
// It also holds the rules of a page's text and of a trace's entries, which a signed-in page's report
// keeps too (D590 §3): IsPlainText, IsTraceEntry, TraceEntries and TraceText.
//
// # Invariants
//
//   - Only a report keeping every rule of D590 §3 is kept: a code off the caller's list or unknown, a
//     message of one line of plain text of at most 120 characters, one of the caller's routes, a
//     release's version, a trace of at most ten entries, no other field; a body past BodyMost is
//     dropped before it is read as JSON, and a trace's entry not of an entry's form is dropped alone.
//     The core's TestStrangerProblems_OnlyAReportKeepingEveryRuleIsKeptAndEveryAnswerIsTheSame,
//     TestStrangerProblems_ABodyPastTwoKilobytesIsDropped and
//     TestStrangerProblems_ATracesEntriesNotOfTheFormAreDropped (internal/core/api).
//   - Reports are taken under one limit for all senders and one for each site beside it, and what
//     is kept and what is dropped are counted and logged as one line a period: the server's log
//     holds nothing a stranger wrote (D591 §2). The core's
//     TestStrangerProblems_EachSiteAndAllTogetherAreLimited,
//     TestStrangerProblems_DropsAreLoggedAsOneLineAPeriod and
//     TestStrangerProblems_OnlyAReportKeepingEveryRuleIsKeptAndEveryAnswerIsTheSame.
//   - Each report kept is one line of CurrentFile, written in one write, mode 0600.
//     TestTaker_EachReportKeptIsALineOfTheCurrentFile.
//   - What is kept is bounded: a line that would take CurrentFile past FileMost (1 MiB) starts it
//     again, what it held replacing PreviousFile, so there are never more than two files.
//     TestTaker_TheCurrentFileStartsAgainPastAMebibyteAndTheOlderIsDiscarded.
//   - Newest reads the newest across both files, the oldest first, passing over a line that is not
//     a report; what was written outlasts a restart. TestTaker_OnlyTheNewestAreKept,
//     TestTaker_ARestartKeepsWhatWasWritten.
//   - A report kept before D786, its time under at as a date string, reads as received then, and
//     is kept under receivedAtMs, Unix ms, alone (D786 §4).
//     TestTaker_AReportKeptBeforeTheRenameReadsBack.
//   - Take answers nothing, so no caller can answer a sender by what came of its report.
//     Its signature.
//   - It is public, for Connect as for the module, and imports nothing of the module's but pkg/.
//     TestArch_PublicPackagesImportNothingInternal.
//
// # Read before changing
//
//   - D590 §3: what a stranger's report may hold, how it is kept and how it is answered.
//   - D591: Connect takes them too, by this package (§1); the capped file (§2).
//
// # Where to change
//
//   - taker.go: the bounds, the rules, the limits, the files. text.go: a text's and a trace's rules.
//     routes.go: the web client's routes, when router.ts gains or loses one.
package strangerreport
