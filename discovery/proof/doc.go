// SPDX-License-Identifier: AGPL-3.0-or-later

// Package proof is what a core's signatures cover, and their checks: Ed25519 over "orpheum-
// discovery-v1:<purpose>:<discovery's identity>:<core>:<nonce>" to its discovery, so a signature made
// to enrol cannot open a session, nor serve another discovery or core (D273; the protocol's §2.1);
// over a WebRTC answer's exact SDP, for its client (§2.5); and the identity key's fingerprint every
// link carries (§3.1); and a realm sign-in's key, which a person's password makes and which proves
// the page to the core and the core to the page (D297); and the nonces a core signs, which a
// discovery issues and spends once each (D343). The core signs through it, and a discovery,
// Orpheum's own or the closed multi-core service, and the client check through it (D275 §1).
//
// # Invariants
//
//   - A signature names the protocol and its purpose; one for one purpose fails the other's check.
//     Enforced by TestVerify_ASignatureServesOnlyThePurposeItWasMadeFor.
//   - A signature to a discovery serves only that discovery and that core. Enforced by
//     TestVerify_ASignatureServesOnlyTheDiscoveryAndCoreItWasMadeFor.
//   - An answer's signature covers its exact SDP, its offer and that offer's fingerprint. Enforced by
//     TestVerifyAnswer_CoversTheExactSDPTheOfferAndItsFingerprint.
//   - An offer's proof covers its DTLS fingerprint under the client's session's or link's key, which
//     the discovery holds neither of. TestOffer_ProvesOnlyItsFingerprintUnderItsKey.
//   - A link's secret derives, under the canonical origin it was made under, its root key and from it
//     the locate hash the discovery holds, the offer key, and the key the core proves its identity
//     key by, over an answer and over a direct path's nonce, as testdata/link-v2.json has them,
//     computed apart from both halves (D776 §12). Enforced by TestLinkRoot_DerivesTheVectors,
//     TestLinkRoot_ProofsHoldOnlyForWhatTheyCover and TestCanonicalOrigin_IsOneFormOfTheOrigin.
//   - A Google Cast device's first offers, before it trades its grant for a session, are proven under
//     a key of the grant's own purpose, never a session's or a hand-off's (D465 §2); the SDK derives
//     the same vector. Enforced by TestGuestGrantOfferKey_IsTheVectorAndNoSessionsNorHandOffsKey.
//   - A person reads the fingerprint in safe32 groups, the same digest links carry in base64url.
//     TestFingerprintText_IsTheSameDigestInSafe32Groups.
//   - A realm key is PBKDF2-SHA256 of the password, salted by the realm and the name in lower case,
//     and any part wrong proves nothing either way: an ask holds for its person, a tag for its core
//     and identity key (D297 §3). Enforced by TestRealmKey_IsTheVectorsWhateverTheCaseAndSpacesTyped
//     and TestRealmKey_AnyPartWrongProvesNothing.
//   - A device code's outcome opens only with the key of the device that asked, and the check code
//     both screens show is made of that key, the nonce the device committed to and the core's, so a
//     key swapped in shows another, and no one knows it before the code is entered (D293 §2, D321).
//     Enforced by TestSealDeviceOutcome_OpensOnlyWithTheDevicesKeyAndAsTheBrowserOpensIt,
//     TestDeviceCheckCode_IsTheKeysAndBothNoncesAndTheBrowsersAlike and
//     TestDeviceCommitmentAndKeyHash_AreTheBrowsersAlike.
//   - A nonce carries its expiry and a MAC under its issuer's key, so issuing keeps nothing; it is
//     spent once, by a valid signature for its purpose, discovery and core, before it expires (the
//     security audit's S13, D343). Enforced by TestNonces_ANonceWorksOnceForItsPurposeUntilItExpires
//     and TestNonces_IssuingKeepsNothing.
//   - The fingerprint is the SHA-256 of the key's encoding in base64url, and an Ed25519 key's encoding
//     is its 32 bytes, so its fingerprint is the one links carried before keys were typed (D617 §1).
//     Enforced by TestFingerprint_IsTheKeysSHA256InBase64URL, TestFingerprint_AnEd25519KeysIsTodays and
//     TestFingerprint_ATypedKeysIsTheHashOfItsEncoding, whose vectors in testdata/key-encoding.json
//     the SDK's parser reads too.
//   - A key is read one way: exactly 32 bytes are Ed25519, any other length two SSH strings, the
//     algorithm's word and its key, with nothing after them; a typed key naming ed25519 is refused,
//     and a word the registry does not admit is refused by name (D617 §1, §3). Enforced by
//     TestParseKey_ThirtyTwoBytesAreEd25519, TestParseKey_ATypedEd25519KeyIsRefused,
//     TestParseKey_AnUnknownWordIsRefusedByName and TestParseKey_ATrailingByteIsRefused.
//   - Every check of a core's signature is proof's: Verify, VerifyAnswer, VerifyClientManifest and
//     Nonces.Spend take a Key, and no package but proof and internal/core/identity calls
//     ed25519.Verify, names Ed25519's key size or compares a key's length to 32, so admitting an
//     algorithm is a change here alone (D617 §3). Enforced by TestArch_OnlyProofReadsACoresKey.
//   - A re-key statement holds only signed by both its old key and its new under the purpose rekey;
//     a holder takes it only when its old key is the one held, for the core it holds, one more in
//     sequence than the last; and a second statement of a sequence held is an equivocation, taken by
//     no one (D617 §6); a core finds one in a served chain holding a statement of one of its own keys
//     that its chain lacks, by the same check (D618 §3). Enforced by TestRekey_BothKeysMustSign,
//     TestRekey_AStatementWhoseOldIsNotTheHeldKeyIsRefused,
//     TestRekey_TwoStatementsOfOneSequenceAreAnEquivocation and
//     TestRekey_AServedChangeOfTheCoresOwnKeyItLacksIsAnEquivocation.
//   - The SDK's walk of a chain of key changes reads the statements proof writes: the chains in
//     testdata/rekey-chain.json are written by Rekey.Statement and RekeyMessage and checked by
//     ReadRekey and CheckRekey, and the SDK's rekey-chain.test.ts walks the same bytes. Enforced by
//     TestRekeyVectors_AreWhatProofWritesAndChecks.
//   - Imports nothing from internal/, which a module outside Orpheum cannot import. Enforced by
//     TestArch_PublicPackagesImportNothingInternal.
//
// # Read before changing
//
//   - D273: why a key rather than a shared secret; D275 §1: why this package is public.
//   - D617: a key of another algorithm travels typed; the registry admits Ed25519 alone.
//   - docs/contributors/design/plans/discovery-core.md: the wire.
//
// # Where to change
//
//   - key.go: a core's key, its encoding and the algorithms admitted (D617).
//   - proof.go: what is signed, and the check.
//   - link.go: what a link's secret derives, and the core's proofs by it (D776 §12).
//   - realm.go: a realm sign-in's key, and what it proves.
//   - devicecode.go: a device code through the paid service: its check code, and its sealed outcome.
//   - nonces.go: the nonces a core signs, issued and spent once each.
package proof
