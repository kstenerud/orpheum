> **ABOUTME:** An independent audit, read from the code on 2026-12-29/30, of the external HTTP and
> socket API, the core↔node protocol, how chatty the clients are, what is re-derived per request
> that could be cached, and the network topology. A proposal; nothing is built from it.

# An independent audit of the APIs and the networking, 2026-12-30

- **Status:** Proposal for the owner. Nothing here is decided.
- **Method:** Read from the code, not from the design documents; where a document and the code
  differ, the code is taken. No server was run and no media was touched. Request counts are
  traced through the code paths, not measured; treat them as estimates. Paths are relative to the
  repository root; web paths are under `web/`.
- **Severity:** **High**: costs users or operators something today, or blocks a stated direction
  (native clients, separate media nodes). **Medium**: measurable waste or a latent failure under
  realistic conditions. **Low**: tidiness, or waste too small to see at household scale.

## Executive summary (ranked by impact)

1. **High: the API has no compatibility window.** `OldestProtocolVersion` equals
   `ProtocolVersion` (16), and the node protocol (103) is refused on any mismatch. This is fine for a
   web client served by the same binary. It rules out native or third-party clients, which cannot
   be updated in step with the server. Decide on a window (N−1 or N−2) before the first native
   client ships.
2. **High: all media bytes pass through the core, and the node must be on the same host.** The node
   talks to the core over Unix sockets in a shared run directory (`internal/node/agent`,
   `internal/core/api/relay.go`), and every chunk is `io.Copy`'d through the core. Splitting the
   core from the media nodes, or running two nodes, is a topology change, not a configuration
   change.
3. **Medium: background polling ignores tab visibility.** The poller behind Home, the title page,
   lists, folders and `/libraries` (`web/apps/web/src/polling.ts:191`) asks about every 30 s even in
   a hidden tab. Ten forgotten tabs make about 40 requests a minute, each authenticated against
   SQLite. Pausing while hidden is a few lines of code; the live socket already notices change.
4. **Medium: every authenticated request costs about 3 SQLite reads**, including each chunk, art
   image and byte request (`internal/core/auth/auth.go:629-702`,
   `internal/core/api/media_cookie.go:157-187`). A short-lived principal cache, invalidated on
   revocation or a role change, removes most of them.
5. **Medium: there is no conditional GET anywhere in the JSON API or the playlists.** There is no
   ETag and no `If-None-Match`; every poll returns the full body, and the client
   `JSON.stringify`s it to see whether anything changed (`web/apps/web/src/use-resource.ts:201`).
   An ETag over the encoded body turns roughly 95% of polls into a 304 with no body.
6. **Medium: hidden Watch Together tabs can be dropped by the server.** Chrome's intensive timer
   throttling (hidden for more than 5 min, silent, no WebRTC) allows one wake-up a minute. The
   together socket's server-side `silenceLimit` is 45 s
   (`internal/core/api/together_socket.go:40-57`), so such a tab is closed and reconnects every
   minute or two. Neither the code nor `idiosyncrasies.md` mentions this. A tab playing sound is
   exempt, so it bites mostly for a paused or muted guest. Fix it with a limit above 60 s, or a
   server-sent ping.
7. **Medium: a cached answer is always fetched again on mount** (no stale time,
   `use-resource.ts:520-533`). One result is that entering Play reads the title a second time
   (`play-up.tsx:295`).
8. **Low–Medium: each node long-poll answer resends the node's whole configuration** and costs 4–5
   DB reads: reader limits, store tiers, tuning, watch folders, folders and the named card
   (`internal/core/nodes/channel.go:14-60`). It is small, but it is paid on every command delivery
   too. A config generation number would let the node skip it.
9. **Low–Medium: list pages run `COUNT(*)` on every page** (`internal/core/library/browse.go:287`).
   The total is needed once, not on each cursor page.
10. **Low: the API's verb style is mixed.** Most of it is resource-shaped. Some actions are RPC
    verbs (`.../rescan`, `/retire`, `/me/casts/{id}/play`), and some reads use POST
    (`POST /pairings/state`, `POST /together/join/check`). This is consistent enough to live with;
    fix the POST-for-read cases when native clients come.
11. **Low: playback tokens are carried in media URL paths**
    (`/bytes/media/chunks/{token}/...`, `/bytes/media/g/{grant}/...`). This is the right
    trade-off for hls.js and AirPlay, but such URLs end up in proxy and access logs. Keep the grant
    short-lived and scoped, as it is, and keep it out of the core's slow-request log.
12. **Low: art is read whole into memory per request** (`internal/core/api/art.go:48-110`). It is
    content-addressed and immutable, so the browser and the service worker hit it about once, and
    the cost is small.
13. **Good: the error model, strictness and versioning tests are better than in most commercial
    APIs.** There is one discriminated error union with typed details, strict requests and open
    responses, extensible enums, an `Idempotency-Key`, and a protocol-surface digest test that
    forces a version raise.
14. **Good: the expensive paths are already designed well.** Art and web assets are
    content-addressed and immutable. HLS playlists are VOD with `ENDLIST`. Sessions are noted in
    memory and flushed in batches. The socket token goes in the hello message, not the URL. The
    discovery ping is tuned under Cloudflare's 100 s idle limit. WebRTC uses credit-based flow
    control, and reconnects back off with jitter.
15. **Overall: not too chatty in any way a user would notice at household scale.** Playback costs
    about 6 reports, 4 pings and 2–4 background polls a minute on top of the media. The waste is in
    hidden tabs, unconditional full-body polls and per-request authentication. None of it is
    structural except points 1 and 2.

## 1. The external API (HTTP and WebSocket)

### Shape

- **Surface:** 227 operations under `/api/v1` (`internal/core/api/server.go:59`), described by
  huma and exported to `api/openapi.json`; the SDK is generated from it (`openapi-fetch`).
- **Errors (good):** one envelope, `{"error":{"code","message","detail"}}`, with about 31 codes
  and a typed `detail` per code (the `ProblemBody` `oneOf`). A native client can switch on `code`
  without parsing text. Status codes follow the usual meanings (400/401/403/404/409/413/429/503).
- **Strictness (good):** requests are decoded strictly, so an unknown field is a 400. Responses
  are open, and enums are marked extensible (`x-extensible-enum`). This is the right asymmetry
  for clients that are not updated in step, as far as it goes. See *Versioning* for where it
  stops.
- **Idempotency (good):** POST honours `Idempotency-Key` (the `idempotent` middleware in
  `server.go`). Few self-hosted media servers have this; it matters for retries over flaky mobile
  links.
- **Verbs (Low):** most of the API is resource-shaped. The RPC verbs (`POST .../rescan`,
  `/retire`, `/preview`, `/me/casts/{id}/play`) are defensible as actions. Two reads made with POST
  are not: `POST /pairings/state` and `POST /together/join/check`. They cannot be cached or
  retried safely, and a generic client cannot tell that they are reads. Where a request body is
  needed for privacy (a code that should stay out of logs), say so in the operation description.
- **Pagination (mostly good):** `/items`, `/libraries/{id}/folders`, `/search`, `/files`, `/jobs`
  and `/users` use opaque cursors with `limit`. `/problem-reports` and `/home` are unpaged; `/home`
  is bounded by design, and `/problem-reports` should get a cursor before it grows. `/items`
  returns `total` on every page, at a cost of one `COUNT` each
  (`internal/core/api/item_list.go:171,221`, `internal/core/library/browse.go:287`). Return it on
  the first page only, as `genres` already is.
- **Fetch granularity:**
  - `/items/{id}` is a `oneOf` (film or series body) carrying credits, extras, versions,
    up-next, genres and libraries. That is right for a detail page, and it is what lets the first
    read and read-on-press skip a request. It is heavy for the background poller, which re-reads
    the whole body every ≤30 s only to notice, say, a changed progress value. A conditional GET
    (§4) fixes the cost without splitting the resource.
  - `/start` bundles the client manifest, the compatibility answers in both `AnswerV1` and
    `AnswerV2`, and the first read. Bundling is good for a cold start over a relay. Carrying both
    answer versions is a migration that has not finished: drop V1 once no client sends for it.
  - `/home` is one read (continue watching, newest films, newest series, next up) with no per-card
    fetches. There is no N+1 here.
- **Native-client fit:** good on errors, auth (a bearer header, never a query string, in
  `web/packages/sdk/src/client.ts:71-78`) and the OpenAPI document. Blocked by *Versioning*.

### Versioning (High)

- **Client API:** `api.ProtocolVersion` = 16 and `OldestProtocolVersion` = 16. The web client
  sends `X-Orpheum-Client` (the `namingClient` middleware), and a mismatch makes it reload. That
  works only for a client the server itself serves.
- **Why it matters:** an app-store client, a TV app or a third-party client cannot reload into the
  new version. With Oldest = current, every protocol raise breaks every installed app until it is
  updated.
- **The machinery to fix it already exists:** the protocol-surface digest test already forces a
  raise on any wire change.
- **Recommendation:** before a native client ships, adopt a stated window (for example, the server
  accepts clients down to N−2), and make "additive only within the window" a test. That test is the
  digest test, extended so that removing or renaming a field fails unless Oldest is raised as well.

### Sockets

- **Two sockets on one URL.** The live socket (`/api/v1/socket`, one per page) and the Watch
  Together socket are both served by `serveTogetherSocket` (`server.go:364`); a page in Watch
  Together holds two.
  - **Good:** the session token is sent in the hello message, not the URL
    (`web/packages/sdk/src/live-connection.ts:136,566-578`). The hello must arrive within 10 s,
    and messages are limited to 256 KiB.
  - **Low:** merging the two sockets into one with channels would save a TLS connection and a ping
    loop per Watch Together page. It is not worth doing for its own sake. Do it only if relay
    connection counts become a constraint.

## 2. The core↔node protocol

### Transport and shape

- **The connection:** the node dials the core's Unix socket and long-polls `/node/v1/commands`,
  held for 25 s (`commandPollHold`, `internal/core/assembly/nodes.go:84`). It posts `/status`,
  `/progress`, `/result` and `/locked` (`internal/nodeproto/hello.go:13-30`).
- **The byte server:** the node's byte server is a second Unix socket. The core relays it with
  `Range` forwarded and `Content-Length`, `ETag` and `Last-Modified` passed back
  (`internal/core/api/relay.go:100`, `internal/core/api/chunks.go:316`). The byte server uses
  `http.ServeContent` with a payload-hash ETag (`internal/node/byteserver/byteserver.go:215`), so
  ranges and validators are correct end to end.

### Versioning

- **Good:** the version is in the path and in the hello, and recipe and probe versions are kept
  separately. Strict wire tests force a raise.
- **The cost:** an exact-match refusal at hello means core and node always upgrade together. That
  is fine while they ship in one binary on one host. If nodes are ever separate machines, they need
  the same N−k window as clients.

### Back-pressure, timeouts and retries

- **Retries:** the node retries answers with jittered backoff from 1 s to 30 s
  (`internal/node/agent/answer.go:55`). An open stalls after 30 s, a read after 5 min
  (`agent.go:161-166`).
- **Liveness:** the node is declared silent after 30 s (`nodeSilentAfterSeconds`,
  `internal/core/settings/registry.go:231`). Status is sent every 10 s (silent-after ÷ 3,
  `internal/core/nodes/connection.go:194`). The lease is 3 status intervals
  (`internal/core/nodes/reconcile.go:111`).
- **Tuning:** the core can change the status and progress cadence per answer (`Tuning`). Starting
  values are 10 s status and 2 s progress.
- **Status size:** status is capped at 4 MiB (`maxStatusBytes`).
- **Verdict:** coherent, and conservative in the right places.

### What crosses the wire needlessly (Low–Medium)

- **The problem:** every command-poll answer carries the node's full configuration:
  `DeviceReaderLimits` (DB and settings), `StoreTiers` (`internal/core/playback/interest.go:473`),
  `Tuning`, `WatchFolders` (DB), `Folders` (`ListNodeFoldersOf`) and `NamedCard` (DB). That is
  4–5 SQLite reads per answer, both on the idle 25 s cycle and on every command delivered.
- **The cost:** the payloads are small (roots and library folders, not files), so the bytes do not
  matter. The DB reads do under a burst of commands, such as a scan delivering many examine jobs.
- **The fix:** add a `configGeneration` counter that the core bumps when any of these change. The
  node echoes the last one it saw in its poll, and the core omits the configuration when they are
  equal. This is a protocol raise, and it is additive.

### Topology constraint (High, as a direction)

- **What the code requires:** the Unix sockets mean the node and core share a host and a run
  directory. There is no TCP or TLS path and no node authentication beyond filesystem permissions.
  Every media byte, whether chunk, direct play or subtitle, is copied through the core (`relay.go`).
- **For one box this is simple and safe.** For "a NAS node and a separate core", or two nodes,
  it needs:
  - an authenticated stream transport (mTLS, or a token on HTTP/2);
  - the version window above;
  - optionally, redirecting clients to fetch bytes from the node directly with a signed URL, so
    that the core is not a byte pump.
- Decide whether that is a goal before more of the protocol assumes co-location.

## 3. Chattiness

### Per screen, cold load (traced, not measured)

| Screen | JSON requests on mount | Sockets | Steady state per minute |
| --- | --- | --- | --- |
| Home, no loader first read | 3: `GET /me?shell=true`, `GET /home`, `GET /me/together` | 1 live | `/home` and `/libraries` at 2, 4, 8, 16, 30 s, then every 30 s (≈4/min); 4 live pings |
| Home, with first read | 0 (all handed in by `/start`) | 1 live | as above |
| Library | 2–3: shell reads, `GET /items` page 1, `PUT /interest/tiles`; posters prefetched up to 100 each side, 2 at a time | 1 live | the `/items` pages in view polled; tiles every 15 s |
| Library, folders view | 1: `GET /libraries/{id}/folders`; no per-folder N+1 | 1 live | polled |
| Film page | 2–3: `GET /items/{id}` (skipped when handed in), `PUT /interest/page`, `POST /playback` warm-up | 1 live | `/items/{id}` polled; interest every 15 s |
| Play | 4–5: `POST /playback` (or the warm-up's), `GET /items/{id}` again, `GET /files/{id}/trickplay`, later `GET /files/{id}/up-next` | 1 live | 6 reports (`web/packages/player/src/report.ts:60`), 4 pings, ≈2 `/libraries` polls, trickplay ≤2 until complete, interest 4; plus media |
| Watch Together | 3–4: `/me/together`, `POST /together`, `GET /together/{id}` (polled), `/ice` | 2 (live + together) | leader 12 state reports, others 1; 4 pings each socket |

### Media during playback

- **Request rate:** hls.js fetches one chunk per stream per chunk length. Chunks are cut at
  keyframes, around 6–10 s, so picture plus a separate sound stream is about 12–20 chunk requests
  a minute.
- **Playlists:** these are VOD with `ENDLIST` (`internal/core/chunks/playlists.go:84-94`), so they
  are fetched once, not polled. That is the right choice.
- **The cost per chunk:** each chunk request runs a full `Authenticate` (≈3 reads), up to 3
  holder attempts, `StoreFileOf`, `Awaits` and `WantAlongside`
  (`internal/core/api/chunks.go:186-272`). That is roughly 100 SQLite reads a minute per viewer.
  It is trivial for SQLite on one household. It is the first thing to show up in a profile with 10
  concurrent streams on a NAS CPU.

### Duplicates and N+1

- **The title is read again on entering Play** (`play-up.tsx:295`) because cached answers are
  always revalidated (§4).
- **`GET /me/together` is called twice:** at app start and again by `hostOwnSessionHere`
  (`together-mine.ts:166`).
- **`GET /me` is sent on every tab show** (`signed-out-watch.ts:102-125`), on top of the 1.5 s
  liveness ping.
- **One poll loop per failed poster** (`art-shown.ts:41-70`) is the one N+1. Each loop uses
  `?again=`, which skips the service-worker cache. With a node down, a library page of 100 broken
  posters runs 100 independent backoff loops. Replace them with one "art became available" live
  event, or one shared loop.
- **No N+1 elsewhere:** Home, the library grid and the folders view are single reads.

### Hidden tabs (Medium)

- **The background poller has no visibility check.** `pollUntilStopped`
  (`web/apps/web/src/polling.ts:191-231`) re-arms `setTimeout` whatever the visibility. Only
  `shownAndEveryPoller` (`polling.ts:101-143`) pauses.
- **What still runs hidden:** interest reports stop when hidden (correct), but `/home`,
  `/libraries`, `/items` and `/items/{id}` keep polling at the 30 s ceiling. Chrome's throttling
  stretches that to once a minute after 5 minutes hidden.
- **The fix:** pause while hidden, and ask once on `visibilitychange` to visible, as
  `shownAndEveryPoller` already does.

### Estimate: one viewer, one minute of playback

- ≈6 reports, 4 live pings, 2–4 background polls, 4 interest puts and 12–20 chunks: about 30–35
  requests a minute.
- About 30% of those are not media; with conditional GET and the hidden-tab pause, the non-media
  part falls by roughly half.
- At household scale this is not "too chatty". The relay is where it would cost money, and there
  it is small next to the media bytes.

## 4. Re-derivation and caching

### Server

| What | Where | Today | Recommendation | Severity |
| --- | --- | --- | --- | --- |
| Session → principal | `auth.go:629-702` | 3 reads per request (`GetLiveGrant`, `liveUser`, `ListLibraryIDsOfRole` unless admin) | An in-memory cache keyed by grant, 30–60 s, invalidated by sign-out, revocation, role or library-reach change (all already pass through the core) | Medium |
| Art permission | `internal/core/library/reach.go:75` | 1 DB read per image unless reach is every library | Covered by the principal cache, plus a per-principal set of reachable art keys, or rely on content addressing plus reach at listing time | Low |
| Node config per poll | `channel.go:14-60` | 4–5 reads per answer | Config generation (§2) | Low–Medium |
| `COUNT` per list page | `browse.go:287` | every page | First page only | Low–Medium |
| Settings | `internal/core/settings/settings.go:77` | cached; `strictjson` unmarshal per read | Fine; cache the decoded value if a profile shows it | Low |
| Playlists | `playlists.go` | string-built per request | Cheap, and fetched once; leave | — |
| Session use | auth | noted in memory, flushed in batches | Good | — |
| Art served | `internal/core/artwork/ceiling.go:128` | noted in memory, batched | Good | — |

### HTTP caching

- **Correct where it matters most:**
  - Art and trickplay are sent `private, max-age=31536000, immutable`.
  - Chunks and subtitles get `private, max-age=86400`.
  - Playlists get `no-cache`, stand-in art `no-store`, and direct play is never cached
    (`internal/core/api/media_cookie.go:229-243`).
  - Hashed web assets are immutable, and `index.html` gets `no-cache`
    (`internal/core/webclient/webclient.go:145-147`).
- **Missing:** validators on JSON and playlists. `no-cache` without an ETag means every
  revalidation downloads the whole body.
- **The fix:** add a strong ETag (a hash of the encoded body) in a middleware for GET under
  `/api/v1`, and honour `If-None-Match` with a 304.
  - The server still builds the body, so CPU is unchanged.
  - Bytes and client work drop, and over WebRTC and relays bytes are the scarce thing.
  - The client's `JSON.stringify` comparison then becomes a status check.
  - It is not breaking; `openapi-fetch` passes headers through.

### Client

- **The cache:** a hand-rolled per-tab cache (`web/apps/web/src/use-resource.ts`) with shared
  in-flight requests and newer-wins ordering. It is well built. Its one weakness is that it has no
  stale time: every mount fetches again, even for an answer a second old.
- **The fix:** a stale time of a few seconds, or "fresh until the live socket says otherwise" for
  keys the live socket already invalidates (`my-playing.ts:126`, `my-devices.ts:53`,
  `home-read.ts:37`). That removes the Play re-read and most mount reads.
- **Service worker:** it caches content-addressed client files (re-verified by SHA-256 on each
  hit) and immutable art (cache-first, 1500 entries, oldest evicted first). It caches no API
  responses. That is the right line.
- **On sign-out:** every cache is cleared on a session change (`session-forgetting.ts:34-40`).
  This is correct, and not eager: nothing is cleared on navigation or reconnect.

## 5. Network topology and robustness

### Client to core

- **Transport:** plain HTTPS, or the same API over WebRTC data channels (`internal/core/rtcapi`,
  `web/packages/sdk/src/rtc-transport.ts`, switched in `switchable-fetch.ts`).
- **The WebRTC path is unusually good engineering:**
  - one data channel per request;
  - several peer connections;
  - credit-based flow control (`InitialCreditMessages`);
  - large chunks split by range across connections (D613);
  - a pacer.
- **Discovery:**
  - heartbeat every 5 min and document check every hour;
  - signalling ping every 27.5 s ±9%, with a 10 s pong wait and redial after 2 misses, tuned under
    Cloudflare's 100 s idle limit;
  - reachability probe every 15 s, only while unreachable.
- **The household's own relay:** tested every minute, with TURN credentials valid 15 min
  (`internal/core/ownrelay/service.go:43-50`, `internal/core/turn/credentials.go:81`).
- **Verdict:** proportionate and well tuned.

### Reconnect

- The client backs off from 500 ms, doubling to 30 s, and waits 2 s when a socket never opened
  (`together-connection.ts:110-140`). The node backs off from 1 s to 30 s with jitter.
- **Low:** the client's socket backoff should add jitter as well, so that the clients of a core
  that restarts do not reconnect in lockstep. With two households this does not matter; at a few
  hundred it would.

### Hidden tabs against socket limits (Medium)

| Limit | Value | Hidden-tab behaviour (Chrome intensive throttling: 1 wake-up/min after 5 min hidden, unless audible or using WebRTC) |
| --- | --- | --- |
| Live socket, server `UnansweredAfter` | 90 s (`internal/core/live/registry.go:67`) | survives (60 s < 90 s) |
| Live socket, client dead after 2 unanswered 15 s pings | 30 s | the client side counts on throttled timers too, so it is consistent |
| Together socket, server `silenceLimit` | 45 s (`together_socket.go`) | **fails**: a non-audible hidden participant (paused, muted, or the remote-control phone) sends one message a minute, and is closed and reconnects every 1–2 min |
| Discovery signalling (server side) | Go timers | not affected |

- **The fix:** raise `silenceLimit` above 120 s for clients that said they are hidden (the live
  socket already tells the server whether the tab is in front, `page-live.ts:404-416`), or have the
  server ping. Record the platform behaviour in `idiosyncrasies.md`.

### Slow and mobile links

- **Good:**
  - Strict request bodies are small, and `/start` collapses the cold path.
  - The web client's ABR and link-shaping code is extensive (`web/packages/player/src`).
- **Two gaps:**
  - **The SDK has no request timeout,** except the background poller's `answersWithinMs`.
  - **There are no retries of idempotent reads on a dropped connection,** other than the
    WebRTC `askWhileUnanswered`.
- **The fix:** a default timeout per GET, and one retry for GET and keyed POST.

### Security where it touches design

- **Media authentication:** a cookie (`HttpOnly`, `SameSite=Strict`, `__Host-` over TLS) or a
  scoped grant in the path. It is a sound pair.
- **The cookie's lifetime is 400 days.** It is bounded by the server-side grant, so that is
  acceptable. Make sure revoking a session invalidates the cookie's grant at once, which the
  principal cache in §4 must preserve.
- **Grant tokens in paths reach access logs:** redact `/bytes/media/g/*` and
  `/bytes/media/chunks/*` path segments in the slow-request logger (`loggingSlow` in `server.go`)
  if they are not already redacted.

## 6. What is good

- **The error model:** one typed error union and machine-readable codes.
- **Requests and versions:** strict requests, open responses and extensible enums. A digest test
  forces a protocol raise on any wire change, for both the client API and the node protocol.
- **Idempotency:** `Idempotency-Key` on POST.
- **Content addressing:** art and client files are content-addressed and immutable, cached by
  the browser and the service worker, and verified by hash.
- **HLS:** VOD playlists with `ENDLIST`; the playlists are not polled.
- **First read and read-on-press:** the cold start and navigation are often zero JSON round
  trips.
- **No N+1 on the main screens:** Home, the grid and folders are single reads.
- **Batching in memory:** session use and art served are noted in memory and flushed in batches.
- **Socket auth in the hello message,** not the URL.
- **Node retries:** jittered backoff, stall windows, lease timing that follows the status cadence,
  and tuning the core can change.
- **The WebRTC API transport:** flow control and range spreading; it is more careful than most
  commercial players.
- **Discovery keep-alives:** derived from the real proxy limits.

## 7. Recommendations, in priority order

| # | Recommendation | Effort | Breaking? |
| --- | --- | --- | --- |
| 1 | Set a client API compatibility window (accept N−2), enforced by extending the digest test so that a removal or rename requires raising Oldest | M | No (a policy and a test); it constrains future changes |
| 2 | Pause the background poller while the tab is hidden; ask once on show | S | No |
| 3 | A strong ETag on GET `/api/v1/*` and playlists, honouring `If-None-Match` → 304; the client compares status rather than `JSON.stringify` | S–M | No |
| 4 | Principal cache for `Authenticate` (30–60 s), invalidated by revocation, role or reach changes | M | No |
| 5 | Together socket: `silenceLimit` above 120 s for hidden clients, or server-sent pings; add the throttling behaviour to `idiosyncrasies.md` | S | No |
| 6 | A client stale time (a few seconds), or fresh until the live socket invalidates; removes the Play re-read and duplicate `/me/together` | S–M | No |
| 7 | One shared loop or a live event for art that becomes available, instead of a poll loop per failed poster | S | No |
| 8 | `total` on the first `/items` page only | S | Minor (a field absent on later pages; the SDK changes in step) |
| 9 | Node config generation: omit unchanged configuration from poll answers | S–M | Node protocol raise (additive) |
| 10 | Decide whether separate media nodes are a goal; if so, plan an authenticated TCP transport, a node version window and signed direct-to-node byte URLs | L | Node protocol, deployment |
| 11 | Turn `POST /pairings/state` and `POST /together/join/check` into GET, or document why a body is needed | S | Yes (API raise) |
| 12 | Drop `AnswerV1` from `/start` once no client asks for it | S | Yes (API raise) |
| 13 | Jitter in the client's socket reconnect backoff; a default GET timeout and one retry for GET and keyed POST in the SDK | S | No |
| 14 | Confirm grant-bearing media paths are redacted in the slow-request and access logs | S | No |
| 15 | Cursor pagination for `/problem-reports` | S | Yes (API raise) |
