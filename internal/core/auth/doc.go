// SPDX-License-Identifier: AGPL-3.0-or-later

// Package auth is who may do what: local accounts, argon2id password hashes, sessions, issued secrets,
// and the single grant table from which every credential (session, issued secret, join, cast) is an
// opaque, revocable, hashed row. A person has one role, their whole access (D130, D243 §4): the
// built-in admin and user, and those the admin makes. A Watch Together guest is not a principal.
//
// # Invariants
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//
//   - A person's name, and a device's name and platform, pass through the one display sanitiser
//     (textindex.Line) where they enter, and a sign-in reads the name it is given the same way
//     (D211 §2). Enforced by TestNames_APersonsNameIsCleanedWhereItEntersAndSignsInAsTyped and
//     TestNames_ADevicesNameAndPlatformAreCleanedWhereTheyEnter.
//
//   - Two signed-in devices of a person's with one name are told apart by a number, given by
//     Devices alone and shown by Device.ShownName: the second signed in is "(2)", by first sign-in,
//     a signed-out device counting for none and a renamed one under its new name (D875 §11).
//     Enforced by TestDevices_TwoSignedInDevicesOfOneNameAreToldApartByANumber.
//
//   - A password is stored only as an argon2id PHC string, with RFC 9106's second parameters.
//     Enforced by TestHashPassword_IsAPHCStringThatVerifies and TestCreateUser_StoresOnlyTheHash.
//
//   - Every failed sign-in, whatever failed, is answered no sooner than signinFailureAnswerSeconds
//     after it began, and a success at once (D312 §17). Enforced by
//     TestSignIn_EveryFailureIsAnsweredAtOneTimeAndASuccessAtOnce.
//
//   - A sign-in under older costs re-hashes the password. Enforced by
//     TestSignIn_RehashesAPasswordMadeUnderOlderCosts.
//
//   - Failed sign-ins are limited for a person on one site, for a site (an IPv4 address or an IPv6
//     /48), and past a looser limit for a person everywhere are slowed rather than refused, a device
//     that proves an earlier sign-in not slowed at all, so no stranger locks a person out by name
//     (the third audit's A13); attempts made at once each count; a failure does not say which part
//     was wrong; at most hashesAtOnce password hashes run at once. Enforced by
//     TestSignIn_RateLimitsRepeatedFailuresBySetting, TestSignIn_ASitesNetworksCountAsOne,
//     TestSignIn_AKnownDeviceIsNotSlowedByTheAccountsFailuresElsewhere,
//     TestSignIn_GuessesMadeAtOnceEachCountAgainstTheLimit,
//     TestSignIn_SaysNothingAboutWhichPartWasWrong and
//     TestHashSlots_RunAtMostSoManyAtOnceAndRefuseOneThatWaitsTooLong.
//
//   - A signed-in person's own password, given again before something that matters (CheckPassword:
//     a restore, linking a discovery, a rename), is held to the failed sign-in limit by a limiter of
//     its own, by person, apart from signing in's: past it the check is refused unchecked, and the
//     person still signs in; a flood of failed sign-ins never blocks it (file-picker.md §10).
//     TestCheckPassword_LimitsWrongPasswordsApartFromSigningIn,
//     TestCheckPassword_FailedSignInsDoNotCountAgainstIt.
//
//   - The limit's memory is bounded: a key with no failure left in the window is dropped within a
//     minute, and with maxLimiterKeys held an attempt needing a new key is refused, no count dropped
//     to make room (the owner, 2026-10-20). TestFailureLimiter_DropsKeysWithNoFailureLeftInTheWindow,
//     TestFailureLimiter_FullRefusesAnAttemptNeedingANewKeyAndKeepsEveryCount.
//
//   - A CallLimiter counts a caller's requests and the things they ask in the same bounded store, and
//     refuses one that would pass either limit, counting nothing, with the wait until the oldest
//     counted leaves enough room (D619 §5).
//     TestCallLimiter_RefusesRequestsPastTheLimitUntilTheOldestLeaves,
//     TestCallLimiter_CountsThingsByHowManyARequestAsks.
//
//   - A session is stored only as its token's SHA-256 and ends when revoked, and belongs to the
//     device it was signed in on: the one the client remembers, or a new one the client names
//     (D217 §8, D221). Enforced by TestSignIn_IssuesASessionUntilSignedOut. Signed out on itself,
//     the device is removed, every session and its secret ended, so a sign-in there after makes a
//     new one; ended any other way, it stays (D320). TestSignOutHere_RemovesTheDeviceSoTheNextSignInMakesANewOne.
//
//   - Authenticating writes nothing: a session's use is remembered and written in a batch by
//     FlushSessionUses, which never moves a stored use back; the idle check and a person's devices
//     read the later of the stored and the remembered use (D303 §4, DL10). Enforced by
//     TestAuthenticate_WritesNothingAndTheFlushWritesTheUse,
//     TestFlushSessionUses_NeverMovesAStoredUseBack and
//     TestDevices_ADeviceWasLastUsedWhenItsLatestSessionWasIssuedOrUsed.
//
//   - Who is asking comes from memory (D891 §2): the service holds every session, every live person
//     with their role and every role's live libraries, read in one read transaction at the first
//     request, so a request, an AirPlay grant's session check and a host's reach read nothing from
//     the database. Every write of the service goes through write, which reads what is held again
//     once its transaction ends, so a session ended, a person removed or a role changed is what the
//     very next request sees; a deleted library, written by the library package, is told by
//     LibrariesChanged. Whether a session has expired is judged against the clock at each request.
//     Enforced by TestAuthenticate_ReadsNoDatabaseOnceHeld,
//     TestAuthenticate_SeesEachChangeAtTheNextRequest, TestAuthenticate_SeesARoleChangeAtTheNextRequest,
//     TestAuthenticate_SeesAPurgeAtTheNextRequest, TestAuthenticate_RefusesASessionARestoreEnded,
//     TestAuthenticate_LeavesOutADeletedLibraryOnceTold and TestArch_AuthWritesOnlyThroughWrite.
//
//   - A write of the database from outside the server (`orpheum reset-admin`, a person at sqlite3)
//     reaches what is held within a second (D893 §1): FollowOutsideWrites reads SQLite's
//     data_version on the writer each OutsideWritesEvery, which only another connection's commit
//     moves, and at a move reads what is held again; the server's own writes read nothing again.
//     Enforced by TestFollowOutsideWrites_ReadsAgainAtTheLookAfterAnOutsideWrite,
//     TestFollowOutsideWrites_ReadsNothingAgainAfterTheServersOwnWrite and, in internal/store,
//     TestDataVersion_MovesAtAnotherConnectionsCommitAlone.
//
//   - AuthenticateFromDatabase is who is asking as the database has it now, the one way a request
//     that needs an administrator learns whether it has one (D893 §2). Enforced by
//     TestAuthenticateFromDatabase_SeesAnOutsideWriteAtOnce.
//
//   - A session a device code activated carries the device scope: the role without administering
//     and without changing the account's security (CanManageAccount); a password sign-in carries the
//     whole role, wherever it comes from (D292 §4, D294 §4; the security audit's A11). Enforced by
//     TestSession_ByACodeCarriesNoAdminAndNoAccountSecurityAndByAPasswordTheWholeRole.
//
//   - A principal names its session by that digest's hex (SessionKey), so no other package hashes
//     a credential to tell sessions apart. Enforced by
//     TestAuthenticate_NamesTheSessionWithoutItsCredential.
//
//   - Only the setup code creates the first admin, and only once. It is twelve safe32 characters,
//     written and read as a device code is (D223 §2). Enforced by
//     TestSetup_TheCodeFromTheLogCreatesTheFirstAdminOnce and
//     TestSetup_ACodeAnEarlierReleaseStoredInAnotherAlphabetIsReplaced.
//
//   - The setup code also lets through a restore onto a new server (file-picker.md §9.4), only while
//     no account exists: CheckSetupCode counts wrong codes in a limiter of its own, under one key,
//     and WithNoAccount runs the order's writing under the lock CompleteSetup takes, so an admin made
//     after the check refuses the order. Enforced by
//     TestSetup_CheckSetupCodeIsLimitedOnItsOwnAndEndsWithTheFirstAccount and
//     TestSetup_WithNoAccountRefusesOnceAnAccountExists.
//
//   - An account is set up in full by the admin, or made from an invitation: 256 bits, for
//     registrationInvitationLifeDays (seven to start), once, under a role and with the admin's
//     note, which the account keeps; its person fills in their own name and password, and a name
//     already taken spends nothing. A withdrawn invitation, or one into a role since deleted,
//     admits no one (D246 §2). Enforced by
//     TestInvitation_MakesTheAccountItsPersonFillsInOnceAndSignsTheDeviceIn and
//     TestInvitation_AWithdrawnOneAndOneOfADeletedRoleAdmitNoOne.
//
//   - A link that no longer works is answered naming no one. The link an invitation was used by is
//     told apart as used (ErrLinkUsed), so its person, who kept it, is sent to sign in, for as long
//     as the invitation names its account; an unknown, withdrawn or expired link is answered alike.
//     Enforced by TestKindOfLink_SaysTheLinkAnInvitationWasUsedByWasUsedAndNoOtherDeadLink.
//
//   - A registration link sets its person's password, once; for a person with no password yet,
//     every link sent works until one is used, which ends the others (D318), for
//     registrationInvitationLifeDays; the old password works until the new one is set (D218 §5).
//     Enforced by TestIssueRegistrationInvitation_LastsAsLongAsTheSettingSays and
//     TestRegistration_EveryLinkWorksUntilOneIsUsedAndTheOldPasswordUntilANewOneIsSet.
//
//   - A registered person's registration link is a reset link (D466): one at a time, a new one
//     cancelling the outstanding one in the same write; it lives passwordResetLinkLifeMinutes (an
//     hour to start); their page is told until when one is outstanding, never the link; cancelling
//     it leaves their password and sessions. Enforced by
//     TestResetLink_ANewOneCancelsTheOutstandingOne, TestResetLink_LastsAsLongAsItsOwnSettingSays,
//     TestResetLink_IsOutstandingUntilUsedOrCancelled and
//     TestCancelResetLink_EndsItLeavingThePasswordAndSessions.
//
//   - A device is activated by a code it asks for and shows: eight safe32 characters, the same each
//     time it asks while no one has entered it, for ten minutes; a person signed in enters it, read
//     as safe32 reads it, for themselves or, an admin, for someone else, and both devices then show a
//     check code; only that person's "they match" activates the device, signed in as the person,
//     resuming the device it was before when it is theirs; a wrong code counts against the person's
//     failed sign-ins; pairings are kept in memory, a new one refused, never an old one dropped, past pairingsAtMost
//     waiting, pairingCodesPerNetworkMost not yet entered from one network or
//     pairingCodesPerSiteMost from one site (D288). Enforced
//     by discovery/safe32code's TestDeviceCode_IsSafe32AndReadsWhatAPersonTypes,
//     TestPairing_ADeviceKeepsItsCodeUntilEnteredAndThenShowsThePersonsCheckCode,
//     TestPairing_OnlyTheMatchSignsTheDeviceInAndItsSessionIsTakenOnce,
//     TestPairing_NoMatchTenMinutesOrSomeoneElsesAnswerActivatesNothing,
//     TestPairing_WrongCodesCountAgainstThePersonEnteringThem,
//     TestPairing_ADeviceSignedInBeforeResumesItselfAndANewOneNeedsAName and
//     TestPairing_ANewCodeIsRefusedPastTheCapsAndNoWaitingOneIsPushedOut.
//
//   - A sign-in at the discovery's loader is handed off: signed in as any sign-in is, with its
//     limits, its session kept in memory and only a code answered, which the client origin takes the
//     session by once, within a minute; an untaken session then ends; while it is live, the code's
//     key proves offers for the person the realm names (D308 §4). Enforced by
//     TestHandOff_TheSessionIsTakenByItsCodeOnce,
//     TestHandOff_ACodeNotTakenInItsMinuteEndsWithItsSession and
//     TestHandOffOfferKeys_AreTheLiveCodesOfThePersonTheRealmNames.
//
//   - A person's away-from-home key is the version 2 (proof.PersonKey), salted by the core's key
//     salt (SetKeySalt) and made from their password whenever the core sees it, linked to a discovery
//     or not: the first admin made, each sign-in that finds none, each password set, an invitation
//     redeemed; making it deletes their version-1 key. A sign-in from away is taken under the
//     version 2, else the version 1 the core kept, and answered under the one it matched; a wrong
//     one is the one refusal, under the person's limit (D297 §2, §3; D527 §2.2). Enforced by
//     TestPersonKey_IsMadeFromThePasswordWheneverTheCoreSeesItLinkedOrNot,
//     TestTakeRealmSignIn_TakesTheOldKeyUntilThePasswordIsSeenAndThenTheNew,
//     TestTakeRealmSignIn_TakesARightProofAndHoldsAGuesserToThePersonsLimit and
//     TestRealmKey_IsMadeWheneverAPasswordIsSet.
//
//   - A code the core did not issue is claimed from the paid service: its check code is made of the
//     device's key, a match keeps the device-scoped session as a hand-off under the code's person and
//     passes its code on to be sealed to that key, and no match ends the code there (D293 §2).
//     The person is shown the device's platform and how long ago it asked, the outcome names the
//     person, a code's hand-off waits three minutes, a claim the service refuses as one too many is
//     the person's too many codes, and each activation is told for the core's log; the device scope
//     leaves out editing metadata too (the device code audit, 2026-10-20). Enforced by
//     TestPairing_AServiceCodeChecksByTheDevicesKeyAndHandsTheSessionOff,
//     TestPairing_AServiceCodeNotMatchedEndsThereAndAnUnknownOneIsNone and
//     TestPairing_AServiceCodesHandOffWaitsThreeMinutesAndTooManyClaimsSlowThePerson.
//
//   - A typed service code's check code is committed: the core claims with a fresh nonce of its own,
//     waits at most deviceCodeRevealWaitSeconds for the device's, refuses one that breaks the
//     device's commitment, and makes the check code of the key and both. A scanned one is claimed
//     with no nonce, has no check code, and activates only the key its QR code's hash names (D321).
//     Enforced by
//     TestPairing_ATypedServiceCodeWaitsForTheDevicesNonceAndRefusesOneThatBreaksItsCommitment and
//     TestPairing_AScannedCodeActivatesOnlyTheKeyItsHashNamesWithNoCheckCode.
//
//   - A sign-in, or a device activated by its code, resumes the device the client remembers only when
//     it is the same person's and the client proves it was that device, by the device secret its
//     latest sign-in gave (never a session token, the third audit's A8); else it is a new device; a
//     registration invitation is not held back by the failed-sign-in limit and clears the person
//     from it (D221; the second audit's K1).
//     Enforced by TestDevices_ASignInResumesTheDeviceTheClientRemembersWhenItIsTheSamePersons,
//     TestDevices_ADeviceIsResumedOnlyByAClientThatProvesItWasIt,
//     TestPairing_ADeviceSignedInBeforeResumesItselfAndANewOneNeedsAName and
//     TestRegistration_ALinkIsNotHeldBackByTheLimitAndMakingOneClearsThePerson.
//
//   - A session that no longer works says why: ended, lapsed, or none, so a client can tell the
//     person (cut-a §5.2). Enforced by TestAuthenticate_SaysASessionWasEndedRatherThanUnknown.
//
//   - Names are unique without regard to the case of their ASCII letters, and nothing is keyed by
//     them. Enforced by TestRenameUser_KeepsNamesUnique.
//
//   - A name made or changed, by the admin, an invitation, a rename or an operator's reset, holds
//     ASCII letters, digits, '-', '_' and '.' alone; a name kept from before is never checked
//     (D738 §1). Enforced by TestNames_ANewNameHoldsOnlyLettersDigitsAndThreeSymbols.
//
//   - A rename beyond the case of a name's letters leaves no away-from-home key proving the old
//     name: renaming themselves, the admin gives their password and the key is made from the new
//     name; renaming someone else deletes theirs and says so (D738 §2). Enforced by
//     TestRenameUser_OfThemselvesMakesTheirKeyFromTheNewName and
//     TestRenameUser_OfSomeoneElseDropsTheirKeyUnlessOnlyTheCaseChanges.
//
//   - A refused realm sign-in says whether its name found no one or its proof held under none of
//     the person's keys, by ids alone (D738 §3). Enforced by
//     TestTakeRealmSignIn_ARefusalSaysWhichCaseByIdsAlone.
//
//   - Changing a password needs the current one and ends every other session of the person's; a
//     new password set by a registration link ends every session (D218 §6 as amended 2026-10-13); a
//     wrong current one is ErrWrongPassword, not a failed sign-in's ErrBadCredentials. Enforced by
//     TestChangePassword_NeedsTheCurrentOne and TestPassword_ANewPasswordEndsTheOtherSessions.
//
//   - A person's devices are listed, and only they, or an admin, change one, by its name, its
//     sound offset (D493); a removed device's
//     sessions end, and what another package keeps at its scope goes with it, its sound's range
//     (D336 §2) among them, and signing out elsewhere ends every session but the asking one and
//     keeps the devices listed (D218 §4, §5). Enforced by
//     TestDevices_AreListedAndARemovedOneIsSignedOutAtItsNextRequest,
//     TestDevices_ARemovedDevicesRangeGoesWithIt (internal/core/api),
//     TestSetSoundOffset_IsKeptOnTheDeviceAndOnlyItsOwnerSetsIt and
//     TestSignOutElsewhere_EndsEverySessionButTheAskingOneAndKeepsTheDevicesListed.
//
//   - Every change that ends a person's live sessions tells the sessions-ended topic which, by their
//     keys and never their tokens, once it is committed and outside any lock: a removed device, a
//     sign-out, signing out elsewhere, a changed password, a registration link's new password, a
//     reset of the admin and a removed person (D621 §1, §2). Every device of the person's left
//     with no live session is named with them, removed or still listed, and the device that asked
//     never (D879). This package alone publishes it (§4). Enforced by
//     TestRemoveDevice_PublishesTheSessionsEndedAfterTheirCommit,
//     TestSessionsEnded_EveryWayASessionEndsTellsTheSessionsItEnded,
//     TestSessionsEnded_ADeviceRemovedIsToldWithNoSessionLeftAndTheKeptOneIsNeverNamed,
//     TestSessionsEnded_ANewPasswordFromALinkOrAResetNamesEveryDevice and
//     TestSessionsEnded_ARemovedPersonsSessionsAreToldAndAnEndedOneIsNot; the one publisher by
//     TestArch_EachEventTopicHasOnePublisher.
//
//   - An admin removes a person, never themselves (so an admin remains), deleting what was theirs
//     (D305 §1): their watching, positions and preferences, their credentials, live or ended, with
//     what names them, their devices and their away-from-home keys; who set what everyone shares is
//     forgotten, and their row stays only as a nameless tombstone, whose name is free (S40).
//     Enforced by TestRemoveUser_EndsTheirAccessDeletesTheirOwnRowsAndFreesTheName,
//     TestRemoveUser_LeavesNothingOfTheirsButANamelessRow, and the API's
//     TestPeople_ARemovedPersonsSettingsStayAndWhoSetThemIsForgotten.
//
//   - A credential that ended, revoked or expired, is deleted endedCredentialsKeptDays after,
//     with what names it, by a daily sweep (D304 §6).
//     TestPurgeEndedCredentials_DeletesThoseEndedPastTheirKeeping.
//
//   - argon2id takes at most 500 ms on devnas: BenchmarkHashPassword_DefaultParameters, run there
//     (verification queue VQ1).
//
//   - Its opinions — argon2id's costs, the failure limit and window, idle expiry — are settings
//     read when used; a missing one is healed with its starting value, written to the database, not
//     held in code (D200, D202). Enforced by TestSignIn_HealsAMissingSettingWithItsStartingValue.
//
//   - A session unused for the idle expiry ends. Enforced by
//     TestAuthenticate_EndsASessionUnusedForTheIdleExpiry.
//
//   - A session ends a year after its sign-in however much it is used (D861 §2), and its device
//     locator with it: one rule, isSessionAlive, decides for Authenticate and the locators alike.
//     Enforced by TestAuthenticate_EndsASessionAYearAfterItsSignInHoweverMuchItIsUsed and
//     TestLiveLocators_EndWithASessionsYear.
//
//   - What a discovery finds the core by is kept as hashes, never as a secret: a link's locate hash,
//     salted with its origin (D776 §4, §12), and a session's locator's hash; a link's root key, by
//     which the core proves itself to the link's holder, is derived only from its sealed link
//     (LinkRoot); a used invitation or registration link becomes its person's own link, revoking the
//     last, and ends when the person is removed or the admin revokes it, which signs no one out
//     (discovery-core.md K7). TestLinkRoot_IsTheLiveLinksRootByItsLocateHash,
//     TestLiveLinks_AreEveryLiveLinksHashAndAUsedInvitationLeadsItsPersonBack,
//     TestRegister_ARegistrationLinkBecomesItsPersonsOwnLinkAndRevokesTheLast,
//     TestRevokeOwnLink_EndsTheLinkAndTellsTheDiscoveryLeavingThePersonSignedIn.
//
//   - One wrong secret for a link makes its address, an IPv4 address or an IPv6 /64, wait LinkWait,
//     in which its caller answers every request for a link from it as wrong, unread; nothing is
//     limited per core, and AtTheCore is the core's count over LinkFailureWindow for the Network page
//     (D778 §1, §2). TestLinkFailures_OneWrongSecretMakesItsAddressWaitFiveSeconds and
//     TestLinkFailures_TheCoreCountsTheHoursWrongSecretsAndLimitsNothingByThem.
//
//   - A link's secret is kept only sealed in its grant (secrets.Store.SealBound), so its person is
//     shown their own link again; it never rests as itself, and a link that no longer opens is
//     shown as none. TestOwnLink_IsShownBackFromItsSealedSecretAndNeverKeptPlain. An invitation's
//     live link is shown again to the admin the same way until it is used, withdrawn or ended,
//     registrationInvitationLifeDays (seven to start); using or withdrawing it forgets its
//     sealed secret in the same write (D267 §5, as the owner chose for invitations,
//     2026-10-28). TestInvitation_ItsLiveLinkIsShownAgainUntilUsed and
//     TestInvitation_AWithdrawnOrEndedLinkIsNoLongerShown.
//
//   - Each session has one device locator, a fresh one on each visit, which ends with the session;
//     a visit renews the person's own link. TestLiveLocators_EachSessionHasOneFreshOnEachVisitEndingWithTheSession,
//     TestFreshLocator_RenewsThePersonsOwnLink.
//
//   - An offer's key is its live session's hash, by its locator; a link has none, its offer proven
//     under its root key, which the core finds by its locate hash while the link lives (D776 §11,
//     §12); an ended one has neither. TestOfferKey_IsALiveSessionsHashByItsLocatorAndNoLinksKey,
//     TestLinkRoot_IsTheLiveLinksRootByItsLocateHash.
//
//   - Every credential is checked for what it is, never for being there: a session, an invitation
//     link, a paired device's secret and a hand-off's code each refuse one empty, well formed but
//     no one's, one character off a live one, or of another kind the service issues.
//     TestCredentials_EachCheckRefusesAWrongOneOfItsShapeAndEveryOtherKind.
//
//   - A guest receiver's grant (D465 §2) is kept only as its hash, traded once within a minute, a
//     sending device keeping few waiting; its session carries no capability, manages no account and
//     sends no grant; its device is never listed among its person's, and is removed with its session.
//     TestGuestGrant_IsTradedOnceForAGuestReceiversSession,
//     TestGuestGrant_ExpiresAfterAMinuteAndASenderKeepsFewWaiting,
//     TestGuestGrant_TheGuestReceiversSessionCarriesNoCapabilityAndSendsNoGrant and
//     TestGuestGrant_AGuestReceiverIsUnlistedAndRemovedWithItsSession.
//
//   - A device's code answered by casting (D469 §1) signs the device in as a guest receiver of the
//     answering device's person, once, and only for a code they scanned for themselves (D321): a
//     typed code's check code must match first (D288 §3), so it is Claim's alone.
//     TestCastToPairing_SignsTheDeviceInAsAGuestReceiverOfTheSender and
//     TestCastToPairing_RefusesATypedCodeWhoseCheckCodeIsClaims.
//
//   - A waiting guest grant proves its Cast device's first offers (proof.GuestGrantOfferKey) under
//     the locator of the session that asked for it alone, and no longer once traded or expired.
//     TestGuestGrant_ItsOfferKeyHoldsUnderItsSendersLocatorWhileItWaits.
//
//   - A grant a Watch Together guest by link asks for (D518 §1) is bound to their membership, not to
//     a person or a device: traded once within a minute, a membership keeping few waiting, it signs
//     nothing in but answers the membership, and its offer key holds for that membership alone while
//     it waits. TestGuestGrant_AWatchTogetherGuestsIsBoundToTheirMembershipAndSignsNothingIn and
//     TestGuestGrant_AWatchTogetherGuestsExpiresAfterAMinuteAndTheyKeepFewWaiting.
//
//   - An AirPlay grant (D473) is kept only as its hash, in memory, stands for one playback of one
//     file its session holds, for AirPlayGrantLife, 24 hours, and is revoked by its sending session
//     alone, and ends with that session (signed out, a new password, its device revoked); a guest
//     receiver's session gets none. Its sender's address is always served (D474); it is bound to
//     the first other IPv4 address and the first other IPv6 address's /64 that present it, and any
//     further address is refused as an unknown grant.
//     TestAirPlayGrant_StandsForItsPlaybackForADayThenExpires,
//     TestAirPlayGrant_IsRevokedByItsSenderAlone, TestAirPlayGrant_EndsWithItsSendersSession,
//     TestAirPlayGrant_EndsWhenItsSendersDeviceIsRevoked, TestAirPlayGrant_RefusesAGuestReceiver,
//     TestAirPlayGrant_IsBoundToTheFirstIPv4AddressThatPresentsIt,
//     TestAirPlayGrant_IsBoundToTheFirstIPv6AddresssSlash64 and
//     TestAirPlayGrant_ServesItsSendersAddressAndBindsTheFirstOther. A Watch Together guest's grant
//     (D519 §1) is the same but for whom it stands for: their membership's playback, held as their
//     page holds it, the credential the hub keeps for it naming the membership; no person's session
//     ends or revokes it, the guest's page revokes it by its viewer key, and the API refuses it once
//     the membership no longer admits that credential.
//     TestAirPlayGrant_AWatchTogetherGuestsStandsForTheirMembershipsPlayback and
//     TestAirPlayGrant_NoneIsMadeForNoMembership.
//
//   - A restore ends every sign-in its backup kept, in one write; a node's and a relay's grants, a
//     person's own link and an invitation stay, and every grant kind the schema allows is ruled on
//     (file-picker.md §10, D890 §1). Enforced by
//     TestEndSignInsAfterRestore_EndsTheSignInsAndKeepsOwnLinksInvitationsNodesAndRelays.
//
// # Read before changing
//
//   - D217 §8: a device is created at sign-in.
//
//   - D125: access is role-based with two roles; a Watch Together guest is not a principal.
//
//   - D154: one grant table, opaque and revocable.
//
//   - D218: accounts by one-time link; a device by a short code. D221: a device keeps its identity.
//
//   - D466: a registered person's reset link, one at a time, for its own setting's time.
//
//   - D738: what a new name may hold, and what a rename does to the away-from-home key.
//
//   - D168: entitlement is resolved at the point of use, never pushed.
//
//   - D194 §2: argon2id with RFC 9106's second parameters; re-hash on login; rate-limit failures.
//
//   - D861 §1–2: argon2id's floor, which the settings keep; a session's year.
//
//   - docs/contributors/design/plans/auth.md.
//
//   - A principal's reach, the libraries it may browse and play, is its role's, held in memory and
//     read again at each change (D891 §2), so a library given or taken back counts from the next
//     request; a role that
//     administers reaches every library, and a reach never read reaches none (D243 §4).
//     TestReach_FailsClosedAndIsWhatTheRoleLists,
//     TestAuthenticate_ReadsTheRolesLibrariesAtEachRequest.
//
//   - A built-in role keeps its name and capabilities and is never deleted; a role's capabilities
//     come from the closed set (Capabilities); a role someone holds is not deleted.
//     TestRoles_RefuseWhatARoleCannotBe, TestRoles_AnInviteeReachesOnlyTheirRolesLibraries.
//
// # Where to change
//
//   - principals.go: what Authenticate answers from, held in memory, and write, the one way the
//     service writes (D891 §2).
//   - reach.go: a principal's reach. roles.go: the roles, their capabilities and libraries, and a
//     person's role.
//   - password.go: argon2id, PHC strings and hash slots, a twin in orpheum-connect; hashing.go: the
//     service's hashing in its slots. policy.go: the settings auth reads. limiter.go: the
//     failure counts; call_limiter.go: a caller's requests counted in them.
//   - auth.go: users, sign-in, sessions on the grant table. setup.go: the setup code and the first
//     admin. accounts.go: accounts, registration invitations and changing a password (D218).
//     pairing.go: a device activated by its code and a check code (D288); devicecodes.go: one the paid
//     service issued (D293 §2). devices.go: a person's
//     devices. locators.go: links' hashes, own links and device locators (discovery-core.md K7). A code's safe32 is
//     discovery/safe32code's, which a discovery's claim code shares.
package auth
