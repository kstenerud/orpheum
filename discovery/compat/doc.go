// SPDX-License-Identifier: AGPL-3.0-or-later

// Package compat is the one question that never changes (D586 §3, §6, §7): "are we compatible?",
// asked by any client of any release and kind with a GET of Path, and answered by the core and by
// every discovery in one shape, from this package. The asker says the version of the answer it
// expects, its role, its release and the range it speaks on each boundary; the answering side
// works out the verdict, which side is too old, and writes the words and the link to recover by,
// so the oldest asker has two strings and a link to show. A public building block (D275 §1).
//
// # Invariants
//
//   - Version 1 of the answer is the golden testdata/golden/compat-v1.json, field for field, and
//     only the owner changes it (D586 §3). TestCompat_GoldenIsTheFrozenShape.
//   - The verdict names the side too old over the boundaries both sides name, and is unknown when
//     they share none or the asker said nothing readable. TestVerdict_NamesTheSideTooOld.
//   - A question naming no version of the answer, or one this package does not write, is answered
//     in the newest it writes, which the answer names (D586 §7).
//     TestHandler_AQuestionNamingNoVersionOrAnUnknownOneIsAnsweredInVersion1.
//   - Every question is answered 200, never kept by a cache and readable from any origin; one it
//     cannot read is answered unknown, never with an error.
//     TestHandler_AGarbledQuestionIsStillAnsweredUnknown.
//   - The major of the discovery's loader interface a built client speaks is read from the meta
//     element its build writes into index.html (`orpheum-loader-major`), for a core's answer and a
//     discovery's (D586 §6, §9); a client naming none names no loader interface.
//     TestLoaderMajor_IsTheLoaderInterfaceTheBuiltClientSpeaks.
//   - Every discovery says each verdict in the same words. DiscoveryWords.
//   - Imports nothing from internal/. Enforced by TestArch_PublicPackagesImportNothingInternal.
//
// # Read before changing
//
//   - D586: why the message exists and its shape is frozen; D273 §6–§7: the parts never upgrade in
//     lockstep, and the window of older versions each side answers.
//
// # Where to change
//
//   - compat.go: the question, the ranges and the verdict. answer.go: the answer and its handler.
package compat
