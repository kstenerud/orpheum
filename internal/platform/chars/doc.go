// SPDX-License-Identifier: AGPL-3.0-or-later

// Package chars bounds text a person, a page or a file wrote by its characters, Unicode code points,
// never its bytes: the one way the core says "at most N characters" (AGENTS.md rule 11). The web's
// twin is web/packages/sdk's characters.ts, which counts and cuts code points the same way; both
// test against testdata/characters.json, so the two cannot drift. A bound in bytes refused text in
// another script a third of the length an English one was allowed (the owner, 2026-12-07: "For
// text, restrict on characters not bytes").
//
// # Invariants
//
//   - A text's characters are its code points: an accented letter, a CJK one and one outside the
//     Basic Multilingual Plane each count one, a combining mark one more.
//     TestCount_CountsAsTheSharedVectorsSay.
//   - A cut keeps whole characters, never a part of one. TestFirst_CutsAsTheSharedVectorsSay.
//   - This package imports nothing from the module. Enforced by the depguard rule
//     platform-is-a-leaf.
//
// # Read before changing
//
//   - AGENTS.md rule 11: one way to do each job.
//   - docs/contributors/design/research/go-ts-twin-rules-2026-12-07.md §3.4, §3.5: why.
//
// # Where to change
//
//   - chars.go; testdata/characters.json, with web/packages/sdk/src/characters.ts.
package chars
