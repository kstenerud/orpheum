// SPDX-License-Identifier: AGPL-3.0-or-later

// Package single is a discovery for one core (W4b; D273 §3, D274 §5): the core-facing protocol of
// discovery/discoveryproto answered for the one core it holds, and that core's signalling, through
// which a client's WebRTC offer reaches it. `orpheum discovery` serves it on the owner's VPS. It
// has no accounts, no billing and no names for many cores: those are the closed multi-core
// service's, which assembles the same public building blocks (D275 §1).
//
// # Invariants
//
//   - A realm sign-in wrong in any part, its realm unknown included, answers the same not-found no
//     sooner than a fixed wait after it was asked, a core slow to refuse at the same moment, the wait
//     for the core being no longer; a right one is what a link's locate gives, its offers passed
//     under the person (D297 §2, §3, D312 §17). Enforced by
//     TestRealmSignIn_AnyPartWrongIsTheSameNotFoundAfterTheSameWait,
//     TestRealmSignIn_ACoreSlowToRefuseIsAnsweredWhenAnUnknownRealmIs and
//     TestRealmSignIn_ARightOneIsTheCoresPathsKeyAndTagAndItsOffersGoUnderThePerson.
//
//   - It holds at most one core: a key other than its core's is refused enrolling while that core
//     is claimed or its claim code lives; a pending core whose code expired is replaced, and every
//     session it had ends. Enforced by TestEnrol_HoldsOneCoreAndRefusesAnotherWhileItIsClaimed.
//
//   - A session's token works only for the core it was opened for, by its id and key, checked on
//     every call (the security audit's A3). Enforced by
//     TestEnrol_HoldsOneCoreAndRefusesAnotherWhileItIsClaimed.
//
//   - A pending core publishes no address, gets no certificate record and holds no signalling
//     connection. Enforced by TestHandler_APendingCorePublishesNothingUntilItIsClaimed.
//
//   - One instance of the core is live: another is admitted when the live one holds no signalling
//     connection or does not answer a ping on it, and refused as a copy while it does (D293 §1).
//     Enforced by TestSession_ASecondInstanceTakesThePlaceOfOneThatDoesNotAnswerAndIsRefusedWhileItDoes.
//
//   - The installation that last held the core's realm is kept in the record and admitted at once,
//     its live instance replaced without a ping; another, while the holder holds no signalling
//     connection, is refused holderAway until the window has passed from the holder's last
//     connection, never counted from before the discovery's start; a copy refused because the live
//     instance answers is told to that instance, with its address and when (D437 §4, §5). Enforced
//     by TestSession_TheLastHolderIsAdmittedAtOnceAndAnotherWaitsItsWindow and
//     TestSession_TheLastHolderOutlivesARestartAndItsWindowCountsFromIt.
//
//   - A record written before D786, its instants under their older names (claimExpiresAt,
//     lastSeenAt, a key's expiresAt), reads as the same record and is written back under the new
//     names alone (D786 §4, D783 §7). Enforced by
//     TestFileStore_ARecordWrittenBeforeTheRenameReadsAndIsWrittenUnderTheNewNames.
//
//   - A session for a core it does not hold is refused saying to enrol again. Enforced by
//     TestSession_ForACoreItDoesNotHoldSaysToEnrolAgain.
//
//   - A claimed core changes its key only by a statement its held key and its new key both sign, the
//     next in its chain (D617 §6): the new key is bound to its id, the statement kept on the chain
//     served to anyone, and the old key's sessions and connection ended; a second statement of one
//     sequence is refused and logged as an equivocation. Enforced by
//     TestSingle_ARekeySignedByTheHeldKeyMovesTheCoreAndEndsTheOldSessions and
//     TestSingle_ARekeyNotSignedByTheHeldKeyIsRefused.
//
//   - A signature counts only over a nonce it issued, once, for the purpose it was made for; issuing
//     one keeps nothing, so no count of strangers' challenges keeps the core from its session. The
//     nonces are discovery/proof's Nonces, which the paid service holds too (D343). Enforced by
//     TestSession_ANonceWorksOnceAndOnlyForItsPurpose and
//     TestSession_NoCountOfStrangersChallengesKeepsTheCoreFromItsSession.
//
//   - A pending core is claimed only by its own code, typed before the code expires; a status asked
//     for after the code expired gives a new one. Enforced by
//     TestClaim_TakesOnlyThePendingCoresOwnCodeInItsTime.
//
//   - A pending core is claimed by its key, as on the paid service, only by the one key made last,
//     within its hour and once; ten wrong keys spend it, and only the key's verifier is kept (the
//     household discovery plan's §5). Enforced by TestClaimByKey_TakesOnlyTheLiveKeyOnceInItsHour,
//     TestClaimByKey_TenWrongTriesSpendTheKey and TestMakeKey_KeepsOnlyTheKeysVerifier.
//
//   - Every call but a challenge, an enrolment and a session carries a session's token. Enforced by
//     TestHandler_RefusesASignedCallWithoutASessionsToken.
//
//   - A client's offer is passed to the core over its signalling connection and its answer returned
//     under the offer's id; with no connection, the offer fails at once. Enforced by
//     TestOffer_PassesTheOfferToTheCoreAndReturnsItsAnswer.
//
//   - Its status answer says it is a household's own discovery (isHouseholdsOwnDiscovery), pending
//     and claimed alike, by which alone a core asks it for its recent log (D638). Enforced by
//     TestDiscovery_SaysItIsAHouseholdsOwnInItsStatus.
//
//   - The core's real client enrols, is claimed and sends its addresses through it. Enforced by
//     TestCore_ACoreEnrolsIsClaimedAndSendsItsAddresses.
//
//   - A core enrolling under a key of an algorithm this build does not know is refused by name, with
//     400, so its admin updates the discovery; a key that is no key is refused as a bad signature
//     (D617 §3). Enforced by TestEnrol_AKeyOfAnUnknownAlgorithmIsRefusedByName.
//
//   - Imports nothing from internal/. Enforced by TestArch_PublicPackagesImportNothingInternal.
//
//   - A client finds the claimed core only by what the core registered: a link's hash, by its use
//     policy and its life, which gives a bootstrap token of five minutes, never renewed; or a
//     device's locator. Anything else is notFound, without saying why.
//     TestLocate_ALinksHashFindsTheCoresPathsAndABootstrapTokenAndNothingElseDoes,
//     TestLocate_ALinkOfOneUseLocatesOnceAndAnyLinkNoLongerOnceItEnds,
//     TestPaths_ALocatorOrALiveBootstrapTokenFindsTheCoreAndSaysHowItStands.
//
//   - A bootstrap token finds the core for the whole seconds each answer says it has left, and not a
//     second after, so a page that stops using it at that end never disagrees with the discovery
//     (D806). TestLocate_ItsBootstrapTokenFindsTheCoreForTheSecondsItSaysAndNoLonger,
//     TestRealmSignIn_ARightOneIsTheCoresPathsKeyAndTagAndItsOffersGoUnderThePerson.
//
//   - A locate by a hash no live link holds makes its address, an IPv4 address or an IPv6 /64, wait
//     five seconds, every locate from it answered the same notFound unread, a live link's too, whose
//     use is not spent; the waits hold a bounded table and no request open (D778 §1, §2).
//     TestLocate_AWrongHashMakesItsAddressWait, TestLinkWaits_HoldAtMostTheirBoundAndForgetEndedWaits.
//
//   - An offer reaches the core with the hash the device found it by and its proof, which the core
//     checks; a request names at most four, and one hash holds at most eight open.
//     TestOffers_ReachTheCoreWithTheHashTheDeviceFoundItByAndComeBackInOrder,
//     TestOffers_ARefusedRequestNeverReachesTheCore, TestOpenOffers_AHashHoldsAtMostEightOpenAtOnce.
//
//   - A dead end is counted for the core's week, keeping only when, and told in the heartbeat's
//     answer. TestDeadEnd_IsCountedForTheCoresWeekAndToldInTheHeartbeatsAnswer.
//
//   - A dead end's reason, as its page judged it, is logged in the protocol's own words and the family
//     it came over, never the address; a body without it is counted as before (D398 §2).
//     TestDeadEnd_LogsWhyAsThePageJudgedItAndCountsAnOldBody.
//
//   - A core is online while it holds its signalling connection, offline since it last closed.
//     TestPaths_ALocatorOrALiveBootstrapTokenFindsTheCoreAndSaysHowItStands.
//
//   - The record is written whole: a new file renamed over it. TestFileStore_AWriteReplacesTheRecordWithAWholeNewFile.
//
//   - The operator's published directory, the root chain, the address document and the release
//     record, is served under /.well-known/ as it is, byte for byte, and nothing outside it (the root
//     key audit's §3.1), through trust.Served. TestWellKnown_ServesTheOperatorsSignedDocumentAsItIs.
//
//   - Beside it, at compat.Path, it answers "are we compatible?" with or without a directory, naming
//     its release and the majors of the core's protocol its handler serves, and no boundary it does
//     not know (D586 §6). TestCompat_TheDiscoveryAnswersWhatItServesWithNothingPublished.
//
//   - A core's signatures are bound to the discovery's identity, not a name or URL (the audit's F14).
//     TestCore_ACoreEnrolsIsClaimedAndSendsItsAddresses, whose core enrols by issuer and identity.
//
// # Read before changing
//
//   - D273 §3, D274 §5, D275 §1: what a single-target discovery is, and why it is public.
//   - docs/contributors/design/plans/discovery-mode.md: its steps; discovery-core.md: the wire.
//
// # Where to change
//
//   - single.go: the protocol's handler, enrolment and claiming; its nonces are discovery/proof's.
//   - wellknown.go: the signed files it serves as they are.
//   - session.go: the sessions, bound to the core and its live instance.
//   - record.go: the one core it holds, kept in a file under a lock.
//   - signal.go: the core's signalling connection and the offers passed over it, as Signal, the
//     building block the paid service holds one of for each of its cores (D275 §1).
package single
