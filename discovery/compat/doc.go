// SPDX-License-Identifier: AGPL-3.0-or-later

// Package compat is the one question that never changes (D586 §3, §6, D785): "are we compatible?",
// asked by any client of any release and kind with a GET of Path, and answered by the core and by
// every discovery from this package. The asker says the version of the answer it expects, its role,
// its release and the range it speaks on each boundary; the answering side works out the verdict,
// which side is too old, and writes the words and the link to recover by, so the oldest asker has
// two strings and a link to show. A public building block (D275 §1).
//
// The answer is one Answer, in the newest version's shape, written in whichever version the asker
// asked by that version's writer and read back from any version by that version's reader (D785
// §1): a version is raised by adding its shape, its writer, its reader and its golden, never by
// changing an older one, and never by dropping one (D785 §3).
//
// # Invariants
//
//   - Version 1 of the answer is the golden testdata/golden/compat-v1.json, field for field, and
//     only the owner changes it (D586 §3). TestCompat_GoldenIsTheFrozenShape.
//   - Every version from 1 to Version is written and read, each answered as its golden is and its
//     golden read back into the answer it writes, and no golden is there for Version+1: raising
//     Version without its shape, writer, reader and golden fails (D785 §1).
//     TestVersions_EachVersionIsWrittenReadAndPinnedByItsGolden.
//   - A question naming no version of the answer, or one this package does not write, is answered
//     in the newest it writes, which the answer names (D785 §1, amending D586 §7); answerVersion is
//     read before version 1's compat. TestHandler_AQuestionNamingNoVersionOrAnUnknownOneIsAnsweredInTheNewest,
//     TestHandler_AnswersEachVersionAskedByEitherKey.
//   - The verdict names the side too old over the boundaries both sides name, and is unknown when
//     they share none or the asker said nothing readable. TestVerdict_NamesTheSideTooOld.
//   - Every question is answered 200, never kept by a cache and readable from any origin; one it
//     cannot read is answered unknown, never with an error.
//     TestHandler_AGarbledQuestionIsStillAnsweredUnknown.
//   - An answer from version 2 on carries GreaseKey, which no version has in any case, and a question
//     QueryOf writes carries a grease boundary no answerer names, so a reader or answerer refusing
//     what it does not know is found at once (D785 §4).
//     TestHandler_GreasesEveryAnswerFromVersion2AndNoKeyOfAnyVersionIsTheGreaseKey,
//     TestQueryOf_AsksForTheNewestWithAGreaseBoundaryAnAnswererPassesOver.
//   - The boundaries' names are the twin fixture testdata/boundaries.json's, which the web's
//     compat.ts is held to too (D785 §4). TestBoundaries_AreTheTwinFixturesNames.
//   - Askers are counted by version, role and release within fixed bounds, whatever an asker claims
//     (D785 §3). TestAskers_HoldAnAskersClaimToWhatAReleaseIsAndToABoundedNumberOfKinds.
//   - The major of the discovery's loader interface a built client speaks is read from the meta
//     element its build writes into index.html (`orpheum-loader-major`), for a core's answer and a
//     discovery's (D586 §6, §9); a client naming none names no loader interface.
//     TestLoaderMajor_IsTheLoaderInterfaceTheBuiltClientSpeaks.
//   - Every discovery says each verdict in the same words. DiscoveryWords.
//   - Imports nothing from internal/. Enforced by TestArch_PublicPackagesImportNothingInternal.
//
// # Read before changing
//
//   - D785: how a version is raised, and why none is dropped unasked; D586: why the message exists;
//     D273 §6–§7: the parts never upgrade in lockstep, and the window of older versions each side
//     answers.
//
// # Where to change
//
//   - compat.go: the question, the boundaries, the ranges and the verdict. answer.go: the answer and
//     its handler. versions.go: each version's shape, writer and reader. askers.go: the counts of
//     askers.
package compat
