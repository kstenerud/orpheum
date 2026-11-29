// SPDX-License-Identifier: AGPL-3.0-or-later

// Package strangerreport takes the failures a page with no sign-in reports, as a stranger's (D590
// §3): the one implementation every server that takes them uses (AGENTS.md rule 11), the core and
// Connect alike (D591 §1). A server mounts it at its API's /client-problems/stranger, hands Take the
// body (at most a byte past BodyMost of it) and the sender's site, and answers every report with the
// same empty answer. The server names its own client's routes and its API's codes: Connect serves
// fewer pages than the core.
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
//     is dropped is counted and logged as one line a period. The core's
//     TestStrangerProblems_EachSiteAndAllTogetherAreLimited and
//     TestStrangerProblems_DropsAreLoggedAsOneLineAPeriod.
//   - What is kept is bounded, the newest kept. TestTaker_OnlyTheNewestAreKept.
//   - Take answers nothing, so no caller can answer a sender by what came of its report.
//     Its signature.
//   - It is public, for Connect as for the module, and imports nothing of the module's but the
//     other public packages. TestArch_PublicPackagesImportNothingInternal; the depguard rule
//     pkg-is-a-leaf.
//
// # Read before changing
//
//   - D590 §3: what a stranger's report may hold, how it is kept and how it is answered.
//   - D591: Connect takes them too, by this package.
//
// # Where to change
//
//   - taker.go: the bounds, the rules, the limits, the keeping. text.go: a text's and a trace's rules.
package strangerreport
