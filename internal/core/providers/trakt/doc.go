// SPDX-License-Identifier: AGPL-3.0-or-later

// Package trakt is a person's own link to their Trakt account (D610; plans/trakt.md, stage a):
// Trakt's device-code sign-in, the link's tokens kept sealed, refreshed before they expire and
// revoked on unlink. Stage a sends Trakt nothing a person watched; it reads only the account's name.
//
// # Invariants
//
//   - Every request carries trakt-api-version 2, Orpheum's client id as trakt-api-key, and the
//     outbound client's User-Agent; the app has no client secret, so none is sent.
//     TestClient_EveryRequestCarriesTraktsHeaders.
//   - A poll reads each of Trakt's answers as what it means: 200 the tokens, 400 pending, 429 slow
//     down (the interval lengthens), 404, 409, 410, 418 and 420 an ending, each shown to the person
//     as why. TestClient_PollTokenReadsEveryAnswer, TestLinks_ASlowDownLengthensTheInterval,
//     TestLinks_EachAnswerThatEndsALinkShowsWhy.
//   - A started link is polled no faster than Trakt's interval and ends at its expiry; a person has
//     at most one, held in memory alone, so none survives a restart.
//     TestLinks_AStartedLinkIsPolledAtTheIntervalUntilTraktAnswersTheTokens,
//     TestLinks_ACodeNotEnteredInTimeExpires, TestLinks_OneStartedLinkPerPersonAndCancelForgetsIt.
//   - The code's address is shown only when it is https at trakt.tv or a name under it.
//     TestLinks_AnAddressNotTraktsIsRefused, TestIsTraktAddress_IsHTTPSAtTraktTVAlone.
//   - The tokens and the device's code are secrets.Value, revealed only in this package's client
//     (D194 §5), sealed each to its own row (secrets.SealBoundValue), and never logged.
//     TestLinks_AStartedLinkIsPolledAtTheIntervalUntilTraktAnswersTheTokens (the fixture fails on
//     a token in any log line), the forbidigo rule tagged [reveal], the M1 canary test.
//   - A link is refreshed within a day of its expiry; a refresh Trakt refuses marks it needs
//     linking again, and one Trakt failed waits before the next.
//     TestClient_RefreshTradesTheRefreshTokenAndARefusedOneIsErrRefused,
//     TestLinks_ALinkIsRefreshedBeforeItExpiresAndARefusedOneNeedsLinkingAgain,
//     TestLinks_ARefreshTraktFailedWaitsBeforeTheNext.
//   - Unlink revokes at Trakt, then deletes the row whatever Trakt answered.
//     TestClient_RevokeSendsTheAccessToken,
//     TestLinks_UnlinkRevokesAtTraktThenDeletesWhateverTraktAnswered.
//   - The admin's shouldUseTrakt off keeps every link and sends Trakt nothing, a revoke included.
//     TestLinks_TraktTurnedOffKeepsLinksAndSendsNothing.
//   - Imports nothing from internal/node; only this package writes trakt_link.
//     TestArch_CoreNeverImportsNode, TestArch_EachTableHasOneWritingPackage.
//
// # Read before changing
//
//   - D610: Trakt, each person's own link.
//   - docs/contributors/design/plans/trakt.md: the stages, and what the API allows and requires.
//   - D194: secrets.
//
// # Where to change
//
//   - client.go: Trakt's requests, their headers and what each answer means. links.go: a person's
//     link, started, polled, stored, refreshed and unlinked, and the switch.
package trakt
