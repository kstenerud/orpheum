// SPDX-License-Identifier: AGPL-3.0-or-later

// Package relaypair is the wire a core pairs a household's own relay over (D558 §3; the household
// relay's plan, §5 flow 1): the relay's TLS listener, ALPN Protocol, one Hello from the core and one
// Answer from the relay, each a JSON line. Each side proves the one-time code the relay printed by an
// HMAC under it over the connection's TLS exporter, so a code passed on to any other connection
// proves nothing there; the relay then answers with a secret it made for the core's household.
// Both the relay (internal/relay) and the core's side (internal/core/ownrelay) import it, so the
// wire is written once, here.
//
// # Invariants
//
//   - A proof is HMAC-SHA256 under the code over its side's label, the connection's exporter and
//     the household: the core's and the relay's differ, and either changed in any of those fails.
//     Enforced by TestProofs_DifferBySideAndFailOnAnyOtherCodeExporterOrHousehold.
//   - A code is 12 safe32 characters, 60 bits, read however a person types it, as the setup code is
//     (D223 §2). Enforced by TestNewCode_IsTwelveSafe32CharactersReadAsTyped.
//   - A household's name is its core's id hashed into relaycred's form, the same each time and
//     different for each core. Enforced by TestHousehold_IsACredentialsHouseholdOneACore.
//   - A message is one JSON line of at most MaxMessageBytes, read strictly. Enforced by
//     TestReceive_ReadsOneBoundedLineStrictly.
//   - A paired core asks for the relay's recent log over LogProtocol by an HMAC under the secret
//     the relay made its household, over its own label, the exporter and the household, so it is
//     no pairing proof and proves nothing on another connection. Enforced by
//     TestLogProof_FailsOnAnyOtherSecretExporterOrHouseholdAndIsNoPairingProof. The answer is one
//     JSON line under its own bound, MaxLogAnswerBytes. Enforced by
//     TestReceiveLogAnswer_ReadsALogPastAMessagesBoundUpToItsOwn.
//   - Imports nothing from internal/core: the relay imports it (internal/relay's invariant).
//     Review-only.
//
// # Read before changing
//
//   - D558 §3, D604: the pairing by a printed code; the core makes its relay's credentials.
//   - docs/contributors/design/plans/household-relay.md §5: the components and the pairing flow.
//
// # Where to change
//
//   - relaypair.go: the protocol, the messages, the proofs, the code and the household's name.
//   - log.go: the ask for a paired relay's recent log, for its core's problem report.
package relaypair
