// SPDX-License-Identifier: AGPL-3.0-or-later

// Package raisestest holds a node recipe's tests to its raises' word (D649 §7): each fixture run
// stands for a file, by its facts, and the hash of the arguments the node builds for it is recorded
// at the version the raises want of that file. A change to a fixture's arguments the newest raise
// does not concern fails, as its file keeps the older version and work made by it; one the raise
// concerns fails until its new hash is recorded at the version raised to. It is imported only by
// tests.
//
// # Invariants
//
//   - A fixture's hash is checked at raises.Wanted of its facts, the one rule by which the core
//     chooses the files a raise makes again; a fixture standing for several tracks is checked at
//     the newest version any of them is wanted at, as one run makes them all. Every recorded fixture
//     is one the test runs, so a fixture is not dropped unseen.
//     TestHoldToTheirWord_AChangeTheNewestRaiseDoesNotConcernFails,
//     TestHoldToTheirWord_AChangeTheNewestRaiseConcernsWantsItsHashAtTheNewVersion,
//     TestHoldToTheirWord_ARecordedFixtureNoLongerRunFails.
//   - Imports nothing of the module but internal/raises, so the node's tests can use it:
//     TestArch_NodeNeverImportsCore.
//
// # Read before changing
//
//   - D649 §7: a recipe's test holds a concern to its word.
//   - D536: the recipes, and why each records its arguments.
//
// # Where to change
//
//   - raisestest.go: Fixture, HashOf and HoldToTheirWord.
package raisestest
