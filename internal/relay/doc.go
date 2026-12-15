// SPDX-License-Identifier: AGPL-3.0-or-later

// Package relay is the hosted TURN relay (D558), `orpheum relay`: a TURN server on UDP and TCP
// 3478 and TLS on 443 that carries a household's core and its clients to each other, and its
// clients to each other (D727 §1), when no direct path holds, and nothing else. It admits the
// credentials the paid discovery makes (discovery/relaycred), relays only within a household, at
// the household's rate, and records what each allocation carried, never what it was.
//
// In household mode (D604; docs/contributors/design/plans/household-relay.md §5) it is a
// household's own relay instead: it has no secrets file and announces to no one, keeps its
// pairing key, its one open pairing code and each paired core's secret in its state directory, and
// pairs a core over its TLS listener by the ALPN protocol relaypair.Protocol, beside TURN over TLS.
//
// # Invariants
//
//   - A household's client and core reach each other both ways, over UDP, TCP and TLS. Enforced by
//     TestRelay_CarriesAHouseholdsClientAndCoreBothWays and
//     TestRelay_CarriesAnAllocationMadeOverTCPAndTLS.
//   - A household's two clients reach each other both ways, two allocations of one client
//     credential too (D727 §1). Enforced by TestRelay_CarriesAHouseholdsTwoClientsBothWays.
//   - A datagram leaves a relayed socket only for the relayed address of another live allocation
//     of the same household, not a core's when it is from a core, and enters one only from such an
//     allocation; anything else is dropped and counted (D558 §4, amended by D727 §1). Enforced by
//     TestRelay_ReachesNoOtherHouseholdNoCoreFromACoreAndNothingNotAnAllocation.
//   - A permission is granted for any address, and opens nothing: a browser asks one for each of
//     the core's candidates, and Firefox drops its relayed candidates when one is refused (D560).
//     Enforced by TestRelay_GrantsAPermissionForAnyAddressAndCarriesNothingThere.
//   - An allocation whose owner has sent nothing through it for a minute is ended, so a page that
//     has gone and a browser's spares do not count against their household for pion's ten minutes
//     (D561 §1). Enforced by TestRelay_EndsAnAllocationItsOwnerSendsNothingThroughForAMinute.
//   - An allocation is made only on a credential whole, unexpired and under one of the relay's
//     secrets; its username changed in any part fails. Enforced by
//     TestRelay_AdmitsACredentialUnderAnyOfItsSecretsAndRefusesAnyOther.
//   - The bytes toward a household's clients pass a token bucket at its credential's rate, on the
//     injected clock; what it cannot pass is dropped (D558 §1). What one of its clients sends
//     another passes it once, and its day counts those bytes toward its clients, from them and
//     between them (D727 §4). Enforced by TestRelay_DropsWhatIsBeyondTheHouseholdsRate and
//     TestRelay_PassesWhatAHouseholdsClientsSendEachOtherAtItsRateOnceAndCountsIt.
//   - Past 16 allocations a client credential, 64 a household or 128 a source address, an allocation
//     is refused, with a line naming the limit. Enforced by TestRelay_RefusesPastEachLimit.
//   - Each ended allocation is one line: its household, role, transport, source shortened to its
//     /24 or /48, seconds, bytes each way and its highest ten-second rate toward its client, and no
//     full address and nothing relayed; each household's day is one line at UTC midnight with the
//     day's highest ten-second rate (D558 §11, §14). Enforced by
//     TestRelay_RecordsAnEndedAllocationWithItsSourceShortenedAndItsTenSecondPeak and
//     TestShortened_KeepsAnIPv4sSlash24AndAnIPv6sSlash48.
//   - The TLS certificate is read again when its files change. Enforced by
//     TestRelay_ReadsTheCertificateAgainWhenItsFilesChange.
//   - TURN over TLS and a household relay's pairing agree the hybrid post-quantum key exchange,
//     X25519MLKEM768, with a client that offers it, as Go's default does; no tls.Config of theirs
//     narrows the key exchange (the post-quantum batch of 2026-12-03). Enforced by
//     TestRelay_AgreesTheHybridKeyExchangeOverTLS and
//     TestHousehold_AgreesTheHybridKeyExchangeForTURNAndThePairing.
//   - The relay announces itself to each discovery Config.Announce names (D567 §1): at once and
//     each minute, it makes an allocation on its own public UDP listener under that discovery's
//     secret, for relaycred.SelfTestHousehold, and only when it works POSTs an announcement signed
//     under the same secret; each change of state is logged once, and the self-test's allocation is
//     recorded as no household's and counted against no limit. Enforced by
//     TestAnnounce_TestsItselfAndPostsASignedAnnouncementEachMinute and
//     TestAnnounce_AFailingSelfTestAnnouncesNothing; that a secret no `[[announce]]` names is
//     announced to no one, by cmd/orpheum's TestRelay_AnnouncesOnlyToTheDiscoveriesItsConfigNames.
//   - Each mode takes only its own config: the hosted relay its secrets and no state directory, the
//     household relay a state directory and no secrets or announcement, and a certificate whole or
//     not at all. Enforced by TestConfig_EachModeRefusesWhatIsNotItsOwn and cmd/orpheum's
//     TestRelay_EachModeRefusesWhatIsNotItsOwn.
//   - A household relay admits a paired core's secret only for that core's household (D604 §5),
//     and pairs by the code alone: a wrong, used, replaced or hour-old code is refused, the code is
//     spent once it pairs, and the secret it gives is admitted at once. Enforced by
//     TestHousehold_AdmitsAPairedCoresSecretForItsHouseholdAlone and internal/core/ownrelay's
//     TestPair_RefusesAWrongCode, TestPair_RefusesACodeUsedOnce, TestPair_RefusesACodeAnHourOld,
//     TestPair_RefusesACodeANewOneReplaced and
//     TestPair_TheRightCodeGivesASecretTheRelayAdmitsCredentialsUnder.
//   - A household relay serves TURN over TLS only with a certificate; without one its TLS listener
//     pairs alone (D604 §2). Enforced by TestHousehold_ServesTURNOverTLSOnlyWithACertificate.
//     One whose certificate files are named but not there yet starts, pairs, and serves TURN over
//     TLS once they are (the household relay plan's R4: the discovery beside it makes them).
//     Enforced by TestHousehold_StartsBeforeItsCertificateAndServesTURNOverTLSOnceItIsThere.
//   - The state file holds the pairing key and each core's secret, so the relay refuses one others
//     may read. Enforced by TestHousehold_RefusesAStateFileOpenToOthers.
//   - The state file is written whole, through pkg/atomics (by discovery/single's WriteWhole): a
//     crash mid-write leaves the old record or the new one. Enforced by
//     TestHousehold_WritesItsStateWholeNeverOverTheOldFile.
//   - A household relay tells its recent log, which names client addresses (D604 §4), only to a
//     core proving the secret it made that core's household, over relaypair.LogProtocol on its
//     TLS listener, and says not whether the household or the proof was wrong
//     (proposals-2026-12-02 E3d). Enforced by TestHousehold_TellsItsRecentLogToAPairedCoreAlone;
//     one keeping no recent log says so (TestHousehold_SaysItKeepsNoRecentLog).
//   - The relay imports nothing from internal/core: what it shares with the core's voice relay is in
//     internal/platform/turnserver and pkg/tokenbucket. Review-only.
//
// # Read before changing
//
//   - D558: the hosted relay, closed to a household's own two ends (§4), its rate (§1), what it
//     records (§11, §14). D727 §1 and §4: a household's two clients reach each other, at its rate.
//   - docs/contributors/design/plans/hosted-relay.md §1–2: the wire contract and the relay; §6
//     and D567: the announcement.
//   - D604 and docs/contributors/design/plans/household-relay.md §5: the household relay.
//
// # Where to change
//
//   - relay.go: the config, the listeners and the server.
//   - secrets.go: which of the relay's secrets a request was made under.
//   - ledger.go: the live allocations, where a datagram may go, the rate, the limits and the records.
//   - certificate.go: the TLS certificate, read again when its files change.
//   - announce.go: the self-test and the announcement to each discovery.
//   - state.go: a household relay's state, under its lock, and the pairing code it issues.
//   - household.go: a household relay's TLS listener and its pairing.
//   - household_log.go: its recent log, told to a paired core.
package relay
