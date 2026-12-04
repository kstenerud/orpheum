// SPDX-License-Identifier: AGPL-3.0-or-later

// Package identity is the core's identity key (D273): an Ed25519 key made on first start and kept in
// identity.key in the persistent directory, beside secret.key, by which the core proves to its
// discovery that it is the core that enrolled.
//
// # Invariants
//
//   - The key is made once and read back on every later start; a file that is not a key is refused,
//     never replaced. TestLoadOrMake_MakesTheKeyOnceAndKeepsIt, TestParseKeyFile_RefusesWhatIsNotAKey.
//   - A signature covers discovery/proof's message, "orpheum-discovery-v1:<purpose>:<nonce>", so one
//     made to enrol cannot open a session, nor the reverse.
//     TestSign_NamesItsPurposeSoOneCannotBeUsedForAnother.
//   - Its public half leaves the package as a proof.Key, whose encoding is what travels and what its
//     fingerprint hashes: an Ed25519 key's 32 bytes, bare (D617 §1). proof's
//     TestArch_OnlyProofReadsACoresKey.
//   - The installation id, beside the key in installation-id, is made once and kept across restarts,
//     and like the key is never in a backup (D437 §5). TestLoadOrMakeInstallation_MakesTheIDOnceAndKeepsIt;
//     backup's TestWrite_LeavesEveryPrivateKeyOutUnlessAskedForTheKeys.
//   - The key salt, in key-salt, is made once and never changed, and unlike the key is in every
//     backup, since each person's version-2 away-from-home key is salted by it (D527 §2.2).
//     TestLoadOrMakeKeySalt_MakesTheSaltOnceAndKeepsIt; backup's
//     TestWrite_KeepsTheKeySaltInEveryBackup.
//   - A change of key keeps the new key pending, in identity-pending.key, beside the old in
//     identity.key, which stays the core's until the discovery took the new; a change sent again is
//     the same statement, and the core's chain of statements is kept in identity-rekeys.json
//     (D617 §6.4). Like the key, the pending key is in no backup unless asked for.
//     TestIdentity_TheOldKeyIsKeptUntilTheDiscoveryTookTheNew,
//     TestBeginRekey_FinishesAChangeTheCoreStoppedIn; backup's
//     TestWrite_LeavesEveryPrivateKeyOutUnlessAskedForTheKeys.
//
// # Read before changing
//
//   - D273: the discovery, and why a key rather than a shared secret.
//   - D617: a key of another algorithm travels typed, and how a core changes its key.
//   - docs/contributors/design/plans/discovery-core.md: the wire.
//
// # Where to change
//
//   - identity.go: the key, its file and its signatures.
//   - installation.go: the installation id a discovery tells this installation's restarts from a
//     copy's by (D437 §5).
//   - keysalt.go: the salt of every person's version-2 key (D527 §2.2).
package identity
