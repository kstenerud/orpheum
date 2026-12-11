// SPDX-License-Identifier: AGPL-3.0-or-later

// Package events is the one way the core tells listeners that something happened (D621): a typed
// topic per fact (Topic, its value a struct in topics.go), all of them held by one Bus made at
// assembly. A publisher tells a topic in one line, and the listeners are wired in one place,
// internal/core/assembly, where a reader searches for them. It is for notices alone: an ask (a hook
// whose answer the caller uses), a wake of a sweep, and anything that runs inside a write stay what
// they are (§5). Playback's bus is the database, and stays it (D81, D165, D231).
//
// # Invariants
//
//   - Delivery is synchronous: every listener has been told before Publish returns, so a test on a
//     held clock stays deterministic (D621 §2). TestTopic_TellsEveryListenerBeforePublishReturns.
//     The publisher publishes after its commit and outside its own lock: review, and for sessions
//     ended TestRemoveDevice_PublishesTheSessionsEndedAfterTheirCommit in internal/core/auth; for a
//     cast ended TestCastEnded_AListenerEndingAnotherCastHasItsEndToldAfterTheOneUnderWay in
//     internal/core/together.
//   - Listeners subscribe at assembly alone: a Subscribe after Seal adds nothing and returns
//     ErrSealed (§3). TestTopic_ASubscribeAfterSealIsRefused.
//   - A listener that publishes, to its own topic or another, has its value queued and told after the
//     one under way, never nested within it (§6). TestTopic_APublishFromAListenerIsToldAfterNotWithin.
//   - No listener depends on the order listeners are told in: InReverseOrder tells them backwards,
//     and a test tells them in both orders (§6). TestTopic_EveryListenerIsToldInEitherOrder.
//   - A listener that panics is its own failure: it is logged, with its stack (guard.Call), through
//     the logger the bus was made with, and the others are told all the same (§6).
//     TestTopic_APanickingListenerDoesNotStopTheOthers.
//   - A topic with no listener, and a nil topic (a service made without a bus), is legal and tells no
//     one. TestTopic_ATopicWithNoListenerAndANilTopicTellNoOne.
//   - One package publishes each topic (§4): sessions ended, internal/core/auth; a cast ended,
//     internal/core/together. TestArch_EachEventTopicHasOnePublisher in internal/archtest, for each
//     topic its publishers list names.
//   - A topic's value carries no secret (§1): a session is named by its key, the hash its grant row
//     keeps, never its token. Review.
//
// # Read before changing
//
//   - D621: one way to tell listeners inside the server, and what it does not replace.
//   - docs/contributors/design/research/event-bus-and-integrations-2026-12-05.md, part 1: the faults
//     it was made to fix, and where a bus would be worse.
//
// # Where to change
//
//   - topics.go: each topic's value. A new topic is a value there and a field of Bus in events.go,
//     made in New.
//   - events.go: the bus, a topic, and its delivery.
package events
