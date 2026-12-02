> **ABOUTME:** Research for Trakt support, which a beta tester asked for: what the repository
> already has, what Trakt's API asks, how the other servers' integrations work and where they went
> wrong, and stages to build. Read it before the Trakt plan (D610) is designed further. It
> proposes; D610 records what the owner decided from it.

# What Trakt Support Would Take

- **Date:** 2026-12-02. A beta tester asked for Trakt support; the owner: *"Research what would be
  required to support it"*, then *"Maybe take a look at our competitors' integrations?"*
- **How it was read:** two agents, one over the repository and Trakt's developer pages, one over
  the other servers' source and issue trackers; the lead checked the two decisions cited as
  standing in the way or leaving it open (D224 §9, D313 §7). The fetched pages and clones are
  not kept in the repository.
- **Decided from it:** [D610](../../decisions/working-notes.md). The plan:
  [trakt.md](../plans/trakt.md).

## Where the repository stands

- **Not decided, not designed.** D313 §7 lists Trakt among "the owner's maybes", not placed.
  `external-lists.md` (F41, UNSPECIFIED) names Trakt lists as one feed of a third kind of
  collection. Nothing covers account linking, scrobbling, sync direction, conflicts or privacy.
- **In the way:** D224 §9, "every secret is the server's": per-person secrets were removed, "a
  feature that needs one brings it back". A Trakt link is a token per person, so it brings them
  back. The `secret` table still has its scope and user columns.
- **Helps:** the OpenSubtitles and TMDB keys already ship in the source (D224 §2 and §7, D527 §1.3).

## What the code already has

| Need | There today |
| --- | --- |
| Calling an outside host | `providers.Service`: rate, share kept for people, parked when down, 429s; fakes for tests |
| A sealed token | `secrets`, bound to its row; only provider clients reveal |
| Who watched what, when | `play_position`, `play_event`, `play_span` (with unattended), `work_watched`, per person |
| Ids Trakt accepts | films and series: tmdb, imdb, tvdb; **each episode its TMDB id**, so no season and episode numbers need be sent, whatever viewing order a person chose |
| Missing | a play count (Trakt counts rewatches; Orpheum keeps the latest watch), per-person ratings, a watchlist |

## Trakt's side

| Topic | Finding | Verified |
| --- | --- | --- |
| Linking with no public address | device code: the person types a code at trakt.tv, the server polls | yes |
| Tokens | access 7 days; refresh tokens single-use, rotating | yes |
| Client secret | deprecated in 2026: optional on every OAuth call, new apps get none | yes; device flow without one read in the schema, not tried live |
| One app for the project | policy allows self-hosted tools; forbids extra apps to evade limits; silent on a client id in open source. Jellyfin's plugin ships one | policy read; the conclusion is inferred |
| Production access | a description, a privacy policy, the attribution line shown, expected users. A development app: its owner and 16 invited | yes |
| Attribution | "uses Trakt but is not endorsed or certified by Trakt", in About or Settings | yes |
| Rate limits | writes 1 a second a person; reads 500 per 5 minutes | yes |
| Scrobble | start, pause, stop; a stop past 80 % is a play, below it a resume point | yes |
| Sync | history (Trakt does not deduplicate: ours to do), watched, playback, ratings, watchlist, collection, last activities | yes |
| Free against VIP | scrobble and sync need no VIP; the watchlist, lists and collection have free limits | tags yes; the numbers secondhand |

**Others' pain, all in two-way sync:** duplicate plays; wrong episodes where the local numbering
is not Trakt's (Jellyfin fixed it by matching on ids, which Orpheum would do from the start); two
programs scrobbling one play; an import overwriting local state.

## Stages, smallest first

| Stage | What is built | Risk | Size |
| --- | --- | --- | --- |
| a. Link an account | a `trakt` provider and client, device flow, refresh, revoke; a per-person sealed token (amends D224 §9) and a link row; `/me/trakt`; a settings card with the code, the state and the attribution; a registered app and a privacy page | a single-use refresh token: two refreshes at once lose the link | S–M |
| b. Scrobble out | from the playback reports: start, pause, stop, by id; a queue while Trakt is down; unattended plays left out | a second app scrobbling too; a file holding several episodes; "finished" at 80 % against Orpheum's own rule | M |
| c. Import in | watched, history and resume read from Trakt, written through the existing guards (the later mark wins) | specials; Continue Watching flooded | M |
| d. Two-way watched | b and c with a last-synced record per item, unwatched sent as a removal | loops, rewatches, conflicting removals: where the others' worst bugs are | L |
| e. Ratings | waits on Orpheum having per-person ratings | scale | S after |
| f. Watchlist and lists | waits on the watchlist and on `external-lists.md` being specified | free limits; saying what the library lacks | M–L |

## What the tester uses it for (2026-12-02)

"Whatever I watch gets marked there as watched and synced to Trakt. When I watch something
outside of my ecosystem, like in the cinema, I flag it in Trakt, so that even if I download it
later, or I already have it in my library, it gets marked as watched." Two needs: plays reach
Trakt from any client (stage b), and what is watched at Trakt marks the item here, **also one
added to the library later** (stage c, with a match as each item is added).

## The competitors' integrations (a second agent, from their source, 2026-12-02)

| | Linking | Import runs | An item added later | Counts, dates, resume | Unmarks locally |
| --- | --- | --- | --- | --- | --- |
| Jellyfin plugin | an admin links each person, device code | a task with **no default schedule** | at the task's next run | all three | only if opted in |
| Emby plugin (2022 source) | PIN, per person | a task, no default schedule | at the next run | not checked | only if opted in |
| Trakt's own Media Sync (Plex, Jellyfin) | at trakt.tv; Trakt must reach the server from the internet | daily free, hourly VIP | writes nothing back to the server | — | — |
| PlexTraktSync | own Trakt app, command line | cron | at the next run | none | never (but a Trakt reset) |
| Kodi script.trakt | device code, per install | by hand, or after a scan if turned on | after a scan, if on | count and date | never |
| Infuse | in the app | none: nothing comes back from Trakt | — | — | — |

Only Jellyfin's plugin does both things the tester wants, and only once an admin schedules its
import. What went wrong for them, by issue: Trakt revoked the Jellyfin plugin's key for sending
a scrobble on every progress report (#174); one play sent several times (#158, #143); each
export re-posting the whole history (#226); imports cut at 100 items for want of paging (#299);
wrong episodes where matching went by numbers (#204, #182; Kodi #168); an export that unmarked
films locally (#151) and an early version that wiped a Trakt history (#15); PlexTraktSync's
watcher and sync run together looping into double plays (#865).

**What the best version does, each from that evidence:**

1. Each person links their own account, from their own settings (Jellyfin #221 asks for it).
2. A scrobble is sent on a change of state only (start, pause, seek, stop), never per report.
3. The import runs with no setting up: on a schedule that first asks Trakt whether anything
   changed, **and as each item is added to the library**. Nobody does the second; it is the
   tester's case.
4. Items match by their own ids only, each episode's included; never by numbers.
5. An import only adds watched marks; it never unmarks. Every tool's default.
6. It brings the date watched and the resume point, the newer winning.
7. An import never causes a scrobble, and nothing Trakt already has is sent again.
8. Every list from Trakt is read to its last page.
9. "Bring in what I watched before" is a choice at linking (Trakt's own flow offers it).

## The lead's recommendation

**a, b and c as one batch after the beta's current work**, built to the nine points above: link
by device code, scrobble out, bring watched in, on a schedule and as items are added. That is
the tester's whole use, and done so it is better than every competitor's default. It is not
two-way sync (d): Orpheum never removes anything at Trakt and an import never unmarks here, so
the others' worst bugs have nowhere to happen. One thing to design with it: a play count, which
Orpheum does not keep (it keeps the latest watch); recommended to leave out and bring the date
alone. d, e and f stay parked.

## The questions put to the owner

The owner answered 1 to 3 with yes (D610); 4 to 7 are open in the plan.

1. Does Trakt leave "maybe", and when?
2. D224 §9 amended to allow a per-person token?
3. One Trakt app registered by you for the project, its client id in the source like the TMDB
   key? It needs a privacy page on orpheum.cc and the attribution line. (The alternative, each
   household registering its own app, is a poor first-run.)
4. Opt-in per person (recommended), with an admin's switch for the whole server?
5. What is sent: recommended films and episodes only, never other videos or extras, never
   unattended plays, never a restricted role's.
6. Watch Together: recommended that only the member's own linked account scrobbles their own
   part; a guest by link sends nothing.
7. Does a mark made by hand count as a play at Trakt? Recommended: no in b; yes only with c.

## Not verified

Linking live without a secret; today's enforced free limits; whether a Trakt history is public
by default (it matters for what the settings card must say).
