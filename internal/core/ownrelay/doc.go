// SPDX-License-Identifier: AGPL-3.0-or-later

// Package ownrelay is the core's side of a household's own relay (the household relay's plan, §5;
// D604): Pair, which pairs the core to the relay by the code `orpheum relay code` printed and
// returns the secret the relay made for the core's household and the relay's key to pin; and the
// Service, which seals that secret, keeps the paired relay, makes its credentials (the clients' for
// the heartbeat's `turn`, the core's for its own gathering), tests the relay each minute, and
// forgets it when the admin unpairs it.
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
//   - The secret is sealed in the secrets store (own_relay_secret) and never written to the state
//     file, which keeps the address, the household and the relay's key. Enforced by
//     TestService_SealsTheSecretAndHandsTheRelayOutOnceItsTestPasses.
//   - The relay is handed out, to the clients and to the core's own gathering, only after a test
//     passed: an untested or failing relay is left out and taken back at the first pass. Enforced by
//     TestService_SealsTheSecretAndHandsTheRelayOutOnceItsTestPasses and
//     TestService_LeavesAFailingRelayOutAndTakesItBackAtThePass.
//   - A restarted core finds its relay paired again only with its secret. Enforced by
//     TestNew_FindsThePairedRelayAgainOnlyWithItsSecret.
//   - The relay's key is pinned in its typed encoding and read by proof.ParseKey, the one reader of
//     a typed key (D617 §1): 32 bytes bare are Ed25519, as every state file before the type was; a
//     key of an algorithm this build does not know is refused, the refusal naming it. Enforced by
//     TestNew_ReadsThePinnedKeysTypeAndRefusesOneItDoesNotKnowByName.
//   - A pairing refused for any reason keeps nothing. Enforced by
//     TestService_PairWithRefusesAndKeepsNothing.
//   - Run tests the relay at once after a pairing and each minute after. Enforced by
//     TestService_RunTestsAtOnceAfterAPairingAndEachMinute.
//   - An unpaired relay is handed out no more, and a restarted core finds none. Enforced by
//     TestService_UnpairForgetsTheRelay.
//   - A relay whose TLS listener serves a certificate the system's roots prove for a name is handed
//     out by `turns:` at that name too, learnt at each passing test, since the pairing names the
//     relay by IP alone; one proven for no name, by `turn:` alone. Enforced by
//     TestService_HandsOutTURNOverTLSAtTheNameTheRelaysCertificateProves.
//   - The core reads its relay's recent log only from the relay holding the key pinned at pairing,
//     checked in the handshake before it sends anything, and proves the paired secret by an HMAC
//     over the connection's exporter, never sending it (proposals-2026-12-02 E3d). Enforced by
//     TestService_AsksOnlyThePinnedRelayForItsLog and TestService_ReadsThePairedRelaysRecentLog.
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
//   - service.go: the paired relay, its credentials (made by internal/core/turn's OwnRelayServer,
//     where the secret is revealed) and its test (internal/platform/turnserver's Allocate).
//   - secured.go: the name the relay's certificate proves, for `turns:`.
//   - recentlog.go: the relay's recent log, for the core's problem report.
package ownrelay
