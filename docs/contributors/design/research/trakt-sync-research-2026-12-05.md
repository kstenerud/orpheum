> **ABOUTME:** How other servers' Trakt integrations sync watched state, play counts and resume points
> (2026-12-05), read from their source and Trakt's API documents.

# Trakt sync: how others do it (research, 2026-12-05)

- **Status:** Fed [D622](../../decisions/working-notes.md#d622--for-a-linked-person-trakt-is-the-truth-of-what-is-watched-orpheums-plays-reference-trakts-entries) (the owner, 2026-12-05).

Research only; nothing in any repository was changed. Every source was read locally from a shallow clone or a cached page:

| Project | Clone in `/yoloai/cache/trakt-sync-research/` | Commit |
| --- | --- | --- |
| Kodi script.trakt (trakt/script.trakt) | `script.trakt` | `e0fef297b1f629a50a3304c438deae20bb177d2f` |
| Jellyfin plugin (jellyfin/jellyfin-plugin-trakt) | `jellyfin-plugin-trakt` | `fee748471e114df17bdc44fc4e010e0c7ec85d69` |
| PlexTraktSync (Taxel/PlexTraktSync) | `PlexTraktSync` | `5f951838eaea4466d078571cc548ac51d5ed2341` |
| Plex-Trakt-Scrobbler (trakt/Plex-Trakt-Scrobbler) | `Plex-Trakt-Scrobbler` | `aeb0bfbe62fad4b06c164f1b95581da7f35dce0b` |
| Emby plugin, last public source (MediaBrowser/trakt) | `emby-trakt` | `0431fbf4f4f66347ee16a959277111efb6594b44` |
| Trakt's API docs and developer guides | `/yoloai/cache/trakt-docs/apiary.apib`, `/yoloai/cache/trakt-api/` (cloned 2026-12-05 06:38) | n/a |

Paths below are relative to each clone. Paths for the old Plex plugin are shortened to start at `Shared/`, which is `Trakttv.bundle/Contents/Libraries/Shared/`. Cached pages are in `/yoloai/cache/trakt-sync-research/pages/`.

---

## Findings that decide a design

1. **None of the five makes Trakt the only source of truth.** All of them keep two stores and reconcile them. Kodi, PlexTraktSync and Emby only ever add on the push side. Jellyfin pulls and pushes in both directions, and its two tasks follow opposite removal rules, so which side wins depends on which task runs first. The old Plex-Trakt-Scrobbler comes closest to "Trakt is the truth, keep a copy". It keeps a cached snapshot of Trakt, diffs each new fetch against that snapshot, and applies what Trakt *added* or *removed* to Plex. It never removes anything at Trakt. The proposed direction has no precedent among these projects; its closest relative is the old Plex plugin's snapshot-and-diff.

2. **The best-engineered designs need no clock comparison at all.** The old Plex plugin (`Shared/trakt_sync/cache/sources/sync.py:62-89`) and the current Jellyfin plugin (`Trakt/ScheduledTasks/SyncFromTraktTask.cs:147-153`) store the `/sync/last_activities` value Trakt gave last time. Each run they refetch only if the new value is **unequal** to the stored one. Jellyfin's code comment says why: "Activity dates are server mutation times that can move backwards, so compare them for inequality only." Neither compares a Trakt time with the local clock for this check. Trakt documents no server-time endpoint. Its responses carry an HTTP `Date` header, but it comes from Cloudflare's edge and is not documented as an API feature.

3. **A removal at Trakt is found by diffing full lists, not from any event.** Trakt has no removal feed. Jellyfin refetches the full watched lists whenever the activity date changed and unmarks anything missing ("Removals bump the same dates as additions, so a synced domain fetches its full lists: the item loop unmarks anything missing from them", `SyncFromTraktTask.cs:203-204`). The old Plex plugin diffs the new full list against its stored previous one and raises `removed` (`Shared/plugin/sync/handlers/watched/pull.py:63-71`). In both, the unit is the title, not the play.

4. **None of them stores Trakt history ids. Every unwatch at Trakt removes all plays of the title.** Jellyfin and Emby send `/sync/history/remove` with the item's ids (`Trakt/Api/TraktApi.cs:749-776` in Jellyfin). Trakt's docs say this removes "all watches, scrobbles, and checkins" of that item. A single play can only be removed by its history `id`. `/scrobble/stop` returns that id, but **`POST /sync/history` does not**: its current response holds counts only (`added`, `updated`, `not_found`; `projects/api/src/contracts/sync/schema/response/historyResponseSchema.ts`). To delete exactly the play Orpheum added by a mark-watched, you have to read it back from `GET /sync/history/{type}/{id}`.

5. **Play counts are never pushed to be equal.** Kodi copies Trakt's `plays` into Kodi only when Kodi had the item unwatched. Jellyfin and Emby raise the local count to Trakt's when Trakt's is higher (`max`) and never lower it. No project sends extra plays to Trakt to match a higher local count. Trakt warns that it does not deduplicate `item` + `watched_at` on `/sync/history`, and Kodi's comment on that call reads "don't retry this call; it may cause multiple watches" (`resources/lib/traktapi.py:677`). If Trakt is the truth, take the count from Trakt and send one write per real play.

6. **Resume points: Trakt overwrites them in most projects, and the most careful one decides by position, not by time.** Kodi, PlexTraktSync and Emby write Trakt's playback progress into the local player unconditionally; Emby also clears it when Trakt has none. Jellyfin compares Trakt's `paused_at` with the local `LastPlayedDate`, which means comparing two clocks. The old Plex plugin keeps whichever position is **further** in the film (`Shared/plugin/sync/handlers/playback/pull.py:86-101`), so it needs no clock. No project calls `DELETE /sync/playback/{id}`. Progress reaches Trakt only through scrobble pause and stop; the old Plex plugin notes that "batch pushing of progress changes isn't supported on trakt" (`.../playback/push.py:12`).

7. **The policy allows the new direction.** The current API Use Policy (updated 2026-10-20) names "A personal or self-hosted tool that syncs a user's media server activity with their own Trakt account" as permitted. It welcomes caching and background updates, and it exempts "users' own watch history" from the rule against keeping a catalog copy after the integration ends. Its conditions: stop accessing the account when authorisation is withdrawn, keep only what the features use, provide your own privacy information covering disconnection and deletion, include the attribution line, and stay proportionate to rate limits.

8. **Revoking without a secret is documented, and our revoke goes to the wrong host.** Trakt's current OAuth contract makes `client_secret` optional and deprecated on revoke. Trakt says to send every OAuth call, revoke included, to `https://auth.trakt.tv`, with the explicit instruction "Do not use the API hostname for these requests". Orpheum's client posts `/oauth/revoke` to `https://api.trakt.tv` (`internal/core/providers/trakt/client.go:26,219`). Whether that alone explains the app staying listed is not verified (see question 5).

**What this suggests for "Trakt is the truth, local copy plus a queue of unsent changes"** (my inference from the evidence above, not something any project does):

- **Refreshing the copy.** Poll `/sync/last_activities` and keep the last value Trakt returned for each field. When `movies.watched_at`, `episodes.watched_at`, `*.paused_at` or `shows.hidden_at` differ by string comparison, fetch that domain's full list (or the full `/sync/history` for per-play data) and replace the copy. This is Jellyfin's rule plus the old Plex plugin's whole-snapshot replacement, and it needs no clock.
- **Showing local changes.** What the person sees is the copy with the unsent queue entries laid over it. An entry leaves the queue only when Trakt has acknowledged it *and* a later refreshed copy shows its effect. Without the second condition, a refresh landing between the write and Trakt's caches catching up would make the change appear to undo itself. Trakt's own guide warns that sync endpoints "may return cached snapshots".
- **History ids.** Store the history `id` from `/scrobble/stop`. For mark-watched, read the new play's id back from the per-item history. A later "unmark one play" can then delete by id; "mark unwatched" deletes the title's plays.
- **Writes.** Never retry a `/sync/history` add blindly. Before resending, check the per-item history for a play at that `watched_at`.
- **Resume points.** Take Trakt's value, and decide between two values by position rather than time, as the old Plex plugin does. Alternatively, let the latest scrobble from this server stand until the copy changes.

---

## 1. Watched state: truth, direction, conflict, removal, counts, history ids

### Kodi script.trakt

- **Direction.** Two-way and add-only. Push: an item watched in Kodi and unwatched at Trakt is sent to `/sync/history` (`resources/lib/syncMovies.py:283-351`, comparison in `resources/lib/utilities.py:370-374`: `if movie_col2["watched"] == 0 and movie_col1["watched"] == 1`). Pull: the same comparison the other way sets Kodi's `playcount` to Trakt's `plays` and `lastplayed` to Trakt's `last_watched_at` (`syncMovies.py:353-428`).
- **Conflict.** None is decided. Watched is a boolean per item and the union wins. No timestamps are compared.
- **Removal.** A removal at Trakt is not mirrored; nothing in the source calls `/sync/history/remove` (searched for `removeFromHistory` and `history/remove`, no match). Marking unwatched in Kodi is not sent either: the dispatcher has `markWatched` but no unwatch action (`resources/lib/service.py:36-88`).
- **Counts.** Copied from Trakt only when Kodi had the item unwatched. Otherwise never reconciled.
- **History ids.** Not stored.
- **Queue.** A SQLite queue exists (`resources/lib/sqlitequeue.py`), but it holds player events and is **purged at service start** (`service.py:100`). It is not a durable outbox.
- **Duplicates.** `addToHistory` is deliberately not retried: "don't retry this call; it may cause multiple watches" (`traktapi.py:677`).

### Jellyfin plugin

- **Direction.** Two-way, in two independent scheduled tasks plus an event push.
  - Pull (`SyncFromTraktTask.cs`). An item found in Trakt's watched list is marked played. Its `PlayCount` is raised to Trakt's `plays` if lower (`:340-344`, `:510-514`), and its `LastPlayedDate` moves to Trakt's `last_watched_at` if later (`:348-352`). An item **absent** from Trakt's list is unmarked when "unwatched import" is on (`:356-365`, `:531-537`). A show's `reset_at` (a Trakt "rewatch" reset) discards plays from before it (`:420-470`).
  - Push (`SyncLibraryTask.cs:215-231`). Played locally and absent at Trakt: add. Unplayed locally and present at Trakt: **remove** (`PostUnwatchedHistory`).
  - Event push (`Helpers/UserDataManagerEventsHelper.cs`). Each mark played or unplayed is batched in memory and sent after 5 s (`:53-63`, `:168-200`). The batch is lost on restart; this is an inference from it being an in-memory dictionary and a `Timer`.
- **Conflict.** Pull unmarks what Trakt lacks, while push removes at Trakt what Jellyfin lacks. The outcome depends on task order. This is my inference from the two rules; I found no code ordering them.
- **Dates.** Only for `LastPlayedDate`, with a 10-minute tolerance: the remote date is taken "if not set or the local and remote are more than 10 minutes apart" (`:318-333`). This compares Trakt's play time with Jellyfin's local clock.
- **Removal detection.** Full lists, refetched when an activity date changed (see question 3).
- **Unwatch at Trakt.** `/sync/history/remove` with item ids (`Api/TraktApi.cs:749-776`), so all plays of the title go.
- **History ids.** Not stored (searched; no match).

### PlexTraktSync

- **Direction.** Two-way, add-only, each direction behind its own switch (`plextraktsync/sync/SyncWatchedPlugin.py:15-61`). If the watched booleans differ, the unwatched side is marked watched. Exception: an episode watched in Plex before the show's Trakt reset is unmarked **in Plex** (`:43-48`).
- **Conflict.** Union of the booleans; no timestamps.
- **Removal.** Never removes at Trakt and never mirrors a Trakt removal: there is no `history/remove` in the source.
- **Counts.** Not reconciled. Mark-watched sends one play with Plex's `seen_date` as `watched_at` (`trakt/TraktApi.py:197-207`).
- **Queue.** An in-process `SimpleQueue` (`queue/Queue.py:4`), flushed on a timer and at shutdown (`queue/BackgroundTask.py:50-55`). Not durable.
- **History ids.** Not stored.

### Plex-Trakt-Scrobbler (old, most elaborate)

- **Truth model.** A local cache of Trakt's lists with a stored `last_activities` timestamp per list. On refresh, if the timestamp equals the stored one, the cached list is kept. Otherwise the full list is fetched, **diffed against the cached previous list**, the cache replaced and the timestamp stored (`Shared/trakt_sync/cache/sources/sync.py:35-96`). The watched differ reports `added`, `removed` and `changed` on `plays` and `last_watched_at` (`Shared/trakt_sync/differ/handlers/watched.py:7-39`).
- **Pull.** `added` scrobbles the item in Plex if not already watched. `removed` **unscrobbles it in Plex** in Full and FastPull modes (`Shared/plugin/sync/handlers/watched/pull.py:53-71`).
- **Push.** `added` sends a play with Plex's view time as `watched_at` if Trakt has none (`.../watched/push.py:28-42`). Local `removed` does nothing (`:44-46`, `:69-71`), so it never removes at Trakt. Push is skipped while the item is being streamed (`:12-16`).
- **Counts.** Diffed but not pushed. Pull acts only on presence.
- **Queue.** Durable: a database table `action.queue` with `queued_at` (`Shared/plugin/models/action_queue.py:8-25`). It is drained every 5 s and moved to `ActionHistory` once sent (`Shared/plugin/managers/action.py:107-143`, `:225-242`). A duplicate `scrobble/stop` within a configured period is dropped (`:175-199`). A failed send is resolved and not retried (`:146-170`: `process` returns `None` on error and `resolve` still runs).
- **History ids.** Not stored. Only the scrobble's `action` is kept.

### Emby plugin (public source last updated 2020)

- **Pull.** Present at Trakt: played, count = `max(trakt plays, local)`, last played = the later of the two (`Trakt/ScheduledTasks/SyncFromTraktTask.cs:162-187`). Absent at Trakt: **played false, count 0, last played null, position 0** (`:193-198`, `:278-281`).
- **Push.** `/sync/history` or `/sync/history/remove` by item (`Trakt/Api/TraktApi.cs:901`, `:1008`).
- The current Emby plugin may be closed source. Only this public repository was read.

### Infuse and Stremio (documentation only)

- **Infuse.** "The free version of Infuse is able to send data to Trakt (1-way sync). Infuse Pro adds support for both sending data to Trakt and pulling down updates from Trakt (2-way sync)." With a media server connection, "it will not pull watched history from Trakt. Instead, Infuse will rely on the watched history and playback progress provided by the media server software." (Firecore support, "Trakt Sync", updated 2026-05-06; cached at `pages/infuse-trakt-sync.txt`.) The algorithm is not documented.
- **Stremio.** I found no official documentation, only third-party guides (stremioguide.com, viren070's guides), which describe scrobbling plus an import button "usable once every 24 hours". Not verified.

### Trakt's own guidance

The apiary "Sync" introduction:

> "Watched History Sync: This is a 2 way sync that will get items from trakt to sync locally, plus find anything new and sync back to trakt. Perform this sync on startup or at set intervals (i.e. once every day) to keep everything in sync. *This will only send data to trakt and not remove it.*"

On collections: "Clean Collection ... will remove items from the trakt collection if they don't exist locally anymore. You should make this clear to the user that data might be removed from trakt."

On `last_activities`: "We recommended caching these dates locally, then you can compare to know exactly what data has changed recently."

On add: "We don't verify the `item` + `watched_at` to ensure it's unique, it is up to your app to veify this and not send duplicate plays."

On remove: "Remove items from a user's watch history including all watches, scrobbles, and checkins ... You can also send a list of raw history `ids` (64-bit integers) to delete single plays."

**Recommendation.** Take presence and plays from Trakt's full lists or history and replace the copy wholesale. Mark-unwatched deletes the title's plays at Trakt. Keep the history id of each play Orpheum creates so a single play can be removed later. The reason: every project that reconciles two stores leaves a case undecided (Jellyfin's opposing rules, the add-only unions), and Trakt's per-play id is the only exact handle it offers.

---

## 2. Resume points (`/sync/playback`)

| Project | Taken from Trakt | Sent to Trakt | Rule when both have one | Deletes at Trakt |
| --- | --- | --- | --- | --- |
| Kodi | yes, all entries (`syncMovies.py:430-516`; `utilities.py:375-379` adds every match) | scrobble only | Trakt overwrites | no |
| Jellyfin | yes, if `paused_at` is later than local `LastPlayedDate` (`SyncFromTraktTask.cs:369-391`) | scrobble only | later `paused_at` vs local clock | no |
| PlexTraktSync | yes, unconditionally; at least 99% marks watched (`sync/WatchProgressPlugin.py:38-67`) | scrobble (watch mode) | Trakt overwrites | no |
| Plex-Trakt-Scrobbler | yes, unless watched in Plex or at most one minute (`playback/pull.py:22-60`) | push disabled (`playback/push.py:12`); scrobble only | **further position wins** (`pull.py:86-101`) | no |
| Emby, the 2020 plugin | yes; absent at Trakt sets position 0 (`SyncFromTraktTask.cs:217-221`, `:326-350`) | scrobble | Trakt overwrites, and sets last played to `paused_at` | no |

No project calls `DELETE /sync/playback/{id}`. Trakt keeps progress "for the last 6 months" (apiary, Playback). A stop above 80% scrobbles; between 1% and 79% it saves progress (apiary, `/scrobble/stop`).

**Recommendation.** Treat Trakt's playback list as the copy. Show the queued local position over it until Trakt's `paused_at` activity changes and the list shows it. If you must choose between two values, choose by position, as the old Plex plugin does, never by comparing `paused_at` with the server's clock.

---

## 3. Clocks

- **Server time from Trakt.** None documented: no endpoint, no field. The dates guide says only "All dates will be GMT and returned in the ISO 8601 format" (`projects/developer/src/lib/guides/dates.md`). One unauthenticated request on 2026-12-05 returned `date: Sat, 05 Dec 2026 14:38:43 GMT` with `server: cloudflare` (`pages/api-trakt-head-2026-12-05.txt`). That header is the edge's time to one second, not an API feature. `X-Start-Date` appears only on the `/updates` endpoints for metadata, not on sync.
- **`/sync/last_activities`.** Trakt's own server-side mutation times per domain (`all`, `movies.watched_at`, `episodes.paused_at`, `shows.hidden_at` and so on; apiary 16640-16728).
- **How projects use it:**
  - Old Plex plugin: equality with the stored previous value (`sync.py:66-74`). **No local clock.**
  - Jellyfin: string inequality with the stored previous value, because the dates "can move backwards" (`SyncFromTraktTask.cs:147-153`). **No local clock for Trakt data.** The local clock is used only to find *local* library items saved since the last run (`:127`, `:157-171`, `:600`).
  - Kodi and PlexTraktSync: not used; both fetch everything on each sync.
- **Where projects do compare clocks.** Jellyfin compares Trakt's `last_watched_at` and `paused_at` with local `LastPlayedDate`, with a 10-minute tolerance for the watched date (`:318-333`) and none for resume (`:380`). Emby takes the later of Trakt's and local last-played dates (`:182-186`). Neither guards against drift beyond that tolerance.
- **Not read, from a search result only.** Another project, momoshtrem (PR #145), reportedly starts history deltas an hour before its stored activity time and deduplicates by event id. See "Not verified".

**Designs that need no clock comparison:** change detection by inequality against Trakt's own previous `last_activities` value, removal by full-list diff, and resume choice by position. A design where Trakt is the truth and the copy is replaced wholesale needs only these three. The local clock is then used only for `watched_at` on new plays, the time the person watched, which is the server's own observation and needs no comparison. **Recommendation:** adopt the inequality rule, and never order a Trakt time against a local one.

---

## 4. Trakt's API Use Policy

Source: `projects/developer/src/lib/guides/api-use-policy.md` (front matter `updatedAt: 2026-10-20`) in the trakt-api clone. This is the policy text after the merge of PR 941.

Clauses that bear on a self-hosted server keeping a full copy of the linked person's own history and progress and writing adds and removals back:

- **Permitted uses.** "A personal or self-hosted tool that syncs a user's media server activity with their own Trakt account." (line 21). In the examples table: "A self-hosted tool syncs a user's media server activity with their own Trakt account. | Yes, with the user's authorization." (line 66). Also: "A mobile, desktop, or web app for browsing movies and shows and managing a user's Trakt watch history" (line 19).
- **Caching.** "Caching and background updates are welcome when they support the features your users choose." (line 26). "You may cache data on users' devices or on a backend supporting your app's features." (line 88). "There is no fixed maximum cache duration or required refresh interval under this policy. Keep collection and refresh activity proportionate to features people actually use" (line 90).
- **Own history is exempt from the catalog rule.** "Caching does not permit building a reusable copy of Trakt's catalog or continuing to use Trakt-sourced catalog metadata and artwork after your integration ends. This restriction concerns Trakt-supplied catalog content, not users' own watch history, ratings, or lists" (line 92).
- **Sync.** "Two-way sync is encouraged where appropriate" (line 84).
- **Conditions on user data.** "Access and keep only the data needed for the features the user has chosen, respect privacy and access restrictions, and stop accessing an account when authorization is withdrawn." (line 74). "Provide your own clear privacy information explaining what you collect, why you collect it, how long you keep it, and how users can disconnect and request deletion." (line 78).
- **Fair use.** "Reuse data where appropriate and avoid repeatedly requesting information you already have." and "Keep background activity proportionate to users' needs" (lines 99-100). The rate-limit guide gives authenticated limits of 1 POST, PUT or DELETE per second and 500 GETs per 5 minutes per user (`guides/rate-limiting.md`).
- **Attribution.** "Include "[App name] uses Trakt but is not endorsed or certified by Trakt" in your app's About, Settings, or equivalent information page" (line 119).
- **Activity.** Apps unused for 30 days are deleted. "A personal tool in regular use counts as an active app" (lines 109-111).
- **Not permitted, and not touched by this design.** Bulk harvesting or mirroring the catalog, community activity, ratings or lists; resale; feeds to other services (lines 50-57).
- **Self-hosted credentials.** "using your own credentials for an otherwise permitted personal or self-hosted tool is allowed" (line 133).
- **Community Apps limit.** "Standard apps count toward that limit" (line 44). A user can link only so many Standard apps. The number is not in the policy.

**Verdict: clearly allowed.** The use is named as permitted almost word for word, and the person's own history is explicitly outside the catalog-copy restriction.

**Conditions to honour:**
- Delete the copy and stop calls on unlink. This is inferred from "stop accessing an account when authorization is withdrawn" plus "keep only the data needed".
- State retention and deletion in the privacy page.
- Show the attribution line.
- Gate refreshes on `last_activities` so background traffic stays proportionate.
- Pace writes at no more than 1 per second per user.

---

## 5. Revoking without a client secret

**Who ships a secret:**

| Project | Secret |
| --- | --- |
| Kodi script.trakt | The released addon ships one. The source has placeholders (`resources/lib/traktapi.py:203-205`) filled at build time by `scripts/inject_keys.py` and stored obfuscated (`resources/lib/obfuscation.py`); a `TRAKT_CLIENT_SECRET` environment variable overrides it (`:216-221`). |
| Jellyfin plugin | Ships a secret in `Trakt/Api/TraktURIs.cs` (line 21) and sends it on device token, refresh and revoke (`Api/TraktApi.cs:965-975`, `:990-996`, `:1067`). |
| Emby plugin (2020 source) | Ships a secret in `Trakt/Api/TraktURIs.cs` (line 6). |
| Plex-Trakt-Scrobbler | Ships a secret in `Trakttv.bundle/Contents/Code/main.py` (line 106). |
| PlexTraktSync | Ships none. Each user registers their own Trakt app and enters its client id; the secret is optional: "New apps only provide a Client ID; a Client Secret is shown only on older apps and is optional." (`README.md:262-263`; `commands/trakt_login.py:18`, `:36`, `:47-51`). Its source has no revoke call (searched; no match). |

**What Trakt documents now:**

- The OAuth contract gives revoke the body `token`, `client_id` and `client_secret: clientSecretSchema`, where that schema is "the deprecated, optional `client_secret`". Its note: "`client_secret` is deprecated in favor of PKCE. It is optional, and should only be sent from your own server, never from a website, mobile app, or desktop app." (`projects/api/src/contracts/oauth/index.ts:21-28`, `:172-189`; `schema/request/clientSecretSchema.ts:3`). PR 974 states it made `client_secret` "optional and marked deprecated on every /oauth body (token, refresh, device token, revoke)" (`pages/trakt-api-pr-974.txt`).
- "Apps get no Client Secret by default. If your server exchanges and refreshes tokens itself, ask for one in the same form and tell us why." (`guides/create-an-app.md`, updated 2026-11-17). "future apps may not receive a Client Secret at all" (`guides/pkce.md`).
- **Host.** "Every OAuth route goes to `https://auth.trakt.tv`: authorize, token, refresh, revoke, and the device flow." (`guides/authentication-oauth.md`, updated 2026-11-27, and `guides/api-url.md`). The contract adds: "Use the **https://auth.trakt.tv** hostname for all OAuth requests, including ... token revocation. Do not use the API hostname for these requests." (`index.ts:121-122`). Orpheum's client uses `BaseURL = "https://api.trakt.tv"` for `/oauth/revoke` (`internal/core/providers/trakt/client.go:26`, `:219`). This is the first thing to change.
- **A 200 from revoke proves nothing.** A Trakt contributor in trakt-api issue #149 (2020): "The server will always respond with a 200 success when revoking, so it is not a reliable way to know for sure a token was actually removed ... there might be additional valid tokens that exist for the app connection. This could happen if a user connects the same app on multiple devices." In issue #483 (2024) a developer saw the same symptom: 200, app still under Connected Apps. They later reported it "working for me now, with no code change on my side", and at that time said the API host worked for revoke. That predates the 2026-11 host change. (`pages/trakt-api-issue-149.txt`, `pages/trakt-api-issue-483.txt`.)

**Recommendation.**
1. Send revoke to `auth.trakt.tv` with the token and client id only.
2. If Orpheum ever re-links the same person without revoking first, revoke every token it still holds, since older tokens for the same app connection keep the app listed. This is inferred from the #149 reply.
3. Tell the person that the Connected Apps entry may persist and can be removed on trakt.tv.

Do not ship a secret: Trakt now deprecates it for anything but a private backend, and new apps do not receive one.

---

## Comparison across projects

| | Kodi | Jellyfin | PlexTraktSync | Plex-Trakt-Scrobbler | Emby, the 2020 plugin |
| --- | --- | --- | --- | --- | --- |
| Source of truth | neither (union) | neither (both rules) | neither (union) | Trakt snapshot diffed, plays local | neither; pull resets local |
| Direction | 2-way add-only | 2-way add + remove | 2-way add-only | 2-way; removals Trakt to local only | 2-way add + remove |
| Change detection | full fetch | `last_activities` inequality | full fetch | `last_activities` equality + snapshot diff | full fetch |
| Removal at Trakt mirrored locally | no | yes (absent from full list) | no | yes (snapshot diff) | yes (absent) |
| Local unwatch sent to Trakt | no | yes, all plays of title | no | no | yes, all plays of title |
| Play counts | copy Trakt's if local unwatched | raise to Trakt's | not kept | diffed, not pushed | max of both |
| Stores history ids | no | no | no | no | no |
| Resume rule | Trakt overwrites | later `paused_at` vs local clock | Trakt overwrites | further position wins | Trakt overwrites, absent sets 0 |
| Deletes playback at Trakt | no | no | no | no | no |
| Durable outbound queue | no (purged at start) | no (in memory, 5 s) | no (in memory) | yes (database table) | not checked |
| Local-clock comparison | none | yes (10 min tolerance) | none | none | yes |
| Ships client secret | yes (injected at build) | yes | no (user's own app) | yes | yes |

---

## Not verified

- **Whether Trakt's `last_activities.*.watched_at` changes on a removal.** Jellyfin's comment says it does (`SyncFromTraktTask.cs:203`); Trakt's docs do not say. A test against a real account would settle it.
- **Whether revoking at `auth.trakt.tv` without a secret removes the Connected Apps entry.** Docs say the call is valid; the effect on the listing was not tested.
- **The current, possibly closed, Emby Trakt plugin.** Only the 2020 public source was read.
- **Infuse's and Stremio's algorithms.** Documentation only for Infuse. Only third-party guides for Stremio; no official Stremio text found.
- **The momoshtrem overlap window and the scrob `end_at` clock issue.** Taken from a search summary; the pages were not read.
- **Plex-Trakt-Scrobbler's last commit date and whether its cache persists across restarts.** The storage backend (`stash`) appears to be on disk, but this was not traced.
- **The size of Trakt's Community Apps limit** and whether a revoked app still counts toward it.
- **Whether `POST /sync/history` now deduplicates.** Its response schema has an `updated` count next to `added`, which hints at some deduplication. The docs still say it does not verify `item` + `watched_at`.

## Measured against the real Trakt (the lead, 2026-12-05 14:57Z, the owner's test account, not VIP)

One title, written with a token made in the sandbox; every play and pause removed afterwards.

- **A time we send is cut to the whole minute**, seconds and milliseconds dropped (`…:39.789Z`
  reads back `…:00.000Z`). An offset is converted to UTC correctly. A time ten minutes ahead and
  one in 1990 were both stored as sent. With no time sent, Trakt's own now, cut to the minute.
- **A title held one play, whatever was sent.** A second `POST /sync/history` answered
  `added 0, updated 1` and changed the date of the existing play, keeping its id. A
  `/scrobble/stop` on a title already watched did the same: same id, date moved to now. The
  account has no title with more than one play. Whether a VIP account differs was not tested.
- **`/scrobble/stop` answers the play's id; `POST /sync/history` answers counts only.**
- **A read straight after a write showed the write** every time (history, playback, activities).
- **`last_activities` keeps seconds and moves on every change**, removals included:
  `movies.watched_at` moved on an add, an update, a remove of all plays and a remove by id;
  `movies.paused_at` moved on a pause and on deleting a saved pause.
- **A saved pause** reads as id, progress (as sent), `paused_at` with seconds.
- **Revoke:** 200 from the API host and 200 from the sign-in host, and the token still answered
  200 two seconds after each. Not re-checked later: the stored token was blanked.

## Measured later the same day (15:08–16:50Z)

- **One play per title, whoever writes it and however far apart.** A mark watched 2, 15 and 60
  minutes after another each answered `added 0, updated 1` and moved the one entry's date. An
  entry made at Trakt's own site (dated the release date) was changed the same way by a mark
  watched from our app: same history id, date now, `plays` 1. Trakt's site offers no second
  watch of a watched film.
- **A `/scrobble/stop` within the film's length of the last watch is refused**: 409 with the
  entry's `watched_at` and an `expires_at` of that time plus the runtime. After it, a stop
  changes the entry's date.
- **Revoke at the sign-in host works within a minute, not at once**: the token answered 200 at
  2 s and 401 at 60 s. Whether a revoke at the API host does the same was not separated.

## An episode, measured 17:15Z

The same as a film: a second `POST /sync/history` answered `added 0, updated 1` and moved the one
entry's date (same history id, seconds dropped); a `/scrobble/stop` answered that same id and
moved the date to now; `last_activities.episodes.watched_at` moved each time. The test's script
failed before its removal and its revoke (`/sync/watched/shows` gave a show without `seasons`),
so one episode entry was left on the account and the token was not revoked by the script.
