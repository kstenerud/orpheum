> **ABOUTME:** An independent audit, read from the code on 2026-12-30/31, of how a client reaches a
> core from away: WebRTC remote access, the discovery (Connect), the service worker and web SDK, and
> the direct paths and their race. It is a companion to `audit-api-integrity-2026-12-31.md`, which
> covered the HTTP API, the node protocol and the local sockets, and repeats none of it. A proposal;
> nothing is built from it.

# An independent audit of remote access, 2026-12-31

- **Status:** Proposal for the owner. Nothing here is decided, and no code was changed.
- **Method:** Read from the code, not from the design documents: `internal/core/rtcapi/`,
  `internal/core/discovery/`, `internal/core/api/` and `internal/core/auth/` where they meet remote
  access, `web/apps/web/src/sw.ts`, `web/packages/sdk/src/`, and the discovery service's
  repository, read only. Where a document and the code differ, the code is taken. A finding is
  **proven** when a test shows it. The test is quoted here and was not committed. A finding that no
  test showed is marked **suspected**, with the reasoning. Paths are relative to the repository
  root; a path under `connect:` is in the discovery service's repository. The loader origin, the
  client origin and the core zone are named by role, never by name.
- **Severity:** **Critical**: a stranger gains what they must not have. **High**: a party with a
  foothold (a share link, a guest grant, an account, the discovery) breaks access for everyone
  else, or gains what it must not. **Medium**: a latent failure, or a denial one party can cause
  under realistic conditions. **Low**: defence in depth.
- **Out of scope, because covered:** the 2026-10-17 audit `client-from-core-security-audit-2026-10-17.md`
  already accepts that the loader is the discovery's and is trusted like the loader origin (its
  §4.2). A hostile discovery serving hostile code is that residual risk, and is not repeated below.

## Summary

No Critical finding. One High finding, proven: anyone who may open one WebRTC connection to a core
may open all of them, from one network, and hold them with no request for as long as they like, so
nobody else reaches the core from away. Five Medium findings, two proven. The rest are Low.

The sound parts are listed at the end: the offer proof, the answer signature and its pin, the
per-request flow control, and the cookie rule over WebRTC all held under reading.

| # | Severity | Finding |
| --- | --- | --- |
| 1 | High (proven) | One network takes every WebRTC slot and holds it idle without end: the per-network share equals the global limit, and nothing closes an idle connection |
| 2 | Medium | Every client relayed through one TURN server is one network to the sign-in, pairing and link limiters: one attacker's failures lock all of them out |
| 3 | Medium (proven) | The service worker runs a client file whose hash is not the signed one when the origin answers it for a page that has not yet said it carries a path |
| 4 | Medium (proven in part) | A direct path is trusted by WebPKI under a zone the discovery runs, not by the core's pinned key; the SDK does not even check the zone |
| 5 | Medium (suspected) | One link holder can fill the discovery's global table of bootstrap tokens, refusing every link locate for every core |
| 6 | Low (suspected) | The message connection under the together socket never blocks, so its outbox guard never fires over WebRTC and SCTP's send queue grows unbounded |
| 7 | Low | A proven offer can be replayed by the discovery; it cannot complete DTLS, but each replay holds a slot for 10 s |
| 8 | Low | A hostile discovery can guess a realm person's password offline from the realm ask |
| 9 | Low | `POST /rtc/offer` returns pion's raw error text to the client |

## Findings

### 1. High (proven): one network takes every WebRTC slot and holds it

- **Where:**
  - `internal/core/rtcapi/rtcapi.go:34` (`DefaultMaxConnections = 64`) and `:102`
    (`perSourceLimit = 64`); the setting `webrtcConnectionsPerNetwork`, default `"64"`
    (`internal/core/settings/registry.go:111`), read by `cmd/orpheum/serve_webrtc.go:46`.
  - `internal/core/rtcapi/rtcapi.go:500-532` (`open`): the global count is checked before the
    offer is parsed; the per-network share only after the connection connects
    (`holdWithinItsSourcesShare`, `:655`).
  - No bound closes a connected connection that sends no request: `connectWithin` (10 s) stops at
    connect, `requestDeadline` (30 s) is per request, and nothing else times a held connection.
- **What:** the per-network share is meant to stop one network taking the core's slots (the
  security audit's A2, as the comment at `rtcapi.go:90-99` cites). By default it is 64, the same as
  the global limit (D348), so it bounds nothing. A connection, once connected, is held until the
  peer leaves or ICE consent fails; a peer that answers consent and sends nothing keeps it for ever.
  Once the core holds its limit, every further offer, from anyone, is refused with
  `ErrTooManyConnections` ("the core holds as many connections as it allows"), before its SDP is
  even read.
- **How it is reached:** a connection is answered for a signed-in person (`POST /rtc/offer`), and
  for any offer the discovery relays with a valid proof (`internal/core/discovery/signal.go:149`,
  `whyUnproven`): a session's locator, a share link's root, a realm person, a hand-off, a guest
  grant. So a guest holding a share link, or any account, can do it from a single machine: make 64
  offers proven by the link, complete them, and sit. The client needs no session to hold a
  connection: proof is checked at the offer, and a connection makes no request until it wants to.
- **Impact:** every person reaches the core from away only by WebRTC unless a direct path works,
  and from a phone network it usually does not. While the slots are held, remote access is gone
  for the whole household, and the logs show only refused offers.
- **Evidence:** this test, put in `internal/core/rtcapi/` beside `relayed_test.go` (whose
  `awaitConnected` and `connectedCount` it uses), passes on main: three connections from one
  loopback network, a limit of three, a day of the server's clock and two seconds of real time
  idle, and a fourth offer from anyone is refused.

  ```go
  // Audit: one network, signed in to nothing, takes every connection the core holds, and keeps them
  // past a day of the server's clock while it sends no request.
  func TestAudit_OneNetworkHoldsEverySlotIdleForever(t *testing.T) {
  	handler := http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
  		writer.WriteHeader(http.StatusNoContent)
  	})
  	server := rtcapi.New(t.Context(), handler, slog.New(slog.DiscardHandler))
  	t.Cleanup(func() { _ = server.Close() })
  	fake := clocktest.NewFake(time.Unix(1_800_000_000, 0))
  	rtcapi.SetClock(server, fake)
  	server.SetMaxConnections(3) // the per-network share stays at its default, 64
  	for range 3 {
  		client := rtcapitest.Connect(t, server.Answer, rtcapitest.OnLoopback())
  		if verdict := client.Verdict(); verdict != (rtcapi.Verdict{IsHeld: true}) {
  			t.Fatalf("verdict %+v", verdict)
  		}
  	}
  	awaitConnected(t, server, 3)
  	fake.Advance(24 * time.Hour)
  	time.Sleep(2 * time.Second)
  	if got := connectedCount(server); got != 3 {
  		t.Fatalf("after a day idle the core holds %d; the finding expects 3", got)
  	}
  	_, err := server.Answer(t.Context(), rtcapi.Description{Type: "offer", SDP: "v=0\r\n"})
  	if !errors.Is(err, rtcapi.ErrTooManyConnections) {
  		t.Fatalf("a fourth offer from anyone: %v; the finding expects ErrTooManyConnections", err)
  	}
  }
  ```

  Result: `ok internal/core/rtcapi 2.029s` with `-run TestAudit_OneNetworkHoldsEverySlotIdleForever`.
  Neither ICE consent nor any timer of the server closed the three idle connections.

- **Proposed fix:** three parts, each small.
  1. A default per-network share well under the global limit (8, say), so one network cannot hold
     more than an eighth of the core.
  2. An idle bound: close a connection that has made no request for some minutes, and one that has
     made no signed-in request within a minute of connecting. A client that wants the path again
     makes a new offer, as it does after any loss.
  3. Keep a few slots that only a signed-in person's offer may take (`POST /rtc/offer`, or a
     session locator's proof), so a link or a guest grant cannot shut out the household.

  Each needs a test that fails when it is reverted. **Size:** M.

### 2. Medium: every client relayed through one TURN server is one network to the limiters

- **Where:**
  - `internal/core/rtcapi/rtcapi.go:746` (`remoteAddress`): a WebRTC request's `RemoteAddr` is the
    selected pair's remote candidate, which for a relayed client is the relay's address.
  - `internal/core/api/session.go:157-168` (`ClientFacts.Resolve`): the sign-in's client address is
    that `RemoteAddr`.
  - `internal/core/auth/auth.go:496-503` (`signInLimitKeys`): the network key is
    `clientnet.SiteOf(clientAddress)`, an IPv4 address or an IPv6 /48.
  - The same address keys the pairing-code limiter (`internal/core/api/pairing.go:154`), the link
    secret's wait (`internal/core/api/link_proof.go:59-68`, D778), the together join limiter
    (`internal/core/api/together_join.go:126-139`) and rtcapi's own per-network share (`sourceOf`,
    `rtcapi.go:697`).
- **What:** D770 already decided that a relayed connection's network is the one the client's own
  server-reflexive address names, and `rtcapi.ClientReflexive` (`internal/core/rtcapi/held.go:49`)
  exists for it. Only the limited-network quality uses it (`internal/core/api/home_network.go`,
  `limitedNetworkOf`). Every limiter still keys on the relay's address.
- **How it is reached:** anyone whose offer uses the core's TURN relay (any client a symmetric NAT
  or a firewall forces through it, and anyone who chooses to) makes failed sign-ins, wrong link
  secrets or wrong pairing codes. The network key fills, and the existing tests show it is meant to
  refuse even a correct password from that network
  (`TestSignIn_TheLimitsStretchAsTheSettingsSay`, `internal/core/auth/auth_test.go:495-548`).
- **Impact:** every relayed client of the core, the household's included, cannot sign in, pair or
  open a link until the window passes. A wrong link secret alone costs every relayed client 5 s
  per try (D778), and the attacker can repeat it.
- **Evidence:** by reading the code named above; not proven by a test, because the test harness's
  loopback pairs have no relay.
- **Proposed fix:** for a relayed connection, key each limiter on the client's server-reflexive
  site where it has one (as D770 does for the quality), and on the relay's address only with a
  much looser ceiling for the relay as a whole. Note that `ClientReflexive` is what the client's
  offer says, so it is the client's claim: keep a relay-wide ceiling so a client naming many sites
  cannot escape the limit entirely. **Size:** S.

### 3. Medium (proven): the service worker runs a client file whose hash is not the signed one

- **Where:** `web/apps/web/src/sw.ts:452-465` (`clientFile`), with `fetchedForClient` at
  `:501-512`.
- **What:** D308 §6 has the core sign a manifest of its client's files, and the service worker
  answer each file only when its SHA-256 is the signed one. The code does that only when the file
  came from a page that has said it carries a path (`page !== undefined`). When no page has said so
  yet, the file is fetched from the origin, the discovery, and line 455's guard does not apply:
  bytes with the wrong hash are answered with the origin's status, and only their caching is
  skipped.
- **How it is reached:** a page at the client origin, booting, before it has told the worker it
  carries a path. The file it asks for is one the manifest names. Whoever answers the client
  origin's requests (the discovery, its CDN, or a stale or poisoned cache in between) chooses the
  bytes that run.
- **Impact:** the manifest's check is skipped in exactly the case it was built for: bytes the core
  did not sign run at the client origin, where the page holds its session. The 2026-10-17 audit
  already accepts that the discovery serves the loader, so this does not hand the discovery
  anything new. But it also reopens what the manifest defends against beyond the discovery: a
  per-origin cache that serves an old or wrong file.
- **Evidence:** this test, put in `web/apps/web/src/`, passes on main:

  ```ts
  // SPDX-License-Identifier: MPL-2.0
  import { beforeEach, describe, expect, it, vi } from "vitest";
  import { sha256Of } from "./client-files.ts";
  import { answer, load, nameFiles, pageOf, script, startWorker, type FakeCache, useVitest } from "./test-service-worker.ts";
  useVitest(vi);
  describe("audit: a client file from the origin is not checked against the signed hash", () => {
    let stores: Map<string, FakeCache>; let sha256: string;
    beforeEach(async () => { stores = new Map(); sha256 = await sha256Of(script.slice().buffer); });
    it("runs bytes the core never signed when the origin answers them for a booting page", async () => {
      const page = pageOf("p", "http", () => Promise.reject(new Error("no path yet")));
      const network = vi.fn(() => Promise.resolve(answer("stealTheSession();")));
      const worker = await startWorker(stores, [page], network);
      expect(await nameFiles(worker, [{ path: "assets/client-main.js", sha256 }])).toBe("kept");
      const answered = await load(worker, "/assets/client-main.js", { by: "p" });
      expect(answered?.status).toBe(200);
      expect(await answered?.text()).toBe("stealTheSession();");
    });
  });
  ```

  Result: `Test Files 1 passed (1)`. The worker answered the unsigned bytes with status 200.

- **Proposed fix:** answer bytes from the origin only when their hash is the signed one; on a
  mismatch, wait for a page that carries a path (as `fetchedForClient` already does for a 404),
  and answer 502 when none comes. The origin's own files that the manifest does not name are
  unaffected. **Size:** S.

### 4. Medium (proven in part): a direct path is trusted by WebPKI, not by the core's key

- **Where:**
  - `web/packages/sdk/src/discovery-located.ts:98-107` (`isAtCoresName`): a direct URL is kept when
    its host has at least four labels and its second is the core's id. The zone is not checked; the
    comment says "The page's CSP holds the zone".
  - `web/packages/sdk/src/direct-path.ts:149-160` (`healthOf`): a URL wins the race when
    `/api/v1/health` answers; nothing proves the core's identity.
  - `web/packages/sdk/src/direct-path.ts:185-199` (`directFetch`): every request, with its
    `Authorization` header, then goes to the winner.
  - `web/packages/sdk/src/core-target.ts:115-134` (`targetAt`) compares the located core id with the
    held one, but not the zone.
- **What:** the WebRTC path pins the core: the answer is signed by the core's Ed25519 key, and the
  SDK checks its fingerprint. The direct path proves nothing of the sort. It trusts whoever holds a
  WebPKI certificate for the URL the discovery's answer named. The discovery chooses that URL; and
  the discovery runs the core zone's names, and answers its ACME DNS challenges
  (`connect:internal/cores/acme.go`, `connect:internal/zone/zone.go`), so it can obtain a valid
  certificate for any name there. Inside the browser pages the CSP is written by the same
  discovery, so it does not stop this either. A native client, the cast receiver
  (`web/apps/cast-receiver/src/reach.ts:112` also races with `firstDirectPath`), or any other
  user of the SDK has no CSP at all, and the SDK accepts any zone.
- **How it is reached:** a hostile or compromised discovery answers a locate with a direct path at
  `https://a.<coreId>.<a zone it holds>/`, or inside the core zone at a name it points at itself.
  The race reaches it first, and the client sends its session token there.
- **Impact:** the session token and every request go to the discovery's server. Inside the web
  client this is within the residual risk already accepted (the discovery serves the loader). For
  a client that does not run the discovery's code, the direct path undoes the pin that the WebRTC
  path keeps.
- **Evidence:** proven that the SDK keeps a URL at a foreign zone; this test, put in
  `web/packages/sdk/src/`, passes on main. The rest is by reading.

  ```ts
  // SPDX-License-Identifier: MPL-2.0
  import { describe, expect, it } from "vitest";
  import { locatedOf } from "./discovery-located.ts";
  describe("audit: a direct path is taken at any zone that carries the core's id as its second label", () => {
    it("keeps a name under a zone the discovery chose, which the page then sends its session to", () => {
      const located = locatedOf({
        coreId: "c0re",
        paths: [{ kind: "ipv4", url: "https://a.c0re.another-zone.example/" }],
      });
      expect(located.directUrls).toEqual(["https://a.c0re.another-zone.example/"]);
    });
  });
  ```

  Result: `Test Files 1 passed (1)`.

- **Proposed fix:** two steps.
  1. Small: check the zone in the SDK against the core zone it was built for, so a URL outside it
     is dropped whatever the page's CSP. **Size:** S.
  2. Larger, and the owner's decision: have the race's health answer prove the core, for example a
     signature by the core's key over a nonce the client sends, checked against the same pinned
     fingerprint as the WebRTC answer. Then a certificate the discovery obtains is not enough to
     take a session. **Size:** M.

### 5. Medium (suspected): one link holder can fill the discovery's bootstrap table

- **Where:** `connect:internal/clients/clients.go:36` (`bootstrapsMost = 100000`) and `:301-319`
  (`newBootstrap`); the per-site limits in `connect:internal/clients/limits.go:22`
  (`locatesPerSite = 120` an hour, per IPv6 /48, more for an IPv4 address).
- **What:** each link locate issues a bootstrap token that lives five minutes. The table is global,
  across every core. Once it holds 100000 live tokens, every link locate, for every core, is refused.
  Each call to `newBootstrap` also walks the whole table under the service's mutex to drop expired
  tokens.
- **How it is reached:** someone holding one link of unlimited uses, and about 834 IPv6 /48s (120
  locates each, which can be spent in a burst), makes 100000 locates within five minutes, and
  repeats every five minutes. IPv6 /48s are cheap to come by.
- **Impact:** nobody can open any share link, of any core, while it lasts; each locate in that time
  also costs a walk of 100000 entries under the lock.
- **Evidence:** by reading; the discovery service was not run.
- **Proposed fix:** cap the live tokens per link and per core (a link needs a handful at a time),
  and on a full table drop the oldest rather than refuse. Keep expiry out of the hot path: a sweep on
  a timer, or a list ordered by expiry. **Size:** S.

### 6. Low (suspected): the message connection under the together socket never blocks

- **Where:** `internal/core/rtcapi/message.go:108-116` (`MessageConn.Write` calls
  `channel.SendText` and returns); `internal/core/api/together_socket.go:67-147` (the 64-message
  outbox, whose full outbox closes the device).
- **What:** the outbox guard assumes that a slow device's write blocks, so the outbox fills and the
  device is closed. Over a WebSocket it does. Over WebRTC, `SendText` queues into pion's SCTP
  association and returns: pion/sctp v1.12.1 pushes onto its pending queue without bound unless the
  setting engine enables blocking writes (`association.go:4148-4182`), which rtcapi does not. HTTP
  responses avoid this, because `channelWriter` waits on `BufferedAmount`; the message connection
  does not.
- **How it is reached:** a member of a together session whose client stops reading (a zero
  receive window) while the group keeps sending.
- **Impact:** the core's memory grows with the group's traffic for as long as the member stays.
  Together traffic is small, so this is slow.
- **Proposed fix:** have `MessageConn.Write` wait for `BufferedAmount` under a ceiling, as
  `channelWriter` does, honouring its context, so the outbox fills and the guard fires. **Size:** S.

### 7 to 9: Low

7. **A proven offer can be replayed.** `internal/core/discovery/signal.go:149-202`: an offer's
   proof is an HMAC over its DTLS fingerprint with no nonce or expiry, so the discovery can relay
   the same offer again. It cannot complete DTLS without the client's key, so each replay only
   holds a slot for `connectWithin` (10 s); with finding 1, that is enough to keep the slots full.
   Fix: bind the proof to an offer id the core has not answered before, or to a short time window.
   **Size:** S.
8. **Offline guessing from the realm ask.** A realm sign-in's ask lets whoever relays it, the
   discovery, test passwords offline against PBKDF2 at 600000 iterations. This is the cost of the
   design; the owner may want it written down as accepted, with the iteration count reviewed
   yearly. **Size:** none, or S for a stronger KDF.
9. **Raw pion errors.** `POST /rtc/offer` (`internal/core/api/rtc.go`) returns `err.Error()` from
   pion to the client. It is a signed-in route and the text is SDP parsing detail, so the leak is
   small. Fix: log it, and answer a fixed reason. **Size:** S.

## What held

Read and found sound:

- **The offer proof is checked before rtcapi.** `whyUnproven` refuses an offer the discovery made
  up, or one with its certificate swapped, before `AnswerRelayed`; why it failed goes to the log
  alone.
- **The answer is signed and pinned.** The core signs its answer with its Ed25519 key over the
  offer's fingerprint; the SDK checks the key's fingerprint, or the link's proof of the key
  (D776).
- **Responses have flow control.** `channelWriter` (`internal/core/rtcapi/writer.go`) sends under
  credit and waits on `BufferedAmount`, 8 MiB high and 4 MiB low; credit overflow is harmless.
  Request bodies are capped at 1 MiB, messages at 64 KiB, channels at 16 per connection, and each
  request must arrive within 30 s.
- **No ambient authority over WebRTC.** The media cookie counts only for a same-origin fetch, by
  `Sec-Fetch-Site`. Over WebRTC the client writes those headers itself, but it is then the
  requester, so it gains nothing it does not already hold. No route trusts `X-Real-IP`, `Referer`
  or `Forwarded`.
- **`POST /rtc/offer` is signed-in only**, and a relayed candidate is filtered as the code says.
- **The discovery's offers need a locator or a bootstrap token**, and the realm tag is checked
  before the password is used.
- **The hand-off code** travels in the URL's fragment and is cleared with `replaceState`.
- **A held session's core id** is compared with the located one before the session is used
  (`core-target.ts`).
