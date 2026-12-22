// SPDX-License-Identifier: AGPL-3.0-or-later

// Package relaycred is the hosted relay's credential (D558; the hosted relay's plan, §1): a TURN
// username `<expiry>:<role>:<household>:<kbps>` and its password, the standard base64, padded, of
// HMAC-SHA1 under a shared secret over the username's bytes (the TURN REST form), in the realm
// `orpheum-relay`. The paid discovery makes them and the relay (internal/relay) checks them, so the
// format is written once, here. Public, so the closed discovery imports it (D275 §1).
//
// # Invariants
//
//   - A credential made is read back as it was; a username that is not exactly the form, with a
//     role, a household of 8 to 32 of [A-Za-z0-9_-] and a rate of 1 to 1,000,000 kbit/s, written
//     canonically, is refused, and none is made. Enforced by
//     TestParse_ReadsBackWhatMakeWroteAndRefusesAnythingElse.
//   - The password is the vector's: base64 of HMAC-SHA1 over the username. Enforced by
//     TestPassword_IsTheTURNRESTFormsVector.
//   - A username changed in any part, or a password under another secret, does not match.
//     Enforced by TestMatches_RefusesAChangedUsernameOrAnotherSecret.
//   - A secret is at least 32 bytes, and nothing that prints, logs or serialises one shows it;
//     no method returns it. Enforced by TestSecret_IsLongEnoughAndNeverPrints.
//   - An announcement (D567 §1) is read back as signed: its signature is HMAC-SHA256's standard
//     base64 over its body, and one under another secret, of a changed body or more than
//     AnnouncementSkew from the reader's clock is refused. Enforced by
//     TestReadAnnouncement_ReadsASignedOneWithinTwoMinutesAndRefusesAnythingElse.
//   - An announcement is sent with its instant under announcedAtMs and, for one release, under its
//     older at too, and one signed under either reads; the signature covers the body's bytes as
//     sent, so the keys it holds do not matter to it (D786 §3).
//     TestReadAnnouncement_ReadsOneSignedUnderEitherName.
//   - The relay's own household, SelfTestHousehold, is a household's name and none a discovery
//     makes. Enforced by TestSelfTestHousehold_IsAHouseholdNoDiscoveryNames.
//   - Imports nothing from internal/ and no TURN library. Enforced by
//     TestArch_PublicPackagesImportNothingInternal; the TURN library, review-only.
//
// # Read before changing
//
//   - D558; docs/contributors/design/plans/hosted-relay.md §1: the wire contract.
//   - D275 §1: why this package is public.
//   - D567; the plan's §6: the announcement.
//
// # Where to change
//
//   - relaycred.go: the username, the password and the secret.
//   - announcement.go: the relay's signed announcement to a discovery (D567 §1).
package relaycred
