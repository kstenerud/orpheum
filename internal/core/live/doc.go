// SPDX-License-Identifier: AGPL-3.0-or-later

// Package live is which of a person's signed-in devices are open and connected now, on any page,
// and the casts between them (D337; plans/cast-to-device.md §3, §4, §6): each device's live
// connection (the presence socket, internal/core/api's live_socket.go) is registered here, the
// person's every connection is told when the set of their connected devices, or of those with a tab
// in front, changes, and a cast's hand-off reaches the receiver's tab in front (D338 §2), again after
// the page that held it is loaded again. A cast's control is not here: it travels through Watch
// Together's hub, a cast being a session of one (D88; internal/core/together's cast.go). Everything
// lives in memory and ends with the process; this package holds no connection.
//
// # Invariants
//
//   - A device is listed while any connection of it is open, and only to its own person. Enforced
//     by TestRegistry_ListsAPersonsConnectedDevicesToThemAlone and, through the socket,
//     TestLive_ADeviceIsListedWhileItsSocketIsOpenAndGoneAfterTheSilenceLimit in internal/core/api.
//     A sign-in of no device (one from before D217 §8, which no sign-in makes now) is refused at the
//     socket, never registered: review-only.
//   - A cast goes only to another of the asker's own devices that is connected now (D337 §1, §2);
//     each sender controls one receiver, a cast elsewhere leaving the one it controlled (D337 §6).
//     A device receiving a cast is no device's target until that cast ends, its own sender's
//     included, and the person's connections are told which devices receive (D386 §1). A device
//     that casts to the sender, directly or through the devices it casts to, is not its target: the
//     cast back would close a loop (ErrCastingHere). Enforced by
//     TestRegistry_ACastGoesOnlyToAnotherConnectedDeviceOfTheSamePerson,
//     TestRegistry_ASenderCastingElsewhereLeavesTheReceiverItControlled,
//     TestRegistry_ADeviceReceivingACastIsNoOnesTargetUntilItEnds and
//     TestRegistry_ACastBackToADeviceCastingHereIsRefused.
//   - The hand-off reaches one connection of the receiver, its tab in front, the one that came to the
//     front last; a device with none in front is refused, and the person's connections are told which
//     devices have one (D338 §2). A connection in front once none holds the cast, loaded again or come
//     to the front, is handed it again (§4: a reload comes back receiving), from where the hub says
//     the cast stands then; one for which the hub can hand nothing is handed nothing, and that is
//     warned of. Each hand names the session the cast is in now (Receive.SessionID), as the hub names
//     it (its CastIn, its HandCast): its own of one or the Watch Together session its person's part
//     is in, read after any move; the same across a connection come back and a film moved on to, so a
//     receiver tells a cast moved to another session by it (D555 §7). Its credential is the one it
//     was handed last, from the one the cast was opened with on, kept with the held cast, while the
//     cast stays in that session and the hub admits it, and new only as the cast moves to another
//     session or the hub no longer admits it (Hands): a credential new at each hand pushed the
//     receiver's out of the hub's few kept for its cast, and the Chromecast on production went black
//     and loaded its film again (the owner, 2026-12-03). Enforced by
//     TestRegistry_AReceiverIsHandedTheSessionItsCastIsIn,
//     TestRegistry_AReceiverKeepsItsCredentialWhileItsCastStaysInItsSession,
//     TestRegistry_AReceiverIsHandedANewCredentialAsItsCastMovesToAnotherSession,
//     TestRegistry_AReceiverIsHandedANewCredentialOnceTheHubNoLongerAdmitsItsOwn,
//     TestRegistry_ANewCastToTheSameReceiverIsHandedItsOwnCredential and, at the hub,
//     TestCast_CastInNamesTheSessionTheCastIsIn,
//     TestCast_HandCastKeepsTheCredentialWhileTheCastStaysInItsSession,
//     TestCast_HandCastMakesANewCredentialOnceTheKeptOneIsNoLongerAdmitted and
//     TestCast_HandCastMakesANewCredentialAsTheCastMovesToAnotherSession in internal/core/together. Enforced by
//     TestRegistry_TheTabInFrontReceives,
//     TestRegistry_AReceiverLoadedAgainIsHandedItsCastAgain,
//     TestRegistry_AReceiverNotHandedItsCastForWantOfACredentialIsWarnedOf and, through the socket,
//     TestCast_GoesOnlyToADeviceWithATabInFront in internal/core/api.
//   - A cast is a session with the receiver (D364): it plays another film, or nothing between videos,
//     only at its sender's or its receiver's asking, in the same cast, its receiver handed it again;
//     only the receiver takes it, once, asking nothing (D468 §1); and the sender's every page is
//     told the cast it sends, as a page opens before its devices, and at each change and its end
//     (plans/up-next.md). What it plays, from where, and whether it was taken are the hub's alone
//     (D555 §2): the registry keeps none of them, reading each at every hand-off (NewRegistry's handedOf, the
//     assembly's wiring of the hub's CastHandedOf).
//     Enforced by TestRegistry_ACastMovesOnToTheNextFilmAndItsReceiverIsHandedIt,
//     TestRegistry_EachFilmPlayedInACastIsHandedToItsReceiver and
//     TestRegistry_ACastIsASessionTheSenderIsToldOf.
//   - A cast's receiver with no connection keeps its cast for its next one: the registry ends none
//     for it; the hub ends a cast whose castee is silent (D555 §3), or never took it (D358 §4), each
//     by its own deadline, and its CastEnded tells the registry, which tells its sender (D621 step 2).
//     Enforced by TestRegistry_AReceiverComingBackKeepsItsCast and
//     TestRegistry_EndSilentEndsTheCastByItsIDItsSenderTold, and with a real hub and bus by
//     TestEndGoneCasts_ACastWhoseCasteeIsSilentEndsAndItsSendersPagesAreTold and
//     TestEndGoneCasts_ACastNeverAnsweredEndsAndItsSendersPagesAreTold in cmd/orpheum.
//   - A receiver whose cast is its person's part in a Watch Together session (the hub's CastPart,
//     D555 §2) is handed that part by the cast's own credential, the one membership: their host's,
//     to play it as their player (D364 §11), or their guest's, to follow it as just another follower
//     (D371 §4). Enforced by TestRegistry_AReceiverIsHandedTheSessionItsPersonHosts and
//     TestRegistry_AGuestsReceiverIsHandedTheirPartToFollow. Which part a cast takes, a guest's
//     whose membership the sending page holds among them, is the hub's, enforced through the API by
//     TestCast_AReceiverTakesTheGuestsPartTheSendingPageHolds in internal/core/api. A host who starts
//     Watch Together while they cast has one session, not two (D364 §11, D372 §8): the receiver
//     holding the cast is handed it again with their part in the new one and the film from where the
//     cast stands, to lead it.
//     Enforced by TestRegistry_StartingWatchTogetherWhileCastingHandsTheReceiverItsPart and, through
//     the API, TestCast_AHostStartingWatchTogetherWhileCastingHasTheReceiverLeadIt in internal/core/api.
//   - A cast ends only as the registry is told: by its sender or receiver (End), or as the hub ended it,
//     however it did, told by the hub's one CastEnded topic (EndsCastsToldBy, D621 step 2), the hub
//     alone weighing a Watch Together session's end, moving each cast that took a part in it to play
//     on alone, handed again (HandAgain), or ending it (D555 §2, §7). Of two ends at once, the first
//     ends it and the second finds it gone: the registry's lock orders them (End). The one end the
//     registry makes without the hub is a sender casting to another receiver, whose old cast it drops
//     itself (Cast's left). The registry keeps no session a cast took a part in. Enforced, through
//     the API, by TestCast_OfTwoStopsAtOnceTheFirstEndsItAndTheSecondFindsItGone and
//     TestCast_AGuestsCastOfTheHostsFilmEndsWithTheSession in internal/core/api and, at the hub, by
//     TestHub_EveryWayASessionEndsLeavesNoSessionAndEndsThePartsCastsEndWith in internal/core/together.
//   - Each connection signed in by a session that ended, however it ended (a removed device, D218
//     §4; a sign-out here or elsewhere; a changed password; a removed person), is told its sign-in
//     ended and its socket closes, and no connection of another session is, so its page goes to sign
//     in at once (D621). A connection is matched by its session's key, never by its token. Enforced
//     by TestRegistry_ARemovedDeviceIsToldItsSignInEnded and, through the socket,
//     TestLive_ARemovedDeviceIsToldItsSignInEnded,
//     TestLive_AChangedPasswordSignsTheOtherSessionsLiveSocketsOut,
//     TestLive_SigningOutElsewhereSignsTheOtherSessionsLiveSocketsOut,
//     TestLive_ASignOutSignsItsOwnLiveSocketOut and TestLive_ARemovedPersonsLiveSocketsAreSignedOut
//     in internal/core/api.
//   - Every connection of a person whose Watch Together part changed, by any path, is told so
//     (MessageTogether), and no other is, so each page of theirs left open reads it again rather
//     than offering what is no longer so. Enforced by
//     TestRegistry_APersonsConnectionsAreToldTheirTogetherPartChanged and, through the socket,
//     TestTogether_APersonsOpenPagesAreToldTheirPartChanged in internal/core/api.
//   - Every connection of a person one of whose devices was changed is told so
//     (MessageDevicesChanged), and no other is, so each list of devices open reads them again and
//     shows a new name at once (D752 §6). Enforced by
//     TestLive_APersonsOpenPagesAreToldTheirDevicesChanged in internal/core/api.
//   - Every connection of a person whose last thing played is hidden, or shown again, is told so
//     (MessageLastPlayedChanged), and no other is, so each page of theirs reads Home again and its
//     bar leaves it out at once (D766 §5). Enforced by
//     TestHome_HidingTheLastPlayedTellsEveryPageOfThePersonAndNoOther in internal/core/api.
//   - A guest receiver (D465 §1) is listed to no one, casts to no one, and is cast to once, by the
//     device that asked for its grant alone; EndGuests ends it once that cast has ended and its page
//     has no connection open, or GuestLeavesWithin after the end, whichever is first, so its leaving
//     and last report by its session are taken, or UnansweredAfter its sign-in if none started.
//     Enforced by TestRegistry_AGuestReceiverIsUnlisted, TestRegistry_AGuestReceiverTakesOneCastFromItsSenderAlone,
//     TestRegistry_AGuestReceiverEndsWithItsCastOrUnusedAfterUnansweredAfter,
//     TestRegistry_AGuestReceiverThatLeftEndsAtOnceAndAReplacedOneSaysGoodbye and, through the API,
//     TestGuestReceiver_IsSignedInByAGrantTradedOnceAndCastToByItsSenderAlone and
//     TestGuestReceiver_ItsLeavingAndLastReportAreTakenAfterStopCasting in internal/core/api.
//   - A guest receiver a device code made (D469 §2, §3) waits GuestByCodeWaitsAfter for its cast,
//     and its cast alone is among GuestCastsEndingIdle, ended once nothing has played in it for
//     GuestIdleAfter. Enforced by TestRegistry_AGuestReceiverByCodeWaitsLongerAndItsCastEndsIdle.
//   - GrantedGuestName names a guest receiver a traded grant made, a Google Cast device, by its name
//     as its sender's Cast menu showed it, and no other device, so its sound range is kept by that
//     name (D602 §1). Enforced by TestRegistry_GrantedGuestNameNamesAGuestReceiverAGrantMadeAlone.
//   - A guest receiver a traded grant made, not yet cast to, tells the device that sent its grant,
//     on each of that device's live connections alone, that it is ready, with the device it is and
//     its name, as a connection of it opens (D684 §1); a sender with no page connected is told nothing
//     and nothing fails. Enforced by TestRegistry_AGuestReceiverConnectingTellsItsSenderItIsReady and
//     TestRegistry_OnlyAGrantsGuestReceiverNotYetCastToIsToldReady.
//   - A cast to a guest receiver a traded grant made, a Google Cast device's, that a person stopped
//     (together's CastStopped) while the receiver's live connection is open is said to its sender's
//     pages, in the one sending message that ends it, to have been stopped with its receiver still its
//     own (StoppedWithItsReceiver, D686 §1), the page stopping its Cast session on that word alone; a
//     cast that ended any other way, or whose receiver's connection was closed, is never said so.
//     Enforced by TestRegistry_ACastStoppedWithItsGuestReceiverConnectedIsSaidSoToItsSender and
//     TestRegistry_ACastIsNotSaidStoppedWithItsReceiverWhereItEndedOtherwise.
//   - Starts no goroutine, and a Sender never blocks (the api's outbox). Review-only.
//   - Imports nothing from internal/node, never os/exec, and no database/sql. Enforced by the
//     depguard rules core-boundary and sql-only-in-store.
//
// # Read before changing
//
//   - D364: casting is a session with a device, ended only by Stop, take-back, its sender casting
//     elsewhere or the receiver gone; it revises D337, D338 and D358. D386 §1: no cast takes a
//     receiving device over. D389 §1: the end of the Watch Together session it takes a part in
//     ends it too, which D555 §7 has the hub weigh.
//   - D337: casting to one's own signed-in devices, and its §9 answers (plans/cast-to-device.md);
//     D338, the owner's changes after the first build: the tab in front receives.
//     at a film's end, the next episode as the sender would play it (plans/up-next.md).
//   - D88: a cast is Watch Together with a group of one, so control is the hub's.
//   - D465: casting to any Google Cast device, signed in as a guest receiver for one cast.
//   - D684: the core tells a guest receiver's sender that it is ready, beside the Cast session's word.
//   - D686: the core tells a sender whether a stopped cast's receiver was still its own.
//   - D469: a device's code signs it in as a guest receiver for one cast, ended idle after 30 minutes.
//   - D154: no credential in a URL; the hello carries the session token.
//   - D165: an offline device must not rewind a person, so the sender leaves its playback.
//
// # Where to change
//
//   - registry.go: the connections, the devices listed and the casts.
//   - guest.go: the guest receivers (D465, D469): who may cast to each, its waits, and its end.
//   - messages.go: what a live connection is sent and sends.
package live
