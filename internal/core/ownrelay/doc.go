// SPDX-License-Identifier: AGPL-3.0-or-later

// Package ownrelay is the core's side of a household's own relay (the household relay's plan, §5;
// D604): for now, Pair, which pairs the core to the relay by the code `orpheum relay code` printed
// and returns the secret the relay made for the core's household, and the relay's key to pin. The
// Remote access section that calls it, the sealed secret and the credentials made each heartbeat
// are the plan's R2, still to build.
//
// # Invariants
//
//   - Pairs only with a relay that proves the code over this very connection (relaypair's proofs),
//     and returns its secret only then: a wrong, used or expired code is refused by the relay, and
//     a relay that cannot prove the code is not the one that printed it. Enforced by
//     TestPair_RefusesAWrongCode, TestPair_RefusesACodeUsedOnce, TestPair_RefusesACodeAnHourOld,
//     TestPair_RefusesACodeANewOneReplaced and
//     TestPair_TheRightCodeGivesASecretTheRelayAdmitsCredentialsUnder.
//   - The secret is a secrets.Value the moment it is read: nothing prints or logs it (D194).
//     Enforced by the type; review-only that it is never revealed here.
//   - Opens no file; imports nothing from internal/node. Enforced by the forbidigo rule tagged
//     [core-fs] and the depguard rule core-boundary.
//
// # Read before changing
//
//   - D558 §3, D604: the core pairs its relay by a printed code and makes the relay's credentials.
//   - docs/contributors/design/plans/household-relay.md §5: the pairing flow.
//   - internal/relay/relaypair: the wire.
//
// # Where to change
//
//   - pair.go: the pairing's client.
package ownrelay
