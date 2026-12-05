# Keys for apps on the home network, and what they read: a specification (2026-12-05)

The owner asked (2026-12-05) for steps 2 and 3 of
[the groundwork proposal](integrations-groundwork-proposal-2026-12-05.md)'s level 1 to be
specified in full, "to see what such an API would look like". This is that specification, by a
planning agent that read the code and the tools' sources in the sandbox's cache. **Nothing is
built or decided**; the decisions it would need are lettered A to E and get their numbers when
the owner approves them.

The lead's notes on it:

- **Question 1 is already answered.** The owner decided the scan route is open at home behind
  limits (D619), with the reasoning recorded there, so `scan` is not a scope now. It can become
  one later by the setting §2 describes.
- **The `activity` scope is not approved as written.** The owner decided the same day that
  Orpheum keeps no browsable history of a person's watching (D620), and a play history by
  person and device over a key is that history by another door. §3.5 to §3.8 stand as the
  agent wrote them, for the owner to cut down.
- The agent's own list of what it did not check is §12. The lead has not yet checked its
  file-and-line claims one by one; that happens before any part is built, each against the code
  as it then stands.

Status: a proposal for the owner to approve. Nothing is built. Step 1 (D619, the open scan route) is out of scope except where §2 asks whether `scan` should become a scope. The decisions proposed here are five, lettered A to E here and numbered when written. Every claim about the code cites file:line, and §12 lists what I did not check.

---

## 0. Summary of the recommendations

| Question | Recommendation |
|---|---|
| Credential | `orpk_` followed by 43 base62 characters and a 6-character checksum. Stored as SHA-256 in `grant` with kind `api_key`, sent as `Authorization: Bearer`, shown once. |
| Who makes and revokes keys | Admins only. |
| Whose key it is | The household's: `grant.user_id` is NULL, and the maker is recorded separately. This amends D154's "subject: a user". |
| Where it works | Home only, judged by the existing home rule after the key is authenticated. From away it gets the same answer as an unknown key, and an alert is raised. |
| Scopes | A closed set: `library` and `activity`. `scan` becomes a third scope if D619 has not yet shipped in a release (open question Q1). |
| Routes | 9 read routes under `/api/v1/apps/…`, reachable by key only and tagged "For other apps". That tag is the promise of stability. |
| Schema | 0110 adds the `api_key` detail table. 0111 adds how a play was delivered (direct, repackaged or converted) to the "started" rows of `play_event`. |
| Limits | Per key: 4 requests a second sustained, bursts of 40. Per address: 10 refused keys a minute. |
| Stability | Amend D313 §7 for the tagged operations only. D85 applies to them. A release check is proposed; whether to add it is the owner's call. |
| Jellyfin's shape | Not now. Orpheum's own shape now, and D18's adapter later, translating onto these routes. |

---

## 1. The key

### 1.1 Format

| Property | Value | Why |
|---|---|---|
| Shape | `orpk_` + 43 base62 + 6 base62 (54 characters) | A unique prefix lets secret scanners grep for keys. Base62 selects whole with a double-click and has no `-` or `_` to break a regex boundary. |
| Entropy | 32 bytes from crypto/rand, written as 43 base62 characters (62^43 > 2^256) | Matches `tokenBytes = 32` (auth.go:74) and D154's 256 bits. |
| Checksum | CRC32 of the 43 characters, as 6 base62 characters | Lets scanners drop false positives without asking the server. The core refuses a typo before any database lookup. |
| Scanner regex | `\borpk_[0-9A-Za-z]{49}\b` | Will be published in the documentation for outsiders. |
| Stored | SHA-256 of the whole string in `grant.secret_sha256`, as `tokenHash` does (auth.go:724) | D154: 256 random bits need no slow KDF. |
| Shown | Once, in the answer to `POST /api-keys`. Never again: not in logs, not recoverable. | D154 and D194. |
| Carried in | `Authorization: Bearer orpk_…` and nowhere else | doc.go:101–104 says credentials come only from the Authorization header. Requests are closed (doc.go:67–71), so `?api_key=` is already refused with 400 `invalidRequest` at `query.api_key`. |

The prefix routes the request before any lookup. In `bearerToken` (server.go:461–467), a token starting `orpk_` goes to key authentication. A session route that receives one answers 401 with the log outcome `keyNotSession` and does no database read.

### 1.2 Schema (migration 0110, append-only; 0110 is the next free number)

`grant` already allows `kind = 'api_key'`, and `user_id` is nullable (0086_baseline.sql:90–104), so the grant table needs no rebuild. It has no id (it is WITHOUT ROWID and keyed by the hash), no label, no maker and no address. Those go in a detail table. The secret itself still lives only in `grant` (D154's one grant table).

```sql
-- 0110_api_key.sql
CREATE TABLE api_key (                                    -- class A (decision A)
  id                 INTEGER PRIMARY KEY,
  secret_sha256      BLOB NOT NULL UNIQUE
                     REFERENCES "grant"(secret_sha256) ON DELETE CASCADE,
  name               TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  made_by_user_id    INTEGER REFERENCES user(id) ON DELETE SET NULL,
  library_ids_json   TEXT,          -- NULL: every library; else a JSON array (reach's form)
  last_used_address  TEXT,
  away_tried_at      INTEGER, away_tried_address TEXT,
  revoked_tried_at   INTEGER,
  limited_at         INTEGER
) STRICT;
```

| Column | Where it lives |
|---|---|
| Scopes | `grant.scope`: sorted and comma-joined, e.g. `activity,library`. Checked against the closed set in Go, with a store test. A CHECK constraint would need the grant table rebuilt. |
| Made, used, expiry, revoked | `grant.issued_at`, `last_used_at`, `expires_at`, `revoked_at` |

- **Why CASCADE.** Ended credentials are purged after `endedCredentialsKeptDays` (auth/doc.go, D304 §6; the query is at grant.sql:113). With CASCADE the detail row goes with its grant. So a revoked key is recognised as "revoked, still tried" until the purge, and after that as unknown.
- **Unique names.** I recommend names be unique among live keys, checked in Go. A partial unique index would need the grant's state, which is in another table.

### 1.3 Who makes and revokes keys, and how a key is named

| Act | Who | Route |
|---|---|---|
| Make | An admin, wherever they may administer (`administersHere`, home_network.go:162–164) | `POST /api/v1/api-keys`: name, scopes, libraries (`"every"` or a list of ids), and expiry (`never`, `30d`, `90d` or `365d`; default `never`, as D154 says). Answers 201 with the key, once. |
| List | An admin | `GET /api/v1/api-keys`: id, name, scopes, libraries, made at, made by (a person, or "a removed person"), last used at and from which address, expiry, and alerts |
| Rename | An admin | `PATCH /api/v1/api-keys/{id}`: name only. Scopes and libraries are fixed once made. Widening one means making a new key ("the broader the scope, the more deliberate the act", D154). |
| Revoke | An admin | `DELETE /api/v1/api-keys/{id}` sets `grant.revoked_at` (the `MarkGrantRevoked` query, grant.sql) |

Why admins only:
- `activity` names every person in the house, which is beyond any one member's reach.
- `library` with every library may exceed the maker's own reach (D243).
- A key made by a member would need per-person scoping, which is a later level.

Two hazards with making a key:
1. **Replays.** `POST` takes an Idempotency-Key (doc.go:35–39). The replay cache (`answers idempotentAnswers`, Server struct at server.go:204–240) must not keep the secret. A replay should answer 409 `conflict` ("already made; a key is shown once") instead of the stored body. I did not check how the cache stores bodies.
2. **Compression.** The make-key response carries a credential, so it must not be compressed (TestArch_NoCompressedOperationAnswersWithACredential, D342).

### 1.4 Last use, and what the admin sees

- **Batched writes.** Authentication writes nothing, and uses are batched by `FlushSessionUses` (auth/doc.go, D303 §4). Key uses join the same batch. Each flush writes `grant.last_used_at` and `api_key.last_used_address`, at most once a minute per key.
- **The address shown** is the connection's address (`RemoteAddr`), the same one the home rule judges. Behind a LAN reverse proxy, this is the proxy's address. The interface says so.

### 1.5 Home only

**Order of checks.** Authenticate the key, then ask `isFromHome(ctx)` (home_network.go:137–140). This satisfies doc.go:50–53 ("Being at home ... is a condition on a ... principal, never one"). It also satisfies TestArch_HomeIsNeverACredential, but how that test recognises "authenticates first" is not checked, and it may need `AuthenticateKey` added to its list (see §10).

How "home" is judged today (`markingHome`, home_network.go:62–76; the rule is in home/doc.go):

| Where the request comes from | Home? |
|---|---|
| Loopback, or this machine's own port | Yes |
| A private address on the LAN | Yes, unless it is in the core's own interface networks without being at home (Docker's bridge) |
| The tunnel's networks (10.77.0.0/24, fd77::/64) | No |
| CGNAT or a public address not listed in `server.home_networks` | No |
| The away port | Always away (D593) |
| Any address, while the home port is exposed (`homePortExposed`) | No, so no key works. The `homePortExposed` alert already exists (needs_attention_pages.go:488–492). |
| Over WebRTC | Decided by `rtcapi.IsDirectlyFromHome` |
| A reverse proxy on the LAN | Every request looks home. The core trusts no forwarding header (D473 §3, working-notes:28305; rtcapi/doc.go:160). |

- **Behind a reverse proxy.** If the proxy accepts requests from the internet and forwards them to the home port, keys will work through it from anywhere, because the core cannot tell. The documentation for outsiders and the Settings page both say: "Put the internet on the away port, never through a proxy to the home port." I did not check how `homePortExposed` is detected, so I cannot say whether it catches this case.
- **From away.** The answer is the same 401 as for an unknown key (doc.go: "a wrong credential is answered no better than none"). A stolen key probed from outside learns nothing. Internally the attempt is recorded (`away_tried_at` and its address) and raises an alert (§4.3).

### 1.6 What a key is not

| A key is not | Enforced by |
|---|---|
| A person, or a session | `sessionPrincipal` refuses any kind but session (auth.go:642), so a key cannot reach a single existing route. |
| A way to play media | It is not a media grant. Media credentials have their own checks, which I did not check (§12). |
| A way to write anything | No keyed route writes (except the `scan` scope, if adopted). |
| Something that works from away | §1.5 |
| Something that shows paths | Keyed bodies have no path field. The path fallback at now_playing.go:119–121 is not copied. |
| Something that can be made broader | Scopes and libraries are fixed at making. |
| Something that can be put in a URL | §1.1 |

### 1.7 When the admin who made a key is removed

Removing a person deletes "their credentials, live or ended" (auth/doc.go, D305 §1). A key with `user_id` set would therefore die silently, and with it the dashboards. Proposed:

- `grant.user_id` is NULL for keys, so a key is a household credential (amends D154's kinds table).
- `api_key.made_by_user_id` is ON DELETE SET NULL. The list then shows "Made by a person since removed".
- The remove-person dialog lists the keys that person made, with "Revoke these keys too" ticked by default. Someone removed for cause may have copied a key.
- Nothing else changes: an admin can never remove themselves (auth/doc.go).

### 1.8 Changes to the code

| Where | Change |
|---|---|
| auth.go:58–70 | Add `grantKindAPIKey = "api_key"` and the scope constants `ScopeLibrary` and `ScopeActivity`. |
| auth.go (new, beside `Authenticate` at 607–628) | `AuthenticateKey(ctx, token) (KeyPrincipal, error)`: check the checksum, hash, `GetLiveGrant`, require `kind == api_key`, then `whyNotLive` (702–713) for revoked or expired, then note the use in the batch. `KeyPrincipal{KeyID int64; Name string; Scopes []string; LibraryIDs []int64 /* nil: every */}` is a distinct type, so it can never stand in for `auth.Principal`. |
| auth.go | Add `MakeKey`, `RenameKey`, `RevokeKey`, `ListKeys` and `KeysMadeBy`. |
| auth.go:642 | No change. The refusal stays; that is the point. |
| server.go:461–467 `bearerToken` | No change. The routing happens in the callers. |
| server.go:493–508 `requireSignedInOrGuest` | Short-circuit `orpk_` tokens: 401, outcome `keyNotSession`, no lookup. `requireSignedIn` (472) calls it. `requireAdmin` (666) and `requireAccountManager` (688) go through the same session path; I did not check whether they reach it through `requireSignedIn` or each separately. Media-token checks (§12) were not checked. |
| server.go (new, beside `requireAdmin` at 666) | `requireKey(ctx, authorization, scope string) (auth.KeyPrincipal, error)`: prefix, then `AuthenticateKey`, then the per-key limiter, then `isFromHome`, then the scope. Errors map through `authError` (590–625), which already maps `ErrRateLimited` to 429. |
| access.go:13–39 | Capabilities `keyLibrary = "key:library"` and `keyActivity = "key:activity"`. |
| access.go:45–53 and 67–80 | Scheme `apiKey`: `{type: http, scheme: bearer, bearerFormat: "orpk"}`. Keyed operations declare `callableBy(keyLibrary, schemeAPIKey)` (access.go:90). |
| needs_attention_pages.go:57, 390 | Four alert kinds and their fields (§4.3). |
| `TestReach_EveryOperationChecks…` (doc.go, ~333) | Accept `requireKey` as a reach check. A key's `LibraryIDs` is its reach. |

### 1.9 The architecture test (rule 10)

the proposed architecture test "a key reaches only the routes that name its scope" is an owner's gate (rule 2), so it is proposed here, not written. It checks, by reading the source as `TestArch_EveryHandlerChecksTheCallersItsOperationDeclares` does:
1. Every operation whose `x-orpheum-capability` starts `key:` declares only the `apiKey` scheme. Its handler calls `requireKey` with the scope constant matching that capability, and with no other.
2. No other handler calls `requireKey` or `auth.AuthenticateKey`.
3. `AuthenticateKey` is called only from `requireKey`.
4. Every operation with the "For other apps" tag is key-declared, and every key-declared operation carries the tag.

Behind it, a behavioural test, the proposed test "a key is refused by every other operation": it walks the generated document and calls every operation with a live key holding every scope. Each answer must be 401, except the keyed ones. It is cited in doc.go.

---

## 2. Scopes

A closed set, stored in `grant.scope`, and never a grammar of conditions (D154). A key holds one or more scopes.

| Scope | Names people? | Routes | Words in the interface |
|---|---|---|---|
| `library` | No | `/apps/key`, `/apps/counts`, `/apps/titles`, `/apps/recent`, `/apps/changes` | "What's in your libraries: titles, counts and what's new. Names no one." |
| `activity` | Yes: people and devices | `/apps/key`, `/apps/now-playing`, `/apps/plays`, `/apps/people`, `/apps/devices`, `/apps/changes` | "Who's watching what: what's playing now, what's been watched, by whom and on which device." |
| `scan` (Q1) | No | the D619 route | "Ask for a library to be checked for new files." |

**Should `scan` be a third scope?** Yes, by the owner's own rule ("start at a point of restriction"). An open write route at home is exactly what a rogue LAN device can call, and a scan costs disk and CPU. How it lands depends on D619:

| State of D619 | Migration for households |
|---|---|
| Not yet in a release (likely; it is being built now) | Make D619 keyed from the start: the `scan` scope. No migration and nothing to break. **Recommended.** |
| Already released open | 0110 adds the setting `apps.scanNeedsKey`. It is off for households whose `schema_version` predates it, and on for new installs. Settings explains it, and an alert ("Anyone on your home network can start a scan") stays until the admin turns it on. The route accepts no credential while the setting is off, and a `scan` key either way. |

`/apps/key` and `/apps/changes` answer any scope. `/apps/changes` shows only the parts the key's scopes cover.

---

## 3. The routes

Common to all of them:

| | |
|---|---|
| Prefix | `/api/v1/apps/` (`Prefix` is at server.go:58). One prefix for everything promised, so a proxy can block it. |
| Tag | "For other apps" |
| Security | `apiKey` only |
| Wire | camelCase (doc.go:47–48). Responses are open and requests closed (D432 §2). Enumerations are `x-extensible-enum`. A list is never null (go.md §17). |
| Paging | `cursor` + `limit` (1–500) → `nextCursor` + `total`, the document's convention (api/openapi.json). On these routes an absent `limit` means **100**, not the whole list. This departs from D475, deliberately: a tool's mistake must not ask for the whole library. Recorded in decision C. |
| Errors | `{"error": {code, message, detail}}` (doc.go:64–66). No echo of input. A wrong parameter names its location with `invalidRequestAt` (doc.go:96–100). |

| Status | Code | When |
|---|---|---|
| 401 | `authRequired` | No key, malformed, unknown, revoked, expired, or from away. All give the same body. |
| 403 | `forbidden` | A valid key without the route's scope |
| 400 | `invalidRequest` | A bad parameter |
| 429 | `rateLimited` | Over the limit (§4). `Retry-After` in seconds, and `detail.retryAfterMs` |
| 500 | `internal` | |

Times are Unix milliseconds, as elsewhere (`Since`, needs_attention_pages.go). Ids are Orpheum's own int64.

### 3.1 `GET /apps/key` — "whoami", for a tool's Test button. Scope: any.

```json
{ "id": 12, "name": "Dashboard", "scopes": ["library"], "libraries": "every",
  "expiresAt": null, "apiVersion": "1" }
```
- Takes no parameters. `apiVersion` is `documentVersion` (server.go:62).
- Leaves out the server version, so a stolen key cannot be used to fingerprint the server. D586's compatibility route already answers that, deliberately.
- Reuses nothing: the answer comes from the `KeyPrincipal` and needs no query.

### 3.2 `GET /apps/counts` — Scope: library

```json
{ "films": 812, "series": 64, "episodes": 3120, "other": 40 }
```
- Takes no parameters.
- Reuses `CountFilmsListed`, `CountSeriesListed` and `CountOtherListed` (browse.sql:100, 115, 130), which already take `is_every_library` and `library_ids_json`.
- Needs a new `CountEpisodesListed`, the same shape. No episode count query exists.
- Homepage reads MovieCount, SeriesCount and EpisodeCount (homepage-jellyfin-component.jsx:193–195).

### 3.3 `GET /apps/titles` — a title by an outside id. Scope: library

Parameters (exactly one id):

| Parameter | Required? | Values |
|---|---|---|
| `tmdb` | one of these three | string |
| `imdb` | one of these three | `tt…` |
| `tvdb` | one of these three | string |
| `kind` | yes with `tmdb` (TMDB's film and series ids collide); otherwise optional | `film` or `series` |

The answer is a list, because more than one work can share an id. An empty list means "not held":

```json
{ "titles": [
  { "kind": "film", "id": 4411, "name": "…", "year": 1999, "addedAt": 1764633600000,
    "outsideIds": { "tmdb": "…", "imdb": "tt…" },
    "versions": [ { "width": 3840, "height": 2160, "videoCodec": "hevc", "hdr": "hdr10",
                    "audioChannels": 6, "sizeBytes": 61234567890 } ] },
  { "kind": "series", "id": 902, "name": "…", "year": 2008, "addedAt": 1764000000000,
    "outsideIds": { "tmdb": "…", "tvdb": "…" },
    "seasons": [ { "seasonNumber": 1, "episodesHeld": 7,
                   "episodes": [ { "episodeNumber": 1, "episodeNumberEnd": null,
                                   "width": 1920, "height": 1080 } ] } ] } ] }
```

- **What "held" says about quality.** For each version: its dimensions, video codec, HDR kind, the channels of its first audio track, and its size. For each episode: the best version's dimensions. That is enough for a request tool's 4K test (Seerr counts `Width > 2000` as 4K: seerr-jellyfinScanner.ts:134, 142, 357, 365). There are no paths, no file names, no version names, no container titles, and no per-person state. ItemBody's isWatched and playCount (item.go:113–140) are left out.
- **Reuse.** `ListWorksByProviderID` and `ListSeriesByProviderID` (identify.sql ~108–121, 133–148), on the index `item_provider_lookup` (baseline:759). Matching by kind follows `MatchTraktTitles` (trakt_link.sql:61–73).
- **New queries.**
  - `ListHeldEpisodesOfSeries` gives the season, the episode and the best dimensions, with no user. `GET /items/{id}` (item.go:71–110) mixes per-person state through `principal.UserID`, so it cannot be reused.
  - A version's dimensions and HDR: I did not check whether they are stored, or where. FileDetailBody shows codec and channelCount per stream (item.go:242–265). If width, height or HDR are not stored, that is a later probe migration, and the fields stay absent until then. Responses are open, so adding them later is additive.
- **Not stored.** A season has no outside id (proposal §2), so seasons are matched by number only. That is enough for Seerr's needs.
- **Errors.** 400 if no id or two ids are given, or `tmdb` comes without `kind`.

### 3.4 `GET /apps/recent` — Scope: library

Parameters:

| Parameter | Required? | Notes |
|---|---|---|
| `kind` | yes | `film` or `series` |
| `cursor` | no | |
| `limit` | no | Default 100, at most 500 |

```json
{ "titles": [ { "kind": "series", "id": 902, "name": "…", "year": 2008,
                "addedAt": 1764633600000, "latestEpisodeAddedAt": 1764900000000,
                "outsideIds": { "tmdb": "…", "tvdb": "…" }, "seasonsHeld": [1, 2] } ],
  "nextCursor": "…", "total": 64 }
```

- **Newest first.** Paging to the end lists the whole library. That serves a request tool's full scan in total/500 requests instead of one lookup per title (Seerr walks whole libraries and then the recently added: seerr-jellyfinScanner.ts:506).
- **Reuse.** `ListFilmsByAdded` and `ListSeriesByAdded` (browse.sql:33, 76), with keyset paging on found_at.
- **New queries.**
  - A batch read of outside ids for a page's item ids.
  - `seasonsHeld` for a page of series.
  - An order for series by their newest episode, if `ListSeriesByAdded` orders by the series' own time. I did not check which it does.

### 3.5 `GET /apps/now-playing` — Scope: activity

```json
{ "playing": [ {
  "id": "p_…", "state": "playing",
  "title": { "kind": "episode", "id": 7781, "name": "…", "seriesName": "…",
             "seasonNumber": 2, "episodeNumber": 5, "year": 2009,
             "outsideIds": { "tmdb": "…", "tvdb": "…" } },
  "positionMs": 1234000, "durationMs": 2700000,
  "personId": 3, "deviceId": 17, "deviceKind": "tv",
  "delivery": "converted", "profile": "h264", "reasons": ["videoCodec"],
  "startedAt": 1764930000000, "lastHeardAt": 1764931234000 } ] }
```

| Field | Source | Stored or tracked today? |
|---|---|---|
| id, position, startedAt, lastHeardAt | `playback.NowPlaying` (tokens.go:333–345; `NowPlaying()` at report.go:267) | Yes, in memory |
| `delivery` (`direct` / `repackaged` / `converted`), `profile`, `reasons` | `Decision` (decide.go: Delivery Direct/HLS, Profile remux/h264, reasons at 42–65). The words: direct = Direct; repackaged = HLS + remux (the video goes as it is, which is what Homepage's `IsVideoDirect` needs); converted = HLS + h264 | Yes, in memory |
| `state` (`playing` / `paused`) | The `EventPaused` kind exists (report.go:22), but the token does not keep it | **No.** Add `Paused bool`, set by the player's reports. In memory, no migration. An entry silent for 30 s drops out (report.go:264). |
| `durationMs` | The file's duration | Not checked (§12) |
| `deviceKind` | `device.platform` (baseline:41–50) | Its values were not checked. Absent for a guest receiver, which has no device. |
| `personId` | `NowPlaying.UserID` | Yes. Names come from `/apps/people`, so the body names no one. |

- **Reuse.** Reuses `playback.NowPlaying()` and the title-resolving half of `nowPlayingBody` (now_playing.go:100–128).
- **Not reused.** The `work.Path` name fallback (now_playing.go:119–121). The admin route `GET /now-playing` (now_playing.go:55–59) is not reused either: its body has `userName`, `deviceName` and the path fallback, and it is admin-tagged and unpromised.
- **Libraries.** Entries whose file lies outside the key's libraries are left out.
- **No controls.** Homepage's pause and unpause are not offered (the proposal's Level 1 excludes control of playback).

### 3.6 `GET /apps/plays` — play history. Scope: activity

Parameters:

| Parameter | Notes |
|---|---|
| `after` | An int64 `play_event.id`; 0 or absent means from the start |
| `limit` | Default 100, at most 500 |
| `personId`, `deviceId` | Optional filters |
| `kind` | A list from `started`, `paused`, `seeked`, `completed`, `abandoned` (the kinds in baseline:175–184) |
| `since` | Optional, in ms |

```json
{ "plays": [ { "id": 88412, "kind": "completed", "at": 1764931234000, "positionMs": 2690000,
               "title": { "kind": "film", "id": 4411, "name": "…", "year": 1999,
                          "outsideIds": { "tmdb": "…" } },
               "personId": 3, "deviceId": 17,
               "delivery": "direct", "profile": null, "reasons": [] } ],
  "lastId": 88412, "throughId": 88950, "isCaughtUp": false }
```

- **The cursor is the event's own id.** A polling tool stores `lastId` and asks with `after=lastId`. SQLite has one writer and `play_event.id` is AUTOINCREMENT, so ids increase in commit order.
- **The snapshot.** `throughId` is `max(id)` at the first ask. The page holds `after < id ≤ throughId`, as Trakt's cursor does (`GetTraktLastPlayEventID` and `ListTraktPlayEvents`, trakt_link.sql:113, 119–126). This is the new query `ListPlayEventsAfter`, modelled on that one, joined to the title and filtered.
- **Gaps are documented.**
  - Events are deleted when a person is removed (play.sql:139) and when a file is purged (play.sql:186).
  - An event's file can move (`MovePlayEventsToFile`, play.sql:224), so the title is the one the event has now.
  - Deletions are not announced. A tool that must mirror them re-reads.
- **Delivery is not stored** (proposal §2). Migration 0111 adds it:

```sql
-- 0111_play_event_delivery.sql   (decision E)
ALTER TABLE play_event ADD COLUMN delivery TEXT
  CHECK (delivery IS NULL OR delivery IN ('direct','repackaged','converted'));
ALTER TABLE play_event ADD COLUMN not_direct_reasons_json TEXT;   -- JSON array of decide reasons
```
  It is set on `started` rows only, from the `Decision` at `InsertPlayEvent` (play.sql:30–33). Older rows give `delivery: null`.
- **Spans versus events (Q7).** `play_span` (baseline:200–210) is closer to "a viewing" for statistics tools, but the brief names play_event's id. Events are offered, and spans are a later addition if tools ask.

### 3.7 `GET /apps/people` — Scope: activity

```json
{ "people": [ { "id": 3, "name": "…", "isRemoved": false } ] }
```

- Least: the id and the display name. A statistics tool labels plays with them, and Home Assistant shows "who".
- No role, no email, no reach, no sign-in times, no avatar.
- Removed people have no rows: their events are deleted (play.sql:139), so `isRemoved` is always false today. It is kept so the shape is stable if retention changes.
- Reuses the user list query, with the fields cut down. I did not check its name.

### 3.8 `GET /apps/devices` — Scope: activity

```json
{ "devices": [ { "id": 17, "personId": 3, "name": "…", "kind": "tv", "removedAt": null } ] }
```

- Least: what labels a play.
- No sign-in times, no addresses, no sound offset (baseline:41–50).
- Removed devices are listed while events still refer to them.
- Reuses the device list query (device.sql). Its exact query, at device.sql:22, joins grants of kind `session` and is unaffected by keys.

### 3.9 `GET /apps/changes` — the change cursor (no push, D325). Scope: any

Parameters:

| Parameter | Notes |
|---|---|
| `after` | An opaque cursor; absent means "now" |
| `wait` | 0–30 seconds, a held ask (D325 allows a long poll) |

```json
{ "cursor": "b9f2.1042.77", "library": true, "activity": false }
```

- `library` and `activity` say whether each has changed since `after`. A key gets only the fields its scopes cover.
- The counters are in memory: library is bumped when a scan or identification changes titles; activity when a play event is written or now playing changes. The cursor starts with a boot id. After a restart the cursor mismatches and both answer true, so the tool re-reads. No journal is used (D166: the journal is an accelerator, never a dependency), and no migration is needed.
- A held ask counts once against the limit. At most 2 held asks per key at a time; a third answers immediately.
- Honest limit: Homepage polls on a fixed timer and will not use this route. Tools written for Orpheum will.

---

## 4. Limits, alerts and logging

### 4.1 How often tools poll

| Tool | Polls | Source |
|---|---|---|
| Homepage | Sessions every 5 s, counts every 60 s | homepage-jellyfin-component.jsx:211–216, read |
| Home Assistant (Jellyfin) | `iot_class: local_polling` | ha-jellyfin-manifest.json, read. The interval was not checked; HA's media players commonly poll at 10 s (general knowledge). |
| Jellystat | Sessions on a timer, or a websocket on Jellyfin 10.11+ | jellystat-api.js:462–480, read. The interval was not checked; I believe about 1 s by default (general knowledge). |
| Seerr | A full walk and a recently-added walk on a schedule | seerr-jellyfinScanner.ts:469–521, read. The schedule was not checked; minutes to a day (general knowledge). |

### 4.2 The numbers

| Limit | Value | Argument |
|---|---|---|
| Per key, sustained | 4 requests a second (a token bucket) | The busiest honest tool polls about once a second. 4× leaves room for a page walk alongside. |
| Per key, burst | 40 | Seerr's full walk of a 20,000-title library is 40 pages of 500. A tight loop (hundreds a second) trips in under a second. |
| Held asks (`wait`) | 2 at a time per key | Bounds goroutines. |
| Refused keys per address | 10 a minute, then 429 for that address | Slows guessing without locking out a good key. It shares the bounded limiter of failed sign-ins by site (`maxLimiterKeys`, auth/doc.go). |
| Limiter memory | One bucket per live key, plus the bounded address set | |

A tripped limit answers `429 rateLimited`, with `Retry-After` (already exposed to the browser, cross_origin.go) and `detail.retryAfterMs`. RateLimitedDetailBody's description reads "How long the provider asks us to wait" (errors_provider.go:17), so it needs a general wording. That is an additive documentation change.

### 4.3 Needs attention

These are new kinds in the enum at needs_attention_pages.go:57 (additive: clients skip unknown kinds). They go on the Settings page through `settingsAttention` (:390), beside the existing `keyRefused` and `keyMissing`. I did not check what those two mean; they appear to concern the server's own keys, and the new names are kept distinct from them. AttentionItemBody gains `apiKeyId` and `apiKeyName` (omitempty).

| Kind | Problem or notice | Raised when | Cleared when | Line (words) |
|---|---|---|---|---|
| `appKeyLimited` | Problem | The key is held back in 3 or more separate minutes within an hour (`limited_at`) | 7 days without a recurrence, or the key is revoked | "The key for Dashboard is asking too often and is being held back. Check the app's settings." |
| `appKeyFromAway` | Problem | The key is used from away (`away_tried_at`) | 7 days without a recurrence, or revoked | "The key for Dashboard was tried from outside your home network on 3 Dec. Keys only work at home. If you didn't expect this, revoke it." |
| `appKeyUnused` | Notice | Not used for 180 days (`last_used_at`, or `issued_at` if never used) | It is used, or revoked | "The key for Dashboard hasn't been used in 6 months. Revoke it if that app is gone." |
| `appKeyRevokedTried` | Problem | A revoked key, not yet purged, is presented (`revoked_tried_at`) | 7 days without a recurrence, or the grant is purged | "Something on 192.168.1.40 is still using the revoked key for Dashboard." |

The times are stored in 0110, so alerts survive a restart. Writes are batched with uses (§1.4).

### 4.4 Logging (go.md §10, D347)

| `logEvent` | Level | Fields |
|---|---|---|
| `apiKeyMade` | INFO | `apiKeyId`, `scopes`, `userId` (of the maker) |
| `apiKeyRevoked` | INFO | `apiKeyId`, `userId` |
| `apiKeyRefused` | INFO, at most once a minute per key and outcome | `outcome` ∈ {`malformed`, `unknown`, `revoked`, `expired`, `away`, `wrongScope`, `keyNotSession`}; `apiKeyId` when known |
| `apiKeyLimited` | INFO, at most once a minute per key | `apiKeyId` |

- Never logged: the key, its hash or any part of either, the key's name (it is free text an admin chose), or paths.
- Every line carries the request id (D347). This follows `noteSessionRefused` (server.go:546–559).

---

## 5. Stability

1. **Amend D313 §7.** The compatibility gate stays not wanted, except for operations tagged "For other apps". Those carry D85's promise from their first release, because outsiders build against them, and the owner builds them precisely so that they do.
2. **D85 applies to the tagged operations.**
   - Allowed: new optional request parameters, new response fields, new values in an `x-extensible-enum`, new operations.
   - Not allowed: removing or renaming a field or parameter, changing a type, making a parameter required, narrowing a request enum, removing a response enum value, or changing what a field means.
   - A removal goes through a deprecation window with `Deprecation` and `Sunset` headers, and ships with the switch that undoes it.
3. **The promise lives in the tag**, "For other apps", with a tag description stating the promise. Rule 11 says one way, so there is no separate extension. TestArch §1.9 ties the tag to key-only security.
4. **Release check** (proposed; gates are the owner's). A script, `scripts/check-promised-api` (name proposed), takes the tagged operations from `api/openapi.json` at the last release tag and at HEAD, and fails on any of the breaks listed in point 2. It can be built on `oasdiff`'s breaking-change check, filtered by tag, or as about 300 lines of Go over the two documents. This is the never-built CI diff from D85, limited to the promised operations.
5. **Versioning.** `/api/v1` stays. A break that must happen gets new operations under `/api/v2/apps/…`, with the old ones running through the D85 window. `/apps/key` answers `apiVersion`.
6. **Documentation for outsiders.** A page under `docs/users/` (exact place not checked) covering:
   - making a key
   - the header
   - the scanner regex
   - home-only, and the reverse-proxy warning
   - every route with `curl` examples
   - the limits
   - the cursor rules for `/apps/plays`, including its gaps
   - the promise

   It links to the generated document for these operations. Whether the running server serves the OpenAPI document was not checked.

---

## 6. The admin's interface

**Where.** Settings → Keys and passwords (`/settings/keys`). The page is "the keys and passwords" and comes first (web/apps/web/src/settings-pages.ts). There is no new place. It gains a second section, "Apps on your home network", below the server's own keys.

| State | What shows |
|---|---|
| None yet | "An app key lets an app on your home network, like a dashboard or Home Assistant, read from this server. Keys only work at home." Button: "Make a key". |
| List | Per key: name; what it can see ("Libraries", "Who's watching", both); "Last used 3 minutes ago from 192.168.1.20" or "Never used"; "Made by Ana", or "Made by a person since removed"; its expiry if any; alert lines in the problem style (ui.md rule 13). A "Revoke" button per key. |
| Making | Name ("What's it for?"); "What can it see?" with checkboxes for the scopes (rule 7: checkboxes for choices you save); "Which libraries?" (All, or chosen); "Stops working" (Never / 30 days / 90 days / a year); "Make key". |
| Made | The key in a read-only field with "Copy"; "Copy this key now. You won't see it again."; "Done". Leaving warns once. |
| Revoking | Destructive, so it is confirmed the one way (rule 8): "Revoke the key for Dashboard? The app will stop working until you give it a new key." [Revoke] |
| Home port exposed | A banner: "Keys only work on your home network, and this server's home port can be reached from the internet, so no key works now." It links to the network alert. |
| Not an admin | The section is absent. |

All the words go in the locale files (ui.md, "Words": principles §38).

**The Privacy page** gains a section. `privacySections` and `PrivacyWords` live in web/apps/web/src/privacy-text.ts, and /privacy.md is generated from them. The new keys: `appsHeading`, `appsOff`, `appsHome`, `appsActivity`, `appsSent`.
- "No app can read from this server until an admin makes a key for it."
- "Keys only work on your home network."
- "An app given a key for who's watching sees who watched what, when, and on which device."
- "This server sends nothing to these apps; they ask, and it answers."

---

## 7. Threat model

| Threat | Defence | What is left |
|---|---|---|
| A rogue LAN device without a key | Every `/apps/` route answers 401 before any read. Refused keys are limited per address. | It can still reach the open routes (sign-in, compat, D619 if left open; see Q1). |
| A stolen key, used at home | Scope, chosen libraries, limits, last-used address, the unused alert, and revoke | Until it is revoked, it reads what its scope allows. This is the owner's stated limit: "only the devices they've copied an API key into." |
| A stolen key, used from away | Refused, with the same answer as an unknown key; the from-away alert | None, unless the leak is through a LAN reverse proxy open to the internet (§1.5). |
| A key pasted into a cloud dashboard | The cloud calls from away, so it is refused and the alert is raised. The scanner prefix lets public scanners (GitHub's, for example) catch a pasted key. | None while the home rule holds. |
| DNS rebinding | The plain-HTTP listener refuses unknown Host names with 421 (doc.go:28–31). The page also has no key: keys are not in any browser's storage. | |
| Another site's page in the household's browser | CORS allows only the client and loader origins; others' preflights for `Authorization` are refused (cross_origin.go; doc.go:13–20). A simple request without Authorization gets 401. Keys are never in cookies. | A dashboard that fetches from the browser cannot use keys. This is deliberate. Homepage fetches server-side (its proxy handler), so CORS does not touch it. |
| Enumeration of outside ids | Needs a `library` key, and is rate-limited. What it reveals is exactly the scope's purpose. | |
| Timing | Checksum, then a hash lookup. The attacker controls the input, not the hash, so lookup timing reveals nothing of a stored key. Unknown, revoked, expired and away all answer the same 401 body. | Small timing differences between unknown and revoked. Accepted. |
| Plain HTTP on the LAN | None (Q4) | A device that can see unicast traffic on the LAN can read a key. On switched Ethernet or WPA2/3 Wi-Fi, that needs a compromised router or switch. |
| Log leaks | §4.4 | |
| Not defended | A compromised tool host; a malicious admin; a LAN reverse proxy opened to the internet; side channels on the server's own machine | |

---

## 8. Shaping the reads as a subset of Jellyfin's API (D18)

| | A Jellyfin subset in the core | Orpheum's shape now, D18's adapter later |
|---|---|---|
| Works with tools on day one | Partly. Homepage's Sessions and Items/Counts would work. Seerr also calls `/Users/AuthenticateByName`, `/System/Info`, `/Library/MediaFolders`, `/Items?…` and `POST /Auth/Keys` (seerr-jellyfin.ts:192–591), so a subset breaks it halfway through. | Homepage through its `customapi` widget (a generic proxy, homepage-customapi-widget.js; the field mappings live in the user's YAML) and HA's REST sensors work on day one. Seerr and Jellystat need upstream code. |
| Credential rules | Breaks D154. Homepage puts `?api_key=` in the URL (homepage-jellyfin-widget.js); Sonarr and Jellystat send `MediaBrowser Token="…"` (sonarr-MediaBrowserProxy.cs:169–170; jellystat-api.js:487). | Holds D154 and doc.go:101–104. |
| The wire | PascalCase, ticks, GUIDs, Jellyfin's own enumerations. Breaks doc.go:47–48 (tagliatelle and musttag) and D432's conventions. | Matches the rest of the API. |
| Stability | Tied to Jellyfin's changes, which Orpheum does not control | Orpheum's own promise (§5) |
| Cost | Large and lasting (the proposal's Level 3) | Medium (§9) |

**Recommendation: Orpheum's shape now.**
- D18 stays the plan for the adapter: out of process, "a bridge, not a foundation". It translates onto these `/apps/` routes, so the adapter becomes thinner and no Jellyfin rule leaks into the core.
- Cost: a chicken-and-egg wait for Seerr and Jellystat until someone writes support for Orpheum's shape.

---

## 9. Build order, sizes and tests

| # | Part | Size | Why that size | Tests (rule 4: each goes red if the change is reverted) |
|---|---|---|---|---|
| 1 | Write decisions A to E | Small | Text only | — |
| 2 | 0110, store queries, `auth` (make, authenticate, rename, revoke, list, batched uses, removal hook) | Medium | A new credential path, with the purge and removal edges | A store test of the scope vocabulary. `TestCredentials_EachCheckRefuses…` extended both ways: a key is refused as a session, and a session as a key. Checksum or typo refused with no lookup. Revoked and expired refused. A person's removal leaves household keys; the "revoke too" path revokes. Purging a revoked grant cascades. Uses are flushed in a batch. |
| 3 | `requireKey`, scheme, capabilities, limiter, admin routes, answers not cached, no compression | Medium | Touches server.go, access.go and every gate the archtests read | the proposed architecture test "a key reaches only the routes that name its scope" (owner's gate). the proposed test "a key is refused by every other operation". From away gives the same 401 as unknown. Away port, tunnel address and exposed home port each refuse. 429 with Retry-After. A replayed make-key answers 409 without the secret. The log never has the key (a log-capture test). |
| 4 | Web: the Settings section and the Privacy section | Medium | Five states, a show-once flow, locale words | Component tests per state; copy-once and the leave warning; the privacy.md output test; the a11y checklist (ui.md). |
| 5 | `library` routes: `key`, `counts` (plus the episode count), `recent` (plus the outside-id batch and seasons held), `titles` (plus held episodes) | Medium | Three new queries; per-library filtering | Each route returns no field naming a person and no path (a schema test that walks bodies for `path`- or `user`-named fields). Libraries outside the key are absent. tmdb without kind gives 400. An empty list means not held. |
| 6 | The four alerts | Small | Kinds, two fields, stored times | One test per kind for raised, cleared and surviving a restart. |
| 7 | `activity`: `now-playing` (paused tracked), `people`, `devices` | Small to medium | All in memory; reuse | Paused is reflected. No path fallback (a revert-red test, using a title with no name). Libraries filtered. A guest receiver has no device. |
| 8 | `plays` plus 0111 delivery | Medium | A migration, writes at `InsertPlayEvent`, the cursor | Resuming from `lastId` loses nothing under concurrent inserts. Gaps are tolerated. `throughId` holds a snapshot. Delivery is stored on started rows. Older rows give null. |
| 9 | `changes` | Small | In-memory counters, a held ask | A boot-id mismatch gives both true. `wait` returns on a change. The cap on held asks. |
| 10 | Release check (owner's gate) | Small | A script over two documents | Fixtures, one per kind of break, each failing; an additive change passes. |
| 11 | Documentation for outsiders | Small | | A link check, if one exists (not checked). |

Order: 1, 2 and 3 first, as one review unit; then 4 and 5 (step 2 complete); then 6, 7, 8 and 9 (step 3); then 10 and 11.

### Decisions to write

| Id | Decision |
|---|---|
| decision A | App keys: the format, the header, the household subject (amends D154's kinds row), admin-only, home-only and its answer from away, expiry, removal of the maker |
| decision B | The scope vocabulary (`library`, `activity`, and `scan` per Q1) and the fields each may return. "Names no one" is a rule for `library` bodies. |
| decision C | The promised operations: the "For other apps" tag, the D313 §7 amendment, D85 applied, the default `limit` of 100 (an exception to D475), `/api/v2` for breaks, the release check as a proposal |
| decision D | Limits and alerts: the numbers in §4.2, the four kinds, the logging |
| decision E | Play history: the cursor rules and the documented gaps; delivery stored on started rows (0111) |

---

## 10. Owner's open questions

| # | Question | Recommendation |
|---|---|---|
| Q1 | Should `scan` be a scope, and is D619 in a release yet? | Yes. If D619 is unreleased, make it keyed from the start with no migration. Otherwise use the setting in §2. |
| Q2 | Per-key libraries? | Build them now. The queries already take `library_ids_json`, and leaving a library out is the restrictive default for a private library. |
| Q3 | When the maker is removed? | The key stays (household), with "Revoke these keys too" ticked by default in the dialog. |
| Q4 | Accept keys over plain HTTP at home? | Accept them. Homepage and HA are usually pointed at `http://address:port`; refusing would push people to stranger setups. The risk is stated in the documentation. |
| Q5 | Should a key ever work from away? | Not at Level 1. Revisit at Level 2 as a separate, more deliberate scope modifier. |
| Q6 | The tag name, and adding the release gate? | "For other apps". Add the gate when the first tagged operation ships. |
| Q7 | History as events or spans? | Events now, as briefed. Add `/apps/viewings` over `play_span` if statistics tools ask. |
| Q8 | The route prefix? | `/api/v1/apps/`, so that one prefix holds every promise. |
| Q9 | May an admin make keys from away? | Yes, if they may administer from away (D302/D606). The key itself still works only at home. |
| Q10 | The archtests in §1.9, and the edit TestArch_HomeIsNeverACredential may need? | These are owner's gates (rule 2). Approve them with decision A. |

---

## 11. What the code does not store today, and the migration that would

| Not stored | Needed by | Migration |
|---|---|---|
| A key's id, name, maker, address and alert times | All of §1 and §4.3 | 0110 |
| A play's delivery and the reasons | `/apps/plays` | 0111 |
| Paused state | `/apps/now-playing` | None (in memory) |
| A season's outside id | Not needed; seasons are matched by number | None |
| A change journal | `/apps/changes` | None (in-memory counters) |
| Width, height, HDR per version | `/apps/titles` quality | Unknown (§12). If missing, a probe migration later; the fields stay absent until then. |

---

## 12. What I did not check

- **Tool behaviour:**
  - The poll intervals of Home Assistant, Jellystat and Seerr (marked as general knowledge in §4.1). HA's Jellyfin client (ha-jellyfin-client.py) was only scanned for its functions.
  - Homepage's customapi field mapping, beyond the 8-line widget.
- **Code paths:**
  - Whether `requireAdmin` and `requireAccountManager` reach `Authenticate` through `requireSignedIn`.
  - How media and cookie credentials are checked, so that a key cannot reach them.
  - How TestArch_HomeIsNeverACredential recognises "authenticates first".
  - How `homePortExposed` is detected.
  - How the idempotency cache stores answers.
- **Data:**
  - Where a file's duration, width, height and HDR are stored, if they are.
  - The values of `device.platform`.
  - Whether `ListSeriesByAdded` orders by the series' newest episode.
  - The name of the user list query.
  - What SeasonBody's `episodeCount` counts.
  - The value of `endedCredentialsKeptDays`.
  - Indexes on `play_event` for the person and device filters.
- **Other code and documents:**
  - What the attention kinds `keyRefused` and `keyMissing` mean.
  - compat.go.
  - standards/sql.md.
  - ui.md beyond its headings and the "Words" section.
  - Where outsider documentation lives in `docs/`.
  - Whether the server serves its OpenAPI document.

