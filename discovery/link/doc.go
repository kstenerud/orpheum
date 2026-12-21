// SPDX-License-Identifier: AGPL-3.0-or-later

// Package link is a core's link, one form for every link it makes (D776 §1):
// `<client origin>/<kind>#<secret>`, the kind one letter (r a registration link or invitation, t a
// Watch Together invite, s a person's own link, p a pairing QR's) and the secret 145 random bits in
// 29 characters of safe32, read in either case. Nothing else follows `#`: the core is the origin's,
// and it proves itself by the secret, whose values proof.LinkRoot derives (D776 §12); a discovery
// that relays the link's signalling never learns the secret. And the hash a device locator is
// registered by. Public, so the closed multi-core service and the client read links one way (D275 §1).
//
// # Invariants
//
//   - A link written is read back as it was, from its lower case, from a QR's upper case and from a
//     person's confusables, and anything else, the old fragment of a core's id, secret and
//     fingerprint above all, is refused. Enforced by TestLink_IsReadBackAsWrittenInEitherCase and
//     TestLink_AnythingElseIsRefused.
//   - A new secret is 145 random bits, 29 characters of safe32, and a link's root is salted by its
//     origin. Enforced by TestNewSecret_Is145BitsOfSafe32.
//   - A device locator's hash is SHA-256 over "orpheum-locator" and the locator.
//     TestLocatorHash_IsTheLocatorsHashUnderALabelOfItsOwn.
//   - Imports nothing from internal/. Enforced by TestArch_PublicPackagesImportNothingInternal.
//
// # Read before changing
//
//   - D776: the one form, the secret's bits and what it derives.
//   - docs/contributors/design/discovery-protocol.md §3.1: the links and how a client finds a core.
//
// # Where to change
//
//   - link.go: the link's form, a new secret, and the locator's hash.
package link
