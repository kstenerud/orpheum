// SPDX-License-Identifier: AGPL-3.0-or-later

// Package reportsend sends a report an admin chose to send to the project's Connect (D920): a
// filing report, a problem report, or one `orpheum bugreport` made. It sends the text it is given,
// exactly, and says what Connect's answer means; what the text is, the sent form, is the report's
// own package's (internal/core/problemreport's FormSent and SentText). Nothing here sends by
// itself: a send is an admin's, after they were shown the text (D920 §2).
//
// # Invariants
//
//   - A report goes as Connect's contract names it: POST <base>/reports/v1, JSON of its kind, the
//     server's version and its Markdown, exactly as given. Enforced by
//     TestSend_PostsTheReportAsConnectsContractNamesIt.
//   - Each of Connect's answers has one meaning: 201 the report's id, 413 ErrTooLarge, 429 and 503 a
//     *TryLaterError with Connect's Retry-After (a person is told the same of both), 400
//     ErrMalformed, anything else ErrFailed. Enforced by TestSend_SaysWhatEachOfConnectsAnswersMeans.
//   - A report past MostBytes, instancedir.ReportMostBytes, is refused before anything is sent.
//     Enforced by TestSend_RefusesAReportPastWhatConnectTakesUnsent.
//   - A report's content never goes to an error, so never to a log. Enforced by
//     TestSend_AConnectNotReachedFailsWithoutQuotingTheReport.
//   - The digest a preview shows and a send names is the text's SHA-256 in hex. Enforced by
//     TestDigest_IsTheTextsSHA256InHex.
//   - Sends through the core's outbound client, within SendWithin. Enforced by the forbidigo rule
//     tagged [outbound], which leaves no other client to build.
//
// # Read before changing
//
//   - D920: who sends what, what the sent form hides, Connect's limits.
//   - D204: outbound HTTP takes no proxy; one client constructor.
//
// # Where to change
//
//   - reportsend.go: the request and the answers. The routes that preview and send are
//     internal/core/api's (report_send.go); the command is cmd/orpheum's bugreport.go.
package reportsend
