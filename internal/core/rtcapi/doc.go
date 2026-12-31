// SPDX-License-Identifier: AGPL-3.0-or-later

// Package rtcapi carries the core's HTTP API over WebRTC data channels (D273 §8): the direct path to
// a core behind carrier NAT whose client lacks IPv6. It answers a client's offer, and hands every
// request a channel carries to the core's own handler, so the API, chunks, images and subtitles have
// one implementation whichever way a request arrives.
//
// # Invariants
//
//   - One request per channel: a text head (method, path, headers), the body in binary messages,
//     an empty message ending it; the response the same way back. The handler sees the method, the
//     path and query, the headers and the body as sent, and the client's address as the request's.
//     TestChannel_ARequestReachesTheHandlerAndItsResponseComesBackWhole.
//   - A request whose head declares its body's length (Content-Length, 0 for none) is whole at its
//     last byte, its empty message not waited for, and a response whose request named EndHeader ends
//     in an End, a text message, not an empty one: Chrome before 92, a Chromecast's 90 among them,
//     neither sends nor receives an empty message (idiosyncrasies.md). A head that declares a length
//     its body does not keep is refused.
//     TestChannel_ARequestFromChrome90IsAnsweredWithoutAnEmptyMessageEitherWay.
//   - A channel closing ends its request: the handler's context ends with it, so a request whose
//     client gave it up, closing its channel, is not still worked on. There is no other cancel.
//     TestChannel_AChannelTheClientClosesEndsItsRequest.
//   - A response is sent in messages of at most MaxMessageBytes, which every browser carries, and
//     waits while its channel holds too much, so no film is held in memory.
//     TestChannel_ALargeResponseArrivesWholeInMessagesABrowserCarries.
//   - A response sends InitialCreditMessages messages of its body, then only as many more as its
//     client grants as it reads ({"credit": n} after the request), so a film asked for from its
//     first byte never sits whole in the browser. TestCredit_AResponseWaitsForTheClientsNextGrant.
//   - A channel its client holds open answerLingersAfter or longer after the core's last byte for its
//     response, handed to SCTP whole or waiting for SCTP's buffer to drain, is logged as it closes:
//     its connection, SCTP stream and label, its path, what SCTP still held then and at the end, and
//     how soon after another channel of its stream closed it opened. A playback answered and never
//     received said nothing of where its bytes stopped (staging, 2026-10-30).
//     TestChannel_AChannelHeldOpenLongAfterItsAnswerIsLoggedByItsStream,
//     TestAnswerWatch_LogsAChannelOnlyOnceItLingeredPastTheCoresLastByte,
//     TestHeld_SaysHowSoonAStreamWasUsedAgain.
//   - Each connection that connected logs one line as it ends, "rtc connection ended" (event connectionEnded),
//     and no other: read before pion drops its SCTP association: its connection, path, why it ended (the
//     browser closed it, ICE failed as the browser stopped answering, or the core closed it, stopped or
//     turned it away), how long it lived since it connected, how many requests it carried,
//     and SCTP's bytes sent and received, congestion window, smoothed round trip, receiver window and
//     packet size at the end (D397); and its T3 timeouts and fast-retransmitted chunks, which pion
//     keeps unexported, counted from the lines its SCTP log is handed through each connection's own
//     loggers (D737 §3). TestEnded_AConnectionLogsItsSCTPFiguresAsItEnds,
//     TestEnded_AConnectionTheCoreClosesAsItStopsSaysSo, TestSCTPCounts_CountALossyLinksTimeoutsAndRetransmits.
//   - Every line of a connection carries its number as connectionId and whether a request of it was
//     signed in as isSignedIn, and, once one was (NoteClient), its userId and deviceId.
//     TestHeld_AConnectionIsNamedByItsFirstSignedInRequest,
//     TestEnded_AConnectionLogsItsSCTPFiguresAsItEnds.
//   - What a connected connection sends goes through the pacer, every socket ICE opens and the LAN
//     port's under its mux: to the client's end at most twice its window a smoothed round trip, never
//     above 300 Mb/s, in bursts of at most 16 KiB, so Chrome's 64 KiB socket buffer is not overrun.
//     A relayed connection's sends to its TURN server, STUN and ICE's checks are not paced. The
//     kernel paces UDP only under fq, so this is not internal/platform/pacing's job (D397).
//     TestPacer_PacesWhatAConnectionSends, TestPacer_HoldsAFollowedAddressToItsRateAndBurst,
//     TestPaceRate_IsTwiceTheWindowARoundTripUnderTheCeiling, TestPacer_LetsAnUnfollowedAddressGoAtOnce.
//   - A request's context carries its connection as a pacing.Paceable: a pace its handler asks
//     (pacing.Pace, a film's download while its person's voice is live) holds what the pacer sends to
//     the client's end to that rate, a tenth more for the packets' framing, below its window's, until
//     a request sets it back; a relayed connection, which the pacer does not follow, is left as it is
//     (D736). TestPacer_HoldsAConnectionToThePaceItsRequestAsks.
//   - A response's channel waits only past 8 MiB buffered, down to 4 MiB, so the client's whole
//     credit can be in flight (D397). TestBuffered_LetsTheClientsWholeCreditBeInFlight.
//   - A connection's responses hand SCTP their bodies one message at a time, in turns between its
//     channels, in messages of at most a congestion window, while what SCTP holds for the whole
//     connection stays within twice its window; a response whose channel closed hands it nothing more.
//     A browser negotiates no message interleaving, so a request waits behind every byte handed
//     before it: a given-up response leaves the connection within seconds, not after the client's
//     whole credit (D737 §3). TestChannel_AGivenUpResponseLeavesTheConnectionWithinSeconds.
//   - A client's video m-line, which it offers so Chrome grows its socket buffer from 64 KiB, is
//     answered sendonly with VP8 alone, naming no source, and the core sends nothing on it (D397).
//     TestVideo_AClientsVideoLineIsAnsweredAndNothingSentOnIt.
//   - Requests on their own channels are answered at once, none waiting for another.
//     TestChannel_RequestsOnTheirOwnChannelsAreAnsweredAtOnce.
//   - A head that is not one, a body over MaxRequestBodyBytes, or a path naming another host is
//     refused. TestChannel_AHeadThatIsNotOneIsRefused.
//   - A request asking to become a WebSocket is handed to its handler with a MessageConn in its
//     context (MessageConnFrom); once accepted, a text message each way is one message and the core's
//     binary message its close, with the WebSocket's code. internal/core/api's
//     TestRTCOffer_AWatchTogetherDeviceConnectsOverADataChannel.
//   - With the STUN servers it is given (UseICEServers: the core's own, never its discovery's, the
//     Plex-chain review's L3), an answer carries the public address the core's NAT gives it.
//     TestUseICEServers_TheAnswerCarriesThePublicAddressSTUNFound.
//   - A relay among those servers is asked for an address only for an offer that carries a relayed
//     candidate (D559 §2). TestAnswer_AsksARelayOnlyForAnOfferThatCarriesARelayedCandidate.
//   - Such an offer, while the core holds no TURN server or only credentials within
//     relayCredentialFreshFor of their expiry (the username says when, relaycred's form), has the
//     core ask for a fresh one at once (AskForRelayCredentialWith), not waiting on the answer: the
//     offer is answered with what the core holds (hosted-relay.md, finding 3). A fresh credential, or
//     an offer with no relayed candidate, asks nothing.
//     TestAnswer_AnOfferThroughARelayAsksForARelayCredentialOnlyWhenTheCoreHoldsNoneFresh.
//   - An answer through a relay waits for the core's relayed candidate relayWait at most (a STUN
//     server's wait, two seconds), then goes with the candidates the core has; it fails with none,
//     then or when gathering ends first.
//     A relay that gave no relayed candidate in that time is marked failed: logged and reported once
//     (ReportRelayFailuresWith) and left out of every answer until the discovery says it announced
//     itself after the failure, or, when the discovery says nothing of it, relayLeftOutFor after
//     (D567 §3). A relay is judged only when it was asked, and one that gave a relayed candidate never.
//     TestAnswer_AnUnansweringRelayHoldsTheAnswerTwoSecondsThenIsLeftOut,
//     TestAnswer_ThroughAnUnansweringRelayWithNoCandidateAtAllFails,
//     TestAnswer_AFailedRelayIsTakenBackByANewerAnnouncementOnly,
//     TestAnswer_AFailedRelayIsTakenBackAfterFiveMinutesWhenTheDiscoverySaysNothing,
//     TestRelayName_IsATURNURLsHost.
//   - Each connection's path (direct, punched or relayed, by family; hairpinned; or failed) is counted
//     and logged, told by the core's end of its selected pair (D274 §3); the log names both ends by
//     type and address. TestAnswer_CountsThePathEachConnectionTook, TestPathOf_IsToldByTheCoresEndOfThePair,
//     TestRecordPath_NamesBothEndsOfThePairByTypeAndAddress. A connection that failed, or did not connect
//     within its bound, is logged at warn on its own line (event clientConnectionFailed), with why no
//     pair went without a relay, what the client offered and each candidate and pair it tried.
//     TestRecordPath_AFailedConnectionWarnsOnItsOwnLineWhyItWasNotDirect,
//     TestEnded_AConnectionThatDidNotConnectInTimeWarnsItFailed.
//   - A punched IPv4 pair whose two ends are one address is hairpinned, out to the NAT both share and
//     back, and logged as a warning; it stands as HairpinWarning, with where the core takes WebRTC at
//     home, until a direct connection from a home network, or for HairpinWarningLasts after the last
//     (D354). TestHairpinWarning_StandsUntilADirectConnectionFromTheHouse,
//     TestHairpinWarning_LapsesAWeekAfterTheLastHairpin.
//   - A connection a discovery's offer made is told to its answerer as proven at home (AnswerRelayed's
//     onProvenAtHome), and a request over any connection is marked from home (IsDirectlyFromHome),
//     only when its selected pair is direct, the core's end a host candidate, and the client's end in
//     the home rule (SetHome: internal/core/home's, the one api judges a direct request by, D452 §1) or
//     the core's own public IPv6 networks, its host and STUN-found candidates' /64s
//     (D297 §6); a relayed, punched or hairpinned one, or a direct one from anywhere else, never is
//     (D356 §1, D354 §4, D439). It is one judgement, provenAtHome's, which api reads and does not make
//     (D439 §2); a request's is made on the pair and the home rule as it finds them. The own networks
//     the last connection to connect found are kept (OwnIPv6Networks), which the home rule counts for
//     a direct request too (D452 §2).
//     TestProvenAtHome_ADirectPairIsJudgedByTheSharedRule,
//     TestOwnIPv6Networks_AreThePublicIPv6CandidatesOfTheCoresOwnEnd,
//     TestProvenAtHome_ADirectConnectionFromTheHouseProvesItself,
//     TestProvenAtHome_ARelayedPunchedOrHairpinnedConnectionProvesNothing,
//     TestAnswerRelayed_TellsAConnectionProvenAtHome, TestIsDirectlyFromHome_OnlyADirectPairFromTheHouseIs.
//   - A core taking WebRTC at home gathers its host candidates on one UDP port and answers with the
//     house's address at it, so a device in the house reaches it directly (D300 §1); its host
//     candidates there are one address of each family, the house's in place of its own IPv4 one, for
//     pion's mux gives every candidate of a family one socket (D441).
//     TestListenLAN_AnswersWithTheHousesAddressAtItsPort,
//     TestListenAddressPerFamily_IsOneOfEachFamilyNeitherLoopbackNorLinkLocal.
//   - A new address at home is offered from the next offer on, on the same socket (D452 §3).
//     TestListenLAN_ANewAddressAtHomeIsOfferedFromTheNextOffer.
//   - A connection's SCTP waits at most sctpResendCeiling (3 s, Chrome's own ceiling, libwebrtc's
//     dcsctp_transport.cc kMaxTimerBackoffDuration) before resending what its client has not
//     acknowledged, and its send window is never narrower than sctpLeastWindowBytes (four packets,
//     dcsctp's cwnd_mtus_min), so on a link that loses most full-size packets the core is not quiet
//     past the page's silentAtMostMs (40 s): pion's own ceiling is 60 s, and its window one packet
//     after a resend timeout (the owner's train, 2026-11-13; idiosyncrasies.md).
//     TestSettings_AResponseOverALossyLinkArrivesBeforeThePageGivesUp, over pion's virtual network,
//     TestSettings_PionsOwnGoQuietOverALossyLinkPastThePagesLimit showing the loss it answers.
//   - Only an offer is answered, and none past the most connections the core holds at once:
//     DefaultMaxConnections until SetMaxConnections names another (the config's
//     webrtc.max_connections, D348). TestAnswer_RefusesWhatIsNotAnOfferAndPastTheLimit,
//     TestSetMaxConnections_RefusesAnOfferPastTheConfiguredLimit.
//   - A re-offer of a connection the core holds, named by its DTLS fingerprint, its SDP session id,
//     the way it came and its page's origin, and naming new ICE credentials, restarts that
//     connection's ICE instead of making another, its channels and requests carrying on; it counts
//     against no limit, and one that fails leaves the connection as it was; an offer naming the ICE
//     credentials it has makes a connection of its own.
//     TestRestart_AReOfferRestartsItsConnectionsICEAndItsRequestsCarryOn.
//   - An offer a discovery passed on is checked by the core before any connection is made: one
//     sha-256 fingerprint, at most MaxRelayedCandidates candidates, mDNS ones dropped and so is every
//     one naming an address that is private, loopback, link-local or in the core's own networks; its
//     connection checks no such address but one in the house's networks that a check reached the core
//     from (the security audit's A2, D300 §2). TestRelayed_AnswersAHomeAddressOnlyAsTheSourceOfItsOwnCheck,
//     TestCheckRelayedOffer_TakesOneSHA256FingerprintAndAFewCandidates,
//     TestIsFromOutside_RefusesEveryAddressOfTheCoresOwnNetworks,
//     TestAnswerRelayed_ConnectsNoClientOnTheCoresOwnNetwork. A development build alone lifts the
//     address check (AcceptAnyRelayedAddress), for browser tests on one machine; a release never
//     does. TestServer_ARelayedConnectionChecksTheCoresOwnNetworksOnlyWhenTold and
//     TestRelaxForDevelopment_ChangesNothingInARelease.
//   - Each connection is bounded: closed unless it connects within its bound, and past its network's
//     share once it does; its client's messages no larger than MaxMessageBytes and its SCTP buffer
//     bounded; its requests in flight limited, each arriving whole by a deadline.
//     TestAnswerRelayed_ConnectsNoClientOnTheCoresOwnNetwork, TestAnswer_HoldsEachClientWithinItsBounds,
//     TestChannel_ARequestThatDoesNotArriveInTimeIsCutOff.
//   - A held connection with no request in flight for idleClosesAfter is closed, its end line saying
//     the core closed it idle, so no one holds the core's slots by connecting and sending nothing
//     (audit-remote-access-2026-12-31.md §1); a request in flight, a response or a socket open, keeps
//     it, and its end starts the bound again. TestIdle_AConnectionThatMakesNoRequestIsClosedAfterItsBound,
//     TestIdle_ARequestInFlightKeepsItsConnectionAndItsEndStartsTheBound.
//   - A connection is told its Verdict on its negotiation channel once it connects: held, or why it is
//     turned away (RefusedNetworkFull), which it then serves no request for, so the page can say why
//     rather than blame the device's network. TestAnswer_TellsAConnectionPastItsNetworksShareWhy.
//   - The handler believes nothing a request's head says of where it came from: Origin, Host,
//     Forwarded and X-Forwarded-* are dropped, and IsOverWebRTC tells it the request came over a
//     channel (the security audit's A1). TestChannel_TheHandlerBelievesNothingTheHeadSaysOfWhereItCameFrom.
//   - PageOriginOf tells the handler the page origin the connection's offer was answered for
//     (Description.PageOrigin), which the core's own offer endpoint takes from the browser's word on
//     that direct request; empty for an offer a discovery passed on.
//     TestRTCOffer_ALinkAskedForOverTheConnectionIsMadeAtTheOfferingPagesOrigin (internal/core/api).
//   - RelayedVia tells the handler the address of the relay a request's connection goes through, as
//     its selected pair last said, and none for a pair through none (D761 §6).
//     TestRelayedVia_SaysTheRelayTheRequestsConnectionGoesThrough.
//   - ClientReflexive tells the handler the public addresses the client's own server-reflexive
//     candidates named as its connection connected, never the core's nor a relay's: where it is when
//     its connection's addresses are the relay's (D770).
//     TestClientReflexive_IsWhereTheClientsServerReflexiveCandidatesSayItIs.
//   - A connection grants nothing: each request carries its own sign-in, and the offer endpoint
//     answers only a signed-in client (internal/core/api's
//     TestRTCOffer_ASignedInClientReachesTheAPIOverDataChannels).
//   - A request's path is logged only as LoggedPath says it: a playback token or an AirPlay grant in
//     it, a bearer credential (D194), put out, on every line, the panic's and the lingering channel's
//     among them. TestLoggedPath_PutsOutTheCredentialAndKeepsTheFile,
//     TestChannel_ALoggedPathHoldsNoToken.
//   - Every callback the server registers with pion (a connection's state, data channel and
//     candidate; a channel's open, message, close and drained buffer; SCTP's close) runs guarded
//     (onEach, pkg/guard's Callback), since pion calls it on a goroutine of its own: a panic in it is
//     logged by its name and counted, and the core goes on. Every goroutine and timer it starts goes
//     through pkg/guard. A request's handler that panics is answered by serveGuarded, on guard.Call.
//     TestPionCallbacks_APanicInAConnectionsStateChangeIsLoggedAndTheCoreGoesOn.
//
// # Read before changing
//
//   - D273 §7, §8: why WebRTC, and the measurement behind ClientConnections and cwndStepBytes.
//   - D397: the pacer, the buffered thresholds, the video m-line and the end line, for Chromium.
//   - D262 §2, D736: a film's download paced while its person's voice is live, over WebRTC too.
//   - D737 §3: responses handed SCTP in turns under twice its window, and the end line's counts.
//   - docs/contributors/design/plans/webrtc-transport.md: the transport's shape and phases.
//
// # Where to change
//
//   - rtcapi.go: offers, connections and their bounds; relayed.go: the core's own check of an offer
//     a discovery passed on; relay_asked.go: when a relay is asked; relay_failed.go: a relay that
//     gives nothing, left out until it announces again (D567); path.go: the paths connections take;
//     local_path.go: the hairpin warning; idle.go: the idle bound;
//     proven_home.go: a connection proven at home (D356);
//     channel.go: reading a request;
//     writer.go: sending a response; message.go: a request that became a WebSocket; ended.go: the
//     line a connection logs as it ends; pacer.go: the pacing of what connections send; video.go: the
//     video m-line every connection answers.
package rtcapi
